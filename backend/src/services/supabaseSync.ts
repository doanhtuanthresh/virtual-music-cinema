import { isSupabaseConfigured } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';
import {
  ChatMessage,
  PlaybackState,
  QueueItem,
  Room,
  RoomMember,
  Seat,
  SkipVoteState,
  Song,
  User,
} from '../types/index.js';

export interface HydratedRoomBundle {
  room: Room;
  members: RoomMember[];
  seats: Seat[];
  queue: QueueItem[];
  playback: PlaybackState;
  messages: ChatMessage[];
  skipVotes: SkipVoteState;
}

export interface HydratedDatabase {
  users: Record<string, User>;
  rooms: Record<string, HydratedRoomBundle>;
  roomHistory: Record<string, { roomId: string; roomName: string; lastJoinedAt: string }[]>;
  listeningHistory: Record<string, { song: Song; roomId: string; playedAt: string }[]>;
}

function logErr(op: string, error: any) {
  if (error) {
    console.error(`[SupabaseSync] ${op} failed:`, {
      message: error.message || String(error),
      code: error.code,
      details: error.details,
      hint: error.hint,
    });
  }
}

export async function hydrateFromSupabase(
  createDefaultSeats: () => Seat[],
  computeEffectivePosition: (pb: PlaybackState) => number
): Promise<HydratedDatabase | null> {
  if (!isSupabaseConfigured || !supabaseAdmin) return null;

  const db: HydratedDatabase = {
    users: {},
    rooms: {},
    roomHistory: {},
    listeningHistory: {},
  };

  // 1. Users
  const { data: usersData, error: usersErr } = await supabaseAdmin
    .from('users')
    .select('*');
  logErr('load users', usersErr);
  for (const u of usersData || []) {
    db.users[u.id] = {
      id: u.id,
      username: u.username,
      avatarUrl: u.avatar_url ?? null,
      isGuest: Boolean(u.is_guest),
      isOnline: false,
      createdAt: u.created_at,
      lastActive: u.last_active,
    };
  }

  // 2. Active Rooms
  const { data: roomsData, error: roomsErr } = await supabaseAdmin
    .from('rooms')
    .select('*')
    .eq('is_active', true);
  logErr('load rooms', roomsErr);

  const activeRoomIds = (roomsData || []).map((r: any) => r.id);
  if (activeRoomIds.length === 0) {
    return db;
  }

  // 3. Load related room entities in parallel
  const [
    membersRes,
    seatsRes,
    queueRes,
    playbackRes,
    messagesRes,
    votesRes,
    roomHistRes,
    listenHistRes,
  ] = await Promise.all([
    supabaseAdmin.from('room_members').select('*').in('room_id', activeRoomIds),
    supabaseAdmin.from('room_seats').select('*').in('room_id', activeRoomIds),
    supabaseAdmin
      .from('room_queue')
      .select('*, songs(*)')
      .in('room_id', activeRoomIds)
      .in('status', ['queued', 'playing'])
      .order('position', { ascending: true }),
    supabaseAdmin.from('playback_states').select('*').in('room_id', activeRoomIds),
    supabaseAdmin
      .from('room_messages')
      .select('*')
      .in('room_id', activeRoomIds)
      .order('created_at', { ascending: true }),
    supabaseAdmin.from('skip_votes').select('*').in('room_id', activeRoomIds),
    supabaseAdmin
      .from('room_history')
      .select('*')
      .order('last_joined_at', { ascending: false })
      .limit(200),
    supabaseAdmin
      .from('listening_history')
      .select('*, songs(*)')
      .order('played_at', { ascending: false })
      .limit(300),
  ]);

  logErr('load room_members', membersRes.error);
  logErr('load room_seats', seatsRes.error);
  logErr('load room_queue', queueRes.error);
  logErr('load playback_states', playbackRes.error);
  logErr('load room_messages', messagesRes.error);
  logErr('load skip_votes', votesRes.error);

  for (const r of roomsData || []) {
    const room: Room = {
      id: r.id,
      name: r.name,
      description: r.description || '',
      hostId: r.host_id,
      isPublic: Boolean(r.is_public),
      hasPassword: Boolean(r.password_hash),
      passwordHash: r.password_hash ?? null,
      maxMembers: r.max_members ?? 30,
      theme: r.theme || 'classic_cinema',
      allowMemberAdd: Boolean(r.allow_member_add),
      allowMemberControl: Boolean(r.allow_member_control),
      voteSkipEnabled: Boolean(r.vote_skip_enabled),
      queueLocked: Boolean(r.queue_locked),
      preventDuplicates: Boolean(r.prevent_duplicates),
      isActive: Boolean(r.is_active),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };

    const seatMap = new Map<string, string | null>();
    const seats = createDefaultSeats();
    const roomSeatRows = (seatsRes.data || []).filter((s: any) => s.room_id === room.id);
    for (const sRow of roomSeatRows) {
      const target = seats.find((s) => s.seatId === sRow.seat_id);
      if (target && sRow.user_id) {
        const u = db.users[sRow.user_id];
        target.userId = sRow.user_id;
        target.username = u?.username || 'Member';
        target.avatarUrl = u?.avatarUrl ?? null;
        target.isHost = room.hostId === sRow.user_id;
        target.occupiedAt = sRow.occupied_at;
        seatMap.set(sRow.user_id, sRow.seat_id);
      }
    }

    const members: RoomMember[] = (membersRes.data || [])
      .filter((m: any) => m.room_id === room.id)
      .map((m: any) => {
        const u = db.users[m.user_id];
        return {
          roomId: room.id,
          userId: m.user_id,
          username: u?.username || 'Member',
          avatarUrl: u?.avatarUrl ?? null,
          isGuest: u?.isGuest ?? false,
          role: m.role,
          canAddSongs: Boolean(m.can_add_songs),
          isOnline: false,
          seatId: seatMap.get(m.user_id) ?? null,
          joinedAt: m.joined_at,
        };
      });

    const queue: QueueItem[] = (queueRes.data || [])
      .filter((q: any) => q.room_id === room.id && q.songs)
      .map((q: any) => {
        const adder = q.added_by ? db.users[q.added_by] : null;
        return {
          id: q.id,
          roomId: room.id,
          songId: q.song_id,
          song: {
            id: q.songs.id,
            youtubeId: q.songs.youtube_id,
            title: q.songs.title,
            channelTitle: q.songs.channel_title,
            thumbnailUrl: q.songs.thumbnail_url,
            durationSeconds: q.songs.duration_seconds ?? 0,
          },
          addedBy: q.added_by ?? null,
          addedByUsername: adder?.username || 'Member',
          position: q.position,
          status: q.status,
          createdAt: q.created_at,
        };
      });

    const pbRow = (playbackRes.data || []).find((p: any) => p.room_id === room.id);
    const activeItem = pbRow?.current_queue_item_id
      ? queue.find((q) => q.id === pbRow.current_queue_item_id) || null
      : null;

    let playback: PlaybackState = pbRow
      ? {
          roomId: room.id,
          currentQueueItemId: pbRow.current_queue_item_id ?? null,
          currentYoutubeId: pbRow.current_youtube_id ?? null,
          currentSong: activeItem?.song ?? null,
          currentPositionSec: Number(pbRow.current_position_sec ?? 0),
          isPlaying: Boolean(pbRow.is_playing),
          startedAt: pbRow.started_at ?? null,
          updatedAt: pbRow.updated_at || new Date().toISOString(),
          hostId: room.hostId,
          playbackVersion: Number(pbRow.playback_version ?? 1),
          serverTimeMs: Date.now(),
        }
      : {
          roomId: room.id,
          currentQueueItemId: null,
          currentYoutubeId: null,
          currentSong: null,
          currentPositionSec: 0,
          isPlaying: false,
          startedAt: null,
          updatedAt: new Date().toISOString(),
          hostId: room.hostId,
          playbackVersion: 1,
          serverTimeMs: Date.now(),
        };

    // Pause playback at last effective position on cold backend restart
    if (playback.isPlaying) {
      playback.currentPositionSec = computeEffectivePosition(playback);
      playback.isPlaying = false;
      playback.updatedAt = new Date().toISOString();
    }

    const messages: ChatMessage[] = (messagesRes.data || [])
      .filter((m: any) => m.room_id === room.id)
      .slice(-80)
      .map((m: any) => ({
        id: m.id,
        roomId: room.id,
        userId: m.user_id ?? null,
        username: m.username,
        avatarUrl: m.avatar_url ?? null,
        content: m.content,
        messageType: m.message_type,
        createdAt: m.created_at,
      }));

    const roomVotes = (votesRes.data || []).filter(
      (v: any) => v.room_id === room.id && v.queue_item_id === playback.currentQueueItemId
    );
    const skipVotes: SkipVoteState = {
      queueItemId: playback.currentQueueItemId,
      voterIds: roomVotes.map((v: any) => v.user_id),
      requiredVotes: Math.max(1, Math.ceil(Math.max(1, members.length) / 2)),
    };

    db.rooms[room.id] = {
      room,
      members,
      seats,
      queue,
      playback,
      messages,
      skipVotes,
    };
  }

  for (const h of roomHistRes.data || []) {
    const list = db.roomHistory[h.user_id] || [];
    list.push({
      roomId: h.room_id,
      roomName: h.room_name,
      lastJoinedAt: h.last_joined_at,
    });
    db.roomHistory[h.user_id] = list.slice(0, 20);
  }

  for (const l of listenHistRes.data || []) {
    if (!l.songs) continue;
    const list = db.listeningHistory[l.user_id] || [];
    list.push({
      song: {
        id: l.songs.id,
        youtubeId: l.songs.youtube_id,
        title: l.songs.title,
        channelTitle: l.songs.channel_title,
        thumbnailUrl: l.songs.thumbnail_url,
        durationSeconds: l.songs.duration_seconds ?? 0,
      },
      roomId: l.room_id,
      playedAt: l.played_at,
    });
    db.listeningHistory[l.user_id] = list.slice(0, 50);
  }

  console.log(
    `[SupabaseSync] Hydrated ${Object.keys(db.rooms).length} active room(s) and ${
      Object.keys(db.users).length
    } user(s) from Supabase PostgreSQL.`
  );

  return db;
}

export const supabaseSync = {
  upsertUser(user: User) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    void supabaseAdmin
      .from('users')
      .upsert({
        id: user.id,
        username: user.username,
        avatar_url: user.avatarUrl,
        is_guest: user.isGuest,
        is_online: user.isOnline,
        created_at: user.createdAt,
        last_active: user.lastActive,
      })
      .then(({ error }) => logErr('upsertUser', error));
  },

  async createRoomBundle(bundle: HydratedRoomBundle) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    const { room, members, playback, messages } = bundle;
    const { error: roomErr } = await supabaseAdmin.from('rooms').insert({
      id: room.id,
      name: room.name,
      description: room.description,
      host_id: room.hostId,
      is_public: room.isPublic,
      password_hash: room.passwordHash,
      max_members: room.maxMembers,
      theme: room.theme,
      allow_member_add: room.allowMemberAdd,
      allow_member_control: room.allowMemberControl,
      vote_skip_enabled: room.voteSkipEnabled,
      queue_locked: room.queueLocked,
      prevent_duplicates: room.preventDuplicates,
      is_active: room.isActive,
      created_at: room.createdAt,
      updated_at: room.updatedAt,
    });
    logErr('createRoom', roomErr);

    if (members[0]) {
      const { error: memErr } = await supabaseAdmin.from('room_members').upsert({
        room_id: room.id,
        user_id: members[0].userId,
        role: members[0].role,
        can_add_songs: members[0].canAddSongs,
        joined_at: members[0].joinedAt,
      });
      logErr('createRoom member', memErr);
    }

    const { error: pbErr } = await supabaseAdmin.from('playback_states').upsert({
      room_id: room.id,
      current_queue_item_id: playback.currentQueueItemId,
      current_youtube_id: playback.currentYoutubeId,
      current_position_sec: playback.currentPositionSec,
      is_playing: playback.isPlaying,
      started_at: playback.startedAt,
      updated_at: playback.updatedAt,
      playback_version: playback.playbackVersion,
    });
    logErr('createRoom playback', pbErr);

    if (messages[0]) {
      this.insertMessage(messages[0]);
    }
  },

  updateRoom(room: Room) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    void supabaseAdmin
      .from('rooms')
      .update({
        name: room.name,
        description: room.description,
        host_id: room.hostId,
        is_public: room.isPublic,
        max_members: room.maxMembers,
        theme: room.theme,
        allow_member_add: room.allowMemberAdd,
        allow_member_control: room.allowMemberControl,
        vote_skip_enabled: room.voteSkipEnabled,
        queue_locked: room.queueLocked,
        prevent_duplicates: room.preventDuplicates,
        is_active: room.isActive,
        updated_at: room.updatedAt,
      })
      .eq('id', room.id)
      .then(({ error }) => logErr('updateRoom', error));
  },

  upsertMember(member: RoomMember) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    void supabaseAdmin
      .from('room_members')
      .upsert({
        room_id: member.roomId,
        user_id: member.userId,
        role: member.role,
        can_add_songs: member.canAddSongs,
        joined_at: member.joinedAt,
        last_seen_at: new Date().toISOString(),
      })
      .then(({ error }) => logErr('upsertMember', error));
  },

  deleteMember(roomId: string, userId: string) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    void supabaseAdmin
      .from('room_members')
      .delete()
      .eq('room_id', roomId)
      .eq('user_id', userId)
      .then(({ error }) => logErr('deleteMember', error));
  },

  claimSeat(roomId: string, seatId: string, userId: string) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    void supabaseAdmin
      .rpc('claim_cinema_seat', {
        p_room_id: roomId,
        p_seat_id: seatId,
        p_user_id: userId,
      })
      .then(({ error }) => logErr('claim_cinema_seat RPC', error));
  },

  releaseSeat(roomId: string, userId: string) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    void supabaseAdmin
      .from('room_seats')
      .update({ user_id: null, occupied_at: null })
      .eq('room_id', roomId)
      .eq('user_id', userId)
      .then(({ error }) => logErr('releaseSeat', error));
  },

  async insertQueueItem(item: QueueItem) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    // Upsert song by youtube_id first
    const { data: songRow, error: songErr } = await supabaseAdmin
      .from('songs')
      .upsert(
        {
          id: item.song.id,
          youtube_id: item.song.youtubeId,
          title: item.song.title,
          channel_title: item.song.channelTitle,
          thumbnail_url: item.song.thumbnailUrl,
          duration_seconds: item.song.durationSeconds,
        },
        { onConflict: 'youtube_id' }
      )
      .select('id')
      .single();
    logErr('upsertSong', songErr);

    const actualSongId = songRow?.id || item.song.id;
    item.songId = actualSongId;
    item.song.id = actualSongId;

    const { error: qErr } = await supabaseAdmin.from('room_queue').insert({
      id: item.id,
      room_id: item.roomId,
      song_id: actualSongId,
      added_by: item.addedBy,
      position: item.position,
      status: item.status,
      created_at: item.createdAt,
    });
    logErr('insertQueueItem', qErr);
  },

  deleteQueueItem(queueItemId: string) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    void supabaseAdmin
      .from('room_queue')
      .delete()
      .eq('id', queueItemId)
      .then(({ error }) => logErr('deleteQueueItem', error));
  },

  syncQueueItems(items: QueueItem[]) {
    if (!isSupabaseConfigured || !supabaseAdmin || items.length === 0) return;
    for (const item of items) {
      void supabaseAdmin
        .from('room_queue')
        .update({ position: item.position, status: item.status })
        .eq('id', item.id)
        .then(({ error }) => logErr('syncQueueItem', error));
    }
  },

  upsertPlaybackState(playback: PlaybackState) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    void supabaseAdmin
      .from('playback_states')
      .upsert({
        room_id: playback.roomId,
        current_queue_item_id: playback.currentQueueItemId,
        current_youtube_id: playback.currentYoutubeId,
        current_position_sec: playback.currentPositionSec,
        is_playing: playback.isPlaying,
        started_at: playback.startedAt,
        updated_at: playback.updatedAt,
        playback_version: playback.playbackVersion,
      })
      .then(({ error }) => logErr('upsertPlaybackState', error));
  },

  insertMessage(msg: ChatMessage) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    void supabaseAdmin
      .from('room_messages')
      .insert({
        id: msg.id,
        room_id: msg.roomId,
        user_id: msg.userId,
        username: msg.username,
        avatar_url: msg.avatarUrl,
        content: msg.content,
        message_type: msg.messageType,
        created_at: msg.createdAt,
      })
      .then(({ error }) => logErr('insertMessage', error));
  },

  upsertSkipVote(roomId: string, queueItemId: string, userId: string) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    void supabaseAdmin
      .from('skip_votes')
      .upsert({
        room_id: roomId,
        queue_item_id: queueItemId,
        user_id: userId,
      })
      .then(({ error }) => logErr('upsertSkipVote', error));
  },

  clearSkipVotes(roomId: string) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    void supabaseAdmin
      .from('skip_votes')
      .delete()
      .eq('room_id', roomId)
      .then(({ error }) => logErr('clearSkipVotes', error));
  },

  upsertRoomHistory(userId: string, roomId: string, roomName: string, lastJoinedAt: string) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    void supabaseAdmin
      .from('room_history')
      .upsert(
        {
          user_id: userId,
          room_id: roomId,
          room_name: roomName,
          last_joined_at: lastJoinedAt,
        },
        { onConflict: 'user_id,room_id' }
      )
      .then(({ error }) => logErr('upsertRoomHistory', error));
  },

  async insertListeningHistory(userId: string, song: Song, roomId: string, playedAt: string) {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    const { data: songRow, error: songErr } = await supabaseAdmin
      .from('songs')
      .upsert(
        {
          id: song.id,
          youtube_id: song.youtubeId,
          title: song.title,
          channel_title: song.channelTitle,
          thumbnail_url: song.thumbnailUrl,
          duration_seconds: song.durationSeconds,
        },
        { onConflict: 'youtube_id' }
      )
      .select('id')
      .single();
    logErr('upsertSong for history', songErr);

    const { error } = await supabaseAdmin.from('listening_history').insert({
      user_id: userId,
      song_id: songRow?.id || song.id,
      room_id: roomId,
      played_at: playedAt,
    });
    logErr('insertListeningHistory', error);
  },
};
