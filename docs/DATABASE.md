# NEXORA database

NEXORA persists through a repository interface with two implementations:

- **MongoDB** (`server/src/store/mongoStore.js`, Mongoose models in `server/src/models/index.js`) when `MONGODB_URI` is set. This is the only production persistence. `JWT_SECRET` must also be set or the server refuses to start.
- **In-memory demo store** (`server/src/store/memoryStore.js`) otherwise: seeded rooms and demo accounts, everything resets on restart or serverless cold start. Sessions use an ephemeral JWT secret in this mode and may also reset.

Both stores expose the same operations (`get`, `findOne`, `find`, `count`, `insert`, `insertIfAbsent`, `update`, `remove`) over five collections, with a shared filter translator (`server/src/repositories/filter.js`) supporting `$or/$and/$in/$nin/$ne/$gt/$gte/$lt/$lte/$contains/$exists`. `$contains` is a case-insensitive substring match — in MongoDB a regex with the user input escaped, so search terms are always literal.

IDs are strings: UUIDs for users/messages/attachments, slugs for rooms, deterministic ids for seed rooms (`general`, `announcements`, `dev-talk`), memberships (`<conversationId>:<userId>`) and demo users (`demo-<role>`). Every document carries `createdAt`/`updatedAt`.

## Collections

### `nexora_users`

| Field          | Notes                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------ |
| `_id`          | User id (string)                                                                           |
| `displayName`  | 2–48 chars, indexed for name sorting/search                                                |
| `username`     | Lowercase slug, 3–32 chars, **unique index**                                               |
| `email`        | Lowercase, ≤254 chars, **unique index**                                                    |
| `passwordHash` | bcrypt hash (cost 12); `select: false` in Mongoose, loaded explicitly only for auth checks |
| `role`         | `member` \| `moderator` \| `admin`, indexed                                                |
| `bio`          | ≤240 chars                                                                                 |
| `lastSeenAt`   | Updated on login/heartbeat                                                                 |

### `nexora_conversations`

Rooms and DMs share one collection, distinguished by `type`.

| Field            | Notes                                                                                                                       |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `_id`            | Conversation id (room slug or UUID)                                                                                         |
| `type`           | `room` \| `dm`, indexed                                                                                                     |
| `name` / `topic` | Rooms: 2–64 / ≤180 chars. DMs: name derived from the other participant                                                      |
| `visibility`     | `public` \| `private` (DMs are private), indexed                                                                            |
| `ownerId`        | Room owner user id, indexed                                                                                                 |
| `createdByName`  | Display name snapshot at creation                                                                                           |
| `participantIds` | DM participant user ids                                                                                                     |
| `participantKey` | Sorted participant pair key for DMs, **unique partial index** on string values only (one DM per pair; rooms omit the field) |
| `lastMessageAt`  | Drives recent-first listing                                                                                                 |
| `deletedAt`      | Soft-delete/archive marker; archived rooms disappear from lists and reads                                                   |

Index: `{ type: 1, visibility: 1, lastMessageAt: -1 }`, plus `name`.

### `nexora_memberships`

Join table between users and conversations; also the unread-state record.

| Field                      | Notes                                                                                                                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_id`                      | `<conversationId>:<userId>`                                                                                                                                                                    |
| `conversationId`, `userId` | Indexed both ways; **unique compound index** `{ conversationId: 1, userId: 1 }`                                                                                                                |
| `role`                     | `member` \| `moderator` \| `owner` (room role; DMs use `member`)                                                                                                                               |
| `joinedAt`                 | Membership start                                                                                                                                                                               |
| `lastReadAt`               | **Persisted unread marker.** Unread count = non-deleted messages from other authors with `createdAt > lastReadAt`. Posting a message or calling `POST /api/conversations/:id/read` advances it |

### `nexora_messages`

| Field                           | Notes                                                                                                     |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `_id`                           | Message id (UUID)                                                                                         |
| `conversationId`                | Indexed with `createdAt`/`_id` for cursor pagination                                                      |
| `authorId` / `authorName`       | Author id (indexed with `createdAt`) plus name snapshot for search/display                                |
| `text`                          | ≤4000 chars; may be empty for attachment-only messages                                                    |
| `attachmentIds` / `attachments` | Attachment ids plus denormalised metadata (`id`, `filename`, `mime`, `size`, `sha256`) for list rendering |
| `editedAt`                      | Set on edit                                                                                               |
| `deletedAt` / `deletedBy`       | Soft delete; API hides text/attachments, search and unread counts exclude deleted messages                |

Indexes: `{ conversationId: 1, createdAt: -1, _id: -1 }`, `{ authorId: 1, createdAt: -1 }`, `text`.

### `nexora_attachments`

Attachment **bytes live in the database** (no object storage). The 2 MB upload cap and one-file-per-message rule keep documents small.

| Field                                         | Notes                                                                        |
| --------------------------------------------- | ---------------------------------------------------------------------------- |
| `_id`                                         | Attachment id (UUID)                                                         |
| `conversationId` / `messageId` / `uploaderId` | Indexed; download authorisation is by conversation membership                |
| `filename`                                    | Sanitised original name, ≤180 chars                                          |
| `mime`                                        | Allow-listed type (TXT, PDF, PNG, JPG, GIF, WebP, ZIP); extension must agree |
| `size`                                        | Bytes, 1–2 MB                                                                |
| `sha256`                                      | Hex digest of the stored bytes                                               |
| `data`                                        | Raw bytes (Buffer); `select: false`, loaded explicitly for downloads         |

Index: `{ conversationId: 1, createdAt: -1 }`.

## Seeding and legacy import

On startup the service idempotently seeds the three public rooms. Demo users (admin/moderator/member, public credentials) are seeded in memory mode, or in MongoDB only when `SEED_DEMO_USERS=true` — leave that unset for any real deployment. New registrations auto-join the seed rooms.

`MongoStore.init()` also runs a one-way legacy import: documents from the pre-account demo schema are copied into the current collections when present, so an upgraded deployment keeps its rooms/messages. It is insert-if-absent and safe to run on every boot.

## Operational notes

- Back up MongoDB (e.g. Atlas backups) — attachment bytes and unread state are in the database, there is no other copy.
- Rotating `JWT_SECRET` invalidates all sessions; users simply sign in again. Passwords are unaffected.
- Presence and typing are **not** stored; they are per-process runtime state (see [ARCHITECTURE.md](ARCHITECTURE.md)).
- No migrations framework: schema changes so far are additive with `strict: false` Mongoose schemas and startup seeding/import. Plan a real migration step before any destructive schema change.
