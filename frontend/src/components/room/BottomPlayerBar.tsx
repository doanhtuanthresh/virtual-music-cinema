import {
  FastForward,
  ListMusic,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useCinemaStore } from '../../stores/cinemaStore';

interface BottomPlayerBarProps {
  isHost: boolean;
  canControl: boolean;
  currentUserId: string;
  onControl: (
    action: 'play' | 'pause' | 'seek' | 'next' | 'previous',
    positionSec?: number
  ) => void;
  onVoteSkip: () => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function BottomPlayerBar({
  isHost,
  canControl,
  currentUserId,
  onControl,
  onVoteSkip,
}: BottomPlayerBarProps) {
  const playback = useCinemaStore((s) => s.playback);
  const room = useCinemaStore((s) => s.room);
  const skipVotes = useCinemaStore((s) => s.skipVotes);
  const volume = useCinemaStore((s) => s.volume);
  const isMuted = useCinemaStore((s) => s.isMuted);
  const setVolume = useCinemaStore((s) => s.setVolume);
  const setIsMuted = useCinemaStore((s) => s.setIsMuted);
  const unlockAudio = useCinemaStore((s) => s.unlockAudio);
  const sidebarOpen = useCinemaStore((s) => s.sidebarOpen);
  const setSidebarOpen = useCinemaStore((s) => s.setSidebarOpen);
  const setActiveTab = useCinemaStore((s) => s.setActiveTab);

  const [displayPos, setDisplayPos] = useState(0);

  useEffect(() => {
    const update = () => {
      if (!playback) {
        setDisplayPos(0);
        return;
      }
      const elapsed = playback.isPlaying
        ? Math.max(0, (Date.now() - playback.serverTimeMs) / 1000)
        : 0;
      setDisplayPos(playback.currentPositionSec + elapsed);
    };
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [playback]);

  const song = playback?.currentSong;
  const duration = song?.durationSeconds || 0;
  const progressPct = duration > 0 ? Math.min(100, (displayPos / duration) * 100) : 0;
  const hasVotedSkip = skipVotes.voterIds.includes(currentUserId);

  return (
    <div className="z-20 border-t border-white/10 bg-[#0b0811]/90 px-4 py-2.5 backdrop-blur-xl">
      <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-3">
        {/* Current Song Info */}
        <div className="flex min-w-0 items-center gap-3 sm:w-72">
          {song ? (
            <>
              <img
                src={song.thumbnailUrl}
                alt=""
                className="h-11 w-16 shrink-0 rounded-lg border border-white/10 object-cover"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">
                  {song.title}
                </p>
                <p className="truncate text-[11px] text-zinc-400">
                  {song.channelTitle}
                </p>
              </div>
            </>
          ) : (
            <div className="text-xs text-zinc-500">No track playing</div>
          )}
        </div>

        {/* Center Playback Controls & Progress */}
        <div className="flex flex-1 flex-col items-center gap-1.5 max-w-xl">
          <div className="flex items-center gap-3">
            <button
              disabled={!canControl}
              onClick={() => {
                unlockAudio();
                onControl('previous');
              }}
              className="rounded-lg p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
              title={canControl ? 'Previous' : 'Host only'}
            >
              <SkipBack className="h-4 w-4" />
            </button>

            <button
              disabled={!canControl}
              onClick={() => {
                unlockAudio();
                onControl(playback?.isPlaying ? 'pause' : 'play');
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-r from-red-600 to-amber-600 text-white shadow-lg transition hover:brightness-110 disabled:opacity-40"
              title={canControl ? (playback?.isPlaying ? 'Pause' : 'Play') : 'Host only'}
            >
              {playback?.isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              disabled={!canControl}
              onClick={() => {
                unlockAudio();
                onControl('next');
              }}
              className="rounded-lg p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
              title={canControl ? 'Next' : 'Host only'}
            >
              <SkipForward className="h-4 w-4" />
            </button>

            {room?.voteSkipEnabled && !isHost && song && (
              <button
                onClick={onVoteSkip}
                disabled={hasVotedSkip}
                className={`ml-2 flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  hasVotedSkip
                    ? 'border-amber-500/40 bg-amber-500/20 text-amber-200'
                    : 'border-white/15 bg-white/5 text-zinc-300 hover:bg-white/10'
                }`}
              >
                <FastForward className="h-3 w-3" />
                <span>
                  Skip {skipVotes.voterIds.length}/{skipVotes.requiredVotes}
                </span>
              </button>
            )}
          </div>

          {/* Progress Bar */}
          <div className="flex w-full items-center gap-2 text-[11px] text-zinc-400">
            <span className="w-10 text-right font-mono">{formatTime(displayPos)}</span>
            <input
              type="range"
              min={0}
              max={duration || 100}
              value={duration > 0 ? Math.min(displayPos, duration) : 0}
              disabled={!canControl || duration === 0}
              onChange={(e) => {
                const sec = Number(e.target.value);
                setDisplayPos(sec);
                onControl('seek', sec);
              }}
              className="h-1.5 flex-1 cursor-pointer accent-amber-500 disabled:cursor-default"
            />
            <span className="w-10 font-mono">{formatTime(duration)}</span>
          </div>
        </div>

        {/* Right: Local Volume & Queue Toggle */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                unlockAudio();
                setIsMuted(!isMuted);
              }}
              className="rounded-lg p-1.5 text-zinc-300 hover:bg-white/10"
              title="Mute / Unmute (Local)"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-red-400" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                unlockAudio();
                setIsMuted(false);
                setVolume(Number(e.target.value));
              }}
              className="w-20 accent-amber-500"
            />
          </div>

          <button
            onClick={() => {
              if (sidebarOpen) {
                setSidebarOpen(false);
              } else {
                setActiveTab('queue');
              }
            }}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
          >
            <ListMusic className="h-4 w-4 text-amber-400" />
            <span className="hidden sm:inline">Panel</span>
          </button>
        </div>
      </div>
    </div>
  );
}
