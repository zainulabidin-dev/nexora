# Changelog

All notable changes to NEXORA are recorded here. Dates are the day the change was made in this repository; deployment status is stated explicitly and never implied.

## 2026-12-30 (Account-based upgrade + docs/config)

- Accounts and authorisation: register/login/logout/profile with bcrypt password hashing (cost 12) and a 7-day JWT in an `httpOnly` `SameSite=Lax` cookie; global roles (`member`/`moderator`/`admin`, `ADMIN_EMAIL` bootstrap, last-admin/self-demotion guards) and per-room membership roles (`member`/`moderator`/`owner`). Display-name-only join is gone.
- Conversations: public/private rooms (create/join/leave/archive, member management) and one-to-one DMs alongside the seeded General/Announcements/Dev Talk rooms.
- Messages: edit (author-only), soft delete (author or moderators/admins in rooms), cursor-paginated history, membership-scoped search, and persisted unread counts via per-membership `lastReadAt`.
- Attachments: one file per message up to 2 MB (TXT/PDF/PNG/JPG/GIF/WebP/ZIP), bytes stored in the database with SHA-256, membership-checked downloads.
- Transports: Socket.io real-time on a persistent server (cookie-authenticated handshake, presence/typing/message events); hosted Vercel remains labelled ~2s REST polling — serverless cannot hold a socket, so the hosted demo is not instant-push.
- Persistence: MongoDB via Mongoose (users/conversations/memberships/messages/attachments, unique indexes, legacy import) when `MONGODB_URI` **and** `JWT_SECRET` are set; otherwise seeded in-memory demo mode whose accounts/messages/sessions may reset on restart or cold start. Demo accounts seed only in memory mode or with `SEED_DEMO_USERS=true`.
- Client: React Router routes (`/login`, `/register`, `/app`, room/DM/search/people/settings), three-pane workspace UI, Geist Sans/Mono, `#0B0F1A` / `#E8ECF4` / `#6366F1` / `#2DD4BF` palette.
- Docs/config: README rewritten for the account-based app; new `docs/` set (index, architecture, API, database, design system, security, deployment, testing) and root `SECURITY.md`; `.env.example` templates at root/client/server; `.editorconfig`, flat `eslint.config.js`, Prettier config/ignore, `playwright.config.js` E2E harness; lint/format/test/e2e/build/check scripts across root/client/server; CI workflow extended to root install + lint + syntax check + tests + build + E2E when specs exist. Root runtime dependencies mirror server imports for the Vercel function.
- Honest status: not pushed or deployed as part of this docs/config change. The CI workflow file may not push until the pushing credential/GitHub App has the `workflows` permission. Current 375/768/1440 px screenshots were captured locally as `docs/screenshots/nexora-*.png`; binary screenshots are excluded from the text snapshot push and older images predate this redesign. Local login Lighthouse measured Performance 83, Accessibility 100, Best Practices 96, SEO 91 on 30 Dec 2026.

## 2026-12-29 (Premium UI redesign — Aurora Signal)

- Full visual redesign, function preserved: obsidian-glass surfaces, aurora teal→violet light, lime signal accent. New `client/src/hooks/useTilt.js` drives CSS 3D pointer tilt on non-form `data-tilt` surfaces (empty-state card; join form card intentionally excluded so inputs never move under the pointer) and `--px/--py` parallax (aurora orbs, grid, message backdrop) with rAF-throttled passive listeners; disabled for `prefers-reduced-motion` and coarse pointers, and CSS reduced-motion block removes all transforms/animations. Micro-interactions: button shine sweep, presence pulse, message/room/search 3D hover lift, badge pop, panel/message entrance. Responsive with `overflow-x: clip` and minmax grids; theme-color updated. No API, transport or data changes.

## 2026-12-29 (Message search, SEO, accessibility)

- Message search end to end: `GET /api/messages/search` (text/author, case-insensitive, optional `roomId` scope, `limit` clamped 1–50, newest first, room name on each hit) backed by `searchMessages` in both memory and MongoDB stores (regex-escaped), plus sidebar search UI with debounce, current-room scope toggle, highlighted matches, loading/empty/error states and click-to-open-room. Works in Socket.io and labelled polling modes; no auth added or claimed (display-name demo).
- SEO/social meta in `client/index.html`: description, author, robots, theme-color, Open Graph and Twitter cards with `client/public/og-image.png` (existing desktop screenshot). No canonical/og:url added — live domain not recorded in-repo.
- Accessibility: skip-to-main-content link on join and chat screens, `main` landmarks focusable, global `prefers-reduced-motion` handling (animations/transitions/scroll), reduced-motion-aware message auto-scroll; existing `:focus-visible` outline kept. Sidebar now says "Joined as … (display name only, no account)" instead of "Signed in as".
- Tests: `server/tests/messageSearch.test.js` (cross-room/author match, room scope, empty result, literal regex characters, 400/404, limit clamping, validation).
- CI (`.github/workflows/ci.yml`) already present from the infra change; verified it installs server+client, runs tests, syntax check and client build. Not pushed/deployed in this change.

## 2026-12-29

- Security upgrade (Universal Master Instructions audit): API security headers, x-powered-by disabled, write-endpoint rate limiting (429), middleware tests.

## 2026-12-29 (Infra)

- Added MIT `LICENSE` and GitHub Actions CI (`.github/workflows/ci.yml`: install, test, check/build as applicable). Not pushed/deployed in this change.
