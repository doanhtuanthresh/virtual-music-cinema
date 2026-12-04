import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { roomService } from '../services/roomService.js';
import { extractYouTubeVideoId, getYouTubeVideoDetails } from '../services/youtube.js';

const router = Router();

const createRoomSchema = z.object({
  name: z.string().trim().min(2).max(64),
  description: z.string().max(300).optional(),
  isPublic: z.boolean().optional(),
  password: z.string().max(64).optional(),
  maxMembers: z.number().int().min(2).max(100).optional(),
  theme: z
    .enum([
      'classic_cinema',
      'luxury_cinema',
      'outdoor_cinema',
      'rooftop_cinema',
      'cozy_music_room',
      'neon_music_club',
    ])
    .optional(),
  allowMemberAdd: z.boolean().optional(),
  allowMemberControl: z.boolean().optional(),
  voteSkipEnabled: z.boolean().optional(),
  preventDuplicates: z.boolean().optional(),
});

const joinRoomSchema = z.object({
  password: z.string().optional(),
});

function ensureUser(req: Request) {
  const authUser = req.user!;
  return (
    roomService.getUser(authUser.id) ||
    roomService.upsertUser({
      id: authUser.id,
      username: authUser.username,
      avatarUrl: authUser.avatarUrl,
      isGuest: authUser.isGuest,
      isOnline: true,
      createdAt: new Date().toISOString(),
      lastActive: new Date().toISOString(),
    })
  );
}

router.get('/public', (_req, res) => {
  const rooms = roomService.listPublicRooms();
  res.json({ rooms });
});

router.post('/', requireAuth, async (req, res) => {
  const parsed = createRoomSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid room settings.' });
    return;
  }

  try {
    const user = ensureUser(req);
    const state = await roomService.createRoom(user, parsed.data);
    res.status(201).json(state);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to create room.' });
  }
});

router.post('/:roomId/join', requireAuth, async (req, res) => {
  const parsed = joinRoomSchema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid request.' });
    return;
  }

  try {
    const user = ensureUser(req);
    const result = await roomService.joinRoom(
      String(req.params.roomId),
      user,
      parsed.data.password
    );
    res.json(result.state);
  } catch (err: any) {
    if (err.message === 'PASSWORD_REQUIRED') {
      res.status(403).json({ error: 'Room password required.', code: 'PASSWORD_REQUIRED' });
      return;
    }
    res.status(400).json({ error: err.message || 'Failed to join room.' });
  }
});

router.get('/:roomId', requireAuth, (req, res) => {
  const state = roomService.getRoomState(String(req.params.roomId));
  if (!state) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  res.json(state);
});

router.post('/:roomId/leave', requireAuth, (req, res) => {
  const result = roomService.leaveRoom(String(req.params.roomId), req.user!.id);
  res.json(result);
});

router.get('/:roomId/seats', requireAuth, (req, res) => {
  const state = roomService.getRoomState(String(req.params.roomId));
  if (!state) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  res.json({ seats: state.seats });
});

router.post('/:roomId/seats/:seatId', requireAuth, (req, res) => {
  try {
    const seats = roomService.claimSeat(
      String(req.params.roomId),
      req.user!.id,
      String(req.params.seatId)
    );
    res.json({ seats });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Could not select seat.' });
  }
});

router.delete('/:roomId/seats', requireAuth, (req, res) => {
  try {
    const seats = roomService.releaseSeat(String(req.params.roomId), req.user!.id);
    res.json({ seats });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/:roomId/queue', requireAuth, (req, res) => {
  const state = roomService.getRoomState(String(req.params.roomId));
  if (!state) {
    res.status(404).json({ error: 'Room not found.' });
    return;
  }
  res.json({ queue: state.queue, playback: state.playback });
});

router.post('/:roomId/queue', requireAuth, async (req, res) => {
  try {
    const { youtubeUrlOrId, title, channelTitle, thumbnailUrl, durationSeconds } = req.body;
    const videoId = extractYouTubeVideoId(String(youtubeUrlOrId || ''));
    if (!videoId) {
      res.status(400).json({ error: 'Valid YouTube URL or video ID required.' });
      return;
    }

    let songData = {
      youtubeId: videoId,
      title: String(title || '').trim(),
      channelTitle: String(channelTitle || '').trim(),
      thumbnailUrl: String(thumbnailUrl || '').trim(),
      durationSeconds: Number(durationSeconds || 0),
    };

    if (!songData.title) {
      const details = await getYouTubeVideoDetails(videoId);
      songData = {
        youtubeId: details.youtubeId,
        title: details.title,
        channelTitle: details.channelTitle,
        thumbnailUrl: details.thumbnailUrl,
        durationSeconds: details.durationSeconds,
      };
    }

    const result = roomService.addSongToQueue(String(req.params.roomId), req.user!.id, songData);
    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to add song.' });
  }
});

router.delete('/:roomId/queue/:itemId', requireAuth, (req, res) => {
  try {
    const result = roomService.removeSongFromQueue(
      String(req.params.roomId),
      req.user!.id,
      String(req.params.itemId)
    );
    res.json(result);
  } catch (err: any) {
    res.status(403).json({ error: err.message });
  }
});

router.post('/:roomId/transfer-host', requireAuth, (req, res) => {
  try {
    const state = roomService.transferHost(
      String(req.params.roomId),
      req.user!.id,
      String(req.body.targetUserId || '')
    );
    res.json(state);
  } catch (err: any) {
    res.status(403).json({ error: err.message });
  }
});

router.post('/:roomId/kick', requireAuth, (req, res) => {
  try {
    const result = roomService.kickMember(
      String(req.params.roomId),
      req.user!.id,
      String(req.body.targetUserId || '')
    );
    res.json(result);
  } catch (err: any) {
    res.status(403).json({ error: err.message });
  }
});

router.patch('/:roomId/settings', requireAuth, (req, res) => {
  try {
    const state = roomService.updateRoomSettings(String(req.params.roomId), req.user!.id, req.body);
    res.json(state);
  } catch (err: any) {
    res.status(403).json({ error: err.message });
  }
});

export default router;
