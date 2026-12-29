# NEXORA

**Real-time conversations, without the wait.**

NEXORA is a real-time communication platform built by [Zain Ul Abidin](https://zain-studio-omega.vercel.app) with React, Node.js, Express and Socket.io. Join with a display name, hop into public rooms, create your own, and message instantly — with live presence, typing indicators, per-room history and unread counts.

<!-- Screenshots: add after production deploy (join screen, room chat, mobile view). -->

## Features

- **Instant join** — display name only, no account needed for the demo
- **Public rooms** — seeded General, Announcements and Dev Talk, plus create-your-own rooms with topics
- **Real-time messaging** — Socket.io rooms with per-room message history and timestamps (local/self-hosted); the hosted Vercel demo uses honest ~2s REST polling, labelled "Live demo (polling)" in the UI
- **Typing indicators** — see who is typing, live
- **Online presence** — who is online and how many people are in each room
- **Unread counts** — badges on rooms you are not currently viewing
- **Message search** — search message text or author across all rooms (or just the open room) via `GET /api/messages/search?q=…[&roomId=…][&limit=…]`; newest first, matches highlighted, click a result to open its room. Works in both Socket.io and polling modes
- **Responsive premium UI** — "Aurora Signal" obsidian-glass design: CSS 3D pointer tilt on the join panel, aurora-orb/grid parallax layers, shine/pulse micro-interactions, skip link, visible focus states, `prefers-reduced-motion` support (tilt/parallax fully disabled), accessible labels, loading/empty/error states, SEO/Open Graph/Twitter meta
- **Runs anywhere** — in-memory store for zero-setup demos; set `MONGODB_URI` to persist rooms and messages in MongoDB through the same repository interface

## Stack

| Layer | Tech |
| --- | --- |
| Client | React 18, Vite, Socket.io-client, hand-written CSS design system |
| Server | Node.js, Express, Socket.io, Mongoose (optional persistence) |
| Tests | Node built-in test runner (`node:test`) + Socket.io-client integration tests |

## Architecture

```
nexora/
├── client/                  # React + Vite frontend
│   └── src/
│       ├── components/      # JoinScreen, RoomList, PresenceList, MessageList, MessageComposer, TypingIndicator, MessageSearch
│       ├── views/           # ChatView (layout)
│       ├── hooks/           # useChat — socket lifecycle + chat state
│       ├── lib/             # socket factory, formatting helpers
│       └── styles/          # design system CSS
├── server/                  # Node + Express + Socket.io backend
│   ├── src/
│   │   ├── config/          # environment config
│   │   ├── routes/          # REST: /api/health, /api/rooms, /api/rooms/:id/messages, /api/messages/search
│   │   ├── socket/          # Socket.io event handlers
│   │   ├── services/        # ChatService business logic (transport-agnostic)
│   │   ├── store/           # repository layer: memoryStore + mongoStore
│   │   ├── middleware/      # 404 + error handling
│   │   └── utils/           # validation and slug helpers
│   └── tests/               # unit + socket integration tests
├── api/                     # Vercel serverless entry (Express app as a function)
├── vercel.json              # single-service build + rewrites
└── docs/                    # architecture and deployment notes
```

The server separates transport (REST + Socket.io), business logic (`ChatService`) and persistence (repository interface with in-memory and MongoDB implementations), so storage can change without touching chat logic. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## REST API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Service, store mode and transport (`socket` or labelled polling demo) |
| `GET /api/rooms` | Rooms with online/message counts + presence |
| `POST /api/rooms` | Create a room (`name`, `topic`, `createdBy` display name) |
| `GET /api/rooms/:roomId/messages` | Room history + typing + presence |
| `POST /api/rooms/:roomId/messages` | Post a message (`author` display name, `text`) |
| `GET /api/messages/search?q=…&roomId=…&limit=…` | Search text/author, newest first; `q` ≥ 2 chars, `limit` clamped 1–50 (default 20); 400 on short query, 404 on unknown room |
| `POST /api/presence` / `POST /api/typing` | Polling-mode heartbeat and typing state |

Join is display-name only — there are no accounts or authentication in this demo, and search covers the same public demo rooms anyone can open.

## Local setup

Requirements: Node.js 20+.

```bash
# 1. Install everything
npm run install:all

# 2. Terminal A — start the server (http://localhost:4000)
npm run dev:server

# 3. Terminal B — start the client (http://localhost:5173)
npm run dev:client
```

Open http://localhost:5173, enter a display name, and open the same URL in a second browser/profile with a different name to see real-time messaging, presence and typing indicators.

Optional environment files: copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env` to change ports/origins or enable MongoDB persistence.

## Environment variables

Server (`server/.env`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | HTTP/Socket.io port |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origin(s), comma-separated |
| `MONGODB_URI` | _(empty)_ | Set to persist rooms/messages in MongoDB; empty = in-memory demo mode |

Client (`client/.env`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_SERVER_URL` | _(unset)_ | Persistent Socket.io server URL; unset in production = same-origin REST polling demo |

## Tests and build

```bash
npm test        # server unit + socket integration tests
npm run check   # server syntax checks
npm run build   # production client build
```

## Deployment

Single-service on Vercel: the React client is served statically and the Express API runs as a serverless function (`api/index.js`) on the same origin. Serverless cannot hold a persistent Socket.io connection, so production uses ~2s REST polling for messages/presence/typing (labelled in the UI); Socket.io remains the transport for local/self-hosted runs, or production with `VITE_SERVER_URL` pointing at a persistent server. Without `MONGODB_URI` the hosted demo uses the seeded in-memory store and data may reset on cold starts. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Author

Built by **Zain Ul Abidin** — Full-Stack / MERN Stack Developer.
Portfolio: https://zain-studio-omega.vercel.app

## Screenshots

Desktop and mobile screenshots and a demo video are showcased with this project on the portfolio: https://zain-studio-omega.vercel.app/projects

