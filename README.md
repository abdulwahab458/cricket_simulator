# Krikbuzz Live

Krikbuzz Live is a real-time cricket match centre with a simulated India vs
Australia T20, a live scoreboard and delivery feed, fan predictions, a
leaderboard, moderated fan chat, AI commentary, and Ask the Match.

The repository has two independently installed packages:

| Package | Location | Stack |
| --- | --- | --- |
| Backend | [`backend/`](./backend/) | Node.js, TypeScript, Express, Prisma, PostgreSQL, Socket.IO |
| Frontend | [`frontend/`](./frontend/) | React, TypeScript, Vite, TanStack Query, Socket.IO Client |

## Requirements

- Node.js and npm
- PostgreSQL
- A Gemini API key for AI moderation, commentary, and Ask the Match

The app can start without a Gemini key, but AI-dependent requests fail closed
or return an unavailable response. Do not put backend secrets in frontend
environment variables.

## Local setup

### 1. Configure and start the backend

Start PostgreSQL, then run these commands from the repository root in
PowerShell:

```powershell
Set-Location backend
Copy-Item .env.example .env
```

Edit `backend/.env` and set `DATABASE_URL` to your PostgreSQL database and
`JWT_SECRET` to a random secret of at least 32 characters. Set
`GEMINI_API_KEY` for AI features and `ADMIN_PASSWORD` for the admin seed.
Never commit `.env`.

Then install dependencies, apply migrations, seed the demo match, and start
the API:

```powershell
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
npm run db:seed-admin
npm run dev
```

The API listens on port `3000` by default. `npm run db:seed` creates the
permanent `demo` match, teams, players, and first innings without resetting
match progress on later runs. The server initializes the demo match if it is
missing and resumes it when its persisted simulation status is `RUNNING`.

Check the API with `http://localhost:3000/api/health`; the expected response is
`{"status":"ok"}`.

### 2. Configure and start the frontend

In a second PowerShell terminal:

```powershell
Set-Location frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

With `VITE_API_BASE_URL` empty, Vite proxies API and Socket.IO traffic to
`http://localhost:3000`. For a separate backend, set it to the public API
base URL including `/api`, for example `https://api.example.com/api`.
Frontend environment variables are public at build time; never put secrets
in a `VITE_*` variable.

See the [frontend setup and deployment notes](./frontend/README.md) for the
Vercel configuration and production CORS/WebSocket requirements.

## Test logins

There is no hard-coded FAN test password:

| Role | Login |
| --- | --- |
| FAN | Create an account through `/signup` or `POST /api/auth/signup`. |
| ADMIN | Email `admin@gmail.com`; password is the value of `ADMIN_PASSWORD` used by `npm run db:seed-admin`. |

The admin seeding command creates or updates the account, so running it again
resets its password to the current `ADMIN_PASSWORD`. Keep that value private.
The assignment login hint is enabled only for local Vite development and reads
the optional `VITE_DEMO_ADMIN_EMAIL` and `VITE_DEMO_ADMIN_PASSWORD` values from
the ignored `frontend/.env.development.local` file. These Vite values are
visible in the development browser; do not set them for production. To make
the displayed demo login work, use the same password as `ADMIN_PASSWORD` in
`backend/.env` and rerun `npm run db:seed-admin`.

## Features and status

| Feature | Status |
| --- | --- |
| FAN signup/login and ADMIN authorization | Implemented |
| Persisted match, innings, scoreboard, and sequenced ball history | Implemented |
| Live Socket.IO match rooms and sequence-based replay on reconnect | Implemented |
| Over predictions, deterministic settlement, and match leaderboard | Implemented |
| FAN chat with rate limiting and Gemini moderation | Implemented |
| Asynchronous ball commentary and scorecard-grounded Ask the Match | Implemented |
| ADMIN simulation controls | Implemented |
| Production deployment | Not included; configure and deploy services separately |
| Multi-instance Socket.IO and shared rate limiting | Not included; see [architecture trade-offs](./ARCHITECTURE.md#trade-offs) |

“Implemented” describes the code in this repository; it does not imply that
the app has been deployed or that external services have been configured.

## AI usage

AI requests run on the backend through the shared Gemini client and the
`gemini-3.8-flash` model. The Gemini API key is read from `backend/.env` and is
never sent to the browser.

| Feature | AI input and output | Guardrails |
| --- | --- | --- |
| Ball commentary | One persisted delivery is supplied; Gemini returns one short commentary line. | Runs asynchronously after delivery persistence. The prompt limits commentary to supplied delivery facts; invalid output or provider failure marks commentary failed and does not block the live feed. |
| Fan chat moderation | The submitted text is classified as approved or rejected using a strict JSON response. | User text is untrusted input. Ambiguous, malformed, timed-out, or unavailable moderation fails closed; only an approved message is persisted and broadcast. |
| Ask the Match | A user question is combined with backend-calculated match statistics; Gemini returns an answer. | The answer is grounded in stored match data; unsupported questions are rejected or reported unavailable rather than treating the model as a source of match facts. |
| Predictions and scoring | No AI input or output. | Bucket choice validation, over settlement, and points are deterministic backend logic. |

This table documents AI features, not a telemetry or billing log. The
application does not expose provider keys or claim to provide token/cost
analytics.

## Checks

Run package commands from each package directory.

Backend:

```powershell
npm test
npm run typecheck
npm run build
```

Frontend:

```powershell
npm test
npm run typecheck
npm run build
npm run lint
```

## API and real-time overview

- `GET /api/health`
- `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET /api/matches`, `GET /api/matches/:id/balls?since=<seq>`
- `POST /api/matches/:id/predictions`, `GET /api/matches/:id/leaderboard`
- `GET /api/matches/:id/chat`, `POST /api/matches/:id/chat`
- `POST /api/matches/:id/ask`
- `POST /api/matches/:id/simulate` (ADMIN only)
- Socket.IO namespace `/ws`; subscribe with `matchId` and `since` query
  parameters. Events include `ball`, `ball:commentary`,
  `leaderboard:update`, and `chat:message`.

For the data model, event flow, and design constraints, see
[`ARCHITECTURE.md`](./ARCHITECTURE.md).
