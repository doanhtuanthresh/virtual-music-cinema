import { PerformanceMonitor } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Suspense, useEffect, useState } from 'react';
import { YouTubeSyncPlayer } from '../../features/player/YouTubeSyncPlayer';
import { useCinemaStore } from '../../stores/cinemaStore';
import { CinemaAvatars } from '../avatars/CinemaAvatars';
import { CinemaCamera } from '../cameras/CinemaCamera';
import { CinemaHall } from '../cinema/CinemaHall';
import { CinemaScreen } from '../cinema/CinemaScreen';
import { CinemaLighting } from '../lighting/CinemaLighting';
import { CinemaSeats } from '../seats/CinemaSeats';

interface CinemaSceneProps {
  currentUserId: string;
  isHost: boolean;
  onSelectSeat: (seatId: string) => void;
  onLeaveRoom: () => void;
  onTrackEnded: (expectedVersion: number) => void;
}

function checkWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

export function CinemaScene({
  currentUserId,
  isHost,
  onSelectSeat,
  onLeaveRoom,
  onTrackEnded,
}: CinemaSceneProps) {
  const seats = useCinemaStore((s) => s.seats);
  const members = useCinemaStore((s) => s.members);
  const playback = useCinemaStore((s) => s.playback);
  const cameraMode = useCinemaStore((s) => s.cameraMode);
  const graphicsMode = useCinemaStore((s) => s.graphicsMode);
  const setGraphicsMode = useCinemaStore((s) => s.setGraphicsMode);
  const volume = useCinemaStore((s) => s.volume);
  const isMuted = useCinemaStore((s) => s.isMuted);
  const audioUnlocked = useCinemaStore((s) => s.audioUnlocked);
  const unlockAudio = useCinemaStore((s) => s.unlockAudio);
  const setSelectedProfileMember = useCinemaStore((s) => s.setSelectedProfileMember);
  const setPlayerControlsOpen = useCinemaStore((s) => s.setPlayerControlsOpen);

  const [dpr, setDpr] = useState(1.25);
  const [hasWebGL, setHasWebGL] = useState(true);

  useEffect(() => {
    setHasWebGL(checkWebGLAvailable());
  }, []);

  const mySeatId =
    members.find((m) => m.userId === currentUserId)?.seatId ?? null;

  if (!hasWebGL) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#07060a] p-6">
        <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-950/30 px-4 py-2 text-xs text-amber-200">
          WebGL is not supported on this device — showing 2D Cinema Fallback.
        </div>
        <div className="aspect-video w-full max-w-4xl overflow-hidden rounded-xl border border-white/10 shadow-2xl">
          <YouTubeSyncPlayer
            playback={playback}
            volume={volume}
            isMuted={isMuted}
            audioUnlocked={audioUnlocked}
            isHost={isHost}
            onUnlockAudio={unlockAudio}
            onTrackEnded={onTrackEnded}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full bg-[#050308]">
      <Canvas
        dpr={graphicsMode === 'low' ? [0.75, 1] : [1, dpr]}
        camera={{ fov: 52, near: 0.1, far: 60, position: [0, 3.6, 7.6] }}
        gl={{
          antialias: graphicsMode === 'high',
          powerPreference: 'high-performance',
          toneMappingExposure: 1.25,
        }}
        onCreated={({ gl }) => {
          gl.toneMappingExposure = 1.25;
        }}
      >
        <color attach="background" args={['#050308']} />
        <fog attach="fog" args={['#0a0614', 18, 40]} />

        <PerformanceMonitor
          onDecline={() => {
            setDpr(0.9);
            if (graphicsMode === 'high') setGraphicsMode('low');
          }}
        />

        <Suspense fallback={null}>
          <CinemaLighting
            isPlaying={Boolean(playback?.isPlaying)}
            graphicsMode={graphicsMode}
          />
          <CinemaCamera mode={cameraMode} selectedSeatId={mySeatId} />
          <CinemaHall onExitClick={onLeaveRoom} />
          <CinemaScreen
            playback={playback}
            volume={volume}
            isMuted={isMuted}
            audioUnlocked={audioUnlocked}
            isHost={isHost}
            onUnlockAudio={unlockAudio}
            onTrackEnded={onTrackEnded}
            onScreenFrameClick={() => setPlayerControlsOpen(true)}
          />
          <CinemaSeats
            seats={seats}
            currentUserId={currentUserId}
            onSelectSeat={onSelectSeat}
          />
          <CinemaAvatars
            seats={seats}
            members={members}
            currentUserId={currentUserId}
            graphicsMode={graphicsMode}
            onAvatarClick={(member) => setSelectedProfileMember(member)}
          />
        </Suspense>
      </Canvas>
    </div>
  );
}
