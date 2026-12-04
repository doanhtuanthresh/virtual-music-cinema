import { Html } from '@react-three/drei';
import { YouTubeSyncPlayer } from '../../features/player/YouTubeSyncPlayer';
import { PlaybackState } from '../../types';

interface CinemaScreenProps {
  playback: PlaybackState | null;
  volume: number;
  isMuted: boolean;
  audioUnlocked: boolean;
  isHost: boolean;
  onUnlockAudio: () => void;
  onTrackEnded: (expectedVersion: number) => void;
  onScreenFrameClick: () => void;
}

export function CinemaScreen({
  playback,
  volume,
  isMuted,
  audioUnlocked,
  isHost,
  onUnlockAudio,
  onTrackEnded,
  onScreenFrameClick,
}: CinemaScreenProps) {
  return (
    <group position={[0, 4.6, -12.0]}>
      {/* Outer Gold & Velvet Screen Frame */}
      <mesh
        position={[0, 0, -0.14]}
        onClick={(e) => {
          e.stopPropagation();
          onScreenFrameClick();
        }}
        onPointerOver={() => {
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <boxGeometry args={[14.9, 8.6, 0.22]} />
        <meshStandardMaterial
          color="#1a0d16"
          roughness={0.5}
          metalness={0.4}
        />
      </mesh>

      {/* Subtle Emissive Screen Border */}
      <mesh position={[0, 0, -0.02]}>
        <boxGeometry args={[14.56, 8.26, 0.06]} />
        <meshStandardMaterial
          color="#09070c"
          emissive={playback?.isPlaying ? '#581c87' : '#1e1b2e'}
          emissiveIntensity={playback?.isPlaying ? 0.55 : 0.2}
        />
      </mesh>

      {/* 16:9 YouTube IFrame Integrated into 3D Cinema Screen */}
      <Html
        transform
        position={[0, 0, 0.06]}
        distanceFactor={7.5}
        style={{
          width: '768px',
          height: '432px',
          borderRadius: '4px',
          overflow: 'hidden',
          boxShadow: '0 0 60px rgba(139, 92, 246, 0.25)',
        }}
      >
        <YouTubeSyncPlayer
          playback={playback}
          volume={volume}
          isMuted={isMuted}
          audioUnlocked={audioUnlocked}
          isHost={isHost}
          onUnlockAudio={onUnlockAudio}
          onTrackEnded={onTrackEnded}
        />
      </Html>
    </group>
  );
}
