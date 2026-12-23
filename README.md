# NEXORA

**Real-time conversations, without the wait.**

NEXORA is a real-time communication platform built by [Zain Ul Abidin](https://zain-studio-omega.vercel.app) with React, Node.js, Express and Socket.io. Join with a display name, hop into public rooms, create your own, and message instantly — with live presence, typing indicators, per-room history and unread counts.

<!-- Screenshots: add after production deploy (join screen, room chat, mobile view). -->

## Features

- **Instant join** — display name only, no account needed for the demo
- **Public rooms** — seeded General, Announcements and Dev Talk, plus create-your-own rooms with topics
- **Real-time messaging** — Socket.io rooms with per-room message history and timestamps
- **Typing indicators** — see who is typing, live
- **Online presence** — who is online and how many people are in each room
- **Unread counts** — badges on rooms you are not currently viewing
- **Responsive premium UI** — deep-green/orange Swiss-grid editorial design, accessible labels, loading/empty/error states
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
│       ├── components/      # JoinScreen, RoomList, PresenceList, MessageList, MessageComposer, TypingIndicator
│       ├── views/           # ChatView (layout)
│       ├── hooks/           # useChat — socket lifecycle + chat state
│       ├── lib/             # socket factory, formatting helpers
│       └── styles/          # design system CSS
├── server/                  # Node + Express + Socket.io backend
│   ├── src/
│   │   ├── config/          # environment config
│   │   ├── routes/          # REST: /api/health, /api/rooms, /api/rooms/:id/messages
│   │   ├── socket/          # Socket.io event handlers
│   │   ├── services/        # ChatService business logic (transport-agnostic)
│   │   ├── store/           # repository layer: memoryStore + mongoStore
│   │   ├── middleware/      # 404 + error handling
│   │   └── utils/           # validation and slug helpers
│   └── tests/               # unit + socket integration tests
└── docs/                    # architecture and deployment notes
```

The server separates transport (REST + Socket.io), business logic (`ChatService`) and persistence (repository interface with in-memory and MongoDB implementations), so storage can change without touching chat logic. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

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
| `VITE_SERVER_URL` | `http://localhost:4000` | Deployed server URL in production |

## Tests and build

```bash
npm test        # server unit + socket integration tests
npm run check   # server syntax checks
npm run build   # production client build
```

## Deployment

Client on Vercel + server on Render/Railway (or any Node host) is the recommended split; a single-service option is documented too. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Author

Built by **Zain Ul Abidin** — Full-Stack / MERN Stack Developer.
Portfolio: https://zain-studio-omega.vercel.app

## Screenshots

Desktop and mobile screenshots and a demo video are showcased with this project on the portfolio: https://zain-studio-omega.vercel.app/projects

