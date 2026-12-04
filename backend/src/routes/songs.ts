import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  extractYouTubeVideoId,
  getYouTubeVideoDetails,
  searchYouTubeVideos,
} from '../services/youtube.js';

const router = Router();

router.get('/search', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    res.status(400).json({ error: 'Search query is required.' });
    return;
  }

  try {
    const results = await searchYouTubeVideos(q, 10);
    res.json({ results });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'YouTube search failed.' });
  }
});

router.get('/validate', requireAuth, async (req, res) => {
  const url = String(req.query.url || '').trim();
  const videoId = extractYouTubeVideoId(url);
  if (!videoId) {
    res.status(400).json({ error: 'Invalid YouTube URL or video ID.' });
    return;
  }

  try {
    const video = await getYouTubeVideoDetails(videoId);
    res.json({ video });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Video is unavailable.' });
  }
});

export default router;
