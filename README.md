# NEXORA

**Real-time conversations, without the wait.**

NEXORA is an account-based communication platform built by Zain Ul Abidin with React, React Router, Node.js, Express, Socket.io and MongoDB (Mongoose). Users register and sign in, join public or private rooms, exchange direct messages, search history, share small attachments, and see presence, typing indicators and persisted unread counts — in a three-pane workspace UI set in Geist Sans/Mono on a deep-navy (`#0B0F1A`) / indigo (`#6366F1`) / teal (`#2DD4BF`) palette.

> **Honest deployment status**
>
> - **Hosted on Vercel, NEXORA is not instant-push.** Serverless functions cannot hold a persistent Socket.io connection, so the hosted client polls the authenticated REST API about every 2 seconds. The UI labels this polling mode.
> - **Production persistence requires `MONGODB_URI` and `JWT_SECRET`** set in Vercel (or on the persistent host). Without `MONGODB_URI`, the app runs a seeded in-memory demo store: accounts, messages and sessions may reset on restart or serverless cold start.
> - **True real-time (Socket.io) needs a persistent Node host** — local development or a self-hosted/Render/Railway/VPS-style server — with the client built against it via `VITE_SERVER_URL`. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Features

- **Accounts** — register/login/logout/profile with bcrypt-hashed passwords (cost 12) and a 7-day JWT in an `httpOnly`, `SameSite=Lax` cookie (`nexora_session`); no token in browser storage.
- **Roles** — global `member` / `moderator` / `admin`, plus per-room `member` / `moderator` / `owner` membership roles. Admins manage global roles (with self-demotion and last-admin guards); owners/moderators/admins manage rooms and members.
- **Rooms and DMs** — seeded public rooms (General, Announcements, Dev Talk), create public/private rooms, join/leave, archive, member management, and one-to-one direct messages.
- **Messages** — send, edit (own messages), soft-delete (author, or moderators/admins in rooms), cursor-paginated history, and full-text/author search scoped to conversations the user can access.
- **Attachments** — one file per message, up to 2 MB, allow-listed types (TXT, PDF, PNG, JPG, GIF, WebP, ZIP). Bytes are stored in the database (MongoDB document, or memory in demo mode) with a SHA-256 digest; downloads require conversation membership.
- **Persisted unread counts** — per-membership `lastReadAt` in the database, so unread badges survive reloads and restarts when MongoDB is configured.
- **Presence and typing** — live over Socket.io on a persistent server; via ~2s polling heartbeat on Vercel.
- **Three-pane responsive UI** — React Router routes (`/login`, `/register`, `/app`, `/app/rooms/:id`, `/app/dm/:id`, `/app/search`, `/app/people`, `/app/settings`), navigation rail + conversation list, message pane, details pane; loading/empty/error states, skip link, visible focus, `prefers-reduced-motion` support.
- **Demo mode** — with no `MONGODB_URI`, seeded demo accounts (admin/moderator/member, offered on the sign-in screen) and seed rooms make the app explorable with zero setup. Demo credentials are public in the source; never enable demo seeding (`SEED_DEMO_USERS`) on a real deployment.

## Stack

| Layer   | Tech                                                                                                                                      |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Client  | React 18, Vite, React Router, Socket.io-client, Framer Motion, Lucide icons, Geist Sans/Mono (Fontsource), hand-written CSS design system |
| Server  | Node.js 20+, Express, Socket.io, Mongoose, bcrypt, jsonwebtoken, Multer                                                                   |
| Data    | MongoDB when `MONGODB_URI` is set; seeded in-memory store otherwise (demo only)                                                           |
| Quality | ESLint (flat config) + Prettier at repo root, Node built-in test runner, Playwright E2E harness, GitHub Actions CI                        |

## Repository layout

```
nexora/
├── client/                  # React + Vite frontend
│   └── src/
│       ├── components/      # auth screen, room list, message list/composer, search, presence, typing
│       ├── views/           # ChatView — three-pane workspace layout
│       ├── hooks/           # useChat — auth, transport, chat state
│       ├── lib/             # API/socket transport selection, formatting helpers
│       └── styles/          # design system CSS (see docs/DESIGN_SYSTEM.md)
├── server/                  # Express + Socket.io backend
│   ├── src/
│   │   ├── config/          # environment config
│   │   ├── routes/          # authenticated REST API (see docs/API.md)
│   │   ├── socket/          # Socket.io auth + event fan-out (persistent mode)
│   │   ├── services/        # ChatService — transport-agnostic business logic
│   │   ├── store/           # repository layer: memoryStore + mongoStore
│   │   ├── models/          # Mongoose models/indexes (see docs/DATABASE.md)
│   │   ├── middleware/      # auth cookie, security headers, rate limits, errors
│   │   └── utils/           # validation, cursors, file rules
│   └── tests/               # node:test unit/integration tests
├── shared/                  # constants shared by client and server (roles, limits, file types)
├── api/                     # Vercel serverless entry (same Express app as a function)
├── tests/e2e/               # Playwright specs (run against the persistent server)
├── docs/                    # architecture, API, database, design, security, deployment, testing
├── eslint.config.js         # flat ESLint config (root tooling)
├── playwright.config.js     # E2E harness (builds client, serves via persistent server)
├── vercel.json              # single-service Vercel build + rewrites
└── .github/workflows/ci.yml # lint, syntax check, tests, build, E2E when specs exist
```

The server separates transport (REST + Socket.io), business logic (`ChatService`) and persistence (a repository interface with in-memory and MongoDB implementations), so storage and transport can change without touching chat rules. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Local setup

Requirements: Node.js 20+.

```bash
# 1. Install root + server + client dependencies
npm run install:all

# 2. Terminal A — persistent server with Socket.io (http://localhost:4000)
npm run dev:server

# 3. Terminal B — client (http://localhost:5173)
npm run dev:client
```

Open http://localhost:5173, register an account (or use a seeded demo account), and open the same URL in a second browser/profile to see real-time messaging, presence and typing over Socket.io.

With no environment files this runs in demo-memory mode. To persist data locally, copy `server/.env.example` to `server/.env` and set `MONGODB_URI` **and** `JWT_SECRET` (the server refuses to start with MongoDB but no JWT secret).

## Environment variables

Full annotated templates: [`.env.example`](.env.example) (root reference), [`server/.env.example`](server/.env.example), [`client/.env.example`](client/.env.example). Never commit real values.

Server (Vercel project settings, host env, or `server/.env`):

| Variable          | Default                                       | Purpose                                                                                             |
| ----------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `PORT`            | `4000`                                        | HTTP/Socket.io port (persistent mode)                                                               |
| `CLIENT_ORIGIN`   | `http://localhost:5173,http://127.0.0.1:5173` | Allowed CORS/CSRF origins, comma-separated; Vercel deployment origins are added automatically       |
| `MONGODB_URI`     | _(empty)_                                     | MongoDB connection string. Empty = in-memory demo mode (data may reset)                             |
| `JWT_SECRET`      | _(empty)_                                     | Signs session JWTs. **Required when `MONGODB_URI` is set**; demo mode generates an ephemeral secret |
| `ADMIN_EMAIL`     | _(empty)_                                     | Account registering with this email receives the `admin` role                                       |
| `SEED_DEMO_USERS` | _(unset)_                                     | `true` seeds public demo accounts even with MongoDB — leave unset in production                     |
| `COOKIE_SECURE`   | production/Vercel: `true`                     | Force the session cookie `Secure` flag                                                              |
| `TRUST_PROXY`     | on Vercel: `true`                             | Trust one proxy hop for client IPs (rate limiting)                                                  |
| `NODE_ENV`        | `development`                                 | `production` enables secure-cookie default                                                          |

Client (build-time only; values are public):

| Variable          | Default   | Purpose                                                                                                                                          |
| ----------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `VITE_SERVER_URL` | _(unset)_ | Persistent Socket.io server origin. Unset in a production build = same-origin REST polling (Vercel mode); unset in dev = `http://localhost:4000` |

## Scripts

Run from the repo root unless noted. Lint/format/E2E tooling is installed at the root; `client`/`server` lint and format scripts call it via `../node_modules/.bin`, so run `npm run install:all` (or at least root `npm install`) first.

| Command                                     | What it does                                                            |
| ------------------------------------------- | ----------------------------------------------------------------------- |
| `npm run dev:server` / `npm run dev:client` | Persistent server (:4000) / Vite client (:5173)                         |
| `npm start`                                 | Production persistent server (serves `client/dist` when built)          |
| `npm run build`                             | Production client build to `client/dist`                                |
| `npm run lint` / `npm run lint:fix`         | ESLint over the repo                                                    |
| `npm run format` / `npm run format:check`   | Prettier write / check                                                  |
| `npm test`                                  | Server test suite (`node:test`)                                         |
| `npm run test:e2e`                          | Playwright E2E (builds client, boots persistent server in demo mode)    |
| `npm run check`                             | Syntax-check serverless entry, shared constants and server entry points |
| `npm run verify`                            | Lint + format check + tests + build                                     |

`client` and `server` also expose `lint`, `format`, `format:check`, `check` and `test:e2e` scripts; `server` adds `test` and a `build` alias for its syntax check (there is no server compile step). There is no client unit-test suite yet — client behaviour is covered by E2E and the build. See [docs/TESTING.md](docs/TESTING.md).

## API at a glance

All `/api` routes except `GET /api/health`, `POST /api/auth/register`, `POST /api/auth/login` and `POST /api/auth/logout` require the session cookie. Full reference: [docs/API.md](docs/API.md).

| Area            | Endpoints                                                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Health          | `GET /api/health` — store mode, transport (`socket`/`polling`), demo flag, counts                                                                                                    |
| Auth            | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/auth/profile`                                                            |
| Users           | `GET /api/users`, `GET /api/users/:userId`, `PATCH /api/users/:userId/role` (admin)                                                                                                  |
| Conversations   | `GET /api/conversations`, `POST /api/rooms`, `POST /api/dms`, `GET /api/conversations/:id`, `PATCH`/`DELETE /api/rooms/:id`, `POST /api/rooms/:id/join`, `POST /api/rooms/:id/leave` |
| Members         | `GET`/`POST /api/conversations/:id/members`, `PATCH /api/conversations/:id/members/:userId`                                                                                          |
| Messages        | `GET`/`POST /api/conversations/:id/messages` (multipart file optional), `POST /api/conversations/:id/read`, `PATCH`/`DELETE /api/messages/:id`, `GET /api/messages/search`           |
| Attachments     | `GET /api/attachments/:id/download` (membership required)                                                                                                                            |
| Presence/typing | `GET`/`POST /api/presence`, `POST /api/typing` (polling transport; Socket.io events in persistent mode)                                                                              |

## Deployment

Two supported shapes — details, smoke tests and the persistence checklist in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md):

1. **Vercel (hosted demo shape):** one project from the repo root. The client is served statically and `api/index.js` runs the Express app as a serverless function on the same origin. Transport is ~2s REST polling, labelled in the UI. Set `MONGODB_URI` + `JWT_SECRET` in Vercel for real persistence; without them it is a resetting demo. Root `package.json` runtime dependencies intentionally mirror the server's imports, because the serverless function resolves modules from the root install.
2. **Persistent host (true real-time):** run `server` on any always-on Node host (Render/Railway/VPS), set `CLIENT_ORIGIN`, `MONGODB_URI`, `JWT_SECRET`, and build the client with `VITE_SERVER_URL` pointing at it. The same server can also serve the built client itself.

## Documentation

- [docs/README.md](docs/README.md) — documentation index
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — layers, transports, request/event flow
- [docs/API.md](docs/API.md) — REST + Socket.io reference
- [docs/DATABASE.md](docs/DATABASE.md) — collections, indexes, demo vs MongoDB
- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) — colours, typography, layout, accessibility
- [docs/SECURITY.md](docs/SECURITY.md) and [SECURITY.md](SECURITY.md) — security model and reporting
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Vercel polling vs persistent Socket.io
- [docs/TESTING.md](docs/TESTING.md) — test suites, lint/format, CI

Current screenshots were captured from the running app at 375, 768, and 1440 px as `docs/screenshots/nexora-375.png`, `nexora-768.png`, and `nexora-1440.png`. The older `desktop-*`/`mobile-*` images predate the account-based redesign. Binary screenshots are excluded from the text snapshot push, so they may not appear on GitHub until uploaded separately.

## Author

Built by **Zain Ul Abidin** — Full-Stack / MERN Stack Developer.

https://zain-studio-omega.vercel.app

## License

[MIT](LICENSE)
