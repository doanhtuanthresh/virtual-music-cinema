import { Float, Sparkles as DreiSparkles } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { motion } from 'framer-motion';
import {
  Armchair,
  Film,
  Headphones,
  MessageSquare,
  Play,
  Radio,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthModal } from '../components/AuthModal';
import { useAuthStore } from '../stores/authStore';

function HeroBackdrop3D() {
  return (
    <Canvas camera={{ position: [0, 1.5, 6], fov: 50 }} dpr={[1, 1.25]}>
      <color attach="background" args={['#06040a']} />
      <ambientLight intensity={0.35} />
      <pointLight position={[0, 3, 2]} intensity={3} color="#d97706" />
      <pointLight position={[-4, 1, -2]} intensity={2.5} color="#7c3aed" />
      <DreiSparkles count={70} scale={10} size={2} speed={0.3} color="#fbbf24" />
      <Float speed={1.5} rotationIntensity={0.2} floatIntensity={0.4}>
        {/* Stylized floating cinema screen frame */}
        <mesh position={[0, 0.3, -1]}>
          <boxGeometry args={[5.6, 3.15, 0.12]} />
          <meshStandardMaterial
            color="#1b0c18"
            emissive="#4c1d95"
            emissiveIntensity={0.45}
            metalness={0.5}
            roughness={0.3}
          />
        </mesh>
      </Float>
    </Canvas>
  );
}

export function LandingPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const [authOpen, setAuthOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');

  const handleEnterDashboard = () => {
    if (user) {
      navigate('/dashboard');
    } else {
      setAuthOpen(true);
    }
  };

  const handleQuickJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    if (user) {
      navigate(`/room/${code}`);
    } else {
      setAuthOpen(true);
    }
  };

  return (
    <div className="min-h-screen bg-[#07060a] text-zinc-100">
      {/* Top Navbar */}
      <header className="fixed inset-x-0 top-0 z-30 border-b border-white/5 bg-[#07060a]/75 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-red-700 to-amber-600 shadow-lg">
              <Film className="h-5 w-5 text-white" />
            </div>
            <span className="font-display text-lg font-bold tracking-wide text-white">
              VelvetScreen
            </span>
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <button
                onClick={() => navigate('/dashboard')}
                className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
              >
                Open Lobby ({user.username})
              </button>
            ) : (
              <button
                onClick={() => setAuthOpen(true)}
                className="rounded-xl bg-gradient-to-r from-red-700 to-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-lg transition hover:brightness-110"
              >
                Sign In / Guest Pass
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section with 3D Backdrop */}
      <section className="relative flex min-h-[88vh] items-center justify-center overflow-hidden pt-20">
        <div className="pointer-events-none absolute inset-0 opacity-65">
          <HeroBackdrop3D />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#07060a]/40 via-transparent to-[#07060a]" />

        <div className="relative z-10 mx-auto max-w-4xl px-6 text-center">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-950/40 px-4 py-1.5 text-xs font-medium uppercase tracking-[0.2em] text-amber-300 backdrop-blur">
              <Radio className="h-3.5 w-3.5 text-red-400" />
              3D Multiplayer YouTube Cinema
            </span>

            <h1 className="mt-6 font-display text-4xl font-bold leading-tight text-white sm:text-6xl">
              Take Your Seat.{' '}
              <span className="bg-gradient-to-r from-amber-300 via-amber-500 to-red-500 bg-clip-text text-transparent">
                Listen Together.
              </span>
            </h1>

            <p className="mx-auto mt-5 max-w-2xl text-base text-zinc-300 sm:text-lg">
              Step into an atmospheric 3D movie theater with friends. Pick a velvet
              seat, queue YouTube music videos on the giant screen, and experience
              synchronized playback with live chat.
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
              <button
                onClick={handleEnterDashboard}
                className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-700 via-red-600 to-amber-600 px-7 py-3.5 text-sm font-semibold text-white shadow-2xl shadow-red-950/50 transition hover:scale-[1.02] hover:brightness-110"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Create or Browse Rooms</span>
              </button>

              <form onSubmit={handleQuickJoin} className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Enter Room ID (e.g. CINE8X2K)"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  className="w-56 rounded-xl border border-white/15 bg-black/60 px-4 py-3.5 text-sm uppercase text-white placeholder-zinc-500 outline-none backdrop-blur focus:border-amber-500/60"
                />
                <button
                  type="submit"
                  className="rounded-xl border border-white/15 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
                >
                  Join
                </button>
              </form>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="grid gap-6 md:grid-cols-4">
          {[
            {
              icon: Armchair,
              title: 'Interactive 3D Seats',
              desc: 'Click any velvet seat in the 3D hall to sit with friends and view from your seat.',
            },
            {
              icon: Headphones,
              title: 'Synced YouTube Screen',
              desc: 'Authoritative server clock keeps every listener in sync with automatic drift correction.',
            },
            {
              icon: Users,
              title: 'Shared Queue & Votes',
              desc: 'Everyone can search YouTube, queue tracks, and vote to skip with Host controls.',
            },
            {
              icon: MessageSquare,
              title: 'Live Cinema Chat',
              desc: 'Real-time chat with system announcements, member list, and instant invite links.',
            },
          ].map((f, i) => (
            <div
              key={i}
              className="rounded-2xl border border-white/10 bg-[#110d17]/80 p-6 transition hover:border-amber-500/30"
            >
              <f.icon className="mb-4 h-7 w-7 text-amber-400" />
              <h3 className="font-semibold text-white">{f.title}</h3>
              <p className="mt-2 text-sm text-zinc-400">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-white/5 py-8 text-center text-xs text-zinc-500">
        VelvetScreen — 3D Virtual Music Cinema • Powered by Three.js, Socket.IO &
        YouTube IFrame API
      </footer>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={() => {
          const code = joinCode.trim().toUpperCase();
          navigate(code ? `/room/${code}` : '/dashboard');
        }}
      />
    </div>
  );
}
