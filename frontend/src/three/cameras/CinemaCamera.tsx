import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { CameraMode } from '../../types';
import { SEAT_POSITION_MAP } from '../seats/seatLayout';

interface CinemaCameraProps {
  mode: CameraMode;
  selectedSeatId: string | null;
}

const SCREEN_TARGET = new THREE.Vector3(0, 4.4, -12);
const AUDIENCE_POS = new THREE.Vector3(0, 3.6, 7.6);

export function CinemaCamera({ mode, selectedSeatId }: CinemaCameraProps) {
  const { camera } = useThree();
  const desiredPos = useRef(new THREE.Vector3(0, 3.6, 7.6));
  const desiredLook = useRef(new THREE.Vector3(0, 4.4, -12));
  const transitioning = useRef(false);

  useEffect(() => {
    transitioning.current = true;
    if (mode === 'audience') {
      desiredPos.current.copy(AUDIENCE_POS);
      desiredLook.current.copy(SCREEN_TARGET);
    } else if (mode === 'seat' && selectedSeatId) {
      const seat = SEAT_POSITION_MAP.get(selectedSeatId);
      if (seat) {
        desiredPos.current.set(
          seat.position[0],
          seat.position[1] + 1.35,
          seat.position[2] - 0.1
        );
        desiredLook.current.copy(SCREEN_TARGET);
      } else {
        desiredPos.current.copy(AUDIENCE_POS);
      }
    }
  }, [mode, selectedSeatId]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);

    if (mode === 'cinematic') {
      const t = clock.getElapsedTime() * 0.22;
      desiredPos.current.set(
        Math.sin(t) * 5.8,
        3.2 + Math.sin(t * 0.7) * 0.9,
        6.2 + Math.cos(t * 0.5) * 1.8
      );
      camera.position.lerp(desiredPos.current, dt * 1.8);
      camera.lookAt(SCREEN_TARGET);
      return;
    }

    if (mode === 'audience' || mode === 'seat') {
      camera.position.lerp(desiredPos.current, dt * 3.5);
      camera.lookAt(desiredLook.current);
      if (camera.position.distanceTo(desiredPos.current) < 0.02) {
        transitioning.current = false;
      }
    }
  });

  if (mode === 'free') {
    return (
      <OrbitControls
        makeDefault
        target={[0, 4.2, -10]}
        enableDamping
        dampingFactor={0.07}
        minDistance={3}
        maxDistance={19}
        maxPolarAngle={Math.PI / 2 - 0.06}
        minPolarAngle={0.25}
        minAzimuthAngle={-Math.PI / 2.3}
        maxAzimuthAngle={Math.PI / 2.3}
      />
    );
  }

  return null;
}
