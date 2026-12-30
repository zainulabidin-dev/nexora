# NEXORA API reference

Base path: `/api` on the server origin (same origin on Vercel; `http://localhost:4000` in local dev). All request/response bodies are JSON unless noted. Timestamps are ISO 8601 strings.

## Authentication

Sessions are a JWT in an `httpOnly` cookie named `nexora_session` (`SameSite=Lax`, `Path=/`, 7-day expiry, `Secure` in production/on Vercel). Clients must send credentials (`fetch(..., { credentials: 'include' })`); there is no bearer-token mode and the token is never exposed to JavaScript.

Public endpoints: `GET /api/health`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`. Everything else returns `401 { "error": "Sign in to continue." }` without a valid cookie.

Write requests (`POST`/`PATCH`/`DELETE`) with an `Origin` header are rejected with `403` unless the origin is same-origin or in the `CLIENT_ORIGIN` allow-list (CSRF defence alongside `SameSite=Lax`).

## Errors and limits

Errors are `{ "error": "message" }` (plus `code` when set) with conventional statuses: `400` validation, `401` unauthenticated/bad credentials, `403` forbidden/origin, `404` not found or not accessible as such, `409` duplicate email/username/record, `413` file too large, `415` file type not allowed, `429` rate limited, `500` internal (details logged server-side only).

Rate limits are per process (see [SECURITY.md](SECURITY.md)): general writes 600/10 min per IP, auth attempts 30/15 min per IP+email, uploads 60/10 min per user. JSON bodies are capped at 64 KB.

Field limits (from `shared/constants.js`): display name 2–48 chars, username 3–32 (slugified), email ≤254, password 8–128, bio ≤240, room name 2–64, room topic ≤180, message ≤4000, search query 2–120, file ≤2 MB.

## Object shapes

**Public user** — `id`, `displayName`, `username`, `email`, `role` (`member|moderator|admin`), `bio`, `lastSeenAt`, `online`, `createdAt`. Password hashes are never returned.

**Conversation** — `id`, `type` (`room|dm`), `name` (for DMs, the other user's display name), `topic`, `visibility` (`public|private`), `ownerId`, `createdByName`, `participantIds`, `otherUser` (DMs), `joined`, `memberRole` (`member|moderator|owner|null`), `memberCount`, `onlineCount`, `unreadCount`, `lastMessageAt`, `lastMessagePreview`, `createdAt`, `updatedAt`.

**Message** — `id`, `conversationId`, `authorId`, `authorName`, `authorUsername`, `authorRole`, `text`, `attachments` (metadata: `id`, `filename`, `mime`, `size`, `sha256`), `editedAt`, `deletedAt`, `deletedBy`, `createdAt`, `updatedAt`. Soft-deleted messages return empty `text` and no attachments.

**Member** — public user plus `memberRole` and `joinedAt`.

List endpoints return pagination fields `page`, `limit`, `total`, `totalPages` where noted; message/search lists use opaque cursors (`nextCursor`, `null` when exhausted). Invalid cursors are `400`.

## Endpoints

### Health

`GET /api/health` (public) →
`{ ok, service: "nexora-api", store: "memory"|"mongodb", persistence: "demo-memory"|"mongodb", transport: "socket"|"polling", realtime: "socket.io"|"polling", demo, counts: { users, conversations, messages, attachments }, timestamp }`

Use this to verify a deployment's mode honestly: `transport: "polling"` + `demo: true` is the resetting Vercel demo shape.

### Auth

| Endpoint                  | Body                                          | Response                                                                                                                                          |
| ------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/auth/register` | `{ displayName, email, password, username? }` | `201 { user, demo }` + session cookie. `409` on duplicate email/username. New users auto-join the seed rooms; `ADMIN_EMAIL` match grants `admin`. |
| `POST /api/auth/login`    | `{ email, password }`                         | `{ user, demo }` + session cookie. `401` on bad credentials (same message either way).                                                            |
| `POST /api/auth/logout`   | —                                             | `{ ok: true }`, clears the cookie.                                                                                                                |
| `GET /api/auth/me`        | —                                             | `{ user, demo, transport }`                                                                                                                       |
| `PATCH /api/auth/profile` | `{ displayName?, bio? }`                      | `{ user }`; `400` if nothing to update.                                                                                                           |

### Users

| Endpoint                                           | Notes                                                                                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/users?q=&page=&limit=&sort=name\|recent` | Search display name/username/email; `limit` clamped 1–100 (default 30). Returns `{ users, page, limit, total, totalPages, currentUserId }`. |
| `GET /api/users/:userId`                           | `{ user }`; `404` if unknown.                                                                                                               |
| `PATCH /api/users/:userId/role` `{ role }`         | Admin only (`403` otherwise). Blocks self-demotion and removing the last admin (`400`). Returns `{ user }`.                                 |

### Conversations, rooms, DMs

| Endpoint                                                                                                                                                | Notes                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/conversations?type=all\|room\|dm&q=&filter=all\|joined\|discoverable&visibility=all\|public\|private&sort=recent\|name\|members&page=&limit=` | Only conversations visible to the caller (own DMs, public rooms, joined/moderated private rooms). `limit` clamped 1–100 (default 50). Returns `{ conversations, page, limit, total, totalPages, presence, demo, transport }`. |
| `GET /api/rooms`                                                                                                                                        | Compatibility alias: `GET /api/conversations?type=room`, plus `rooms` mirroring `conversations`. Auth required.                                                                                                               |
| `POST /api/rooms` `{ name, topic?, visibility? }`                                                                                                       | `201 { conversation }`; creator becomes `owner`.                                                                                                                                                                              |
| `POST /api/dms` `{ userId }`                                                                                                                            | `201 { conversation }`; idempotent per user pair. `400` for self-DM, `404` unknown user.                                                                                                                                      |
| `GET /api/conversations/:conversationId`                                                                                                                | `{ conversation }`; `403` without access, `404` if missing/archived.                                                                                                                                                          |
| `PATCH /api/rooms/:roomId` `{ name?, topic?, visibility? }`                                                                                             | Owner/moderator/admin only.                                                                                                                                                                                                   |
| `DELETE /api/rooms/:roomId`                                                                                                                             | Archives the room (soft delete). Owner or admin only; DMs cannot be archived.                                                                                                                                                 |
| `POST /api/rooms/:roomId/join`                                                                                                                          | Join a public room (private rooms: `403`, ask to be added). Returns `{ conversation }`.                                                                                                                                       |
| `POST /api/rooms/:roomId/leave`                                                                                                                         | Leave a room; DMs cannot be left (`400`).                                                                                                                                                                                     |

### Members

| Endpoint                                                              | Notes                                                                                                                                |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/conversations/:conversationId/members`                      | `{ members }`, oldest membership first. Read access required.                                                                        |
| `POST /api/conversations/:conversationId/members` `{ userId, role? }` | Rooms only; owner/moderator/admin. Assigning `owner` requires current owner or admin. `201 { member }`.                              |
| `PATCH /api/conversations/:conversationId/members/:userId` `{ role }` | Rooms only; owner/moderator/admin. Demoting the last owner is `400`; promoting to owner updates `ownerId`. Returns `{ membership }`. |

### Messages

| Endpoint                                                         | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/conversations/:conversationId/messages?cursor=&limit=` | Newest page first internally, returned oldest→newest within the page; `limit` clamped 1–100 (default 50). Returns `{ conversation, messages, nextCursor, typing, presence }`. Read access required.                                                                                                                                                                                                                                        |
| `POST /api/conversations/:conversationId/messages`               | Membership required. JSON `{ text }` **or** `multipart/form-data` with `text` and one `file` field (≤2 MB; TXT/PDF/PNG/JPG/GIF/WebP/ZIP, MIME and extension must agree). Text may be empty only with a file. `201 { message }`. Advances the sender's read marker.                                                                                                                                                                         |
| `POST /api/conversations/:conversationId/read`                   | Membership required. Persists `lastReadAt`; returns `{ conversationId, unreadCount: 0, lastReadAt }`.                                                                                                                                                                                                                                                                                                                                      |
| `PATCH /api/messages/:messageId` `{ text }`                      | Author only (`403` otherwise); sets `editedAt`. Empty text allowed only if the message has an attachment.                                                                                                                                                                                                                                                                                                                                  |
| `DELETE /api/messages/:messageId`                                | Soft delete. Author, or moderator/admin in rooms; author or admin in DMs. Returns the deleted-shaped `{ message }`.                                                                                                                                                                                                                                                                                                                        |
| `GET /api/messages/search?q=&conversationId=&cursor=&limit=`     | Case-insensitive substring match on text/author, newest first, **only across conversations the caller is a member of** (optional `conversationId` — legacy `roomId` also accepted — scopes to one, membership required). `q` 2–120 chars (`400` otherwise); `limit` clamped 1–50 (default 20). Returns `{ query, results, nextCursor, count }`; each result adds `conversationName` and `conversationType`. Deleted messages are excluded. |

### Attachments

`GET /api/attachments/:attachmentId/download` — membership in the attachment's conversation required; attachments of deleted messages return `404` (except to admins). Responds with the stored bytes, original `Content-Type`, `Content-Disposition: attachment; filename*=UTF-8''…`, and `X-Content-Type-Options: nosniff`.

### Presence and typing (polling transport)

| Endpoint                                        | Notes                                                                                                                                                                                           |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/presence`                             | `{ presence }` — online users known to this process.                                                                                                                                            |
| `POST /api/presence` `{ conversationId? }`      | Heartbeat. Returns `{ presence, conversations, page, limit, total, totalPages, demo, transport }` (conversation list capped at 100) so one poll refreshes presence, unread counts and previews. |
| `POST /api/typing` `{ conversationId, typing }` | Sets/clears typing (auto-expires ~4s). Returns `{ conversationId, typing }` (other typists).                                                                                                    |

On Vercel the client calls these about every 2 seconds; that polling cadence — not push — is the hosted update latency.

## Socket.io events (persistent mode only)

Connect to the server origin with credentials; the handshake is authenticated from the `nexora_session` cookie and rejected when signed out. The socket joins `user:<userId>` and a room per membership.

Client → server:

| Event                          | Payload              | Notes                                                             |
| ------------------------------ | -------------------- | ----------------------------------------------------------------- |
| `conversation:join`            | `{ conversationId }` | Membership-checked; ack `{ ok: true }` or `{ ok: false, error }`. |
| `typing:start` / `typing:stop` | `{ conversationId }` | Best-effort; REST remains the source of truth.                    |

Server → client:

| Event                                                                    | Payload                                             |
| ------------------------------------------------------------------------ | --------------------------------------------------- |
| `session:ready`                                                          | `{ userId, presence }` on connect                   |
| `message:new` / `message:updated` / `message:deleted`                    | `{ message, conversationId? }`                      |
| `conversation:created` / `conversation:updated` / `conversation:deleted` | `{ conversation }` or `{ conversationId }`          |
| `typing:update`                                                          | `{ conversationId, typing }`                        |
| `presence:update`                                                        | `{ presence }` (broadcast)                          |
| `unread:update`                                                          | `{ conversationId, unreadCount }` (to the user)     |
| `user:updated`                                                           | `{ user }` (to the affected user, e.g. role change) |

Writes still go through REST in socket mode; sockets deliver notifications, and clients refetch authoritative state as needed.
