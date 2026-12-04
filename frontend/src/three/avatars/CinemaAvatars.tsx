import { Html } from '@react-three/drei';
import { useMemo } from 'react';
import { GraphicsMode, RoomMember, Seat } from '../../types';
import { SEAT_POSITION_MAP } from '../seats/seatLayout';

interface CinemaAvatarsProps {
  seats: Seat[];
  members: RoomMember[];
  currentUserId: string;
  graphicsMode: GraphicsMode;
  onAvatarClick: (member: RoomMember) => void;
}

const AVATAR_COLORS = [
  '#e11d48',
  '#7c3aed',
  '#f59e0b',
  '#06b6d4',
  '#10b981',
  '#ec4899',
  '#6366f1',
];

function colorForUser(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function CinemaAvatars({
  seats,
  members,
  currentUserId,
  graphicsMode,
  onAvatarClick,
}: CinemaAvatarsProps) {
  const memberMap = useMemo(() => {
    const m = new Map<string, RoomMember>();
    members.forEach((mem) => m.set(mem.userId, mem));
    return m;
  }, [members]);

  const occupiedSeats = useMemo(() => {
    const list = seats.filter((s) => s.userId !== null);
    // In low graphics mode, cap rendered 3D avatars to 18 (always keeping self & host)
    if (graphicsMode === 'low' && list.length > 18) {
      return list
        .sort((a, b) => {
          if (a.userId === currentUserId || a.isHost) return -1;
          if (b.userId === currentUserId || b.isHost) return 1;
          return 0;
        })
        .slice(0, 18);
    }
    return list;
  }, [seats, graphicsMode, currentUserId]);

  return (
    <group>
      {occupiedSeats.map((seat) => {
        const pos = SEAT_POSITION_MAP.get(seat.seatId);
        if (!pos || !seat.userId) return null;

        const member = memberMap.get(seat.userId);
        const bodyColor = colorForUser(seat.userId);
        const [x, y, z] = pos.position;
        const isSelf = seat.userId === currentUserId;

        return (
          <group
            key={seat.seatId}
            position={[x, y, z]}
            onClick={(e) => {
              e.stopPropagation();
              if (member) onAvatarClick(member);
            }}
            onPointerOver={() => {
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto';
            }}
          >
            {/* Torso */}
            <mesh position={[0, 0.62, 0.05]}>
              <cylinderGeometry args={[0.16, 0.21, 0.44, 10]} />
              <meshStandardMaterial color={bodyColor} roughness={0.6} />
            </mesh>

            {/* Head */}
            <mesh position={[0, 0.98, 0.05]}>
              <sphereGeometry args={[0.15, 12, 12]} />
              <meshStandardMaterial color="#f5d0b5" roughness={0.7} />
            </mesh>

            {/* Stylized Headphones */}
            <mesh position={[0, 1.01, 0.05]} rotation={[0, 0, Math.PI / 2]}>
              <torusGeometry args={[0.16, 0.024, 6, 14, Math.PI]} />
              <meshStandardMaterial color="#18181b" metalness={0.6} roughness={0.3} />
            </mesh>

            {/* Host Golden Crown */}
            {seat.isHost && (
              <mesh position={[0, 1.22, 0.05]}>
                <octahedronGeometry args={[0.075, 0]} />
                <meshStandardMaterial
                  color="#fbbf24"
                  emissive="#f59e0b"
                  emissiveIntensity={1.6}
                  metalness={0.8}
                />
              </mesh>
            )}

            {/* Floating Username Tag */}
            <Html position={[0, 1.42, 0.05]} center distanceFactor={11} zIndexRange={[20, 0]}>
              <div
                className={`pointer-events-none flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium shadow-md backdrop-blur-sm ${
                  seat.isHost
                    ? 'border border-amber-400/60 bg-amber-950/85 text-amber-200'
                    : isSelf
                    ? 'border border-red-400/60 bg-red-950/85 text-red-100'
                    : 'border border-white/15 bg-black/75 text-zinc-200'
                }`}
              >
                {seat.isHost && <span className="text-amber-400">★</span>}
                <span>{seat.username || 'Guest'}</span>
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}
