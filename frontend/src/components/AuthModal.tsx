import { AnimatePresence, motion } from 'framer-motion';
import { Film, Sparkles, UserCheck, X } from 'lucide-react';
import { useState } from 'react';
import { useAuthStore } from '../stores/authStore';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [tab, setTab] = useState<'guest' | 'login' | 'register'>('guest');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const { guestLogin, login, register, loading } = useAuthStore();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      if (tab === 'guest') {
        await guestLogin(username.trim() || `Guest_${Math.floor(100 + Math.random() * 899)}`);
      } else if (tab === 'login') {
        await login(email.trim(), password);
      } else {
        await register(email.trim(), password, username.trim());
      }
      onSuccess?.();
      onClose();
    } catch (error: any) {
      setErr(error.message || 'Authentication failed.');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 12 }}
            className="relative w-full max-w-md overflow-hidden rounded-2xl border border-amber-500/25 bg-[#110d17] p-6 shadow-2xl"
          >
            <button
              onClick={onClose}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="mb-5 flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-red-700 to-amber-600 text-white shadow-lg">
                <Film className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  Enter VelvetScreen
                </h2>
                <p className="text-xs text-zinc-400">
                  Choose a guest pass or sign in to save history
                </p>
              </div>
            </div>

            <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-black/50 p-1">
              {(['guest', 'login', 'register'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTab(t);
                    setErr(null);
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold capitalize transition ${
                    tab === t
                      ? 'bg-gradient-to-r from-red-800 to-amber-700 text-white shadow'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {t === 'guest' ? 'Guest Pass' : t}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {(tab === 'guest' || tab === 'register') && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Display Name
                  </label>
                  <input
                    type="text"
                    required={tab === 'register'}
                    minLength={2}
                    maxLength={32}
                    placeholder="e.g. MidnightListener"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-amber-500/60"
                  />
                </div>
              )}

              {(tab === 'login' || tab === 'register') && (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                      Email
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-amber-500/60"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-amber-500/60"
                    />
                  </div>
                </>
              )}

              {err && (
                <div className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200">
                  {err}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-red-700 via-red-600 to-amber-600 py-3 text-sm font-semibold text-white shadow-lg transition hover:brightness-110 disabled:opacity-50"
              >
                {tab === 'guest' ? (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>{loading ? 'Preparing Ticket...' : 'Continue as Guest'}</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="h-4 w-4" />
                    <span>
                      {loading
                        ? 'Signing in...'
                        : tab === 'login'
                        ? 'Sign In'
                        : 'Create Account'}
                    </span>
                  </>
                )}
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
