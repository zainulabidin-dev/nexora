# Testing NEXORA

## Quick reference

From the repo root (after `npm run install:all`):

```bash
npm run lint          # ESLint (flat config, root tooling)
npm run format:check  # Prettier check (npm run format to write)
npm test              # server test suite (node:test)
npm run build         # production client build
npm run check         # syntax-check api/, shared/, server entry points
npm run test:e2e      # Playwright E2E against the persistent server
npm run verify        # lint + format:check + test + build
```

`client` and `server` packages expose their own `lint`, `format`, `format:check` and `check` scripts; they call the root-installed ESLint/Prettier via `../node_modules/.bin`, so the root install must exist. `server` also has `test`; its `build` is an alias for the syntax check (no compile step). There is no client unit-test suite yet — client behaviour is covered by the production build and E2E.

## Server tests

`server/tests/` runs on Node's built-in test runner (`node --test "tests/*.test.js"`), mostly against the in-memory store — no secrets or network needed; the persistence test additionally uses a throwaway local `mongod` when available:

| File                           | Covers                                                                                                                                                                                                                                                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth.test.js`                 | Register/login/logout/me/profile, httpOnly cookie, validation, duplicate email/username (409), role guards                                                                                                                                                                                                       |
| `rooms.test.js`                | Room create/list/search/sort/filter/pagination, join/leave + owner succession, private-room invisibility, DMs, member roles                                                                                                                                                                                      |
| `messages.test.js`             | Send/list order, validation, public-room read vs post, cursor pagination, edit/delete rules, unread counts                                                                                                                                                                                                       |
| `messageSearch.test.js`        | Search matching/scoping, no private/DM leakage, literal regex characters, limit clamping                                                                                                                                                                                                                         |
| `attachments.test.js`          | Upload/download round-trip and headers, file-only messages, download authorisation, type/size validation                                                                                                                                                                                                         |
| `pollingApi.test.js`           | REST polling shape: health/transport labelling, heartbeat presence, cross-client messages/unread, typing                                                                                                                                                                                                         |
| `socketFlow.test.js`           | Socket auth denial, `session:ready`/presence, real-time message/edit/delete/typing fan-out                                                                                                                                                                                                                       |
| `security.test.js`             | Security headers/CSP, rate limits (write/auth/upload), CSRF origin check                                                                                                                                                                                                                                         |
| `chatService.test.js`          | Validation units (registration/login/profile/room/message/search/file), cursors, limits                                                                                                                                                                                                                          |
| `persistence.test.js`          | Restart persistence against a real throwaway `mongod` (users/room/DM/messages/attachment/unread survive server + database restart). Needs a `mongod` binary (`MONGOD_BIN` or cached/system install); skips cleanly with a stated reason when no binary is available, so CI without `mongod` does not exercise it |
| `harness.test.js` + `helpers/` | Test-harness self-check (the runner can fail) and shared client helpers                                                                                                                                                                                                                                          |

When behaviour changes, update or add tests in the same change — especially auth/authorisation paths (roles, private rooms/DMs, attachment access), which must fail closed.

## E2E tests (Playwright)

`playwright.config.js` (root) defines the harness:

- Specs live in `tests/e2e/` (`*.spec.js`).
- The `webServer` builds the client with `VITE_SERVER_URL=http://127.0.0.1:4173` and boots the persistent server on port 4173 in seeded demo-memory mode, waiting on `/api/health`. This exercises the real Socket.io shape end to end; no MongoDB or secrets are required.
- Chromium (Desktop Chrome device profile); traces on first retry; CI gets one retry and the GitHub reporter.
- First run locally: `npx playwright install chromium` (CI uses `--with-deps`).
- The webServer command uses POSIX env syntax — run E2E on Linux/macOS/CI, or adapt the command for Windows shells.

If `tests/e2e/` has no specs, `npm run test:e2e` fails with "no tests found" locally, and CI skips the E2E steps (they are gated on spec files existing). Do not describe E2E coverage as existing until specs are present and passing.

## Lint and format

- ESLint flat config: `eslint.config.js` — `@eslint/js` recommended, browser globals + `eslint-plugin-react-hooks` for `client/src`, Node globals for `server/`, `api/`, `shared/`, `tests/` and root config files. `node_modules`, `client/dist`, coverage and Playwright artifacts are ignored.
- Prettier: `.prettierrc.json` (semicolons, single quotes, trailing commas, 120 print width, LF) with `.prettierignore` for build output, lockfiles and screenshots. `.editorconfig` carries the same basics for editors.
- `npm run format` rewrites files — review the diff; never mass-format unrelated code inside a feature change without calling it out.

## CI

`.github/workflows/ci.yml` (pushes to `main`, pull requests; Node 20; `contents: read`):

1. `npm ci` at root, `server/` and `client/` (lockfile-exact installs, npm cache keyed on all three lockfiles).
2. `npm run lint`
3. `npm run check`
4. `npm test`
5. `npm run build`
6. Playwright browser install + `npm run test:e2e`, only when `tests/e2e/**/*.spec.js` exists.

Format check is a local gate (`npm run verify`), not a CI step. Note the push caveat in [DEPLOYMENT.md](DEPLOYMENT.md): workflow files need the `workflows` permission on the pushing credential/GitHub App, so the workflow may exist in the repo before it exists on the remote — claim CI results only from an actual GitHub run.

## Manual verification checklist

For UI/transport changes, also verify by hand (two browser profiles):

- Register/login/logout, profile edit; wrong-password and duplicate-email errors.
- Public/private room create, join, leave, archive; member add and role change; DM flow.
- Message send/edit/delete, search scoping, attachment upload/download limits (2 MB, type allow-list).
- Unread badges across reload; presence and typing in both transports.
- Vercel shape labelled polling with ~2s updates; persistent shape live over Socket.io; demo-mode reset behaviour described honestly.
- Keyboard-only navigation, visible focus, `prefers-reduced-motion`, mobile single-column layout.
