# Krikbuzz Live — frontend

React + TypeScript match centre built with Vite, React Router, Tailwind CSS,
Axios, TanStack Query, Socket.IO Client, React Hook Form, Zod, and Lucide.

## Run locally

1. Start PostgreSQL and the backend from `backend/`:

   ```powershell
   npm install
   npm run db:seed
   npm run dev
   ```

   The backend listens on port 3000 by default. Do not copy backend secrets
   into the frontend.

2. In `frontend/`, install and start:

   ```powershell
   Copy-Item .env.example .env.local
   npm install
   npm run dev
   ```

   With an empty `VITE_API_BASE_URL`, Vite proxies `/api` and the Socket.IO
   transport to `http://localhost:3000`. To use another backend, set
   `VITE_API_BASE_URL` to its public API base, for example
   `https://api.example.com/api`. The Socket.IO namespace is derived from that
   URL; the frontend never needs a Gemini key, database URL, JWT secret, or
   admin password.

## Features and API contracts

- `/login` and `/signup` use the backend-issued JWT, persist the session in
  browser storage, validate it on startup through `GET /api/auth/me`, and clear
  it when the backend returns an authenticated 401.
- `/` loads `GET /api/matches`, recent persisted deliveries from
  `GET /api/matches/:id/balls`, the leaderboard, and approved chat history.
  Score and innings figures are always read from the backend.
- The match socket connects to namespace `/ws` with `matchId` and `since`.
  It resumes from the last contiguous sequence received. Backend replay
  supplies missed balls before live balls; the browser deduplicates and orders
  them, then invalidates the scoreboard query. Separate
  `ball:commentary`, `leaderboard:update`, and `chat:message` events update
  their own cached data.
- Fan controls call the prediction and chat APIs; server responses govern
  prediction acceptance, scoring, and moderation. Ask the Match calls the
  backend answer endpoint. Only ADMIN users see `/admin` simulation controls.

## Development checks

```powershell
npm test
npm run typecheck
npm run build
npm run lint
```

## Deploy to Vercel

1. Push the repository to GitHub and create a Vercel project with
   `frontend/` as its **Root Directory**.
2. Use `npm install` as the install command, `npm run build` as the build
   command, and `dist` as the output directory.
3. Set the Vercel environment variable `VITE_API_BASE_URL` to the deployed
   backend API base, including `/api` (for example,
   `https://api.example.com/api`). Redeploy after setting it; Vite variables
   are embedded at build time.
4. Deploy the backend separately over HTTPS. Configure its REST CORS policy
   to allow the exact Vercel frontend origin. Its Socket.IO CORS policy must
   allow that same origin, and the production proxy/load balancer must pass
   WebSocket upgrades for `/socket.io/`. Keep the namespace `/ws` and the
   default Socket.IO transport path intact.
5. Verify the deployed frontend can call `/api/health`, load `/api/matches`,
   establish `/ws`, and resume with a `since` value. Do not put a backend
   secret in any `VITE_*` variable.

The current backend enables broad CORS defaults; tighten REST and Socket.IO
origin allowlists to the deployed frontend origin as part of production
backend configuration. This frontend repository does not change the backend.

## Known API limitations

- The public ball-history response has no innings ID or current player-state
  snapshot for active batters. Ball history and live events do include
  `inningsId`, so prediction windows are scoped to the current innings and
  illegal deliveries lock their over. The scoreboard labels player names
  from the latest persisted delivery rather than claiming to reconstruct a
  live batting state, especially after a wicket.
- `ball:commentary` has no history endpoint. Commentary is shown when its
  separate live event arrives; older commentary is not available to a new
  visitor.
- Chat history supports limit/offset but exposes no total count or cursor. The
  client loads the first chronological page and refetches it on reconnect,
  merging it with messages received live; a long offline gap beyond that page
  may not be fully recoverable.
- The leaderboard reports aggregate points only. The backend has no
  per-user-prediction read endpoint, so the UI displays a fan's aggregate
  leaderboard total rather than claiming a specific settled prediction result.
- No deployment is performed by this project setup. Vercel and backend
  account access, production URLs, and domain configuration must be supplied
  and verified by the operator.
