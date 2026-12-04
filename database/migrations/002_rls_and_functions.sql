-- =============================================================================
-- Virtual Music Cinema - Row Level Security (RLS) & Atomic Functions
-- =============================================================================

-- Enable RLS on all tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_seats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.songs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playback_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skip_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listening_history ENABLE ROW LEVEL SECURITY;

-- Public/Authenticated Read Policies (Sensitive writes go through Backend Service Role)
CREATE POLICY "Users can read public profiles"
  ON public.users FOR SELECT
  USING (true);

CREATE POLICY "Users can update own profile"
  ON public.users FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Public rooms are readable"
  ON public.rooms FOR SELECT
  USING (is_public = true OR host_id = auth.uid());

CREATE POLICY "Songs metadata is readable"
  ON public.songs FOR SELECT
  USING (true);

CREATE POLICY "Users can read own room history"
  ON public.room_history FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can read own listening history"
  ON public.listening_history FOR SELECT
  USING (auth.uid() = user_id);

-- Prevent direct client tampering with authoritative state tables:
-- room_members, room_seats, room_queue, playback_states, skip_votes, room_messages
-- have NO client INSERT/UPDATE/DELETE policies; all mutations are validated and executed
-- by the Node.js Backend using the Supabase Service Role key inside transactions.

-- Atomic Seat Claim RPC Function (prevents race conditions)
CREATE OR REPLACE FUNCTION public.claim_cinema_seat(
  p_room_id TEXT,
  p_seat_id TEXT,
  p_user_id UUID
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_current_occupant UUID;
BEGIN
  -- Lock the target seat row if it exists
  SELECT user_id INTO v_current_occupant
  FROM public.room_seats
  WHERE room_id = p_room_id AND seat_id = p_seat_id
  FOR UPDATE;

  IF v_current_occupant IS NOT NULL AND v_current_occupant <> p_user_id THEN
    RETURN FALSE;
  END IF;

  -- Release any previous seat held by this user in this room
  UPDATE public.room_seats
  SET user_id = NULL, occupied_at = NULL
  WHERE room_id = p_room_id AND user_id = p_user_id AND seat_id <> p_seat_id;

  -- Upsert the claimed seat
  INSERT INTO public.room_seats (room_id, seat_id, user_id, occupied_at)
  VALUES (p_room_id, p_seat_id, p_user_id, now())
  ON CONFLICT (room_id, seat_id)
  DO UPDATE SET user_id = EXCLUDED.user_id, occupied_at = EXCLUDED.occupied_at;

  RETURN TRUE;
END;
$$;
