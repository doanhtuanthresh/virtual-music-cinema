import { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { PlaybackState } from '../../types';

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: (() => void) | undefined;
  }
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeAPI(): Promise<void> {
  if (window.YT && window.YT.Player) {
    return Promise.resolve();
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  });

  return ytApiPromise;
}

interface YouTubeSyncPlayerProps {
  playback: PlaybackState | null;
  volume: number;
  isMuted: boolean;
  audioUnlocked: boolean;
  isHost: boolean;
  onUnlockAudio: () => void;
  onTrackEnded: (expectedVersion: number) => void;
}

export function YouTubeSyncPlayer({
  playback,
  volume,
  isMuted,
  audioUnlocked,
  isHost,
  onUnlockAudio,
  onTrackEnded,
}: YouTubeSyncPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const lastVideoIdRef = useRef<string | null>(null);
  const playbackRef = useRef<PlaybackState | null>(playback);
  playbackRef.current = playback;

  // Initialize YT.Player once
  useEffect(() => {
    let mounted = true;
    loadYouTubeIframeAPI().then(() => {
      if (!mounted || !containerRef.current) return;

      const el = document.createElement('div');
      containerRef.current.innerHTML = '';
      containerRef.current.appendChild(el);

      playerRef.current = new window.YT.Player(el, {
        width: '100%',
        height: '100%',
        videoId: playbackRef.current?.currentYoutubeId || undefined,
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            if (!mounted) return;
            setReady(true);
          },
          onStateChange: (event: any) => {
            if (event.data === window.YT.PlayerState.ENDED) {
              const pb = playbackRef.current;
              if (pb && isHost) {
                onTrackEnded(pb.playbackVersion);
              }
            }
          },
          onError: (event: any) => {
            const code = event.data;
            if (code === 100) {
              setYtError('This video was deleted or marked private.');
            } else if (code === 101 || code === 150) {
              setYtError('The video owner disabled playback on external sites.');
            } else {
              setYtError('Unable to play this YouTube video.');
            }
          },
        },
      });
    });

    return () => {
      mounted = false;
      try {
        playerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      playerRef.current = null;
    };
  }, []);

  // Sync volume & mute locally
  useEffect(() => {
    const p = playerRef.current;
    if (!ready || !p) return;
    try {
      p.setVolume(volume);
      if (isMuted || !audioUnlocked) {
        p.mute();
      } else {
        p.unMute();
      }
    } catch {
      // ignore
    }
  }, [ready, volume, isMuted, audioUnlocked]);

  // Sync video & playback state
  useEffect(() => {
    const p = playerRef.current;
    if (!ready || !p || !playback) return;

    const videoId = playback.currentYoutubeId;
    if (!videoId) {
      lastVideoIdRef.current = null;
      try {
        p.stopVideo?.();
      } catch {
        // ignore
      }
      setYtError(null);
      return;
    }

    const elapsedSinceServer = playback.isPlaying
      ? Math.max(0, (Date.now() - playback.serverTimeMs) / 1000)
      : 0;
    const targetSec = playback.currentPositionSec + elapsedSinceServer;

    if (lastVideoIdRef.current !== videoId) {
      lastVideoIdRef.current = videoId;
      setYtError(null);
      if (playback.isPlaying) {
        p.loadVideoById({ videoId, startSeconds: targetSec });
      } else {
        p.cueVideoById({ videoId, startSeconds: targetSec });
      }
      return;
    }

    try {
      const currentSec = p.getCurrentTime?.() || 0;
      if (Math.abs(currentSec - targetSec) > 1.8) {
        p.seekTo(targetSec, true);
      }

      const ytState = p.getPlayerState?.();
      if (playback.isPlaying && ytState !== window.YT.PlayerState.PLAYING && ytState !== window.YT.PlayerState.BUFFERING) {
        p.playVideo();
      } else if (!playback.isPlaying && ytState === window.YT.PlayerState.PLAYING) {
        p.pauseVideo();
      }
    } catch {
      // ignore transient YT player errors
    }
  }, [ready, playback]);

  // Periodic drift correction every 3s while playing
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => {
      const p = playerRef.current;
      const pb = playbackRef.current;
      if (!p || !pb || !pb.isPlaying || !pb.currentYoutubeId) return;
      try {
        const expected =
          pb.currentPositionSec + Math.max(0, (Date.now() - pb.serverTimeMs) / 1000);
        const actual = p.getCurrentTime?.() || 0;
        if (Math.abs(actual - expected) > 2.2) {
          p.seekTo(expected, true);
        }
      } catch {
        // ignore
      }
    }, 3000);

    return () => clearInterval(timer);
  }, [ready]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#06040a] select-none">
      {/* Actual YouTube IFrame Container */}
      <div
        ref={containerRef}
        className={`h-full w-full ${playback?.currentYoutubeId ? 'opacity-100' : 'opacity-0'}`}
      />

      {/* Idle Cinema Screen when no song is playing */}
      {!playback?.currentYoutubeId && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-b from-[#150816] via-[#09060e] to-[#06040a] text-center p-8">
          <div className="mb-3 rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-1 text-xs uppercase tracking-[0.25em] text-amber-300">
            VelvetScreen Cinema
          </div>
          <h2 className="font-display text-3xl font-bold text-white drop-shadow">
            The Screen Awaits
          </h2>
          <p className="mt-2 max-w-md text-sm text-zinc-400">
            Search YouTube or paste a link in the Queue panel to start the listening party.
          </p>
        </div>
      )}

      {/* YouTube Error Overlay */}
      {ytError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/90 p-6 text-center">
          <p className="text-base font-semibold text-red-400">{ytError}</p>
          <p className="mt-1 text-xs text-zinc-400">
            The Host can skip to the next track in the queue.
          </p>
        </div>
      )}

      {/* Browser Autoplay / Audio Unlock Gate */}
      {playback?.currentYoutubeId && !audioUnlocked && (
        <button
          onClick={onUnlockAudio}
          className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 backdrop-blur-sm transition hover:bg-black/60"
        >
          <div className="flex items-center gap-3 rounded-full border border-amber-400/50 bg-gradient-to-r from-red-900/90 to-amber-700/90 px-6 py-3 text-sm font-semibold text-white shadow-2xl">
            <Volume2 className="h-5 w-5 text-amber-200" />
            <span>Click to Enable Cinema Audio & Sync</span>
          </div>
        </button>
      )}
    </div>
  );
}
