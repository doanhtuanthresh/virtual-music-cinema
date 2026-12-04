import { Html } from '@react-three/drei';
import { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Seat } from '../../types';
import { CINEMA_SEAT_POSITIONS } from './seatLayout';

interface CinemaSeatsProps {
  seats: Seat[];
  currentUserId: string;
  onSelectSeat: (seatId: string) => void;
}

const COLOR_AVAILABLE = new THREE.Color('#a4133c');
const COLOR_HOVERED = new THREE.Color('#f59e0b');
const COLOR_OCCUPIED = new THREE.Color('#4a4368');
const COLOR_HOST = new THREE.Color('#b45309');
const COLOR_SELF = new THREE.Color('#dc2626');
const COLOR_ARMREST = new THREE.Color('#2b2433');

export function CinemaSeats({
  seats,
  currentUserId,
  onSelectSeat,
}: CinemaSeatsProps) {
  const cushionRef = useRef<THREE.InstancedMesh>(null);
  const backRef = useRef<THREE.InstancedMesh>(null);
  const armLeftRef = useRef<THREE.InstancedMesh>(null);
  const armRightRef = useRef<THREE.InstancedMesh>(null);

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const seatMap = useMemo(() => {
    const m = new Map<string, Seat>();
    seats.forEach((s) => m.set(s.seatId, s));
    return m;
  }, [seats]);

  // Set static transforms once
  useEffect(() => {
    const dummy = new THREE.Object3D();
    CINEMA_SEAT_POSITIONS.forEach((pos, idx) => {
      const [x, y, z] = pos.position;

      // Seat cushion
      dummy.position.set(x, y + 0.28, z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      cushionRef.current?.setMatrixAt(idx, dummy.matrix);

      // Backrest (slightly reclined)
      dummy.position.set(x, y + 0.72, z + 0.28);
      dummy.rotation.set(0.14, 0, 0);
      dummy.updateMatrix();
      backRef.current?.setMatrixAt(idx, dummy.matrix);

      // Left armrest
      dummy.position.set(x - 0.36, y + 0.44, z + 0.04);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      armLeftRef.current?.setMatrixAt(idx, dummy.matrix);

      // Right armrest
      dummy.position.set(x + 0.36, y + 0.44, z + 0.04);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      armRightRef.current?.setMatrixAt(idx, dummy.matrix);

      armLeftRef.current?.setColorAt(idx, COLOR_ARMREST);
      armRightRef.current?.setColorAt(idx, COLOR_ARMREST);
    });

    if (cushionRef.current) cushionRef.current.instanceMatrix.needsUpdate = true;
    if (backRef.current) backRef.current.instanceMatrix.needsUpdate = true;
    if (armLeftRef.current) {
      armLeftRef.current.instanceMatrix.needsUpdate = true;
      if (armLeftRef.current.instanceColor)
        armLeftRef.current.instanceColor.needsUpdate = true;
    }
    if (armRightRef.current) {
      armRightRef.current.instanceMatrix.needsUpdate = true;
      if (armRightRef.current.instanceColor)
        armRightRef.current.instanceColor.needsUpdate = true;
    }
  }, []);

  // Update instance colors when seats or hover changes
  useEffect(() => {
    CINEMA_SEAT_POSITIONS.forEach((pos, idx) => {
      const seat = seatMap.get(pos.seatId);
      let color = COLOR_AVAILABLE;

      if (seat?.userId === currentUserId) {
        color = COLOR_SELF;
      } else if (seat?.isHost) {
        color = COLOR_HOST;
      } else if (seat?.userId) {
        color = COLOR_OCCUPIED;
      } else if (hoveredIdx === idx) {
        color = COLOR_HOVERED;
      }

      cushionRef.current?.setColorAt(idx, color);
      backRef.current?.setColorAt(idx, color);
    });

    if (cushionRef.current?.instanceColor) {
      cushionRef.current.instanceColor.needsUpdate = true;
    }
    if (backRef.current?.instanceColor) {
      backRef.current.instanceColor.needsUpdate = true;
    }
  }, [seatMap, currentUserId, hoveredIdx]);

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.instanceId !== undefined) {
      setHoveredIdx(e.instanceId);
      const seatPos = CINEMA_SEAT_POSITIONS[e.instanceId];
      const seat = seatMap.get(seatPos.seatId);
      document.body.style.cursor =
        !seat?.userId || seat.userId === currentUserId ? 'pointer' : 'not-allowed';
    }
  };

  const handlePointerOut = () => {
    setHoveredIdx(null);
    document.body.style.cursor = 'auto';
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    const seatPos = CINEMA_SEAT_POSITIONS[e.instanceId];
    onSelectSeat(seatPos.seatId);
  };

  const hoveredPos =
    hoveredIdx !== null ? CINEMA_SEAT_POSITIONS[hoveredIdx] : null;
  const hoveredSeat = hoveredPos ? seatMap.get(hoveredPos.seatId) : null;

  return (
    <group>
      <instancedMesh
        ref={cushionRef}
        args={[undefined, undefined, CINEMA_SEAT_POSITIONS.length]}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <boxGeometry args={[0.64, 0.22, 0.6]} />
        <meshStandardMaterial
          roughness={0.55}
          metalness={0.08}
          emissive="#2a0a14"
          emissiveIntensity={0.35}
        />
      </instancedMesh>

      <instancedMesh
        ref={backRef}
        args={[undefined, undefined, CINEMA_SEAT_POSITIONS.length]}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <boxGeometry args={[0.64, 0.78, 0.16]} />
        <meshStandardMaterial
          roughness={0.55}
          metalness={0.08}
          emissive="#2a0a14"
          emissiveIntensity={0.35}
        />
      </instancedMesh>

      <instancedMesh
        ref={armLeftRef}
        args={[undefined, undefined, CINEMA_SEAT_POSITIONS.length]}
      >
        <boxGeometry args={[0.09, 0.24, 0.56]} />
        <meshStandardMaterial roughness={0.5} metalness={0.3} />
      </instancedMesh>

      <instancedMesh
        ref={armRightRef}
        args={[undefined, undefined, CINEMA_SEAT_POSITIONS.length]}
      >
        <boxGeometry args={[0.09, 0.24, 0.56]} />
        <meshStandardMaterial roughness={0.5} metalness={0.3} />
      </instancedMesh>

      {hoveredPos && (
        <Html
          position={[
            hoveredPos.position[0],
            hoveredPos.position[1] + 1.45,
            hoveredPos.position[2],
          ]}
          center
          zIndexRange={[20, 0]}
        >
          <div className="pointer-events-none whitespace-nowrap rounded-lg border border-amber-500/40 bg-black/90 px-2.5 py-1 text-xs shadow-xl">
            <span className="font-semibold text-amber-300">
              Seat {hoveredPos.seatId}
            </span>{' '}
            <span className="text-zinc-300">
              {hoveredSeat?.userId
                ? hoveredSeat.userId === currentUserId
                  ? '(Your Seat)'
                  : `• ${hoveredSeat.username}`
                : '• Click to sit'}
            </span>
          </div>
        </Html>
      )}
    </group>
  );
}
