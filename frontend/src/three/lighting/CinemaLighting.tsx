import { useFrame } from '@react-three/fiber';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { GraphicsMode } from '../../types';

interface CinemaLightingProps {
  isPlaying: boolean;
  graphicsMode: GraphicsMode;
}

export function CinemaLighting({ isPlaying, graphicsMode }: CinemaLightingProps) {
  const particlesRef = useRef<THREE.Points>(null);

  const particlePositions = useMemo(() => {
    const count = graphicsMode === 'high' ? 180 : 60;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 16;
      arr[i * 3 + 1] = 0.8 + Math.random() * 8;
      arr[i * 3 + 2] = -10 + Math.random() * 18;
    }
    return arr;
  }, [graphicsMode]);

  useFrame(({ clock }) => {
    if (particlesRef.current) {
      particlesRef.current.rotation.y = clock.getElapsedTime() * 0.015;
    }
  });

  return (
    <>
      <ambientLight intensity={0.28} color="#2b1938" />

      {/* Warm Sconce Fill Lights */}
      <pointLight position={[-8.6, 3.8, -4]} intensity={1.8} distance={14} color="#f59e0b" />
      <pointLight position={[8.6, 3.8, -4]} intensity={1.8} distance={14} color="#f59e0b" />
      <pointLight position={[-8.6, 4.2, 4]} intensity={1.4} distance={14} color="#d97706" />
      <pointLight position={[8.6, 4.2, 4]} intensity={1.4} distance={14} color="#d97706" />

      {/* Subtle Purple Ceiling Accent */}
      <pointLight position={[0, 8.8, 1]} intensity={1.2} distance={18} color="#7c3aed" />

      {/* Screen Glow onto Stage & Front Rows */}
      <pointLight
        position={[0, 4.6, -9.5]}
        intensity={isPlaying ? 4.2 : 1.5}
        distance={22}
        color={isPlaying ? '#a78bfa' : '#4c1d95'}
      />

      {/* Projector Light Beam Cone */}
      <mesh position={[0, 6.2, -1]} rotation={[Math.PI / 2 - 0.14, 0, 0]}>
        <coneGeometry args={[4.5, 19, 16, 1, true]} />
        <meshBasicMaterial
          color="#a855f7"
          transparent
          opacity={isPlaying ? 0.038 : 0.015}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Atmospheric Dust Particles */}
      <points ref={particlesRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={particlePositions.length / 3}
            array={particlePositions}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial
          size={0.045}
          color="#fde68a"
          transparent
          opacity={0.35}
          depthWrite={false}
        />
      </points>

      {graphicsMode === 'high' && (
        <EffectComposer multisampling={0}>
          <Bloom
            intensity={0.45}
            luminanceThreshold={0.75}
            luminanceSmoothing={0.4}
            mipmapBlur
          />
        </EffectComposer>
      )}
    </>
  );
}
