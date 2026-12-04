import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import http from 'http';
import { env, isSupabaseConfigured, validateStartupEnv } from './config/env.js';
import { checkSupabaseConnectivity, supabaseDiagnostics } from './config/supabase.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import authRoutes from './routes/auth.js';
import roomRoutes from './routes/rooms.js';
import songRoutes from './routes/songs.js';
import { roomService } from './services/roomService.js';
import { setupSocketServer } from './socket/index.js';

validateStartupEnv();

const app = express();

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow non-browser / healthcheck requests with no Origin header
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalized = origin.replace(/\/+$/, '');
      if (env.corsOrigins.includes(normalized)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use('/api', apiRateLimiter);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'virtual-music-cinema-backend',
    environment: env.nodeEnv,
    persistence: isSupabaseConfigured ? 'supabase' : 'local-file',
    supabaseConfigured: isSupabaseConfigured,
    supabase: supabaseDiagnostics,
    youtubeConfigured: Boolean(env.youtubeApiKey && !env.youtubeApiKey.includes('your-youtube')),
    corsOrigins: env.corsOrigins,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/songs', songRoutes);

const httpServer = http.createServer(app);
setupSocketServer(httpServer);

async function bootstrap() {
  await checkSupabaseConnectivity();
  await roomService.init();
  httpServer.listen(env.port, '0.0.0.0', () => {
    console.log(
      `[VelvetScreen Backend] Listening on 0.0.0.0:${env.port} (${env.nodeEnv}, persistence=${
        isSupabaseConfigured ? 'supabase' : 'local-file'
      })`
    );
  });

  const shutdown = () => {
    roomService.persistNow();
    httpServer.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

bootstrap().catch((err) => {
  console.error('[VelvetScreen Backend] Failed to start:', err);
  process.exit(1);
});
