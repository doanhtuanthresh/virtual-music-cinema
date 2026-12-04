export type RoomRole = 'host' | 'moderator' | 'member';

export type CinemaTheme =
  | 'classic_cinema'
  | 'luxury_cinema'
  | 'outdoor_cinema'
  | 'rooftop_cinema'
  | 'cozy_music_room'
  | 'neon_music_club';

export interface User {
  id: string;
  username: string;
  avatarUrl: string | null;
  isGuest: boolean;
  isOnline: boolean;
  createdAt: string;
  lastActive: string;
}

export interface RoomSettings {
  name: string;
  description: string;
  isPublic: boolean;
  maxMembers: number;
  theme: CinemaTheme;
  allowMemberAdd: boolean;
  allowMemberControl: boolean;
  voteSkipEnabled: boolean;
  queueLocked: boolean;
  preventDuplicates: boolean;
}

export interface Room extends RoomSettings {
  id: string;
  hostId: string;
  hasPassword: boolean;
  passwordHash: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RoomMember {
  roomId: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  isGuest: boolean;
  role: RoomRole;
  canAddSongs: boolean;
  isOnline: boolean;
  seatId: string | null;
  joinedAt: string;
}

export interface Seat {
  seatId: string;
  row: string;
  number: number;
  userId: string | null;
  username: string | null;
  avatarUrl: string | null;
  isHost: boolean;
  occupiedAt: string | null;
}

export interface Song {
  id: string;
  youtubeId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSeconds: number;
}

export interface QueueItem {
  id: string;
  roomId: string;
  songId: string;
  song: Song;
  addedBy: string | null;
  addedByUsername: string;
  position: number;
  status: 'queued' | 'playing' | 'played';
  createdAt: string;
}

export interface PlaybackState {
  roomId: string;
  currentQueueItemId: string | null;
  currentYoutubeId: string | null;
  currentSong: Song | null;
  currentPositionSec: number;
  isPlaying: boolean;
  startedAt: string | null;
  updatedAt: string;
  hostId: string;
  playbackVersion: number;
  serverTimeMs: number;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  userId: string | null;
  username: string;
  avatarUrl: string | null;
  content: string;
  messageType: 'chat' | 'system';
  createdAt: string;
}

export interface SkipVoteState {
  queueItemId: string | null;
  voterIds: string[];
  requiredVotes: number;
}

export interface RoomFullState {
  room: Omit<Room, 'passwordHash'>;
  members: RoomMember[];
  seats: Seat[];
  queue: QueueItem[];
  playback: PlaybackState;
  messages: ChatMessage[];
  skipVotes: SkipVoteState;
}
