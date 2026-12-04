import {
  Camera,
  Check,
  Crown,
  DoorOpen,
  Lock,
  Settings,
  Share2,
  Sparkles,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AuthModal } from '../components/AuthModal';
import { BottomPlayerBar } from '../components/room/BottomPlayerBar';
import { HostSettingsModal } from '../components/room/HostSettingsModal';
import { RoomSidebar } from '../components/room/RoomSidebar';
import { getSocket } from '../services/socket';
import { useAuthStore } from '../stores/authStore';
import { useCinemaStore } from '../stores/cinemaStore';
import { CinemaScene } from '../three/scenes/CinemaScene';
import { CameraMode, RoomFullState } from '../types';

export function CinemaRoomPage() {
  const { roomId = '' } = useParams<{ roomId: string }>();
  const navigate = useNavigate();

  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);

  const room = useCinemaStore((s) => s.room);
  const members = useCinemaStore((s) => s.members);
  const cameraMode = useCinemaStore((s) => s.cameraMode);
  const setCameraMode = useCinemaStore((s) => s.setCameraMode);
  const graphicsMode = useCinemaStore((s) => s.graphicsMode);
  const setGraphicsMode = useCinemaStore((s) => s.setGraphicsMode);
  const connectionStatus = useCinemaStore((s) => s.connectionStatus);
  const setConnectionStatus = useCinemaStore((s) => s.setConnectionStatus);
  const selectedProfileMember = useCinemaStore((s) => s.selectedProfileMember);
  const setSelectedProfileMember = useCinemaStore((s) => s.setSelectedProfileMember);
  const toastMessage = useCinemaStore((s) => s.toastMessage);
  const showToast = useCinemaStore((s) => s.showToast);

  const [authOpen, setAuthOpen] = useState(false);
  const [passwordPromptOpen, setPasswordPromptOpen] = useState(false);
  const [roomPassword, setRoomPassword] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const passwordRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!user || !token) {
      setAuthOpen(true);
    } else {
      setAuthOpen(false);
    }
  }, [user, token]);

  const joinViaSocket = useCallback(
    (pwd?: string) => {
      if (!token || !roomId) return;
      const socket = getSocket(token);

      socket.emit(
        'room:join',
        { roomId: roomId.toUpperCase(), password: pwd },
        (res: { ok: boolean; error?: string; state?: RoomFullState }) => {
          if (!res.ok) {
            if (res.error === 'PASSWORD_REQUIRED') {
              setPasswordPromptOpen(true);
              return;
            }
            setJoinError(res.error || 'Unable to join this room.');
            return;
          }
          if (res.state) {
            useCinemaStore.getState().setFullState(res.state);
            setPasswordPromptOpen(false);
            setJoinError(null);
          }
        }
      );
    },
    [token, roomId]
  );

  useEffect(() => {
    if (!token || !roomId) return;
    const socket = getSocket(token);

    const onConnect = () => {
      setConnectionStatus('connected');
      joinViaSocket(passwordRef.current);
    };

    const onDisconnect = () => {
      setConnectionStatus('reconnecting');
    };

    const onRoomState = (state: RoomFullState) => {
      useCinemaStore.getState().setFullState(state);
    };

    const onMembersUpdated = (payload: { members: any[]; hostId?: string }) => {
      useCinemaStore.getState().setMembers(payload.members, payload.hostId);
    };

    const onSeatUpdated = (payload: { seats: any[]; members?: any[] }) => {
      useCinemaStore.getState().setSeats(payload.seats, payload.members);
    };

    const onQueueUpdated = (queue: any[]) => {
      useCinemaStore.getState().setQueue(queue);
    };

    const onPlaybackState = (playback: any) => {
      useCinemaStore.getState().setPlayback(playback);
    };

    const onChatMessage = (msg: any) => {
      useCinemaStore.getState().addMessage(msg);
    };

    const onSkipVotes = (votes: any) => {
      useCinemaStore.getState().setSkipVotes(votes);
    };

    const onKicked = (payload: { reason: string }) => {
      alert(payload.reason);
      useCinemaStore.getState().resetRoom();
      navigate('/dashboard');
    };

    const onClosed = (payload: { reason: string }) => {
      alert(payload.reason);
      useCinemaStore.getState().resetRoom();
      navigate('/dashboard');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onRoomState);
    socket.on('room:members_updated', onMembersUpdated);
    socket.on('seat:updated', onSeatUpdated);
    socket.on('queue:updated', onQueueUpdated);
    socket.on('playback:state', onPlaybackState);
    socket.on('chat:message', onChatMessage);
    socket.on('skip_votes:updated', onSkipVotes);
    socket.on('room:kicked', onKicked);
    socket.on('room:closed', onClosed);

    if (socket.connected) {
      onConnect();
    }

    return () => {
      socket.emit('room:leave');
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onRoomState);
      socket.off('room:members_updated', onMembersUpdated);
      socket.off('seat:updated', onSeatUpdated);
      socket.off('queue:updated', onQueueUpdated);
      socket.off('playback:state', onPlaybackState);
      socket.off('chat:message', onChatMessage);
      socket.off('skip_votes:updated', onSkipVotes);
      socket.off('room:kicked', onKicked);
      socket.off('room:closed', onClosed);
      useCinemaStore.getState().resetRoom();
    };
  }, [token, roomId, joinViaSocket, navigate, setConnectionStatus]);

  const currentUserId = user?.id || '';
  const isHost = Boolean(room && room.hostId === currentUserId);
  const canControl = Boolean(isHost || room?.allowMemberControl);

  const handleLeaveRoom = () => {
    if (token) {
      getSocket(token).emit('room:leave');
    }
    useCinemaStore.getState().resetRoom();
    navigate('/dashboard');
  };

  const handleSelectSeat = (seatId: string) => {
    if (!token) return;
    getSocket(token).emit(
      'seat:select',
      { seatId },
      (res: { ok: boolean; error?: string }) => {
        if (!res.ok) {
          showToast(res.error || 'Could not select seat.');
        } else {
          showToast(`Seated at ${seatId}`);
        }
      }
    );
  };

  const handleLeaveSeat = () => {
    if (!token) return;
    getSocket(token).emit('seat:leave');
    if (cameraMode === 'seat') setCameraMode('audience');
  };

  const handleControl = (
    action: 'play' | 'pause' | 'seek' | 'next' | 'previous' | 'playItem' | 'ended',
    positionSec?: number,
    queueItemId?: string,
    expectedVersion?: number
  ) => {
    if (!token) return;
    getSocket(token).emit(
      'playback:control',
      { action, positionSec, queueItemId, expectedVersion },
      (res: { ok: boolean; error?: string }) => {
        if (!res.ok && res.error) showToast(res.error);
      }
    );
  };

  const handleAddSong = async (song: any) => {
    if (!token) return;
    getSocket(token).emit(
      'queue:add',
      song,
      (res: { ok: boolean; error?: string }) => {
        if (!res.ok) showToast(res.error || 'Failed to add song.');
        else showToast('Added to shared queue');
      }
    );
  };

  const handleCopyInvite = () => {
    const url = `${window.location.origin}/room/${room?.id || roomId}`;
    navigator.clipboard?.writeText(url);
    setCopiedInvite(true);
    showToast('Invite link copied to clipboard!');
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  if (joinError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#07060a] p-6 text-center">
        <p className="text-lg font-semibold text-red-400">{joinError}</p>
        <button
          onClick={() => navigate('/dashboard')}
          className="mt-4 rounded-xl bg-white/10 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/20"
        >
          Back to Lobby
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#050308] text-zinc-100">
      {/* Top Cinema Bar */}
      <header className="z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0b0811]/90 px-4 py-2.5 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-sm font-bold text-white sm:text-base">
                {room?.name || `Room #${roomId.toUpperCase()}`}
              </h1>
              <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] text-amber-300">
                #{room?.id || roomId.toUpperCase()}
              </span>
              {connectionStatus === 'connected' ? (
                <Wifi className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 animate-pulse text-amber-400" />
              )}
            </div>
            <p className="text-[11px] text-zinc-400">
              {members.filter((m) => m.isOnline).length} online •{' '}
              {isHost ? 'You are Host' : 'Audience Member'}
            </p>
          </div>
        </div>

        {/* Camera & Graphics Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-white/10 bg-black/50 p-0.5 text-[11px]">
            <Camera className="mx-2 h-3.5 w-3.5 text-amber-400" />
            {(
              [
                { id: 'audience', label: 'Audience' },
                { id: 'seat', label: 'My Seat' },
                { id: 'cinematic', label: 'Cinematic' },
                { id: 'free', label: 'Free' },
              ] as { id: CameraMode; label: string }[]
            ).map((cam) => (
              <button
                key={cam.id}
                onClick={() => setCameraMode(cam.id)}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  cameraMode === cam.id
                    ? 'bg-amber-600 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>

          <button
            onClick={() =>
              setGraphicsMode(graphicsMode === 'high' ? 'low' : 'high')
            }
            className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-white/10"
            title="Toggle Low Graphics Mode"
          >
            <Sparkles className="h-3.5 w-3.5 text-purple-400" />
            <span>{graphicsMode === 'high' ? 'HD' : 'Low GFX'}</span>
          </button>

          <button
            onClick={handleCopyInvite}
            className="flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
          >
            {copiedInvite ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Share2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Invite</span>
          </button>

          {isHost && (
            <button
              onClick={() => setSettingsOpen(true)}
              className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 hover:bg-white/10"
              title="Host Room Settings"
            >
              <Settings className="h-4 w-4" />
            </button>
          )}

          <button
            onClick={handleLeaveRoom}
            className="flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-950/50 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-900/60"
          >
            <DoorOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </header>

      {/* Main Cinema Stage + Right Sidebar */}
      <div className="relative flex flex-1 overflow-hidden">
        <div className="relative flex-1">
          <CinemaScene
            currentUserId={currentUserId}
            isHost={isHost}
            onSelectSeat={handleSelectSeat}
            onLeaveRoom={handleLeaveRoom}
            onTrackEnded={(expectedVersion) =>
              handleControl('ended', undefined, undefined, expectedVersion)
            }
          />

          {/* Toast Notification */}
          {toastMessage && (
            <div className="pointer-events-none absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-full border border-amber-500/40 bg-black/85 px-4 py-1.5 text-xs font-medium text-amber-200 shadow-xl backdrop-blur">
              {toastMessage}
            </div>
          )}
        </div>

        <RoomSidebar
          currentUserId={currentUserId}
          isHost={isHost}
          onAddSong={handleAddSong}
          onRemoveSong={(queueItemId) =>
            token && getSocket(token).emit('queue:remove', { queueItemId })
          }
          onPlayItem={(queueItemId) => handleControl('playItem', undefined, queueItemId)}
          onReorderQueue={(orderedIds) =>
            token && getSocket(token).emit('queue:reorder', { orderedIds })
          }
          onSendChat={(content) =>
            token && getSocket(token).emit('chat:send', { content })
          }
          onSelectSeat={handleSelectSeat}
          onLeaveSeat={handleLeaveSeat}
          onTransferHost={(targetUserId) =>
            token && getSocket(token).emit('host:transfer', { targetUserId })
          }
          onKickMember={(targetUserId) =>
            token && getSocket(token).emit('host:kick', { targetUserId })
          }
        />
      </div>

      {/* Bottom Music Controller */}
      <BottomPlayerBar
        isHost={isHost}
        canControl={canControl}
        currentUserId={currentUserId}
        onControl={(action, pos) => handleControl(action, pos)}
        onVoteSkip={() =>
          token &&
          getSocket(token).emit('queue:vote_skip', (res: any) => {
            if (!res?.ok && res?.error) showToast(res.error);
          })
        }
      />

      {/* Avatar Profile Modal */}
      {selectedProfileMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-xs rounded-2xl border border-white/15 bg-[#120e1a] p-5 text-center shadow-2xl">
            <button
              onClick={() => setSelectedProfileMember(null)}
              className="absolute right-3 top-3 rounded-lg p-1 text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-red-700 to-amber-600 text-lg font-bold text-white">
              {selectedProfileMember.username.slice(0, 2).toUpperCase()}
            </div>
            <h3 className="flex items-center justify-center gap-1.5 text-base font-bold text-white">
              <span>{selectedProfileMember.username}</span>
              {selectedProfileMember.role === 'host' && (
                <Crown className="h-4 w-4 text-amber-400" />
              )}
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              {selectedProfileMember.seatId
                ? `Sitting at Seat ${selectedProfileMember.seatId}`
                : 'Standing in Theater'}
            </p>
            {isHost && selectedProfileMember.userId !== currentUserId && (
              <div className="mt-4 flex gap-2">
                <button
                  onClick={() => {
                    token &&
                      getSocket(token).emit('host:transfer', {
                        targetUserId: selectedProfileMember.userId,
                      });
                    setSelectedProfileMember(null);
                  }}
                  className="flex-1 rounded-xl bg-amber-600/20 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-600/30"
                >
                  Make Host
                </button>
                <button
                  onClick={() => {
                    token &&
                      getSocket(token).emit('host:kick', {
                        targetUserId: selectedProfileMember.userId,
                      });
                    setSelectedProfileMember(null);
                  }}
                  className="flex-1 rounded-xl bg-red-600/20 py-2 text-xs font-semibold text-red-300 hover:bg-red-600/30"
                >
                  Kick
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Private Room Password Prompt */}
      {passwordPromptOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="w-full max-w-sm rounded-2xl border border-amber-500/30 bg-[#120e1a] p-6">
            <div className="mb-3 flex items-center gap-2 text-amber-300">
              <Lock className="h-5 w-5" />
              <h2 className="font-display text-lg font-bold text-white">
                Private Cinema
              </h2>
            </div>
            <p className="text-xs text-zinc-400">
              This room requires a password to enter.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                passwordRef.current = roomPassword;
                joinViaSocket(roomPassword);
              }}
              className="mt-4 space-y-3"
            >
              <input
                type="password"
                required
                placeholder="Enter room password"
                value={roomPassword}
                onChange={(e) => setRoomPassword(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-gradient-to-r from-red-700 to-amber-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Enter Room
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {room && (
        <HostSettingsModal
          open={settingsOpen}
          room={room}
          onClose={() => setSettingsOpen(false)}
          onSave={(patch) =>
            token && getSocket(token).emit('host:update_settings', patch)
          }
          onCloseRoom={() =>
            token && getSocket(token).emit('host:close_room')
          }
        />
      )}

      <AuthModal
        open={authOpen}
        onClose={() => {
          if (!useAuthStore.getState().user) {
            navigate('/');
          } else {
            setAuthOpen(false);
          }
        }}
      />
    </div>
  );
}
