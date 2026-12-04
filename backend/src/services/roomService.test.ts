import { describe, expect, it } from 'vitest';
import { roomService } from './roomService.js';
import { User } from '../types/index.js';

function makeUser(id: string, username: string): User {
  const now = new Date().toISOString();
  return {
    id,
    username,
    avatarUrl: null,
    isGuest: true,
    isOnline: true,
    createdAt: now,
    lastActive: now,
  };
}

describe('RoomService Core Multiplayer & Sync Guarantees', () => {
  it('creates room, enforces atomic seat claims, and prevents double-booking', async () => {
    const host = makeUser('u-host-1', 'HostAlice');
    const guest = makeUser('u-guest-1', 'GuestBob');
    roomService.upsertUser(host);
    roomService.upsertUser(guest);

    const created = await roomService.createRoom(host, {
      name: 'Test Cinema',
      isPublic: true,
    });
    const roomId = created.room.id;

    await roomService.joinRoom(roomId, guest);

    // Host claims B5
    const seatsAfterHost = roomService.claimSeat(roomId, host.id, 'B5');
    expect(seatsAfterHost.find((s) => s.seatId === 'B5')?.userId).toBe(host.id);

    // Guest cannot claim occupied B5
    expect(() => roomService.claimSeat(roomId, guest.id, 'B5')).toThrow(
      /already occupied/i
    );

    // Guest claims B6, then moves to C1 -> B6 is released
    roomService.claimSeat(roomId, guest.id, 'B6');
    const seatsAfterMove = roomService.claimSeat(roomId, guest.id, 'C1');
    expect(seatsAfterMove.find((s) => s.seatId === 'B6')?.userId).toBeNull();
    expect(seatsAfterMove.find((s) => s.seatId === 'C1')?.userId).toBe(guest.id);
  });

  it('enforces host playback permissions, queue sync, vote skip, and auto host transfer', async () => {
    const host = makeUser('u-host-2', 'HostCarol');
    const member1 = makeUser('u-mem-1', 'Dave');
    const member2 = makeUser('u-mem-2', 'Eve');
    [host, member1, member2].forEach((u) => roomService.upsertUser(u));

    const created = await roomService.createRoom(host, {
      name: 'Sync Party',
      isPublic: false,
      password: 'secret',
      allowMemberControl: false,
      voteSkipEnabled: true,
    });
    const roomId = created.room.id;

    // Wrong password rejected
    await expect(roomService.joinRoom(roomId, member1, 'wrong')).rejects.toThrow();

    // Correct password succeeds
    await roomService.joinRoom(roomId, member1, 'secret');
    await roomService.joinRoom(roomId, member2, 'secret');

    // Multiple users add songs
    const first = roomService.addSongToQueue(roomId, host.id, {
      youtubeId: 'dQw4w9WgXcQ',
      title: 'Track One',
      channelTitle: 'Channel A',
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      durationSeconds: 212,
    });
    expect(first.autoStarted).toBe(true);
    expect(first.playback.isPlaying).toBe(true);

    roomService.addSongToQueue(roomId, member1.id, {
      youtubeId: '5qap5aO4i9A',
      title: 'Track Two',
      channelTitle: 'Channel B',
      thumbnailUrl: 'https://i.ytimg.com/vi/5qap5aO4i9A/hqdefault.jpg',
      durationSeconds: 300,
    });

    // Non-host cannot pause
    expect(() => roomService.controlPlayback(roomId, member1.id, 'pause')).toThrow(
      /only the host/i
    );

    // Host can pause & seek
    const paused = roomService.controlPlayback(roomId, host.id, 'pause');
    expect(paused.playback.isPlaying).toBe(false);

    // Vote skip: 3 online members -> ceil(3/2) = 2 votes required
    const v1 = roomService.voteSkip(roomId, member1.id);
    expect(v1.skipped).toBe(false);
    const v2 = roomService.voteSkip(roomId, member2.id);
    expect(v2.skipped).toBe(true);
    expect(v2.playback.currentYoutubeId).toBe('5qap5aO4i9A');

    // Host leaves -> automatic host transfer & queue preserved
    const leaveRes = roomService.leaveRoom(roomId, host.id);
    expect(leaveRes.newHostId).toBe(member1.id);
    expect(leaveRes.state?.queue.length).toBeGreaterThan(0);
  });
});
