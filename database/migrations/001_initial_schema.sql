-- =============================================================================
-- Virtual Music Cinema - Initial PostgreSQL Schema (Supabase)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT NOT NULL CHECK (char_length(username) BETWEEN 2 AND 32),
  avatar_url TEXT,
  is_guest BOOLEAN NOT NULL DEFAULT false,
  is_online BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_active TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_last_active ON public.users(last_active DESC);

-- 2. Rooms
CREATE TABLE IF NOT EXISTS public.rooms (
  id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 4 AND 16),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 64),
  description TEXT NOT NULL DEFAULT '',
  host_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  is_public BOOLEAN NOT NULL DEFAULT true,
  password_hash TEXT,
  max_members INT NOT NULL DEFAULT 30 CHECK (max_members BETWEEN 2 AND 100),
  theme TEXT NOT NULL DEFAULT 'classic_cinema',
  allow_member_add BOOLEAN NOT NULL DEFAULT true,
  allow_member_control BOOLEAN NOT NULL DEFAULT false,
  vote_skip_enabled BOOLEAN NOT NULL DEFAULT true,
  queue_locked BOOLEAN NOT NULL DEFAULT false,
  prevent_duplicates BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rooms_public_active ON public.rooms(is_public, is_active, created_at DESC);

-- 3. Room Members
CREATE TABLE IF NOT EXISTS public.room_members (
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('host', 'moderator', 'member')),
  can_add_songs BOOLEAN NOT NULL DEFAULT true,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_room_members_user ON public.room_members(user_id);

-- 4. Room Seats (Atomic seat assignment via PK + Unique constraint)
CREATE TABLE IF NOT EXISTS public.room_seats (
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  seat_id TEXT NOT NULL,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  occupied_at TIMESTAMPTZ,
  PRIMARY KEY (room_id, seat_id),
  CONSTRAINT uq_room_seats_user UNIQUE (room_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_room_seats_room ON public.room_seats(room_id);

-- 5. Songs (Cached YouTube metadata)
CREATE TABLE IF NOT EXISTS public.songs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  youtube_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  channel_title TEXT NOT NULL,
  thumbnail_url TEXT NOT NULL,
  duration_seconds INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_songs_youtube_id ON public.songs(youtube_id);

-- 6. Room Queue
CREATE TABLE IF NOT EXISTS public.room_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  song_id UUID NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  added_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  position INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'playing', 'played')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_room_queue_room_pos ON public.room_queue(room_id, status, position);

-- 7. Playback States (Authoritative server state)
CREATE TABLE IF NOT EXISTS public.playback_states (
  room_id TEXT PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  current_queue_item_id UUID REFERENCES public.room_queue(id) ON DELETE SET NULL,
  current_youtube_id TEXT,
  current_position_sec DOUBLE PRECISION NOT NULL DEFAULT 0,
  is_playing BOOLEAN NOT NULL DEFAULT false,
  started_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  playback_version BIGINT NOT NULL DEFAULT 1
);

-- 8. Room Messages
CREATE TABLE IF NOT EXISTS public.room_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  username TEXT NOT NULL,
  avatar_url TEXT,
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 1000),
  message_type TEXT NOT NULL DEFAULT 'chat' CHECK (message_type IN ('chat', 'system')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_room_messages_room_time ON public.room_messages(room_id, created_at DESC);

-- 9. Skip Votes
CREATE TABLE IF NOT EXISTS public.skip_votes (
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  queue_item_id UUID NOT NULL REFERENCES public.room_queue(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, queue_item_id, user_id)
);

-- 10. Room History
CREATE TABLE IF NOT EXISTS public.room_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  room_name TEXT NOT NULL,
  last_joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_room_history_user_room UNIQUE (user_id, room_id)
);

-- 11. Listening History
CREATE TABLE IF NOT EXISTS public.listening_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  song_id UUID NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  room_id TEXT REFERENCES public.rooms(id) ON DELETE SET NULL,
  played_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_listening_history_user ON public.listening_history(user_id, played_at DESC);
