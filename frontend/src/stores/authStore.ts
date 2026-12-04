import { create } from 'zustand';
import { apiRequest } from '../services/api';
import { disconnectSocket } from '../services/socket';
import { User } from '../types';

interface AuthState {
  user: User | null;
  token: string | null;
  loading: boolean;
  error: string | null;
  hydrate: () => Promise<void>;
  guestLogin: (username: string) => Promise<User>;
  register: (email: string, password: string, username: string) => Promise<User>;
  login: (email: string, password: string) => Promise<User>;
  updateProfile: (patch: { username?: string; avatarUrl?: string | null }) => Promise<void>;
  logout: () => Promise<void>;
}

const STORAGE_KEY = 'velvetscreen_auth_v1';

function saveAuth(user: User | null, token: string | null) {
  if (user && token) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ user, token }));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

function loadAuth(): { user: User | null; token: string | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { user: null, token: null };
    return JSON.parse(raw);
  } catch {
    return { user: null, token: null };
  }
}

const initial = loadAuth();

export const useAuthStore = create<AuthState>((set, get) => ({
  user: initial.user,
  token: initial.token,
  loading: false,
  error: null,

  hydrate: async () => {
    const { token } = get();
    if (!token) return;
    try {
      const { user } = await apiRequest<{ user: User }>('/api/auth/me', { token });
      saveAuth(user, token);
      set({ user });
    } catch {
      saveAuth(null, null);
      set({ user: null, token: null });
    }
  },

  guestLogin: async (username: string) => {
    set({ loading: true, error: null });
    try {
      const { user, token } = await apiRequest<{ user: User; token: string }>(
        '/api/auth/guest',
        {
          method: 'POST',
          body: JSON.stringify({ username }),
        }
      );
      saveAuth(user, token);
      set({ user, token, loading: false });
      return user;
    } catch (err: any) {
      set({ loading: false, error: err.message });
      throw err;
    }
  },

  register: async (email: string, password: string, username: string) => {
    set({ loading: true, error: null });
    try {
      const { user, token } = await apiRequest<{ user: User; token: string }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({ email, password, username }),
        }
      );
      saveAuth(user, token);
      set({ user, token, loading: false });
      return user;
    } catch (err: any) {
      set({ loading: false, error: err.message });
      throw err;
    }
  },

  login: async (email: string, password: string) => {
    set({ loading: true, error: null });
    try {
      const { user, token } = await apiRequest<{ user: User; token: string }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        }
      );
      saveAuth(user, token);
      set({ user, token, loading: false });
      return user;
    } catch (err: any) {
      set({ loading: false, error: err.message });
      throw err;
    }
  },

  updateProfile: async (patch) => {
    const { token } = get();
    if (!token) return;
    const { user, token: newToken } = await apiRequest<{ user: User; token: string }>(
      '/api/auth/me',
      {
        method: 'PATCH',
        token,
        body: JSON.stringify(patch),
      }
    );
    saveAuth(user, newToken);
    set({ user, token: newToken });
  },

  logout: async () => {
    const { token } = get();
    if (token) {
      await apiRequest('/api/auth/logout', { method: 'POST', token }).catch(() => {});
    }
    disconnectSocket();
    saveAuth(null, null);
    set({ user: null, token: null });
  },
}));
