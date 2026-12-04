import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { isSupabaseConfigured } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';
import { requireAuth, signAppToken } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { roomService } from '../services/roomService.js';
import { User } from '../types/index.js';

const router = Router();

// In-memory/local credentials store when Supabase Auth is not configured
const localAccounts = new Map<
  string,
  { id: string; email: string; passwordHash: string }
>();

const guestSchema = z.object({
  username: z.string().trim().min(2).max(32),
  avatarUrl: z.string().url().nullable().optional(),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(72),
  username: z.string().trim().min(2).max(32),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const updateProfileSchema = z.object({
  username: z.string().trim().min(2).max(32).optional(),
  avatarUrl: z.string().nullable().optional(),
});

router.post('/guest', authRateLimiter, (req, res) => {
  const parsed = guestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Username must be between 2 and 32 characters.' });
    return;
  }

  const now = new Date().toISOString();
  const user: User = {
    id: crypto.randomUUID(),
    username: parsed.data.username,
    avatarUrl: parsed.data.avatarUrl ?? null,
    isGuest: true,
    isOnline: true,
    createdAt: now,
    lastActive: now,
  };

  roomService.upsertUser(user);
  const token = signAppToken({
    id: user.id,
    username: user.username,
    avatarUrl: user.avatarUrl,
    isGuest: true,
  });

  res.status(201).json({ user, token });
});

router.post('/register', authRateLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid registration details.' });
    return;
  }

  const { email, password, username } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  if (isSupabaseConfigured && supabaseAdmin) {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      user_metadata: { username },
    });
    if (error || !data.user) {
      res.status(400).json({ error: error?.message || 'Registration failed.' });
      return;
    }
    const now = new Date().toISOString();
    const user: User = {
      id: data.user.id,
      username,
      avatarUrl: null,
      isGuest: false,
      isOnline: true,
      createdAt: now,
      lastActive: now,
    };
    roomService.upsertUser(user);
    const token = signAppToken({
      id: user.id,
      username: user.username,
      avatarUrl: null,
      isGuest: false,
    });
    res.status(201).json({ user, token });
    return;
  }

  if (localAccounts.has(normalizedEmail)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const id = crypto.randomUUID();
  const passwordHash = await bcrypt.hash(password, 10);
  localAccounts.set(normalizedEmail, { id, email: normalizedEmail, passwordHash });

  const now = new Date().toISOString();
  const user: User = {
    id,
    username,
    avatarUrl: null,
    isGuest: false,
    isOnline: true,
    createdAt: now,
    lastActive: now,
  };
  roomService.upsertUser(user);
  const token = signAppToken({
    id: user.id,
    username: user.username,
    avatarUrl: null,
    isGuest: false,
  });

  res.status(201).json({ user, token });
});

router.post('/login', authRateLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const normalizedEmail = parsed.data.email.toLowerCase();

  if (isSupabaseConfigured && supabaseAdmin) {
    const { data, error } = await supabaseAdmin.auth.signInWithPassword({
      email: normalizedEmail,
      password: parsed.data.password,
    });
    if (error || !data.user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const meta = data.user.user_metadata || {};
    const existing = roomService.getUser(data.user.id);
    const user = roomService.upsertUser({
      id: data.user.id,
      username: existing?.username || meta.username || normalizedEmail.split('@')[0],
      avatarUrl: existing?.avatarUrl ?? meta.avatar_url ?? null,
      isGuest: false,
      isOnline: true,
      createdAt: existing?.createdAt || data.user.created_at,
      lastActive: new Date().toISOString(),
    });
    const token = signAppToken({
      id: user.id,
      username: user.username,
      avatarUrl: user.avatarUrl,
      isGuest: false,
    });
    res.json({ user, token });
    return;
  }

  const account = localAccounts.get(normalizedEmail);
  if (!account) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  const ok = await bcrypt.compare(parsed.data.password, account.passwordHash);
  if (!ok) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const existing = roomService.getUser(account.id);
  const user = roomService.upsertUser({
    id: account.id,
    username: existing?.username || normalizedEmail.split('@')[0],
    avatarUrl: existing?.avatarUrl || null,
    isGuest: false,
    isOnline: true,
    createdAt: existing?.createdAt || new Date().toISOString(),
    lastActive: new Date().toISOString(),
  });
  const token = signAppToken({
    id: user.id,
    username: user.username,
    avatarUrl: user.avatarUrl,
    isGuest: false,
  });

  res.json({ user, token });
});

router.get('/me', requireAuth, (req, res) => {
  const user =
    roomService.getUser(req.user!.id) ||
    roomService.upsertUser({
      id: req.user!.id,
      username: req.user!.username,
      avatarUrl: req.user!.avatarUrl,
      isGuest: req.user!.isGuest,
      isOnline: true,
      createdAt: new Date().toISOString(),
      lastActive: new Date().toISOString(),
    });
  res.json({ user });
});

router.patch('/me', requireAuth, (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile data.' });
    return;
  }

  // Ensure user exists in store
  if (!roomService.getUser(req.user!.id)) {
    roomService.upsertUser({
      id: req.user!.id,
      username: req.user!.username,
      avatarUrl: req.user!.avatarUrl,
      isGuest: req.user!.isGuest,
      isOnline: true,
      createdAt: new Date().toISOString(),
      lastActive: new Date().toISOString(),
    });
  }

  const updated = roomService.updateUserProfile(req.user!.id, parsed.data);
  if (!updated) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const token = signAppToken({
    id: updated.id,
    username: updated.username,
    avatarUrl: updated.avatarUrl,
    isGuest: updated.isGuest,
  });

  res.json({ user: updated, token });
});

router.get('/history', requireAuth, (req, res) => {
  const history = roomService.getUserHistory(req.user!.id);
  res.json(history);
});

router.post('/logout', requireAuth, (req, res) => {
  roomService.setUserOnline(req.user!.id, false);
  res.json({ ok: true });
});

export default router;
