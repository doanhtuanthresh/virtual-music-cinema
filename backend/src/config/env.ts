import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  jwtSecret:
    process.env.JWT_SECRET || 'dev-only-virtual-music-cinema-secret-key-change-me',
  youtubeApiKey: process.env.YOUTUBE_API_KEY || '',
};

export const isSupabaseConfigured = Boolean(
  env.supabaseUrl &&
    env.supabaseServiceRoleKey &&
    !env.supabaseUrl.includes('your-project-id')
);
