import { AnimatePresence, motion } from 'framer-motion';
import {
  Armchair,
  ArrowDown,
  ArrowUp,
  Crown,
  ListMusic,
  MessageSquare,
  Play,
  Plus,
  Search,
  Send,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { useCinemaStore } from '../../stores/cinemaStore';
import { YouTubeSearchResult } from '../../types';

interface RoomSidebarProps {
  currentUserId: string;
  isHost: boolean;
  onAddSong: (song: {
    youtubeUrlOrId: string;
    title?: string;
    channelTitle?: string;
    thumbnailUrl?: string;
    durationSeconds?: number;
  }) => Promise<void>;
  onRemoveSong: (itemId: string) => void;
  onPlayItem: (itemId: string) => void;
  onReorderQueue: (orderedIds: string[]) => void;
  onSendChat: (text: string) => void;
  onSelectSeat: (seatId: string) => void;
  onLeaveSeat: () => void;
  onTransferHost: (userId: string) => void;
  onKickMember: (userId: string) => void;
}

export function RoomSidebar({
  currentUserId,
  isHost,
  onAddSong,
  onRemoveSong,
  onPlayItem,
  onReorderQueue,
  onSendChat,
  onSelectSeat,
  onLeaveSeat,
  onTransferHost,
  onKickMember,
}: RoomSidebarProps) {
  const token = useAuthStore((s) => s.token);
  const sidebarOpen = useCinemaStore((s) => s.sidebarOpen);
  const setSidebarOpen = useCinemaStore((s) => s.setSidebarOpen);
  const activeTab = useCinemaStore((s) => s.activeTab);
  const setActiveTab = useCinemaStore((s) => s.setActiveTab);
  const queue = useCinemaStore((s) => s.queue);
  const messages = useCinemaStore((s) => s.messages);
  const members = useCinemaStore((s) => s.members);
  const seats = useCinemaStore((s) => s.seats);
  const room = useCinemaStore((s) => s.room);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<YouTubeSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activeTab]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q || !token) return;

    setSearching(true);
    setSearchError(null);
    try {
      const { results } = await apiRequest<{ results: YouTubeSearchResult[] }>(
        `/api/songs/search?q=${encodeURIComponent(q)}`,
        { token }
      );
      setSearchResults(results);
    } catch (err: any) {
      setSearchError(err.message || 'Search failed.');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const queuedOnly = queue.filter((q) => q.status === 'queued');

  const moveQueuedItem = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= queuedOnly.length) return;
    const copy = [...queuedOnly];
    const [removed] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, removed);
    onReorderQueue(copy.map((i) => i.id));
  };

  const seatRows = ['A', 'B', 'C', 'D'];

  return (
    <AnimatePresence>
      {sidebarOpen && (
        <motion.aside
          initial={{ x: 380, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 380, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 32 }}
          className="fixed inset-y-0 right-0 z-30 flex w-full max-w-sm flex-col border-l border-white/10 bg-[#0d0914]/95 backdrop-blur-xl sm:static sm:w-96"
        >
          {/* Tabs Header */}
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
            <div className="grid flex-1 grid-cols-4 gap-1">
              {[
                { id: 'queue' as const, icon: ListMusic, label: 'Queue' },
                { id: 'chat' as const, icon: MessageSquare, label: 'Chat' },
                { id: 'seats' as const, icon: Armchair, label: 'Seats' },
                { id: 'members' as const, icon: Users, label: 'People' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id)}
                  className={`flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium transition ${
                    activeTab === t.id
                      ? 'bg-gradient-to-r from-red-800/80 to-amber-700/80 text-white shadow'
                      : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                  }`}
                >
                  <t.icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="ml-2 rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white sm:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-y-auto p-4">
            {/* QUEUE TAB */}
            {activeTab === 'queue' && (
              <div className="space-y-4">
                <form onSubmit={handleSearch} className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                    <input
                      type="text"
                      placeholder="Search YouTube or paste URL..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-black/50 py-2 pl-9 pr-3 text-xs text-white placeholder-zinc-500 outline-none focus:border-amber-500/60"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searching}
                    className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
                  >
                    {searching ? '...' : 'Find'}
                  </button>
                </form>

                {searchError && (
                  <div className="rounded-xl border border-red-500/30 bg-red-950/40 p-2.5 text-xs text-red-200">
                    {searchError}
                  </div>
                )}

                {searchResults.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-amber-500/20 bg-black/40 p-2.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-amber-300">
                      <span>Search Results</span>
                      <button
                        onClick={() => setSearchResults([])}
                        className="text-zinc-400 hover:text-white"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="max-h-56 space-y-2 overflow-y-auto">
                      {searchResults.map((res) => (
                        <div
                          key={res.youtubeId}
                          className="flex items-center gap-2.5 rounded-lg bg-white/5 p-1.5"
                        >
                          <img
                            src={res.thumbnailUrl}
                            alt=""
                            className="h-10 w-14 rounded object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-white">
                              {res.title}
                            </p>
                            <p className="truncate text-[10px] text-zinc-400">
                              {res.channelTitle}
                            </p>
                          </div>
                          <button
                            onClick={async () => {
                              await onAddSong({
                                youtubeUrlOrId: res.youtubeId,
                                title: res.title,
                                channelTitle: res.channelTitle,
                                thumbnailUrl: res.thumbnailUrl,
                                durationSeconds: res.durationSeconds,
                              });
                            }}
                            className="rounded-lg bg-red-700/80 p-1.5 text-white hover:bg-red-600"
                            title="Add to Queue"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                      Up Next ({queuedOnly.length})
                    </h3>
                    {room?.queueLocked && (
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
                        Queue Locked
                      </span>
                    )}
                  </div>

                  {queue.length === 0 ? (
                    <p className="py-8 text-center text-xs text-zinc-500">
                      Queue is empty. Add a YouTube track above!
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {queue.map((item) => {
                        const isPlaying = item.status === 'playing';
                        const qIdx = queuedOnly.findIndex((q) => q.id === item.id);
                        return (
                          <div
                            key={item.id}
                            className={`flex items-center gap-2.5 rounded-xl border p-2 ${
                              isPlaying
                                ? 'border-amber-500/50 bg-amber-950/25'
                                : 'border-white/5 bg-white/5'
                            }`}
                          >
                            <img
                              src={item.song.thumbnailUrl}
                              alt=""
                              className="h-10 w-14 shrink-0 rounded object-cover"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-medium text-white">
                                {item.song.title}
                              </p>
                              <p className="truncate text-[10px] text-zinc-400">
                                {isPlaying ? 'Now Playing • ' : ''}Added by{' '}
                                {item.addedByUsername}
                              </p>
                            </div>
                            <div className="flex items-center gap-1">
                              {isHost && !isPlaying && (
                                <>
                                  <button
                                    onClick={() => onPlayItem(item.id)}
                                    className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-amber-300"
                                    title="Play Now"
                                  >
                                    <Play className="h-3 w-3" />
                                  </button>
                                  <button
                                    onClick={() => moveQueuedItem(qIdx, -1)}
                                    disabled={qIdx <= 0}
                                    className="rounded p-1 text-zinc-400 hover:bg-white/10 disabled:opacity-25"
                                  >
                                    <ArrowUp className="h-3 w-3" />
                                  </button>
                                  <button
                                    onClick={() => moveQueuedItem(qIdx, 1)}
                                    disabled={qIdx >= queuedOnly.length - 1}
                                    className="rounded p-1 text-zinc-400 hover:bg-white/10 disabled:opacity-25"
                                  >
                                    <ArrowDown className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                              {(isHost || item.addedBy === currentUserId) && (
                                <button
                                  onClick={() => onRemoveSong(item.id)}
                                  className="rounded p-1 text-zinc-400 hover:bg-red-950/60 hover:text-red-300"
                                  title="Remove"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* CHAT TAB */}
            {activeTab === 'chat' && (
              <div className="flex h-full flex-col">
                <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                  {messages.map((m) =>
                    m.messageType === 'system' ? (
                      <div
                        key={m.id}
                        className="rounded-lg bg-white/5 px-3 py-1.5 text-center text-[11px] text-amber-200/80"
                      >
                        {m.content}
                      </div>
                    ) : (
                      <div key={m.id} className="space-y-0.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-amber-300">
                            {m.username}
                          </span>
                          <span className="text-[10px] text-zinc-500">
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="rounded-xl rounded-tl-none bg-white/5 px-3 py-2 text-xs text-zinc-200">
                          {m.content}
                        </p>
                      </div>
                    )
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatInput.trim()) return;
                    onSendChat(chatInput);
                    setChatInput('');
                  }}
                  className="mt-3 flex gap-2 border-t border-white/10 pt-3"
                >
                  <input
                    type="text"
                    placeholder="Say something to the theater..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    maxLength={500}
                    className="flex-1 rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-amber-500/60"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-gradient-to-r from-red-700 to-amber-600 p-2 text-white hover:brightness-110"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </div>
            )}

            {/* SEATS TAB (2D Seat Selection Panel) */}
            {activeTab === 'seats' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-white/10 bg-black/40 p-3 text-center">
                  <div className="mx-auto mb-3 h-2 w-4/5 rounded-full bg-gradient-to-r from-purple-600 via-amber-400 to-purple-600 opacity-80" />
                  <p className="mb-3 text-[10px] uppercase tracking-[0.2em] text-zinc-500">
                    Cinema Screen
                  </p>

                  <div className="space-y-2">
                    {seatRows.map((row) => {
                      const rowSeats = seats.filter((s) => s.row === row);
                      return (
                        <div key={row} className="flex items-center justify-center gap-1">
                          <span className="w-4 text-[10px] font-bold text-zinc-500">
                            {row}
                          </span>
                          {rowSeats.map((seat, idx) => {
                            const isMine = seat.userId === currentUserId;
                            const isOccupied = Boolean(seat.userId);
                            return (
                              <div
                                key={seat.seatId}
                                className={idx === 5 ? 'ml-3' : ''}
                              >
                                <button
                                  onClick={() => onSelectSeat(seat.seatId)}
                                  title={
                                    isMine
                                      ? `${seat.seatId} (Your Seat)`
                                      : isOccupied
                                      ? `${seat.seatId} — ${seat.username}`
                                      : `Select Seat ${seat.seatId}`
                                  }
                                  className={`h-6 w-6 rounded text-[9px] font-bold transition ${
                                    isMine
                                      ? 'bg-red-600 text-white ring-2 ring-amber-400'
                                      : seat.isHost
                                      ? 'bg-amber-600 text-white'
                                      : isOccupied
                                      ? 'cursor-not-allowed bg-zinc-700 text-zinc-400'
                                      : 'bg-red-950/80 text-red-200 hover:bg-amber-600/80 hover:text-white'
                                  }`}
                                >
                                  {seat.number}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-4 flex flex-wrap justify-center gap-3 text-[10px] text-zinc-400">
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded bg-red-950/80" /> Available
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded bg-red-600" /> Yours
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded bg-amber-600" /> Host
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded bg-zinc-700" /> Taken
                    </span>
                  </div>
                </div>

                {members.find((m) => m.userId === currentUserId)?.seatId && (
                  <button
                    onClick={onLeaveSeat}
                    className="w-full rounded-xl border border-white/10 bg-white/5 py-2 text-xs font-medium text-zinc-300 hover:bg-white/10"
                  >
                    Stand Up (Leave Seat)
                  </button>
                )}
              </div>
            )}

            {/* MEMBERS TAB */}
            {activeTab === 'members' && (
              <div className="space-y-2.5">
                {members.map((m) => (
                  <div
                    key={m.userId}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            m.isOnline ? 'bg-emerald-400' : 'bg-zinc-500'
                          }`}
                        />
                        <span className="truncate text-xs font-semibold text-white">
                          {m.username}
                        </span>
                        {m.role === 'host' && (
                          <Crown className="h-3.5 w-3.5 text-amber-400" />
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] text-zinc-400">
                        {m.seatId ? `Seat ${m.seatId}` : 'Standing'} •{' '}
                        {m.isOnline ? 'Online' : 'Reconnecting...'}
                      </p>
                    </div>

                    {isHost && m.userId !== currentUserId && (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => onTransferHost(m.userId)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-amber-500/20 hover:text-amber-300"
                          title="Transfer Host"
                        >
                          <Crown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => onKickMember(m.userId)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-500/20 hover:text-red-300"
                          title="Kick Member"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
