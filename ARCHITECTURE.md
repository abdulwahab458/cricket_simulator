# Krikbuzz Live architecture

## System diagram

```mermaid
flowchart LR
  Browser["React / Vite client"]
  API["Express REST API"]
  WS["Socket.IO /ws"]
  Sim["Simulation loop"]
  AI["Gemini client<br/>gemini-3.8-flash"]
  DB[("PostgreSQL<br/>Prisma")]

  Browser -->|"REST /api<br/>JWT for protected routes"| API
  Browser <-->|"Socket.IO events<br/>match:<matchId>"| WS
  API --> DB
  Sim -->|"transactional delivery,<br/>scoreboard, settlement"| DB
  Sim -->|"publish after commit"| WS
  API -->|"chat moderation / Ask"| AI
  Sim -.->|"async commentary"| AI
  AI -->|"moderation result / answer / commentary"| API
  AI -.->|"persist commentary,<br/>then publish"| DB
  API -->|"publish approved chat<br/>after persistence"| WS
  DB -->|"replay balls after since"| WS
```

The backend is a TypeScript Express application. Routes apply authentication,
role authorization, and input validation before controllers call services.
Prisma is the persistence layer. The React client gets scoreboard and history
through REST and listens for match-specific changes through the Socket.IO
`/ws` namespace.

## Main flows

### Delivery simulation and live feed

The simulator creates deliveries from persisted match and innings state. A
delivery transaction writes the ball, updates innings totals and the
match-wide sequence, and performs any eligible prediction settlement. Only
after commit does the backend publish the ball event. Its sequence is unique
within the match; the event and REST ball-history record also include the
innings ID.

Clients connect to `/ws` with `matchId` and their last received `since`
sequence. The server joins the `match:<id>` room, retrieves missed deliveries,
buffers deliveries arriving during replay, and emits them in sequence order
before switching to live delivery. Commentary is generated asynchronously
from persisted delivery facts and published separately as
`ball:commentary`.

### Predictions and leaderboard

Only authenticated FAN users can submit a prediction. The backend determines
the active innings and next available over from persisted state; a delivery
including a wide or no-ball locks that over. Settlement uses persisted runs
for that innings and over, including extras. Conditional status updates make
settlement idempotent. The leaderboard is aggregated from settled prediction
rows; there is no separate leaderboard table. After settlement commits, the
backend queries the updated leaderboard and emits `leaderboard:update` to the
match room.

### Fan chat

The chat submission flow is authentication and FAN authorization, validation,
per-user rate limiting, Gemini moderation, approved-message persistence, then
`chat:message` publication. Public history returns approved messages only.
Moderation failures fail closed; rejected or unmoderated messages are not
broadcast.

### Ask the Match

The Ask service derives supported match statistics from persisted match and
delivery data before asking Gemini to produce a concise answer. This keeps
match figures owned by backend calculations rather than model-generated
scorekeeping.

## Data model

```mermaid
erDiagram
  User ||--o{ Prediction : submits
  User ||--o{ ChatMessage : writes
  Match ||--o{ Innings : contains
  Match ||--o{ Ball : sequences
  Match ||--o{ Prediction : receives
  Match ||--o{ ChatMessage : hosts
  Team ||--o{ Player : has
  Team ||--o{ Innings : bats_or_bowls
  Innings ||--o{ Ball : records
  Innings ||--o{ Prediction : receives
  Ball ||--o| BallCommentary : annotates
  Player ||--o{ Ball : participates
```

| Model | Responsibility and important constraints |
| --- | --- |
| `User` | Login identity and `FAN`/`ADMIN` role. Passwords are stored as hashes. |
| `Team`, `Player` | Seeded teams and squad members used by innings and delivery records. |
| `Match` | Demo match, teams, status, and the match-wide `nextSeq` counter. |
| `Innings` | Cycle and innings number, batting/bowling teams, scoreboard snapshot, and target. Unique by match, cycle, and innings number. |
| `Ball` | Persisted delivery, player references, batter/extras/total runs, legality, dismissal, innings ID, and globally increasing match sequence. Unique by `(matchId, seq)`. |
| `BallCommentary` | One AI commentary record per ball, with `PENDING`, `COMPLETED`, or `FAILED` status. |
| `Prediction` | One user's bucket per innings and over, with actual runs, settlement status, and points. Unique by `(userId, inningsId, overNumber)`. |
| `ChatMessage` | User's message and moderation status/reason. Public APIs expose approved messages only. |

The client formats the persisted one-based `Ball.overNumber` for cricket
notation by displaying the over index from zero; the stored value is not
changed. Scoreboard run totals and legal-ball counts remain backend-owned.

## Technology and boundaries

- **Web client:** React, TypeScript, Vite, React Router, TanStack Query,
  Axios, Socket.IO Client, React Hook Form, and Zod.
- **API and real-time:** Node.js, TypeScript, Express, Socket.IO, JWT
  authentication, and Zod validation.
- **Persistence:** PostgreSQL through Prisma.
- **AI:** A shared Gemini client used for commentary, chat moderation, and
  Ask the Match. The API key remains backend-only.
- **Scoring:** Deterministic server-side cricket simulation and prediction
  settlement; scoring is not delegated to AI.

## Trade-offs

- **Single-process real-time and rate limiting:** Chat rate-limit state and
  Socket.IO event publication are process-local. There is no Redis adapter or
  shared rate-limit store, so multi-instance deployments need shared
  coordination and pub/sub to preserve behavior across instances.
- **Replay from persistence:** Clients can request missed balls using a
  sequence cursor and the database, rather than relying solely on a short
  in-memory replay buffer. Other live content, such as commentary, has no
  equivalent historical replay endpoint.
- **Derived leaderboard:** Points are summed from settled predictions at
  read time. This avoids maintaining a separately synchronized leaderboard
  table, at the cost of aggregation work on reads.
- **Fail-closed moderation:** If Gemini is unavailable or returns an invalid
  moderation result, chat submission fails rather than broadcasting
  unmoderated content. AI features depend on provider availability.
- **Production deployment is operator-managed:** The backend currently uses
  permissive CORS defaults. Restrict REST and Socket.IO origins to the
  deployed frontend, preserve WebSocket upgrades, and use HTTPS before
  production exposure. Deployment infrastructure is not provisioned here.
- **Current player state is limited:** Ball history records the players
  involved in each delivery, not a reconstructed live batting state. The
  scoreboard uses the latest persisted delivery context where needed.
