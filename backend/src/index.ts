import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import http from 'http';
import { env, isSupabaseConfigured } from './config/env.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import authRoutes from './routes/auth.js';
import roomRoutes from './routes/rooms.js';
import songRoutes from './routes/songs.js';
import { setupSocketServer } from './socket/index.js';

const app = express();

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(
  cors({
    origin: env.corsOrigins,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use('/api', apiRateLimiter);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'virtual-music-cinema-backend',
    supabaseConfigured: isSupabaseConfigured,
    youtubeConfigured: Boolean(env.youtubeApiKey && !env.youtubeApiKey.includes('your-youtube')),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/songs', songRoutes);

const httpServer = http.createServer(app);
setupSocketServer(httpServer);

httpServer.listen(env.port, () => {
  console.log(`[VelvetScreen Backend] Running on http://localhost:${env.port}`);
});
