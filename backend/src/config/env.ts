import dotenv from 'dotenv';

dotenv.config();

const DEV_JWT_FALLBACK = 'dev-only-virtual-music-cinema-secret-key-change-me';

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

const frontendUrl = normalizeOrigin(
  process.env.FRONTEND_URL || (isProduction ? '' : 'http://localhost:5173')
);

const rawCorsOrigins = (
  process.env.CORS_ORIGINS ||
  process.env.FRONTEND_URL ||
  (isProduction ? '' : 'http://localhost:5173')
)
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

if (frontendUrl && !rawCorsOrigins.includes(frontendUrl)) {
  rawCorsOrigins.push(frontendUrl);
}

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv,
  isProduction,
  frontendUrl,
  corsOrigins: rawCorsOrigins,
  supabaseUrl: (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, ''),
  supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  jwtSecret: (process.env.JWT_SECRET || (isProduction ? '' : DEV_JWT_FALLBACK)).trim(),
  youtubeApiKey: (process.env.YOUTUBE_API_KEY || '').trim(),
};

export const isSupabaseConfigured = Boolean(
  env.supabaseUrl &&
    env.supabaseServiceRoleKey &&
    !env.supabaseUrl.includes('your-project-id') &&
    !env.supabaseServiceRoleKey.includes('your-supabase')
);

export function validateStartupEnv(): void {
  if (!env.isProduction) return;

  const missing: string[] = [];
  if (!env.jwtSecret || env.jwtSecret === DEV_JWT_FALLBACK || env.jwtSecret.length < 16) {
    missing.push('JWT_SECRET (min 16 characters)');
  }
  if (env.corsOrigins.length === 0) {
    missing.push('CORS_ORIGINS (or FRONTEND_URL)');
  }
  if (!isSupabaseConfigured) {
    missing.push('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  }

  if (missing.length > 0) {
    console.error(
      `[VelvetScreen Backend] FATAL: Missing required production environment variables:\n  - ${missing.join(
        '\n  - '
      )}`
    );
    process.exit(1);
  }
}
