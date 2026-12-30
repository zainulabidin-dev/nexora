# NEXORA security model

This describes what the code actually does today, including its limits. For vulnerability reporting see [../SECURITY.md](../SECURITY.md).

## Authentication and sessions

- Passwords are hashed with **bcrypt, cost 12**; plaintext passwords are never stored or logged. Login compares against a dummy hash when the email is unknown, and returns the same `401` message for unknown email and wrong password.
- Sessions are JWTs (`sub` = user id, issuer `nexora`, 7-day expiry) in an **`httpOnly`, `SameSite=Lax`** cookie (`nexora_session`), `Secure` by default in production/on Vercel. The token is never readable by page JavaScript and is not stored in `localStorage`.
- With MongoDB configured, `JWT_SECRET` is mandatory — the server refuses to start without it. In demo-memory mode an ephemeral secret is generated per process, so sessions reset with the data.
- Socket.io handshakes (persistent mode) authenticate from the same cookie; unauthenticated sockets are rejected.
- **Limits:** no email verification, password reset, MFA, OAuth, or server-side session revocation. Logout clears the cookie, but a copied cookie remains valid until expiry or `JWT_SECRET` rotation (which signs everyone out).

## Authorisation

- Global roles `member` / `moderator` / `admin`; per-room roles `member` / `moderator` / `owner`. All checks are server-side in `ChatService`; the client only hides controls.
- Private rooms and DMs require membership/participation to read; posting, marking read, conversation-scoped search and attachment downloads require membership. Search never returns messages outside the caller's memberships.
- Message edit is author-only; delete is soft and restricted (author, or moderators/admins in rooms; author or admin in DMs). Attachments of deleted messages are not downloadable (admins excepted).
- Guard rails: only admins change global roles; self-demotion, removing the last admin, and demoting the last room owner are blocked; only the owner/admin assigns room ownership or archives a room.
- Demo accounts have public credentials by design. They are seeded only in memory mode or with `SEED_DEMO_USERS=true`; never enable that on a real deployment, and treat any demo deployment as public data.

## Input handling

- Server-side validation for every field (lengths in `shared/constants.js`): display name, username (slugified), email format, password 8–128, bio, room name/topic/visibility, message text ≤4000, search query 2–120.
- Search input is treated literally: substring matching in memory, regex-escaped in MongoDB queries — no regex injection.
- Uploads: one file, ≤2 MB, allow-listed MIME **and** extension pairs (TXT, PDF, PNG, JPG, GIF, WebP, ZIP), filename sanitised, SHA-256 recorded. Downloads are authenticated, membership-checked, served as `Content-Disposition: attachment` with `nosniff`. File contents are not virus-scanned or content-sniffed beyond the declared type — treat downloads as untrusted files.
- JSON bodies capped at 64 KB; malformed JSON is a `400`, duplicate keys/records a `409`, unknown errors a generic `500` (details only in server logs). `x-powered-by` is disabled.

## Transport and headers

- CORS is credentialed against an explicit origin allow-list (`CLIENT_ORIGIN` plus the Vercel deployment's own origins); unknown origins get no CORS grant.
- CSRF: `SameSite=Lax` cookie plus an Origin check on write requests (same-origin or allow-listed only, else `403`).
- Security headers on responses: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy` denying camera/microphone/geolocation, and a Content-Security-Policy (`default-src 'none'` for API responses; self-only scripts/styles/fonts/images for the app shell, `frame-ancestors 'none'`). API responses are `Cache-Control: no-store`.
- TLS is the host's job: Vercel provides HTTPS; a persistent host must terminate TLS (or sit behind a TLS proxy) and keep `COOKIE_SECURE` on. `TRUST_PROXY` defaults on only on Vercel; enable it deliberately elsewhere so rate-limit IPs are meaningful.

## Rate limiting and abuse

Per-process limits: general writes 600/10 min per IP, auth attempts 30/15 min per IP+email, uploads 60/10 min per user; excess returns `429`. These reset on restart and do not span instances — a scaled or public production deployment should also enforce limits at the platform edge/WAF. There is no CAPTCHA, email verification or content moderation queue; moderation is role-based message/room management only.

## Secrets and configuration

- `MONGODB_URI` and `JWT_SECRET` are secrets: set them in Vercel/host environment settings, never commit them, never put them in `VITE_*` variables (client env is public at build time). `.env` files are git-ignored; only `.env.example` templates are committed.
- Root `package.json` runtime dependencies mirror the server's imports because the Vercel function resolves from the root install — when adding a server dependency, add it to both `server/package.json` and root `package.json`.
- Dependencies are pinned by lockfiles (`package-lock.json` at root, `client/`, `server/`); CI installs with `npm ci`.

## Known gaps (honest list)

- No session revocation, password reset, email verification, MFA or OAuth.
- No malware scanning of attachments; type checks are declaration-based.
- Presence/typing/rate-limit state is per-process; multi-instance deployment needs shared infrastructure.
- Search is substring matching, not a full-text index; message bodies are stored unencrypted in MongoDB (encryption at rest is the database provider's setting).
- No audit log of moderation/admin actions.
