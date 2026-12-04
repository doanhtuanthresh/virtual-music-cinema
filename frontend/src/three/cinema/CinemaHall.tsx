import { Html } from '@react-three/drei';
import { useState } from 'react';

interface CinemaHallProps {
  onExitClick: () => void;
}

const SCONCE_Z = [-7, -2.5, 2, 6.5];

export function CinemaHall({ onExitClick }: CinemaHallProps) {
  const [exitHovered, setExitHovered] = useState(false);

  return (
    <group>
      {/* Main Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[22, 28]} />
        <meshStandardMaterial color="#09070d" roughness={0.9} metalness={0.1} />
      </mesh>

      {/* Terraced Seating Risers */}
      {[
        { z: -4.0, y: 0.125, h: 0.25 },
        { z: -1.2, y: 0.325, h: 0.65 },
        { z: 1.6, y: 0.525, h: 1.05 },
        { z: 4.4, y: 0.725, h: 1.45 },
      ].map((riser, idx) => (
        <mesh key={idx} position={[0, riser.y, riser.z]} receiveShadow>
          <boxGeometry args={[15.5, riser.h, 2.75]} />
          <meshStandardMaterial color="#120b14" roughness={0.85} />
        </mesh>
      ))}

      {/* Central Red Velvet Aisle Runner */}
      <mesh position={[0, 0.02, -5.5]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.9, 16]} />
        <meshStandardMaterial color="#4a0918" roughness={0.95} />
      </mesh>

      {/* Aisle Warm Amber Strip Lights */}
      {[-0.92, 0.92].map((x, idx) => (
        <mesh key={idx} position={[x, 0.03, -2]}>
          <boxGeometry args={[0.04, 0.02, 16]} />
          <meshStandardMaterial
            color="#f59e0b"
            emissive="#f59e0b"
            emissiveIntensity={1.6}
          />
        </mesh>
      ))}

      {/* Stage Platform under Screen */}
      <mesh position={[0, 0.25, -11.4]} receiveShadow>
        <boxGeometry args={[17, 0.5, 3.2]} />
        <meshStandardMaterial color="#160912" roughness={0.7} metalness={0.2} />
      </mesh>
      {/* Gold Stage Lip */}
      <mesh position={[0, 0.51, -9.82]}>
        <boxGeometry args={[17, 0.04, 0.08]} />
        <meshStandardMaterial
          color="#d4af37"
          emissive="#d4af37"
          emissiveIntensity={0.4}
          metalness={0.8}
          roughness={0.3}
        />
      </mesh>

      {/* Left & Right Velvet Curtains flanking the 16:9 Screen */}
      {[-8.1, 8.1].map((x, idx) => (
        <mesh key={idx} position={[x, 4.7, -11.8]}>
          <boxGeometry args={[1.6, 8.6, 0.6]} />
          <meshStandardMaterial color="#450a18" roughness={0.92} />
        </mesh>
      ))}

      {/* Back Wall behind screen */}
      <mesh position={[0, 5, -12.6]}>
        <planeGeometry args={[22, 12]} />
        <meshStandardMaterial color="#07050a" roughness={0.95} />
      </mesh>

      {/* Side Walls */}
      {[-9.5, 9.5].map((x, idx) => (
        <mesh
          key={idx}
          position={[x, 5, -1]}
          rotation={[0, idx === 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
        >
          <planeGeometry args={[26, 11]} />
          <meshStandardMaterial color="#100a14" roughness={0.9} />
        </mesh>
      ))}

      {/* Acoustic Wall Panels & Warm Amber Sconces */}
      {SCONCE_Z.map((z, idx) => (
        <group key={idx}>
          {[-9.35, 9.35].map((x, side) => (
            <group key={side} position={[x, 3.6, z]}>
              <mesh>
                <boxGeometry args={[0.15, 1.4, 0.9]} />
                <meshStandardMaterial color="#1d1122" roughness={0.8} />
              </mesh>
              <mesh position={[side === 0 ? 0.1 : -0.1, 0, 0]}>
                <boxGeometry args={[0.06, 0.45, 0.16]} />
                <meshStandardMaterial
                  color="#fbbf24"
                  emissive="#f59e0b"
                  emissiveIntensity={2.2}
                />
              </mesh>
            </group>
          ))}
        </group>
      ))}

      {/* Ceiling */}
      <mesh position={[0, 9.8, -1]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[22, 26]} />
        <meshStandardMaterial color="#060409" roughness={0.95} />
      </mesh>

      {/* Ceiling Subtle Purple & Gold Trim Beams */}
      {[-8, -3, 2, 7].map((z, idx) => (
        <mesh key={idx} position={[0, 9.65, z]}>
          <boxGeometry args={[19, 0.15, 0.25]} />
          <meshStandardMaterial
            color="#2e1065"
            emissive="#6d28d9"
            emissiveIntensity={0.45}
          />
        </mesh>
      ))}

      {/* Back Wall */}
      <mesh position={[0, 5, 10.5]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[22, 11]} />
        <meshStandardMaterial color="#0b0810" roughness={0.95} />
      </mesh>

      {/* Interactive Exit Doorway (Back Right) */}
      <group
        position={[7.6, 1.8, 9.8]}
        onClick={(e) => {
          e.stopPropagation();
          onExitClick();
        }}
        onPointerOver={() => {
          setExitHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setExitHovered(false);
          document.body.style.cursor = 'auto';
        }}
      >
        <mesh>
          <boxGeometry args={[1.6, 3.0, 0.2]} />
          <meshStandardMaterial color={exitHovered ? '#3b0a18' : '#180c14'} />
        </mesh>
        <mesh position={[0, 1.75, 0.05]}>
          <boxGeometry args={[0.9, 0.34, 0.12]} />
          <meshStandardMaterial
            color="#ef4444"
            emissive="#ef4444"
            emissiveIntensity={exitHovered ? 3.2 : 1.8}
          />
        </mesh>
        {exitHovered && (
          <Html position={[0, 2.3, 0]} center zIndexRange={[20, 0]}>
            <div className="whitespace-nowrap rounded-md bg-black/85 px-2.5 py-1 text-xs font-medium text-red-300 border border-red-500/40 shadow-lg">
              Leave Cinema Room
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}
