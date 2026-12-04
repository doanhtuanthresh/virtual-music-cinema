import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env, isSupabaseConfigured } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';

export interface AuthUser {
  id: string;
  username: string;
  avatarUrl: string | null;
  isGuest: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signAppToken(user: AuthUser): string {
  return jwt.sign(
    {
      sub: user.id,
      username: user.username,
      avatarUrl: user.avatarUrl,
      isGuest: user.isGuest,
    },
    env.jwtSecret,
    { expiresIn: '7d' }
  );
}

export async function verifyToken(token: string): Promise<AuthUser | null> {
  if (!token) return null;

  // 1. Try app JWT first (guests + app-issued tokens)
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as {
      sub: string;
      username: string;
      avatarUrl?: string | null;
      isGuest?: boolean;
    };
    if (decoded?.sub) {
      return {
        id: decoded.sub,
        username: decoded.username || 'CinemaGuest',
        avatarUrl: decoded.avatarUrl ?? null,
        isGuest: Boolean(decoded.isGuest),
      };
    }
  } catch {
    // Fall through to Supabase JWT verification if configured
  }

  // 2. Try Supabase JWT if configured
  if (isSupabaseConfigured && supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin.auth.getUser(token);
      if (!error && data.user) {
        const meta = data.user.user_metadata || {};
        return {
          id: data.user.id,
          username:
            meta.username ||
            meta.full_name ||
            data.user.email?.split('@')[0] ||
            'Member',
          avatarUrl: meta.avatar_url || null,
          isGuest: false,
        };
      }
    } catch {
      return null;
    }
  }

  return null;
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';

  const user = await verifyToken(token);
  if (!user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  req.user = user;
  next();
}
