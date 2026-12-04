import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { frontendEnv } from './config/env';
import { CinemaRoomPage } from './pages/CinemaRoomPage';
import { DashboardPage } from './pages/DashboardPage';
import { LandingPage } from './pages/LandingPage';
import { useAuthStore } from './stores/authStore';

export function App() {
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    if (frontendEnv.missingRequired.length === 0) {
      hydrate();
    }
  }, [hydrate]);

  if (frontendEnv.missingRequired.length > 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#07060a] p-6 text-center text-zinc-100">
        <div className="max-w-lg rounded-2xl border border-red-500/40 bg-[#120d17] p-6 shadow-2xl">
          <h1 className="font-display text-xl font-bold text-red-400">
            Production Configuration Incomplete
          </h1>
          <p className="mt-2 text-sm text-zinc-300">
            The following required frontend environment variables are not set:
          </p>
          <ul className="mt-3 space-y-1 font-mono text-xs text-amber-300">
            {frontendEnv.missingRequired.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-zinc-400">
            Add them in Vercel Project Settings → Environment Variables and redeploy.
          </p>
        </div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/room/:roomId" element={<CinemaRoomPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
