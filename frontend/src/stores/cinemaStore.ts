import { create } from 'zustand';
import {
  CameraMode,
  ChatMessage,
  GraphicsMode,
  PlaybackState,
  QueueItem,
  Room,
  RoomFullState,
  RoomMember,
  Seat,
  SidebarTab,
  SkipVoteState,
} from '../types';

interface CinemaStore {
  room: Room | null;
  members: RoomMember[];
  seats: Seat[];
  queue: QueueItem[];
  playback: PlaybackState | null;
  playbackReceivedAt: number;
  messages: ChatMessage[];
  skipVotes: SkipVoteState;

  // Local client UI & 3D preferences (never synced)
  cameraMode: CameraMode;
  graphicsMode: GraphicsMode;
  sidebarOpen: boolean;
  activeTab: SidebarTab;
  volume: number;
  isMuted: boolean;
  audioUnlocked: boolean;
  selectedProfileMember: RoomMember | null;
  playerControlsOpen: boolean;
  connectionStatus: 'connected' | 'reconnecting' | 'disconnected';
  toastMessage: string | null;

  setFullState: (state: RoomFullState) => void;
  setMembers: (members: RoomMember[], hostId?: string) => void;
  setSeats: (seats: Seat[], members?: RoomMember[]) => void;
  setQueue: (queue: QueueItem[]) => void;
  setPlayback: (playback: PlaybackState) => void;
  addMessage: (msg: ChatMessage) => void;
  setSkipVotes: (votes: SkipVoteState) => void;
  setCameraMode: (mode: CameraMode) => void;
  setGraphicsMode: (mode: GraphicsMode) => void;
  setSidebarOpen: (open: boolean) => void;
  setActiveTab: (tab: SidebarTab) => void;
  setVolume: (vol: number) => void;
  setIsMuted: (muted: boolean) => void;
  unlockAudio: () => void;
  setSelectedProfileMember: (member: RoomMember | null) => void;
  setPlayerControlsOpen: (open: boolean) => void;
  setConnectionStatus: (status: 'connected' | 'reconnecting' | 'disconnected') => void;
  showToast: (msg: string) => void;
  resetRoom: () => void;
}

export function getExpectedPlaybackPosition(
  playback: PlaybackState | null,
  receivedAt: number
): number {
  if (!playback) return 0;
  if (!playback.isPlaying || !receivedAt) return playback.currentPositionSec;
  return playback.currentPositionSec + Math.max(0, (Date.now() - receivedAt) / 1000);
}

export const useCinemaStore = create<CinemaStore>((set) => ({
  room: null,
  members: [],
  seats: [],
  queue: [],
  playback: null,
  playbackReceivedAt: 0,
  messages: [],
  skipVotes: { queueItemId: null, voterIds: [], requiredVotes: 1 },

  cameraMode: 'audience',
  graphicsMode:
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'low' : 'high',
  sidebarOpen: typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  activeTab: 'queue',
  volume: 75,
  isMuted: false,
  audioUnlocked: false,
  selectedProfileMember: null,
  playerControlsOpen: false,
  connectionStatus: 'disconnected',
  toastMessage: null,

  setFullState: (state) =>
    set({
      room: state.room,
      members: state.members,
      seats: state.seats,
      queue: state.queue,
      playback: state.playback,
      playbackReceivedAt: Date.now(),
      messages: state.messages,
      skipVotes: state.skipVotes,
    }),

  setMembers: (members, hostId) =>
    set((s) => ({
      members,
      room: s.room && hostId ? { ...s.room, hostId } : s.room,
    })),

  setSeats: (seats, members) =>
    set((s) => ({
      seats,
      members: members ?? s.members,
    })),

  setQueue: (queue) => set({ queue }),
  setPlayback: (playback) => set({ playback, playbackReceivedAt: Date.now() }),
  addMessage: (msg) =>
    set((s) => ({
      messages: [...s.messages.slice(-150), msg],
    })),
  setSkipVotes: (skipVotes) => set({ skipVotes }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setGraphicsMode: (graphicsMode) => set({ graphicsMode }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setActiveTab: (activeTab) => set({ activeTab, sidebarOpen: true }),
  setVolume: (volume) => set({ volume }),
  setIsMuted: (isMuted) => set({ isMuted }),
  unlockAudio: () => set({ audioUnlocked: true }),
  setSelectedProfileMember: (selectedProfileMember) => set({ selectedProfileMember }),
  setPlayerControlsOpen: (playerControlsOpen) => set({ playerControlsOpen }),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  showToast: (msg) => {
    set({ toastMessage: msg });
    setTimeout(() => {
      set((s) => (s.toastMessage === msg ? { toastMessage: null } : s));
    }, 3500);
  },
  resetRoom: () =>
    set({
      room: null,
      members: [],
      seats: [],
      queue: [],
      playback: null,
      playbackReceivedAt: 0,
      messages: [],
      skipVotes: { queueItemId: null, voterIds: [], requiredVotes: 1 },
      selectedProfileMember: null,
    }),
}));
