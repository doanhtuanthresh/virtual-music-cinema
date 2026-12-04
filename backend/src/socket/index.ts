import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { env } from '../config/env.js';
import { AuthUser, verifyToken } from '../middleware/auth.js';
import { SlidingWindowLimiter } from '../middleware/rateLimit.js';
import { roomService } from '../services/roomService.js';
import { extractYouTubeVideoId, getYouTubeVideoDetails } from '../services/youtube.js';

interface AuthedSocket extends Socket {
  user?: AuthUser;
  currentRoomId?: string;
}

const chatLimiter = new SlidingWindowLimiter(6, 10_000);
const queueLimiter = new SlidingWindowLimiter(5, 60_000);
const disconnectTimers = new Map<string, NodeJS.Timeout>();

export function setupSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.corsOrigins,
      credentials: true,
    },
    pingInterval: 20_000,
    pingTimeout: 25_000,
  });

  io.use(async (socket: AuthedSocket, next) => {
    const token =
      (socket.handshake.auth?.token as string) ||
      (socket.handshake.headers.authorization?.replace('Bearer ', '') ?? '');

    const user = await verifyToken(token);
    if (!user) {
      next(new Error('Unauthorized'));
      return;
    }

    socket.user = user;
    roomService.upsertUser({
      id: user.id,
      username: user.username,
      avatarUrl: user.avatarUrl,
      isGuest: user.isGuest,
      isOnline: true,
      createdAt: new Date().toISOString(),
      lastActive: new Date().toISOString(),
    });
    next();
  });

  io.on('connection', (socket: AuthedSocket) => {
    const user = socket.user!;

    socket.on(
      'room:join',
      async (
        payload: { roomId: string; password?: string },
        cb?: (res: { ok: boolean; error?: string; state?: any }) => void
      ) => {
        try {
          const roomId = payload.roomId.toUpperCase();
          // Cancel any pending disconnect cleanup for this user in this room
          const timerKey = `${roomId}:${user.id}`;
          const pending = disconnectTimers.get(timerKey);
          if (pending) {
            clearTimeout(pending);
            disconnectTimers.delete(timerKey);
          }

          const storedUser = roomService.getUser(user.id) || {
            id: user.id,
            username: user.username,
            avatarUrl: user.avatarUrl,
            isGuest: user.isGuest,
            isOnline: true,
            createdAt: new Date().toISOString(),
            lastActive: new Date().toISOString(),
          };

          const { state, isNewMember } = await roomService.joinRoom(
            roomId,
            storedUser,
            payload.password
          );

          if (socket.currentRoomId && socket.currentRoomId !== roomId) {
            socket.leave(socket.currentRoomId);
          }

          socket.currentRoomId = roomId;
          socket.join(roomId);

          if (isNewMember) {
            const sysMsg = roomService.addChatMessage(roomId, {
              userId: null,
              username: 'Cinema System',
              avatarUrl: null,
              content: `${storedUser.username} joined the cinema.`,
              messageType: 'system',
            });
            io.to(roomId).emit('chat:message', sysMsg);
          }

          io.to(roomId).emit('room:members_updated', {
            members: state.members,
            hostId: state.room.hostId,
          });

          cb?.({ ok: true, state });
        } catch (err: any) {
          cb?.({ ok: false, error: err.message || 'Failed to join room.' });
        }
      }
    );

    socket.on('room:leave', () => {
      if (!socket.currentRoomId) return;
      handleExplicitLeave(io, socket.currentRoomId, user.id);
      socket.leave(socket.currentRoomId);
      socket.currentRoomId = undefined;
    });

    socket.on(
      'seat:select',
      (
        payload: { seatId: string },
        cb?: (res: { ok: boolean; error?: string }) => void
      ) => {
        if (!socket.currentRoomId) return;
        try {
          const seats = roomService.claimSeat(
            socket.currentRoomId,
            user.id,
            payload.seatId
          );
          const state = roomService.getRoomState(socket.currentRoomId);
          io.to(socket.currentRoomId).emit('seat:updated', {
            seats,
            members: state?.members || [],
          });
          cb?.({ ok: true });
        } catch (err: any) {
          cb?.({ ok: false, error: err.message });
        }
      }
    );

    socket.on('seat:leave', () => {
      if (!socket.currentRoomId) return;
      try {
        const seats = roomService.releaseSeat(socket.currentRoomId, user.id);
        const state = roomService.getRoomState(socket.currentRoomId);
        io.to(socket.currentRoomId).emit('seat:updated', {
          seats,
          members: state?.members || [],
        });
      } catch {
        // ignore
      }
    });

    socket.on(
      'playback:control',
      (
        payload: {
          action: 'play' | 'pause' | 'seek' | 'next' | 'previous' | 'playItem' | 'ended';
          positionSec?: number;
          queueItemId?: string;
          expectedVersion?: number;
        },
        cb?: (res: { ok: boolean; error?: string }) => void
      ) => {
        if (!socket.currentRoomId) return;
        try {
          const prevTitle =
            roomService.getRoomState(socket.currentRoomId)?.playback.currentSong?.title;
          const result = roomService.controlPlayback(
            socket.currentRoomId,
            user.id,
            payload.action,
            payload
          );

          io.to(socket.currentRoomId).emit('playback:state', result.playback);
          io.to(socket.currentRoomId).emit('queue:updated', result.queue);
          io.to(socket.currentRoomId).emit('skip_votes:updated', result.skipVotes);

          if (
            result.trackChanged &&
            result.playback.currentSong &&
            result.playback.currentSong.title !== prevTitle
          ) {
            const sysMsg = roomService.addChatMessage(socket.currentRoomId, {
              userId: null,
              username: 'Cinema System',
              avatarUrl: null,
              content: `Now playing: ${result.playback.currentSong.title}`,
              messageType: 'system',
            });
            io.to(socket.currentRoomId).emit('chat:message', sysMsg);
          }

          cb?.({ ok: true });
        } catch (err: any) {
          cb?.({ ok: false, error: err.message });
        }
      }
    );

    socket.on(
      'queue:add',
      async (
        payload: {
          youtubeUrlOrId: string;
          title?: string;
          channelTitle?: string;
          thumbnailUrl?: string;
          durationSeconds?: number;
        },
        cb?: (res: { ok: boolean; error?: string }) => void
      ) => {
        if (!socket.currentRoomId) return;
        if (!queueLimiter.allow(`${socket.currentRoomId}:${user.id}`)) {
          cb?.({ ok: false, error: 'Slow down! Too many songs added recently.' });
          return;
        }

        try {
          const videoId = extractYouTubeVideoId(payload.youtubeUrlOrId);
          if (!videoId) {
            cb?.({ ok: false, error: 'Invalid YouTube URL or video ID.' });
            return;
          }

          let songInput = {
            youtubeId: videoId,
            title: payload.title || '',
            channelTitle: payload.channelTitle || '',
            thumbnailUrl: payload.thumbnailUrl || '',
            durationSeconds: payload.durationSeconds || 0,
          };

          if (!songInput.title) {
            const details = await getYouTubeVideoDetails(videoId);
            songInput = {
              youtubeId: details.youtubeId,
              title: details.title,
              channelTitle: details.channelTitle,
              thumbnailUrl: details.thumbnailUrl,
              durationSeconds: details.durationSeconds,
            };
          }

          const result = roomService.addSongToQueue(
            socket.currentRoomId,
            user.id,
            songInput
          );

          io.to(socket.currentRoomId).emit('queue:updated', result.queue);
          if (result.autoStarted) {
            io.to(socket.currentRoomId).emit('playback:state', result.playback);
          }

          const sysMsg = roomService.addChatMessage(socket.currentRoomId, {
            userId: null,
            username: 'Cinema System',
            avatarUrl: null,
            content: `${user.username} added "${songInput.title}" to the queue.`,
            messageType: 'system',
          });
          io.to(socket.currentRoomId).emit('chat:message', sysMsg);

          cb?.({ ok: true });
        } catch (err: any) {
          cb?.({ ok: false, error: err.message || 'Could not add song.' });
        }
      }
    );

    socket.on(
      'queue:remove',
      (
        payload: { queueItemId: string },
        cb?: (res: { ok: boolean; error?: string }) => void
      ) => {
        if (!socket.currentRoomId) return;
        try {
          const result = roomService.removeSongFromQueue(
            socket.currentRoomId,
            user.id,
            payload.queueItemId
          );
          io.to(socket.currentRoomId).emit('queue:updated', result.queue);
          if (result.changedTrack) {
            io.to(socket.currentRoomId).emit('playback:state', result.playback);
          }
          cb?.({ ok: true });
        } catch (err: any) {
          cb?.({ ok: false, error: err.message });
        }
      }
    );

    socket.on(
      'queue:reorder',
      (
        payload: { orderedIds: string[] },
        cb?: (res: { ok: boolean; error?: string }) => void
      ) => {
        if (!socket.currentRoomId) return;
        try {
          const queue = roomService.reorderQueue(
            socket.currentRoomId,
            user.id,
            payload.orderedIds
          );
          io.to(socket.currentRoomId).emit('queue:updated', queue);
          cb?.({ ok: true });
        } catch (err: any) {
          cb?.({ ok: false, error: err.message });
        }
      }
    );

    socket.on(
      'queue:vote_skip',
      (cb?: (res: { ok: boolean; error?: string }) => void) => {
        if (!socket.currentRoomId) return;
        try {
          const result = roomService.voteSkip(socket.currentRoomId, user.id);
          io.to(socket.currentRoomId).emit('skip_votes:updated', result.skipVotes);
          if (result.skipped) {
            io.to(socket.currentRoomId).emit('playback:state', result.playback);
            io.to(socket.currentRoomId).emit('queue:updated', result.queue);
            const sysMsg = roomService.addChatMessage(socket.currentRoomId, {
              userId: null,
              username: 'Cinema System',
              avatarUrl: null,
              content: 'Vote skip passed! Skipping to the next track.',
              messageType: 'system',
            });
            io.to(socket.currentRoomId).emit('chat:message', sysMsg);
          }
          cb?.({ ok: true });
        } catch (err: any) {
          cb?.({ ok: false, error: err.message });
        }
      }
    );

    socket.on(
      'chat:send',
      (
        payload: { content: string },
        cb?: (res: { ok: boolean; error?: string }) => void
      ) => {
        if (!socket.currentRoomId) return;
        const text = String(payload.content || '').trim();
        if (!text) return;

        if (!chatLimiter.allow(`${socket.currentRoomId}:${user.id}`)) {
          cb?.({ ok: false, error: 'You are sending messages too fast.' });
          return;
        }

        const storedUser = roomService.getUser(user.id);
        const msg = roomService.addChatMessage(socket.currentRoomId, {
          userId: user.id,
          username: storedUser?.username || user.username,
          avatarUrl: storedUser?.avatarUrl ?? user.avatarUrl,
          content: text,
          messageType: 'chat',
        });

        io.to(socket.currentRoomId).emit('chat:message', msg);
        cb?.({ ok: true });
      }
    );

    socket.on(
      'host:transfer',
      (
        payload: { targetUserId: string },
        cb?: (res: { ok: boolean; error?: string }) => void
      ) => {
        if (!socket.currentRoomId) return;
        try {
          const state = roomService.transferHost(
            socket.currentRoomId,
            user.id,
            payload.targetUserId
          );
          const newHost = state.members.find((m) => m.userId === payload.targetUserId);
          io.to(socket.currentRoomId).emit('room:state', state);
          const sysMsg = roomService.addChatMessage(socket.currentRoomId, {
            userId: null,
            username: 'Cinema System',
            avatarUrl: null,
            content: `${newHost?.username || 'A member'} is now the Host.`,
            messageType: 'system',
          });
          io.to(socket.currentRoomId).emit('chat:message', sysMsg);
          cb?.({ ok: true });
        } catch (err: any) {
          cb?.({ ok: false, error: err.message });
        }
      }
    );

    socket.on(
      'host:kick',
      (
        payload: { targetUserId: string },
        cb?: (res: { ok: boolean; error?: string }) => void
      ) => {
        if (!socket.currentRoomId) return;
        try {
          const { kickedUsername, state } = roomService.kickMember(
            socket.currentRoomId,
            user.id,
            payload.targetUserId
          );

          // Notify the kicked user's sockets
          for (const [, s] of io.sockets.sockets) {
            const authed = s as AuthedSocket;
            if (
              authed.user?.id === payload.targetUserId &&
              authed.currentRoomId === socket.currentRoomId
            ) {
              authed.emit('room:kicked', {
                reason: 'You were removed from the room by the Host.',
              });
              authed.leave(socket.currentRoomId);
              authed.currentRoomId = undefined;
            }
          }

          io.to(socket.currentRoomId).emit('room:state', state);
          const sysMsg = roomService.addChatMessage(socket.currentRoomId, {
            userId: null,
            username: 'Cinema System',
            avatarUrl: null,
            content: `${kickedUsername} was removed from the room.`,
            messageType: 'system',
          });
          io.to(socket.currentRoomId).emit('chat:message', sysMsg);
          cb?.({ ok: true });
        } catch (err: any) {
          cb?.({ ok: false, error: err.message });
        }
      }
    );

    socket.on(
      'host:update_settings',
      (
        payload: Record<string, any>,
        cb?: (res: { ok: boolean; error?: string }) => void
      ) => {
        if (!socket.currentRoomId) return;
        try {
          const state = roomService.updateRoomSettings(
            socket.currentRoomId,
            user.id,
            payload
          );
          io.to(socket.currentRoomId).emit('room:state', state);
          cb?.({ ok: true });
        } catch (err: any) {
          cb?.({ ok: false, error: err.message });
        }
      }
    );

    socket.on(
      'host:close_room',
      (cb?: (res: { ok: boolean; error?: string }) => void) => {
        if (!socket.currentRoomId) return;
        try {
          roomService.closeRoom(socket.currentRoomId, user.id);
          io.to(socket.currentRoomId).emit('room:closed', {
            reason: 'The Host closed the cinema room.',
          });
          cb?.({ ok: true });
        } catch (err: any) {
          cb?.({ ok: false, error: err.message });
        }
      }
    );

    socket.on('disconnect', () => {
      const roomId = socket.currentRoomId;
      if (!roomId) return;

      // Mark offline immediately, but allow 25s grace period for reconnect
      const state = roomService.setMemberOnline(roomId, user.id, false);
      if (state) {
        io.to(roomId).emit('room:members_updated', {
          members: state.members,
          hostId: state.room.hostId,
        });
      }

      const timerKey = `${roomId}:${user.id}`;
      const timer = setTimeout(() => {
        disconnectTimers.delete(timerKey);
        handleExplicitLeave(io, roomId, user.id);
      }, 25_000);
      disconnectTimers.set(timerKey, timer);
    });
  });

  return io;
}

function handleExplicitLeave(io: Server, roomId: string, userId: string): void {
  const result = roomService.leaveRoom(roomId, userId);
  if (!result.state) return;

  io.to(roomId).emit('room:state', result.state);

  if (result.leftUsername) {
    const sysMsg = roomService.addChatMessage(roomId, {
      userId: null,
      username: 'Cinema System',
      avatarUrl: null,
      content: `${result.leftUsername} left the cinema.`,
      messageType: 'system',
    });
    io.to(roomId).emit('chat:message', sysMsg);
  }

  if (result.newHostUsername) {
    const hostMsg = roomService.addChatMessage(roomId, {
      userId: null,
      username: 'Cinema System',
      avatarUrl: null,
      content: `Host left. ${result.newHostUsername} is now the Host.`,
      messageType: 'system',
    });
    io.to(roomId).emit('chat:message', hostMsg);
  }
}
