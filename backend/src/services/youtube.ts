import { env } from '../config/env.js';
import { Song } from '../types/index.js';

export interface YouTubeSearchResult {
  youtubeId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSeconds: number;
  embeddable: boolean;
}

const searchCache = new Map<string, { expiresAt: number; data: YouTubeSearchResult[] }>();
const videoCache = new Map<string, { expiresAt: number; data: YouTubeSearchResult }>();
const CACHE_TTL_MS = 15 * 60 * 1000;

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.slice(1).split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
        return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function parseISODuration(iso: string): number {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return hours * 3600 + minutes * 60 + seconds;
}

export async function getYouTubeVideoDetails(
  youtubeId: string
): Promise<YouTubeSearchResult> {
  const cached = videoCache.get(youtubeId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Try YouTube Data API v3 if key is configured
  if (env.youtubeApiKey && !env.youtubeApiKey.includes('your-youtube')) {
    const apiUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
    apiUrl.searchParams.set('part', 'snippet,contentDetails,status');
    apiUrl.searchParams.set('id', youtubeId);
    apiUrl.searchParams.set('key', env.youtubeApiKey);

    const resp = await fetch(apiUrl.toString());
    if (resp.ok) {
      const json = (await resp.json()) as any;
      const item = json.items?.[0];
      if (!item) {
        throw new Error('Video not found or is private/deleted.');
      }
      if (item.status?.embeddable === false) {
        throw new Error('Video owner has disabled embedding for this video.');
      }
      const result: YouTubeSearchResult = {
        youtubeId,
        title: item.snippet?.title || 'Untitled Video',
        channelTitle: item.snippet?.channelTitle || 'YouTube',
        thumbnailUrl:
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
        durationSeconds: parseISODuration(item.contentDetails?.duration || ''),
        embeddable: true,
      };
      videoCache.set(youtubeId, { expiresAt: Date.now() + CACHE_TTL_MS, data: result });
      return result;
    }
  }

  // Fallback to YouTube oEmbed (no API key required, works for URL pasting)
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${youtubeId}`
  )}&format=json`;
  const oembedResp = await fetch(oembedUrl);
  if (!oembedResp.ok) {
    throw new Error('Video unavailable, private, or embedding is disabled.');
  }
  const oembed = (await oembedResp.json()) as {
    title?: string;
    author_name?: string;
    thumbnail_url?: string;
  };
  const result: YouTubeSearchResult = {
    youtubeId,
    title: oembed.title || 'YouTube Video',
    channelTitle: oembed.author_name || 'YouTube',
    thumbnailUrl:
      oembed.thumbnail_url || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
    durationSeconds: 0,
    embeddable: true,
  };
  videoCache.set(youtubeId, { expiresAt: Date.now() + CACHE_TTL_MS, data: result });
  return result;
}

export async function searchYouTubeVideos(
  query: string,
  maxResults = 10
): Promise<YouTubeSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  // If user pasted a direct URL or video ID, resolve it directly
  const directId = extractYouTubeVideoId(trimmed);
  if (directId) {
    const details = await getYouTubeVideoDetails(directId);
    return [details];
  }

  const cacheKey = `${trimmed.toLowerCase()}::${maxResults}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  if (!env.youtubeApiKey || env.youtubeApiKey.includes('your-youtube')) {
    throw new Error(
      'YOUTUBE_API_KEY is not configured on the server. Paste a direct YouTube URL to add songs, or configure YOUTUBE_API_KEY for keyword search.'
    );
  }

  const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
  searchUrl.searchParams.set('part', 'snippet');
  searchUrl.searchParams.set('type', 'video');
  searchUrl.searchParams.set('videoEmbeddable', 'true');
  searchUrl.searchParams.set('maxResults', String(Math.min(maxResults, 15)));
  searchUrl.searchParams.set('q', trimmed);
  searchUrl.searchParams.set('key', env.youtubeApiKey);

  const searchResp = await fetch(searchUrl.toString());
  if (!searchResp.ok) {
    const errBody = await searchResp.text();
    if (searchResp.status === 403 && errBody.includes('quotaExceeded')) {
      throw new Error(
        'YouTube API daily quota exceeded. You can still paste a direct YouTube URL!'
      );
    }
    throw new Error(`YouTube search failed (${searchResp.status}).`);
  }

  const searchJson = (await searchResp.json()) as any;
  const ids: string[] = (searchJson.items || [])
    .map((item: any) => item.id?.videoId)
    .filter(Boolean);

  if (ids.length === 0) return [];

  const detailsUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
  detailsUrl.searchParams.set('part', 'snippet,contentDetails,status');
  detailsUrl.searchParams.set('id', ids.join(','));
  detailsUrl.searchParams.set('key', env.youtubeApiKey);

  const detailsResp = await fetch(detailsUrl.toString());
  if (!detailsResp.ok) {
    throw new Error('Failed to fetch YouTube video details.');
  }

  const detailsJson = (await detailsResp.json()) as any;
  const results: YouTubeSearchResult[] = (detailsJson.items || [])
    .filter((item: any) => item.status?.embeddable !== false)
    .map((item: any) => ({
      youtubeId: item.id,
      title: item.snippet?.title || 'Untitled',
      channelTitle: item.snippet?.channelTitle || 'YouTube',
      thumbnailUrl:
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
        `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
      durationSeconds: parseISODuration(item.contentDetails?.duration || ''),
      embeddable: true,
    }));

  searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: results });
  return results;
}

export function toSongEntity(yt: YouTubeSearchResult, songId: string): Song {
  return {
    id: songId,
    youtubeId: yt.youtubeId,
    title: yt.title,
    channelTitle: yt.channelTitle,
    thumbnailUrl: yt.thumbnailUrl,
    durationSeconds: yt.durationSeconds,
  };
}
