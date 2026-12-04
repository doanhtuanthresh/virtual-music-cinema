import { motion } from 'framer-motion';
import {
  Clock,
  Film,
  Lock,
  LogOut,
  Music,
  Plus,
  RefreshCw,
  Settings,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthModal } from '../components/AuthModal';
import { apiRequest } from '../services/api';
import { useAuthStore } from '../stores/authStore';
import { PublicRoomSummary, Song } from '../types';

export function DashboardPage() {
  const navigate = useNavigate();
  const { user, token, logout, updateProfile } = useAuthStore();

  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [recentRooms, setRecentRooms] = useState<
    { roomId: string; roomName: string; lastJoinedAt: string }[]
  >([]);
  const [listeningHistory, setListeningHistory] = useState<
    { song: Song; roomId: string; playedAt: string }[]
  >([]);

  const [joinId, setJoinId] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  // Create room form
  const [roomName, setRoomName] = useState('');
  const [roomDesc, setRoomDesc] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [roomPassword, setRoomPassword] = useState('');
  const [maxMembers, setMaxMembers] = useState(30);
  const [allowMemberAdd, setAllowMemberAdd] = useState(true);
  const [allowMemberControl, setAllowMemberControl] = useState(false);
  const [voteSkipEnabled, setVoteSkipEnabled] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Profile form
  const [editUsername, setEditUsername] = useState(user?.username || '');
  const [editAvatar, setEditAvatar] = useState(user?.avatarUrl || '');

  const fetchDashboard = async () => {
    try {
      const { rooms } = await apiRequest<{ rooms: PublicRoomSummary[] }>(
        '/api/rooms/public'
      );
      setPublicRooms(rooms);
    } catch {
      // ignore
    }

    if (token) {
      try {
        const hist = await apiRequest<{
          rooms: { roomId: string; roomName: string; lastJoinedAt: string }[];
          listening: { song: Song; roomId: string; playedAt: string }[];
        }>('/api/auth/history', { token });
        setRecentRooms(hist.rooms);
        setListeningHistory(hist.listening);
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, [token]);

  useEffect(() => {
    if (user) {
      setEditUsername(user.username);
      setEditAvatar(user.avatarUrl || '');
    }
  }, [user]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setAuthOpen(true);
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const state = await apiRequest<any>('/api/rooms', {
        method: 'POST',
        token,
        body: JSON.stringify({
          name: roomName.trim(),
          description: roomDesc.trim(),
          isPublic,
          password: !isPublic ? roomPassword : undefined,
          maxMembers,
          allowMemberAdd,
          allowMemberControl,
          voteSkipEnabled,
          theme: 'classic_cinema',
        }),
      });
      setCreateOpen(false);
      navigate(`/room/${state.room.id}`);
    } catch (err: any) {
      setError(err.message || 'Could not create room.');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateProfile({
      username: editUsername.trim(),
      avatarUrl: editAvatar.trim() || null,
    });
    setProfileOpen(false);
  };

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#07060a] p-6 text-center">
        <Film className="mb-4 h-12 w-12 text-amber-400" />
        <h1 className="font-display text-2xl font-bold text-white">
          Sign in to access the Cinema Lobby
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Use a quick Guest Pass or your account to create or join rooms.
        </p>
        <button
          onClick={() => setAuthOpen(true)}
          className="mt-6 rounded-xl bg-gradient-to-r from-red-700 to-amber-600 px-6 py-3 text-sm font-semibold text-white"
        >
          Sign In / Guest Pass
        </button>
        <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#07060a] text-zinc-100">
      {/* Header */}
      <header className="border-b border-white/10 bg-[#0d0a12]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-red-700 to-amber-600">
              <Film className="h-5 w-5 text-white" />
            </div>
            <span className="font-display text-lg font-bold text-white">
              VelvetScreen
            </span>
          </button>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setProfileOpen(true)}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium hover:bg-white/10"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span>{user.username}</span>
              <Settings className="h-3.5 w-3.5 text-zinc-400" />
            </button>
            <button
              onClick={() => logout()}
              className="rounded-xl border border-white/10 p-2 text-zinc-400 hover:bg-white/10 hover:text-white"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        {/* Welcome & Quick Actions */}
        <div className="mb-8 flex flex-col justify-between gap-4 rounded-2xl border border-amber-500/20 bg-gradient-to-r from-[#1a0b16] via-[#120d1a] to-[#0d0a12] p-6 md:flex-row md:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-white">
              Welcome back, {user.username}
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Start a private screening or join a public listening cinema.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (joinId.trim()) navigate(`/room/${joinId.trim().toUpperCase()}`);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                placeholder="Room ID..."
                value={joinId}
                onChange={(e) => setJoinId(e.target.value)}
                className="w-36 rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-sm uppercase text-white placeholder-zinc-500 outline-none focus:border-amber-500/60"
              />
              <button
                type="submit"
                className="rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm font-semibold hover:bg-white/20"
              >
                Join
              </button>
            </form>

            <button
              onClick={() => setCreateOpen(true)}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-700 to-amber-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:brightness-110"
            >
              <Plus className="h-4 w-4" />
              <span>Create Cinema Room</span>
            </button>
          </div>
        </div>

        <div className="grid gap-8 lg:grid-cols-3">
          {/* Public Rooms */}
          <div className="lg:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">
                Public Cinema Rooms
              </h2>
              <button
                onClick={fetchDashboard}
                className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-amber-300"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
            </div>

            {publicRooms.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-[#100c16]/60 p-10 text-center">
                <Film className="mx-auto mb-3 h-8 w-8 text-zinc-500" />
                <p className="text-sm text-zinc-400">
                  No public rooms are open right now. Create one to get started!
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {publicRooms.map((r) => (
                  <motion.div
                    key={r.id}
                    whileHover={{ y: -2 }}
                    onClick={() => navigate(`/room/${r.id}`)}
                    className="cursor-pointer rounded-2xl border border-white/10 bg-[#120e1a] p-5 transition hover:border-amber-500/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-white">{r.name}</h3>
                        <p className="mt-0.5 text-xs text-zinc-400">
                          Host: {r.hostUsername} • #{r.id}
                        </p>
                      </div>
                      <span className="flex items-center gap-1 rounded-full bg-red-950/70 px-2.5 py-1 text-xs font-medium text-red-200 border border-red-500/20">
                        <Users className="h-3 w-3" />
                        {r.memberCount}/{r.maxMembers}
                      </span>
                    </div>
                    {r.description && (
                      <p className="mt-2 line-clamp-2 text-xs text-zinc-400">
                        {r.description}
                      </p>
                    )}
                    <div className="mt-4 flex items-center gap-2 rounded-lg bg-black/40 px-3 py-2 text-xs text-zinc-300">
                      <Music className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span className="truncate">
                        {r.currentSong ? r.currentSong.title : 'Waiting for first track...'}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </div>

          {/* Sidebar: Recent Rooms & Listening History */}
          <div className="space-y-6">
            <div className="rounded-2xl border border-white/10 bg-[#120e1a] p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                <Clock className="h-4 w-4 text-amber-400" />
                Recent Rooms
              </h3>
              {recentRooms.length === 0 ? (
                <p className="text-xs text-zinc-500">No recent rooms yet.</p>
              ) : (
                <div className="space-y-2">
                  {recentRooms.slice(0, 5).map((item) => (
                    <button
                      key={item.roomId}
                      onClick={() => navigate(`/room/${item.roomId}`)}
                      className="flex w-full items-center justify-between rounded-xl bg-black/40 px-3 py-2 text-left text-xs hover:bg-white/10"
                    >
                      <span className="font-medium text-zinc-200">{item.roomName}</span>
                      <span className="font-mono text-amber-400">{item.roomId}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#120e1a] p-5">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                <Music className="h-4 w-4 text-red-400" />
                Listening History
              </h3>
              {listeningHistory.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  Tracks you listen to in rooms appear here.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {listeningHistory.slice(0, 6).map((h, i) => (
                    <div key={i} className="flex items-center gap-2.5 text-xs">
                      <img
                        src={h.song.thumbnailUrl}
                        alt=""
                        className="h-8 w-12 rounded object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-zinc-200">
                          {h.song.title}
                        </p>
                        <p className="truncate text-[11px] text-zinc-500">
                          {h.song.channelTitle}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Create Room Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-2xl border border-amber-500/25 bg-[#120e1a] p-6 shadow-2xl">
            <h2 className="font-display text-xl font-bold text-white">
              Create Virtual Cinema
            </h2>
            <form onSubmit={handleCreateRoom} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Room Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={64}
                  placeholder="Late Night Lo-Fi Screening"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500/60"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-300">
                  Description
                </label>
                <input
                  type="text"
                  maxLength={300}
                  placeholder="Chill beats & synthwave with friends"
                  value={roomDesc}
                  onChange={(e) => setRoomDesc(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none focus:border-amber-500/60"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    Visibility
                  </label>
                  <select
                    value={isPublic ? 'public' : 'private'}
                    onChange={(e) => setIsPublic(e.target.value === 'public')}
                    className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2.5 text-sm text-white outline-none"
                  >
                    <option value="public">Public Room</option>
                    <option value="private">Private (Password)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-300">
                    Max Members
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={40}
                    value={maxMembers}
                    onChange={(e) => setMaxMembers(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2.5 text-sm text-white outline-none"
                  />
                </div>
              </div>

              {!isPublic && (
                <div>
                  <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-amber-300">
                    <Lock className="h-3.5 w-3.5" />
                    Room Password
                  </label>
                  <input
                    type="password"
                    required
                    placeholder="Enter room password"
                    value={roomPassword}
                    onChange={(e) => setRoomPassword(e.target.value)}
                    className="w-full rounded-xl border border-amber-500/30 bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>
              )}

              <div className="space-y-2 rounded-xl bg-black/40 p-3 text-xs">
                <label className="flex items-center justify-between">
                  <span className="text-zinc-300">Allow members to add songs</span>
                  <input
                    type="checkbox"
                    checked={allowMemberAdd}
                    onChange={(e) => setAllowMemberAdd(e.target.checked)}
                    className="accent-amber-500"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span className="text-zinc-300">Allow members to control player</span>
                  <input
                    type="checkbox"
                    checked={allowMemberControl}
                    onChange={(e) => setAllowMemberControl(e.target.checked)}
                    className="accent-amber-500"
                  />
                </label>
                <label className="flex items-center justify-between">
                  <span className="text-zinc-300">Enable Vote Skip</span>
                  <input
                    type="checkbox"
                    checked={voteSkipEnabled}
                    onChange={(e) => setVoteSkipEnabled(e.target.checked)}
                    className="accent-amber-500"
                  />
                </label>
              </div>

              {error && <p className="text-xs text-red-400">{error}</p>}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-gradient-to-r from-red-700 to-amber-600 px-5 py-2 text-xs font-semibold text-white"
                >
                  {creating ? 'Opening Theater...' : 'Open Cinema Room'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Profile Modal */}
      {profileOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#120e1a] p-6">
            <h2 className="font-display text-lg font-bold text-white">
              Edit Profile
            </h2>
            <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs text-zinc-300">Username</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={32}
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2 text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-300">
                  Avatar URL (optional)
                </label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={editAvatar}
                  onChange={(e) => setEditAvatar(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2 text-sm text-white outline-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProfileOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
