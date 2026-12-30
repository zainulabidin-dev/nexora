# NEXORA architecture

## Overview

NEXORA is an account-based communication platform with three runtime shapes sharing one codebase:

1. **Persistent server** (`server/src/index.js`) — Express REST API + Socket.io on one HTTP server; optionally serves the built client. This is the only true real-time shape.
2. **Vercel serverless** (`api/index.js`) — the same Express app as a single function, client served statically from the same origin. No persistent socket is possible, so the client polls the REST API about every 2 seconds and the UI labels the mode as polling.
3. **Local development** — Vite client on :5173 talking to the persistent server on :4000 over Socket.io.

Persistence is orthogonal to transport: MongoDB when `MONGODB_URI` is set, otherwise a seeded in-memory demo store that resets on restart/cold start. Production persistence requires **both** `MONGODB_URI` and `JWT_SECRET`; the server refuses to start with MongoDB configured but no JWT secret, and demo mode falls back to an ephemeral secret (sessions may reset).

## Server layers

```
transport            business logic              persistence
─────────────        ──────────────────          ─────────────────────────
routes/api.js   ─┐
                 ├─► ChatService (EventEmitter) ─► store interface
socket/index.js ─┘        │                        ├─ MemoryStore (demo)
                          │                        └─ MongoStore (Mongoose)
                          └─ 'event' emissions ─► Socket.io fan-out
```

1. **Transport**
   - REST (`server/src/routes/api.js`): authenticated JSON API for auth, users, conversations (rooms/DMs), members, messages, search, attachments, presence and typing. Full reference in [API.md](API.md). REST is the source of truth in both transports; the polling client uses it for everything.
   - Socket.io (`server/src/socket/index.js`, persistent mode only): authenticates the handshake from the session cookie, joins `user:<id>` and `conversation:<id>` rooms, accepts `conversation:join`, `typing:start`, `typing:stop`, and fans out `ChatService` events (`message:new`, `message:updated`, `message:deleted`, `conversation:created/updated/deleted`, `typing:update`, `presence:update`, `unread:update`, `user:updated`, `session:ready`).
2. **Business logic** — `ChatService` (`server/src/services/chatService.js`) owns validation hand-off, bcrypt password hashing, JWT issue/verify, role and membership authorisation, unread computation, search scoping, attachment rules, and in-process presence/typing state. It imports no Express/Socket.io code, so it is unit-testable against either store.
3. **Persistence** — a small repository interface (`get`, `findOne`, `find`, `count`, `insert`, `insertIfAbsent`, `update`, `remove`) over five collections (`users`, `conversations`, `memberships`, `messages`, `attachments`), implemented by `MemoryStore` (demo/tests) and `MongoStore` (Mongoose; see [DATABASE.md](DATABASE.md)). `server/src/bootstrap.js` picks the store from `MONGODB_URI`, enforces the JWT-secret rule, and seeds rooms (and demo users in memory mode, or when `SEED_DEMO_USERS=true`).
4. **Cross-cutting middleware** — security headers/CSP, credentialed CORS against an origin allow-list, cookie parsing, CSRF origin check on writes, per-process rate limits (general writes, auth, uploads), JSON body limit (64 KB), Multer memory uploads (1 file, 2 MB), and a JSON error handler (`{ error, code? }`). See [SECURITY.md](SECURITY.md).
5. **Shared constants** (`shared/constants.js`) — roles, length limits, allowed file types and demo-account definitions used by both client and server, so validation rules cannot drift between them.

## Client

- **Routing** (React Router): `/` redirects by auth state; `/login`, `/register`; protected `/app` (home), `/app/rooms/:conversationId`, `/app/dm/:conversationId`, `/app/search`, `/app/people`, `/app/settings`; unknown paths render a not-found view.
- **State** — `client/src/hooks/useChat.js` is the single source of truth: auth status/user, conversations, presence, active conversation, messages, typing, unread counts, and transport status. Components under `client/src/components/` and the three-pane `client/src/views/ChatView.jsx` are presentational.
- **Transport selection** (`client/src/lib/socket.js`): `VITE_SERVER_URL` set → Socket.io against that origin; production build without it → same-origin REST polling (~2s heartbeat that also refreshes conversations/presence); dev without it → Socket.io against `http://localhost:4000`. The API base follows the same decision, and requests always send credentials so the session cookie flows in both modes.
- **Design** — Geist Sans/Mono, deep-navy/indigo/teal tokens, three-pane workspace; see [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md).

## Auth flow

1. Register/login validates input, bcrypt-compares or hashes (cost 12), and returns the public user plus a `Set-Cookie: nexora_session=<JWT>; HttpOnly; SameSite=Lax; Path=/; Max-Age=7d` (`Secure` in production/on Vercel). The JWT carries only `sub` (user id), issuer `nexora`, 7-day expiry.
2. Every REST request and every Socket.io handshake resolves the cookie to a user server-side; there is no client-readable token.
3. Logout clears the cookie. There is no server-side session revocation list — a copied cookie stays valid until expiry or secret rotation (see known limits in [SECURITY.md](SECURITY.md)).

## Authorisation model

- Global roles: `member`, `moderator`, `admin`. Only admins change global roles; self-demotion and removing the last admin are blocked. `ADMIN_EMAIL` promotes the matching registration to admin.
- Room membership roles: `member`, `moderator`, `owner`. Owners/moderators (and global moderators/admins) update rooms and manage members; only the owner or an admin archives a room or assigns ownership; the last owner cannot be demoted.
- Read access: public rooms are readable by any signed-in user; private rooms and DMs require membership/participation (global moderators/admins can read rooms for moderation). Posting, marking read, searching a conversation and downloading attachments require membership.
- Messages: authors edit their own; deletion is soft (`deletedAt`/`deletedBy`, text and attachments hidden) by the author, or by moderators/admins in rooms; in DMs only the author or an admin can delete.

## Presence, typing, unread

- Presence and typing are **in-process** state (socket connections and/or polling heartbeats; typing expires after ~4s). They are not stored in MongoDB and do not span multiple server instances.
- Unread counts **are persisted**: each membership stores `lastReadAt`; unread = non-deleted messages from others after that timestamp. Posting or marking read advances it. This survives reloads/restarts when MongoDB is configured, and resets with the demo store otherwise.

## Attachments

Uploads arrive as multipart form data (one file, ≤2 MB, allow-listed MIME + extension pairs), are hashed (SHA-256) and stored as bytes in the `attachments` collection — MongoDB document in persistent mode, memory in demo mode. Message payloads carry metadata only; bytes are served by an authenticated, membership-checked download endpoint with `Content-Disposition: attachment` and `nosniff`. There is no object storage/CDN; the 2 MB cap keeps database-stored bytes reasonable for this scale.

## Known limits / scaling notes

- Single-process presence/typing/rate-limit state; horizontal scaling would need a shared adapter (e.g. Socket.io Redis adapter) and edge rate limiting.
- Search is a case-insensitive substring match over the user's memberships (regex-escaped in MongoDB queries via the store filter layer), not a full-text index.
- No email verification, password reset, OAuth, or session revocation yet.
- Demo-memory mode is for evaluation only: data and sessions reset, and demo credentials are public.
