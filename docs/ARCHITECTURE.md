# NEXORA architecture

## Overview

NEXORA is a two-part real-time chat platform:

- **Client** (React + Vite) owns presentation and socket state through one hook, `useChat`.
- **Server** (Express + Socket.io) owns rooms, presence, typing and message history.

## Server layers

1. **Transport**
   - REST (`src/routes/api.js`): `GET /api/health`, `GET /api/rooms`, `GET /api/rooms/:roomId/messages`.
   - Socket.io (`src/socket/index.js`): `user:join`, `room:create`, `room:join`, `message:send`, `typing:start`, `typing:stop`; emits `session:ready`, `rooms:list`, `room:created`, `room:history`, `message:new`, `presence:list`, `typing:update`, `error:notice`.
2. **Business logic** — `ChatService` validates input, tracks presence, and coordinates rooms/messages. It has no Express or Socket.io imports, so it is unit-testable in isolation.
3. **Persistence** — a repository interface (`listRooms`, `getRoom`, `createRoom`, `listMessages`, `addMessage`) with two implementations:
   - `MemoryStore`: zero-setup demo mode; data resets on restart.
   - `MongoStore`: Mongoose models with seeded rooms; enabled by `MONGODB_URI`.

## Client state

`useChat` is the single source of truth: connection status, session name, rooms, presence, active room, messages keyed by room, typing users keyed by room, and unread counts. Components are presentational and receive data/handlers as props.

## Design

Deep green + orange Swiss-grid editorial system matching the NEXORA portfolio cover: strong typography, grid lines, uppercase eyebrows, high-contrast cream text, visible focus states, `prefers-reduced-motion` support, and a slide-in rooms panel on mobile.

## Known demo limits

- Display-name join is intentionally account-free for demo purposes; production auth (JWT/sessions) is the natural next step.
- In-memory mode loses history on restart; set `MONGODB_URI` for persistence.
- Single server instance; horizontal scaling would add the Socket.io Redis adapter.
