# Changelog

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
