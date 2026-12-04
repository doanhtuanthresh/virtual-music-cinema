import bcrypt from 'bcryptjs';
import fs from 'fs';
import { customAlphabet } from 'nanoid';
import path from 'path';
import { isSupabaseConfigured } from '../config/env.js';
import { hydrateFromSupabase, supabaseSync } from './supabaseSync.js';
import {
  ChatMessage,
  CinemaTheme,
  PlaybackState,
  QueueItem,
  Room,
  RoomFullState,
  RoomMember,
  RoomSettings,
  Seat,
  SkipVoteState,
  Song,
  User,
} from '../types/index.js';

const generateRoomId = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 8);

const SEAT_ROWS = ['A', 'B', 'C', 'D'];
const SEATS_PER_ROW = 10;

interface PersistedRoomBundle {
  room: Room;
  members: RoomMember[];
  seats: Seat[];
  queue: QueueItem[];
  playback: PlaybackState;
  messages: ChatMessage[];
  skipVotes: SkipVoteState;
}

interface PersistedDatabase {
  users: Record<string, User>;
  rooms: Record<string, PersistedRoomBundle>;
  roomHistory: Record<string, { roomId: string; roomName: string; lastJoinedAt: string }[]>;
  listeningHistory: Record<string, { song: Song; roomId: string; playedAt: string }[]>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'cinema-state.json');

function createInitialSeats(): Seat[] {
  const seats: Seat[] = [];
  for (const row of SEAT_ROWS) {
    for (let num = 1; num <= SEATS_PER_ROW; num++) {
      seats.push({
        seatId: `${row}${num}`,
        row,
        number: num,
        userId: null,
        username: null,
        avatarUrl: null,
        isHost: false,
        occupiedAt: null,
      });
    }
  }
  return seats;
}

class RoomService {
  private db: PersistedDatabase = {
    users: {},
    rooms: {},
    roomHistory: {},
    listeningHistory: {},
  };

  private saveTimer: NodeJS.Timeout | null = null;
  private initialized = false;

  constructor() {
    if (!isSupabaseConfigured) {
      this.loadFromDisk();
      this.initialized = true;
    }
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    if (isSupabaseConfigured) {
      const hydrated = await hydrateFromSupabase(
        createInitialSeats,
        (pb) => this.computeEffectivePosition(pb)
      );
      if (hydrated) {
        this.db = hydrated;
      }
    } else {
      this.loadFromDisk();
    }
    this.initialized = true;
  }

  private loadFromDisk(): void {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as PersistedDatabase;
        this.db = {
          users: parsed.users || {},
          rooms: parsed.rooms || {},
          roomHistory: parsed.roomHistory || {},
          listeningHistory: parsed.listeningHistory || {},
        };
        // Reset online flags after server restart
        for (const u of Object.values(this.db.users)) {
          u.isOnline = false;
        }
        for (const bundle of Object.values(this.db.rooms)) {
          for (const m of bundle.members) {
            m.isOnline = false;
          }
          // Pause playback at last known position on cold restart
          if (bundle.playback.isPlaying) {
            bundle.playback.currentPositionSec = this.computeEffectivePosition(bundle.playback);
            bundle.playback.isPlaying = false;
            bundle.playback.updatedAt = new Date().toISOString();
          }
        }
      }
    } catch (err) {
      console.error('[RoomService] Failed to load state from disk:', err);
    }
  }

  private schedulePersist(): void {
    if (isSupabaseConfigured) return;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persistNow();
    }, 250);
  }

  public persistNow(): void {
    if (isSupabaseConfigured) return;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(this.db, null, 2), 'utf-8');
    } catch (err) {
      console.error('[RoomService] Failed to persist state:', err);
    }
  }

  public upsertUser(user: User): User {
    const existing = this.db.users[user.id];
    const merged: User = {
      ...user,
      createdAt: existing?.createdAt || user.createdAt || new Date().toISOString(),
      lastActive: new Date().toISOString(),
    };
    this.db.users[user.id] = merged;
    this.schedulePersist();
    supabaseSync.upsertUser(merged);

    return merged;
  }

  public getUser(userId: string): User | null {
    return this.db.users[userId] || null;
  }

  public updateUserProfile(
    userId: string,
    patch: { username?: string; avatarUrl?: string | null }
  ): User | null {
    const user = this.db.users[userId];
    if (!user) return null;
    if (patch.username !== undefined) user.username = patch.username.trim();
    if (patch.avatarUrl !== undefined) user.avatarUrl = patch.avatarUrl;
    user.lastActive = new Date().toISOString();

    // Propagate username/avatar to active rooms
    for (const bundle of Object.values(this.db.rooms)) {
      const member = bundle.members.find((m) => m.userId === userId);
      if (member) {
        member.username = user.username;
        member.avatarUrl = user.avatarUrl;
      }
      const seat = bundle.seats.find((s) => s.userId === userId);
      if (seat) {
        seat.username = user.username;
        seat.avatarUrl = user.avatarUrl;
      }
    }

    this.schedulePersist();
    supabaseSync.upsertUser(user);
    return user;
  }

  public setUserOnline(userId: string, online: boolean): void {
    const user = this.db.users[userId];
    if (user) {
      user.isOnline = online;
      user.lastActive = new Date().toISOString();
    }
    this.schedulePersist();
  }

  public getUserHistory(userId: string) {
    return {
      rooms: (this.db.roomHistory[userId] || []).slice(0, 15),
      listening: (this.db.listeningHistory[userId] || []).slice(0, 30),
    };
  }

  public listPublicRooms(): Array<{
    id: string;
    name: string;
    description: string;
    theme: CinemaTheme;
    memberCount: number;
    maxMembers: number;
    currentSong: Song | null;
    hostUsername: string;
    createdAt: string;
  }> {
    return Object.values(this.db.rooms)
      .filter((b) => b.room.isActive && b.room.isPublic)
      .sort((a, b) => b.room.createdAt.localeCompare(a.room.createdAt))
      .map((b) => {
        const host = b.members.find((m) => m.userId === b.room.hostId);
        return {
          id: b.room.id,
          name: b.room.name,
          description: b.room.description,
          theme: b.room.theme,
          memberCount: b.members.filter((m) => m.isOnline).length || b.members.length,
          maxMembers: b.room.maxMembers,
          currentSong: b.playback.currentSong,
          hostUsername: host?.username || 'Host',
          createdAt: b.room.createdAt,
        };
      });
  }

  public async createRoom(
    host: User,
    input: Partial<RoomSettings> & { name: string; password?: string }
  ): Promise<RoomFullState> {
    let roomId = generateRoomId();
    while (this.db.rooms[roomId]) {
      roomId = generateRoomId();
    }

    const now = new Date().toISOString();
    const passwordHash =
      !input.isPublic && input.password
        ? await bcrypt.hash(input.password, 10)
        : null;

    const room: Room = {
      id: roomId,
      name: input.name.trim(),
      description: (input.description || '').trim(),
      hostId: host.id,
      isPublic: input.isPublic ?? true,
      hasPassword: Boolean(passwordHash),
      passwordHash,
      maxMembers: Math.min(100, Math.max(2, input.maxMembers ?? 30)),
      theme: input.theme ?? 'classic_cinema',
      allowMemberAdd: input.allowMemberAdd ?? true,
      allowMemberControl: input.allowMemberControl ?? false,
      voteSkipEnabled: input.voteSkipEnabled ?? true,
      queueLocked: false,
      preventDuplicates: input.preventDuplicates ?? true,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    const hostMember: RoomMember = {
      roomId,
      userId: host.id,
      username: host.username,
      avatarUrl: host.avatarUrl,
      isGuest: host.isGuest,
      role: 'host',
      canAddSongs: true,
      isOnline: true,
      seatId: null,
      joinedAt: now,
    };

    const playback: PlaybackState = {
      roomId,
      currentQueueItemId: null,
      currentYoutubeId: null,
      currentSong: null,
      currentPositionSec: 0,
      isPlaying: false,
      startedAt: null,
      updatedAt: now,
      hostId: host.id,
      playbackVersion: 1,
      serverTimeMs: Date.now(),
    };

    const welcomeMsg: ChatMessage = {
      id: crypto.randomUUID(),
      roomId,
      userId: null,
      username: 'Cinema System',
      avatarUrl: null,
      content: `${host.username} opened the cinema room.`,
      messageType: 'system',
      createdAt: now,
    };

    this.db.rooms[roomId] = {
      room,
      members: [hostMember],
      seats: createInitialSeats(),
      queue: [],
      playback,
      messages: [welcomeMsg],
      skipVotes: { queueItemId: null, voterIds: [], requiredVotes: 1 },
    };

    this.recordRoomHistory(host.id, room.id, room.name);
    this.persistNow();

    await supabaseSync.createRoomBundle(this.db.rooms[roomId]);

    return this.toFullState(this.db.rooms[roomId]);
  }

  public async joinRoom(
    roomId: string,
    user: User,
    password?: string
  ): Promise<{ state: RoomFullState; isNewMember: boolean }> {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle || !bundle.room.isActive) {
      throw new Error('Room not found or has been closed.');
    }

    const existingMember = bundle.members.find((m) => m.userId === user.id);

    if (!existingMember) {
      if (bundle.room.hasPassword && bundle.room.passwordHash) {
        if (!password) {
          throw new Error('PASSWORD_REQUIRED');
        }
        const ok = await bcrypt.compare(password, bundle.room.passwordHash);
        if (!ok) {
          throw new Error('Incorrect room password.');
        }
      }

      if (bundle.members.length >= bundle.room.maxMembers) {
        throw new Error('This cinema room is full.');
      }

      const member: RoomMember = {
        roomId: bundle.room.id,
        userId: user.id,
        username: user.username,
        avatarUrl: user.avatarUrl,
        isGuest: user.isGuest,
        role: bundle.room.hostId === user.id ? 'host' : 'member',
        canAddSongs: true,
        isOnline: true,
        seatId: null,
        joinedAt: new Date().toISOString(),
      };
      bundle.members.push(member);
      supabaseSync.upsertMember(member);
    } else {
      existingMember.isOnline = true;
      existingMember.username = user.username;
      existingMember.avatarUrl = user.avatarUrl;
      supabaseSync.upsertMember(existingMember);
    }

    this.recordRoomHistory(user.id, bundle.room.id, bundle.room.name);
    this.schedulePersist();

    return {
      state: this.toFullState(bundle),
      isNewMember: !existingMember,
    };
  }

  public getRoomState(roomId: string): RoomFullState | null {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle || !bundle.room.isActive) return null;
    return this.toFullState(bundle);
  }

  public leaveRoom(
    roomId: string,
    userId: string
  ): {
    closed: boolean;
    newHostId: string | null;
    newHostUsername: string | null;
    leftUsername: string | null;
    state: RoomFullState | null;
  } {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) {
      return {
        closed: true,
        newHostId: null,
        newHostUsername: null,
        leftUsername: null,
        state: null,
      };
    }

    const member = bundle.members.find((m) => m.userId === userId);
    const leftUsername = member?.username || null;

    // Release seat held by user
    for (const seat of bundle.seats) {
      if (seat.userId === userId) {
        seat.userId = null;
        seat.username = null;
        seat.avatarUrl = null;
        seat.isHost = false;
        seat.occupiedAt = null;
      }
    }

    // Remove from members
    bundle.members = bundle.members.filter((m) => m.userId !== userId);
    supabaseSync.releaseSeat(bundle.room.id, userId);
    supabaseSync.deleteMember(bundle.room.id, userId);

    // Remove skip vote if any
    bundle.skipVotes.voterIds = bundle.skipVotes.voterIds.filter((id) => id !== userId);

    let newHostId: string | null = null;
    let newHostUsername: string | null = null;

    if (bundle.members.length === 0) {
      // Keep room state intact for reconnects unless explicitly closed,
      // or pause playback so no ghost playback runs
      if (bundle.playback.isPlaying) {
        bundle.playback.currentPositionSec = this.computeEffectivePosition(bundle.playback);
        bundle.playback.isPlaying = false;
        bundle.playback.updatedAt = new Date().toISOString();
        supabaseSync.upsertPlaybackState(bundle.playback);
      }
      this.schedulePersist();
      return {
        closed: false,
        newHostId: null,
        newHostUsername: null,
        leftUsername,
        state: this.toFullState(bundle),
      };
    }

    // Automatic Host Transfer if the Host left
    if (bundle.room.hostId === userId) {
      const nextHost =
        bundle.members.find((m) => m.isOnline && m.role === 'moderator') ||
        bundle.members.find((m) => m.isOnline) ||
        bundle.members[0];

      if (nextHost) {
        nextHost.role = 'host';
        bundle.room.hostId = nextHost.userId;
        bundle.playback.hostId = nextHost.userId;
        newHostId = nextHost.userId;
        newHostUsername = nextHost.username;

        // Update seat isHost flag
        for (const seat of bundle.seats) {
          seat.isHost = seat.userId === nextHost.userId;
        }
        supabaseSync.upsertMember(nextHost);
        supabaseSync.updateRoom(bundle.room);
        supabaseSync.upsertPlaybackState(bundle.playback);
      }
    }

    this.schedulePersist();
    return {
      closed: false,
      newHostId,
      newHostUsername,
      leftUsername,
      state: this.toFullState(bundle),
    };
  }

  public setMemberOnline(roomId: string, userId: string, online: boolean): RoomFullState | null {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) return null;
    const member = bundle.members.find((m) => m.userId === userId);
    if (member) {
      member.isOnline = online;
    }
    this.schedulePersist();
    return this.toFullState(bundle);
  }

  public claimSeat(roomId: string, userId: string, seatId: string): Seat[] {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) throw new Error('Room not found.');

    const member = bundle.members.find((m) => m.userId === userId);
    if (!member) throw new Error('You must join the room first.');

    const target = bundle.seats.find((s) => s.seatId === seatId);
    if (!target) throw new Error('Invalid seat ID.');

    if (target.userId && target.userId !== userId) {
      throw new Error('This seat is already occupied by another viewer.');
    }

    // Release any previous seat held by this user
    for (const seat of bundle.seats) {
      if (seat.userId === userId && seat.seatId !== seatId) {
        seat.userId = null;
        seat.username = null;
        seat.avatarUrl = null;
        seat.isHost = false;
        seat.occupiedAt = null;
      }
    }

    target.userId = userId;
    target.username = member.username;
    target.avatarUrl = member.avatarUrl;
    target.isHost = bundle.room.hostId === userId;
    target.occupiedAt = new Date().toISOString();
    member.seatId = seatId;

    this.schedulePersist();
    supabaseSync.claimSeat(bundle.room.id, seatId, userId);
    return bundle.seats;
  }

  public releaseSeat(roomId: string, userId: string): Seat[] {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) throw new Error('Room not found.');

    const member = bundle.members.find((m) => m.userId === userId);
    if (member) member.seatId = null;

    for (const seat of bundle.seats) {
      if (seat.userId === userId) {
        seat.userId = null;
        seat.username = null;
        seat.avatarUrl = null;
        seat.isHost = false;
        seat.occupiedAt = null;
      }
    }

    this.schedulePersist();
    supabaseSync.releaseSeat(bundle.room.id, userId);
    return bundle.seats;
  }

  public addSongToQueue(
    roomId: string,
    userId: string,
    songInput: Omit<Song, 'id'>
  ): { item: QueueItem; queue: QueueItem[]; autoStarted: boolean; playback: PlaybackState } {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) throw new Error('Room not found.');

    const member = bundle.members.find((m) => m.userId === userId);
    if (!member) throw new Error('You must join the room first.');

    const isHost = bundle.room.hostId === userId;
    if (!isHost) {
      if (bundle.room.queueLocked) {
        throw new Error('The queue is currently locked by the Host.');
      }
      if (!bundle.room.allowMemberAdd || !member.canAddSongs) {
        throw new Error('Only the Host can add songs in this room.');
      }
    }

    if (bundle.room.preventDuplicates) {
      const dup = bundle.queue.find(
        (q) =>
          (q.status === 'queued' || q.status === 'playing') &&
          q.song.youtubeId === songInput.youtubeId
      );
      if (dup) {
        throw new Error('This song is already in the queue.');
      }
    }

    const song: Song = {
      id: crypto.randomUUID(),
      ...songInput,
    };

    const maxPos = bundle.queue.reduce((max, q) => Math.max(max, q.position), 0);
    const item: QueueItem = {
      id: crypto.randomUUID(),
      roomId: bundle.room.id,
      songId: song.id,
      song,
      addedBy: userId,
      addedByUsername: member.username,
      position: maxPos + 1,
      status: 'queued',
      createdAt: new Date().toISOString(),
    };

    bundle.queue.push(item);

    let autoStarted = false;
    if (!bundle.playback.currentQueueItemId) {
      item.status = 'playing';
      bundle.playback = {
        ...bundle.playback,
        currentQueueItemId: item.id,
        currentYoutubeId: item.song.youtubeId,
        currentSong: item.song,
        currentPositionSec: 0,
        isPlaying: true,
        startedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        playbackVersion: bundle.playback.playbackVersion + 1,
        serverTimeMs: Date.now(),
      };
      bundle.skipVotes = {
        queueItemId: item.id,
        voterIds: [],
        requiredVotes: this.getRequiredSkipVotes(bundle),
      };
      this.recordListeningHistory(bundle, item.song);
      autoStarted = true;
    }

    this.persistNow();
    void supabaseSync.insertQueueItem(item).then(() => {
      if (autoStarted) {
        supabaseSync.upsertPlaybackState(bundle.playback);
      }
    });
    return {
      item,
      queue: this.getVisibleQueue(bundle),
      autoStarted,
      playback: this.toPlaybackResponse(bundle.playback),
    };
  }

  public removeSongFromQueue(
    roomId: string,
    userId: string,
    queueItemId: string
  ): { queue: QueueItem[]; playback: PlaybackState; changedTrack: boolean } {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) throw new Error('Room not found.');

    const item = bundle.queue.find((q) => q.id === queueItemId);
    if (!item) throw new Error('Queue item not found.');

    const isHost = bundle.room.hostId === userId;
    if (!isHost && item.addedBy !== userId) {
      throw new Error('Only the Host or the person who added this song can remove it.');
    }

    const wasPlaying = bundle.playback.currentQueueItemId === queueItemId;
    bundle.queue = bundle.queue.filter((q) => q.id !== queueItemId);
    supabaseSync.deleteQueueItem(queueItemId);

    if (wasPlaying) {
      const nextPlayback = this.advanceToNext(bundle);
      this.schedulePersist();
      return {
        queue: this.getVisibleQueue(bundle),
        playback: nextPlayback,
        changedTrack: true,
      };
    }

    this.schedulePersist();
    return {
      queue: this.getVisibleQueue(bundle),
      playback: this.toPlaybackResponse(bundle.playback),
      changedTrack: false,
    };
  }

  public reorderQueue(
    roomId: string,
    userId: string,
    orderedIds: string[]
  ): QueueItem[] {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) throw new Error('Room not found.');
    if (bundle.room.hostId !== userId) {
      throw new Error('Only the Host can reorder the queue.');
    }

    const posMap = new Map<string, number>();
    orderedIds.forEach((id, idx) => posMap.set(id, idx + 1));

    for (const item of bundle.queue) {
      if (item.status === 'queued' && posMap.has(item.id)) {
        item.position = posMap.get(item.id)!;
      }
    }

    bundle.queue.sort((a, b) => a.position - b.position);
    this.schedulePersist();
    supabaseSync.syncQueueItems(bundle.queue);
    return this.getVisibleQueue(bundle);
  }

  public controlPlayback(
    roomId: string,
    userId: string,
    action: 'play' | 'pause' | 'seek' | 'next' | 'previous' | 'playItem' | 'ended',
    payload?: { positionSec?: number; queueItemId?: string; expectedVersion?: number }
  ): { playback: PlaybackState; queue: QueueItem[]; skipVotes: SkipVoteState; trackChanged: boolean } {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) throw new Error('Room not found.');

    const isHost = bundle.room.hostId === userId;
    if (action !== 'ended' && !isHost && !bundle.room.allowMemberControl) {
      throw new Error('Only the Host can control playback in this room.');
    }

    // Prevent stale ended events / race conditions
    if (
      action === 'ended' &&
      payload?.expectedVersion !== undefined &&
      payload.expectedVersion !== bundle.playback.playbackVersion
    ) {
      return {
        playback: this.toPlaybackResponse(bundle.playback),
        queue: this.getVisibleQueue(bundle),
        skipVotes: bundle.skipVotes,
        trackChanged: false,
      };
    }

    const nowIso = new Date().toISOString();
    let trackChanged = false;

    if (action === 'play') {
      if (!bundle.playback.currentQueueItemId) {
        this.advanceToNext(bundle);
        trackChanged = true;
      } else if (!bundle.playback.isPlaying) {
        bundle.playback.isPlaying = true;
        bundle.playback.updatedAt = nowIso;
        bundle.playback.playbackVersion += 1;
      }
    } else if (action === 'pause') {
      if (bundle.playback.isPlaying) {
        bundle.playback.currentPositionSec = this.computeEffectivePosition(bundle.playback);
        bundle.playback.isPlaying = false;
        bundle.playback.updatedAt = nowIso;
        bundle.playback.playbackVersion += 1;
      }
    } else if (action === 'seek') {
      const pos = Math.max(0, Number(payload?.positionSec ?? 0));
      bundle.playback.currentPositionSec = pos;
      bundle.playback.updatedAt = nowIso;
      bundle.playback.playbackVersion += 1;
    } else if (action === 'next' || action === 'ended') {
      this.advanceToNext(bundle);
      trackChanged = true;
    } else if (action === 'previous') {
      this.goToPrevious(bundle);
      trackChanged = true;
    } else if (action === 'playItem' && payload?.queueItemId) {
      this.playSpecificItem(bundle, payload.queueItemId);
      trackChanged = true;
    }

    this.schedulePersist();
    supabaseSync.upsertPlaybackState(bundle.playback);
    if (trackChanged) {
      supabaseSync.syncQueueItems(bundle.queue);
      supabaseSync.clearSkipVotes(bundle.room.id);
    }
    return {
      playback: this.toPlaybackResponse(bundle.playback),
      queue: this.getVisibleQueue(bundle),
      skipVotes: bundle.skipVotes,
      trackChanged,
    };
  }

  public voteSkip(
    roomId: string,
    userId: string
  ): {
    skipVotes: SkipVoteState;
    skipped: boolean;
    playback: PlaybackState;
    queue: QueueItem[];
  } {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) throw new Error('Room not found.');
    if (!bundle.room.voteSkipEnabled) {
      throw new Error('Vote skip is disabled in this room.');
    }
    if (!bundle.playback.currentQueueItemId) {
      throw new Error('No song is currently playing.');
    }

    if (bundle.skipVotes.queueItemId !== bundle.playback.currentQueueItemId) {
      bundle.skipVotes = {
        queueItemId: bundle.playback.currentQueueItemId,
        voterIds: [],
        requiredVotes: this.getRequiredSkipVotes(bundle),
      };
    }

    if (!bundle.skipVotes.voterIds.includes(userId)) {
      bundle.skipVotes.voterIds.push(userId);
      supabaseSync.upsertSkipVote(
        bundle.room.id,
        bundle.playback.currentQueueItemId,
        userId
      );
    }
    bundle.skipVotes.requiredVotes = this.getRequiredSkipVotes(bundle);

    let skipped = false;
    if (bundle.skipVotes.voterIds.length >= bundle.skipVotes.requiredVotes) {
      this.advanceToNext(bundle);
      supabaseSync.upsertPlaybackState(bundle.playback);
      supabaseSync.syncQueueItems(bundle.queue);
      supabaseSync.clearSkipVotes(bundle.room.id);
      skipped = true;
    }

    this.schedulePersist();
    return {
      skipVotes: bundle.skipVotes,
      skipped,
      playback: this.toPlaybackResponse(bundle.playback),
      queue: this.getVisibleQueue(bundle),
    };
  }

  public transferHost(
    roomId: string,
    currentHostId: string,
    targetUserId: string
  ): RoomFullState {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) throw new Error('Room not found.');
    if (bundle.room.hostId !== currentHostId) {
      throw new Error('Only the Host can transfer host privileges.');
    }

    const target = bundle.members.find((m) => m.userId === targetUserId);
    if (!target) throw new Error('Target member not found in room.');

    const oldHost = bundle.members.find((m) => m.userId === currentHostId);
    if (oldHost) oldHost.role = 'member';

    target.role = 'host';
    bundle.room.hostId = targetUserId;
    bundle.playback.hostId = targetUserId;

    for (const seat of bundle.seats) {
      seat.isHost = seat.userId === targetUserId;
    }

    this.schedulePersist();
    if (oldHost) supabaseSync.upsertMember(oldHost);
    supabaseSync.upsertMember(target);
    supabaseSync.updateRoom(bundle.room);
    supabaseSync.upsertPlaybackState(bundle.playback);
    return this.toFullState(bundle);
  }

  public kickMember(
    roomId: string,
    hostId: string,
    targetUserId: string
  ): { kickedUsername: string; state: RoomFullState } {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) throw new Error('Room not found.');
    if (bundle.room.hostId !== hostId) {
      throw new Error('Only the Host can kick members.');
    }
    if (targetUserId === hostId) {
      throw new Error('Host cannot kick themselves.');
    }

    const target = bundle.members.find((m) => m.userId === targetUserId);
    if (!target) throw new Error('Member not found.');

    const kickedUsername = target.username;
    this.leaveRoom(roomId, targetUserId);

    return {
      kickedUsername,
      state: this.toFullState(bundle),
    };
  }

  public updateRoomSettings(
    roomId: string,
    hostId: string,
    patch: Partial<RoomSettings>
  ): RoomFullState {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) throw new Error('Room not found.');
    if (bundle.room.hostId !== hostId) {
      throw new Error('Only the Host can update room settings.');
    }

    Object.assign(bundle.room, {
      name: patch.name?.trim() || bundle.room.name,
      description: patch.description ?? bundle.room.description,
      isPublic: patch.isPublic ?? bundle.room.isPublic,
      maxMembers: patch.maxMembers ?? bundle.room.maxMembers,
      theme: patch.theme ?? bundle.room.theme,
      allowMemberAdd: patch.allowMemberAdd ?? bundle.room.allowMemberAdd,
      allowMemberControl: patch.allowMemberControl ?? bundle.room.allowMemberControl,
      voteSkipEnabled: patch.voteSkipEnabled ?? bundle.room.voteSkipEnabled,
      queueLocked: patch.queueLocked ?? bundle.room.queueLocked,
      preventDuplicates: patch.preventDuplicates ?? bundle.room.preventDuplicates,
      updatedAt: new Date().toISOString(),
    });

    this.schedulePersist();
    supabaseSync.updateRoom(bundle.room);
    return this.toFullState(bundle);
  }

  public closeRoom(roomId: string, hostId: string): void {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) throw new Error('Room not found.');
    if (bundle.room.hostId !== hostId) {
      throw new Error('Only the Host can close the room.');
    }
    bundle.room.isActive = false;
    bundle.playback.isPlaying = false;
    this.persistNow();
    supabaseSync.updateRoom(bundle.room);
    supabaseSync.upsertPlaybackState(bundle.playback);
  }

  public addChatMessage(
    roomId: string,
    msg: Omit<ChatMessage, 'id' | 'roomId' | 'createdAt'>
  ): ChatMessage {
    const bundle = this.db.rooms[roomId.toUpperCase()];
    if (!bundle) throw new Error('Room not found.');

    const fullMsg: ChatMessage = {
      id: crypto.randomUUID(),
      roomId: bundle.room.id,
      userId: msg.userId,
      username: msg.username,
      avatarUrl: msg.avatarUrl,
      content: msg.content.trim().slice(0, 1000),
      messageType: msg.messageType,
      createdAt: new Date().toISOString(),
    };

    bundle.messages.push(fullMsg);
    if (bundle.messages.length > 200) {
      bundle.messages = bundle.messages.slice(-200);
    }

    this.schedulePersist();
    supabaseSync.insertMessage(fullMsg);
    return fullMsg;
  }

  private getRequiredSkipVotes(bundle: PersistedRoomBundle): number {
    const onlineCount = bundle.members.filter((m) => m.isOnline).length || bundle.members.length;
    return Math.max(1, Math.ceil(onlineCount / 2));
  }

  private advanceToNext(bundle: PersistedRoomBundle): PlaybackState {
    const currentId = bundle.playback.currentQueueItemId;
    if (currentId) {
      const curr = bundle.queue.find((q) => q.id === currentId);
      if (curr) curr.status = 'played';
    }

    const nextItem = bundle.queue
      .filter((q) => q.status === 'queued')
      .sort((a, b) => a.position - b.position)[0];

    const nowIso = new Date().toISOString();
    if (nextItem) {
      nextItem.status = 'playing';
      bundle.playback = {
        ...bundle.playback,
        currentQueueItemId: nextItem.id,
        currentYoutubeId: nextItem.song.youtubeId,
        currentSong: nextItem.song,
        currentPositionSec: 0,
        isPlaying: true,
        startedAt: nowIso,
        updatedAt: nowIso,
        playbackVersion: bundle.playback.playbackVersion + 1,
        serverTimeMs: Date.now(),
      };
      bundle.skipVotes = {
        queueItemId: nextItem.id,
        voterIds: [],
        requiredVotes: this.getRequiredSkipVotes(bundle),
      };
      this.recordListeningHistory(bundle, nextItem.song);
    } else {
      bundle.playback = {
        ...bundle.playback,
        currentQueueItemId: null,
        currentYoutubeId: null,
        currentSong: null,
        currentPositionSec: 0,
        isPlaying: false,
        startedAt: null,
        updatedAt: nowIso,
        playbackVersion: bundle.playback.playbackVersion + 1,
        serverTimeMs: Date.now(),
      };
      bundle.skipVotes = {
        queueItemId: null,
        voterIds: [],
        requiredVotes: 1,
      };
    }

    return this.toPlaybackResponse(bundle.playback);
  }

  private goToPrevious(bundle: PersistedRoomBundle): PlaybackState {
    const effectivePos = this.computeEffectivePosition(bundle.playback);
    // If more than 4 seconds in, restart current song; otherwise go to last played
    if (effectivePos > 4 && bundle.playback.currentQueueItemId) {
      bundle.playback.currentPositionSec = 0;
      bundle.playback.updatedAt = new Date().toISOString();
      bundle.playback.playbackVersion += 1;
      return this.toPlaybackResponse(bundle.playback);
    }

    const played = bundle.queue
      .filter((q) => q.status === 'played')
      .sort((a, b) => b.position - a.position);

    const prevItem = played[0];
    if (!prevItem) {
      bundle.playback.currentPositionSec = 0;
      bundle.playback.updatedAt = new Date().toISOString();
      bundle.playback.playbackVersion += 1;
      return this.toPlaybackResponse(bundle.playback);
    }

    if (bundle.playback.currentQueueItemId) {
      const curr = bundle.queue.find((q) => q.id === bundle.playback.currentQueueItemId);
      if (curr) curr.status = 'queued';
    }

    prevItem.status = 'playing';
    const nowIso = new Date().toISOString();
    bundle.playback = {
      ...bundle.playback,
      currentQueueItemId: prevItem.id,
      currentYoutubeId: prevItem.song.youtubeId,
      currentSong: prevItem.song,
      currentPositionSec: 0,
      isPlaying: true,
      startedAt: nowIso,
      updatedAt: nowIso,
      playbackVersion: bundle.playback.playbackVersion + 1,
      serverTimeMs: Date.now(),
    };
    return this.toPlaybackResponse(bundle.playback);
  }

  private playSpecificItem(bundle: PersistedRoomBundle, queueItemId: string): void {
    const target = bundle.queue.find((q) => q.id === queueItemId);
    if (!target) throw new Error('Queue item not found.');

    if (bundle.playback.currentQueueItemId) {
      const curr = bundle.queue.find((q) => q.id === bundle.playback.currentQueueItemId);
      if (curr) curr.status = 'played';
    }

    target.status = 'playing';
    const nowIso = new Date().toISOString();
    bundle.playback = {
      ...bundle.playback,
      currentQueueItemId: target.id,
      currentYoutubeId: target.song.youtubeId,
      currentSong: target.song,
      currentPositionSec: 0,
      isPlaying: true,
      startedAt: nowIso,
      updatedAt: nowIso,
      playbackVersion: bundle.playback.playbackVersion + 1,
      serverTimeMs: Date.now(),
    };
    bundle.skipVotes = {
      queueItemId: target.id,
      voterIds: [],
      requiredVotes: this.getRequiredSkipVotes(bundle),
    };
    this.recordListeningHistory(bundle, target.song);
  }

  private computeEffectivePosition(playback: PlaybackState): number {
    if (!playback.isPlaying) return playback.currentPositionSec;
    const elapsedSec = Math.max(0, (Date.now() - Date.parse(playback.updatedAt)) / 1000);
    return playback.currentPositionSec + elapsedSec;
  }

  private toPlaybackResponse(playback: PlaybackState): PlaybackState {
    return {
      ...playback,
      currentPositionSec: this.computeEffectivePosition(playback),
      serverTimeMs: Date.now(),
    };
  }

  private getVisibleQueue(bundle: PersistedRoomBundle): QueueItem[] {
    return bundle.queue
      .filter((q) => q.status === 'playing' || q.status === 'queued')
      .sort((a, b) => {
        if (a.status === 'playing' && b.status !== 'playing') return -1;
        if (b.status === 'playing' && a.status !== 'playing') return 1;
        return a.position - b.position;
      });
  }

  private toFullState(bundle: PersistedRoomBundle): RoomFullState {
    const { passwordHash: _ph, ...safeRoom } = bundle.room;
    return {
      room: safeRoom,
      members: bundle.members,
      seats: bundle.seats,
      queue: this.getVisibleQueue(bundle),
      playback: this.toPlaybackResponse(bundle.playback),
      messages: bundle.messages.slice(-80),
      skipVotes: {
        ...bundle.skipVotes,
        requiredVotes: this.getRequiredSkipVotes(bundle),
      },
    };
  }

  private recordRoomHistory(userId: string, roomId: string, roomName: string): void {
    const now = new Date().toISOString();
    const list = this.db.roomHistory[userId] || [];
    const filtered = list.filter((r) => r.roomId !== roomId);
    filtered.unshift({ roomId, roomName, lastJoinedAt: now });
    this.db.roomHistory[userId] = filtered.slice(0, 20);
    supabaseSync.upsertRoomHistory(userId, roomId, roomName, now);
  }

  private recordListeningHistory(bundle: PersistedRoomBundle, song: Song): void {
    const now = new Date().toISOString();
    for (const member of bundle.members) {
      if (!member.isOnline) continue;
      const list = this.db.listeningHistory[member.userId] || [];
      list.unshift({ song, roomId: bundle.room.id, playedAt: now });
      this.db.listeningHistory[member.userId] = list.slice(0, 50);
      void supabaseSync.insertListeningHistory(member.userId, song, bundle.room.id, now);
    }
  }
}

export const roomService = new RoomService();
