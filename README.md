# VelvetScreen — Virtual Music Cinema (3D Multiplayer YouTube Listening Party)

A full-stack 3D multiplayer virtual cinema web application where friends can create or join screening rooms, pick interactive 3D velvet seats, watch & listen to YouTube music videos on a giant 16:9 cinema screen in sync, manage a shared queue, vote to skip, and chat in real time.

---

## 1. Architecture Overview

```
┌────────────────────────────┐         REST + Socket.IO          ┌──────────────────────────────┐
│  Frontend (Vercel / Vite)  │ ◄───────────────────────────────► │  Backend (Render / Railway)  │
│  React 18 + TypeScript     │   JWT Auth & Authoritative Sync   │  Node.js + Express + TS      │
│  Three.js / R3F / Drei     │                                   │  Socket.IO + Rate Limiting   │
│  Zustand + Tailwind        │                                   │  YouTube Data API v3 Proxy   │
└─────────────┬──────────────┘                                   └──────────────┬───────────────┘
              │                                                                 │
              │ YouTube IFrame Player API                                       │ Service Role
              ▼                                                                 ▼
   [16:9 3D Screen Overlay]                                          [Supabase PostgreSQL + RLS]
                                                                     (with local disk fallback)
```

- **Why separate Frontend (Vercel) & Backend (Render/Railway)?** Vercel Serverless Functions do not support long-lived stateful WebSocket / Socket.IO connections. Hosting the Express + Socket.IO server on Render or Railway ensures persistent realtime rooms, authoritative playback state, and automatic reconnect handling.

---

## 2. Key Technical Decisions

### Realtime Playback Synchronization
- The backend holds the **authoritative `PlaybackState`** (`currentYoutubeId`, `currentPositionSec`, `isPlaying`, `updatedAt`, `playbackVersion`, `hostId`).
- Effective position is computed from `currentPositionSec + (now - updatedAt)` whenever `isPlaying` is true.
- Clients run a 3-second drift correction loop and seek if local `YT.Player.getCurrentTime()` drifts beyond ~2 seconds.
- `playbackVersion` prevents race conditions when multiple events fire near track transitions.
- Volume and mute remain strictly local per device.
- An explicit **Click to Enable Cinema Audio & Sync** gate handles browser autoplay policies cleanly.

### YouTube Player in 3D Space
- Uses `@react-three/drei`'s `<Html transform>` anchored to the 16:9 cinema screen mesh (`14.4 × 8.1` units at `z = -12`), rendering the official YouTube IFrame Player inside 3D perspective without violating YouTube TOS or attempting unsupported iframe-to-texture hacks.
- Dynamic `PointLight` and emissive screen trim cast ambient glow onto the stage and front rows when playing.

### 3D Performance Optimization
- **InstancedMesh** for all 40 cinema seats (4 instanced meshes total instead of 160+ draw calls).
- **Adaptive DPR** via `<PerformanceMonitor>` + manual **HD / Low GFX** toggle (disables Bloom post-processing and caps particle/avatar counts on low-end devices).
- **WebGL Fallback** automatically renders a clean 2D YouTube Cinema view if WebGL is unavailable.

### Database & Free-Tier Limits
- **Supabase Free Tier**: 500 MB PostgreSQL, 50,000 MAU, RLS enabled (`database/migrations/001_initial_schema.sql` & `002_rls_and_functions.sql`). Includes atomic `claim_cinema_seat` RPC to prevent seat double-booking.
- **YouTube Data API v3 Free Tier**: 10,000 quota units/day (`search.list` = 100 units). The backend caches search/video metadata for 15 minutes and supports direct YouTube URLs via oEmbed even without an API key or if daily quota is exhausted.
- **Render Free Tier**: Spins down after 15 minutes of inactivity (cold start ~30–50s).
- **Vercel Free Tier**: 100 GB bandwidth/month, ideal for the static React + Vite frontend (`frontend/vercel.json` included for SPA routing).

---

## 3. Local Development

### Prerequisites
- Node.js 20+
- npm 10+

### Setup
1. Copy `.env.example` values into `backend/.env` and `frontend/.env` (optional for local dev — the app runs out-of-the-box with local JSON persistence and YouTube oEmbed URL support even before adding Supabase/YouTube keys).
2. Install dependencies:
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```
3. Run Backend & Frontend in separate terminals:
   ```bash
   npm run dev:backend   # http://localhost:4000
   npm run dev:frontend  # http://localhost:5173
   ```
4. Run Backend Tests:
   ```bash
   npm --prefix backend test
   ```

---

## 4. Deployment

### 1. Supabase
1. Create a Supabase project.
2. Run `database/migrations/001_initial_schema.sql` and `database/migrations/002_rls_and_functions.sql` in the SQL Editor.
3. Copy `Project URL`, `anon public` key, and `service_role` key (keep `service_role` strictly on the backend!).

### 2. Backend (Render)
Use the included [render.yaml](render.yaml) Blueprint or configure a Web Service manually:
- **Root Directory**: `backend`
- **Build Command**: `npm install && npm run build`
- **Start Command**: `npm start`
- **Health Check Path**: `/api/health`
- **Environment Variables** (`NODE_ENV=production` validates these on startup):
  - `NODE_ENV=production`
  - `JWT_SECRET` (random string, min 16 chars)
  - `FRONTEND_URL=https://your-app.vercel.app`
  - `CORS_ORIGINS=https://your-app.vercel.app`
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `YOUTUBE_API_KEY` (optional; direct URLs work via oEmbed without it)

Verify the backend is healthy and connected to Supabase:
```bash
curl https://your-backend.onrender.com/api/health
```
Expected JSON includes `"ok": true` and `"persistence": "supabase"`.

### 3. Frontend (Vercel)
- **Root Directory**: `frontend`
- **Framework Preset**: `Vite`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables** (Production & Preview):
  - `VITE_API_URL=https://your-backend.onrender.com`
  - `VITE_SOCKET_URL=https://your-backend.onrender.com`
  - `VITE_SUPABASE_URL=https://your-project-id.supabase.co`
  - `VITE_SUPABASE_ANON_KEY=your-supabase-anon-key`

> **Important**: Never use `localhost` in Vercel production environment variables. The frontend validates `VITE_API_URL` and `VITE_SOCKET_URL` at startup and will show a configuration error instead of silently calling `localhost`.
