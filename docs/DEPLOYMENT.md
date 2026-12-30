# Deploying NEXORA

NEXORA has two deployment shapes. Pick based on the transport you need, and be honest about which one is live:

| Shape                   | Transport                                               | Persistence                                                                  | Use                              |
| ----------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------- |
| Vercel (single project) | REST polling ~2s, labelled in UI — **not instant push** | MongoDB if `MONGODB_URI` + `JWT_SECRET` set; otherwise resetting demo memory | Hosted demo / low-ops deployment |
| Persistent Node host    | Socket.io real-time                                     | MongoDB recommended (`MONGODB_URI` + `JWT_SECRET`)                           | True real-time, self-hosted      |

## Shape 1: Vercel

One Vercel project from the repo root. `vercel.json` defines it:

- Install: `npm install && npm --prefix client install` — root runtime dependencies intentionally mirror the server's imports (`bcrypt`, `cookie-parser`, `cors`, `dotenv`, `express`, `jsonwebtoken`, `mongoose`, `multer`, `socket.io`), because `api/index.js` resolves modules from the root install. **When adding a server dependency, add it to root `package.json` too**, or the function will fail at runtime.
- Build: `npm --prefix client run build`, output `client/dist`.
- Rewrites: `/api/*` → the serverless function (`api/index.js`, the same Express app as the persistent server); everything else → the SPA (`index.html`) for React Router.
- Do **not** set `VITE_SERVER_URL` in the Vercel build: unset means the production client polls same-origin `/api` about every 2 seconds. Serverless functions cannot hold a Socket.io connection, and the UI labels this mode as polling.

Environment variables (Vercel project settings → Environment Variables; see [../.env.example](../.env.example)):

| Variable          | Required?          | Notes                                                                                            |
| ----------------- | ------------------ | ------------------------------------------------------------------------------------------------ |
| `MONGODB_URI`     | For persistence    | Without it: seeded in-memory demo, data may reset on cold start                                  |
| `JWT_SECRET`      | With `MONGODB_URI` | Server refuses MongoDB mode without it; demo mode uses an ephemeral secret (sessions may reset)  |
| `ADMIN_EMAIL`     | Optional           | Registration with this email becomes `admin`                                                     |
| `CLIENT_ORIGIN`   | Optional           | Extra allowed origins; the deployment's own production/preview origins are allowed automatically |
| `SEED_DEMO_USERS` | Leave unset        | `true` seeds public demo accounts even with MongoDB — not for real deployments                   |

MongoDB Atlas (or any MongoDB) must allow connections from Vercel's egress; use a dedicated database user with least privilege and put credentials only in the env var.

Verify after deploy:

```bash
curl https://<deployment>/api/health
# Demo shape:      {"ok":true,"store":"memory","persistence":"demo-memory","transport":"polling","demo":true,...}
# Persistent data: {"ok":true,"store":"mongodb","persistence":"mongodb","transport":"polling","demo":false,...}
```

Note `transport` stays `"polling"` on Vercel even with MongoDB — persistence and transport are independent.

## Shape 2: persistent server (Socket.io)

Run the server on any always-on Node 20+ host (Render, Railway, VPS, …):

- Root directory `server`, install `npm install`, start `npm start` (`node src/index.js`).
- Env: `PORT` (host-provided), `CLIENT_ORIGIN` = client origin(s), `MONGODB_URI` + `JWT_SECRET` for persistence, `NODE_ENV=production`. Terminate TLS at the host/proxy and keep the session cookie `Secure` (default in production).
- The server serves `client/dist` itself when a build is present, so a single-service deployment works: build the client with `VITE_SERVER_URL` set to the server's public origin, then start the server.
- Or host the client separately (any static host): build with `VITE_SERVER_URL=https://<server-origin>` and add the client origin to `CLIENT_ORIGIN`. Rebuild the client whenever the server origin changes — `VITE_*` values are baked in at build time.
- Presence, typing and rate limits are per-process: run one instance, or accept that they do not span instances (a Socket.io Redis adapter would be the scaling step; it is not implemented).

Local development is this shape: `npm run dev:server` (:4000) + `npm run dev:client` (:5173), Socket.io by default.

## Smoke test (either shape)

1. `GET /api/health` — confirm the expected `store`, `transport` and `demo` values for the shape you deployed.
2. Open the app in two browsers/profiles; register two accounts (or use demo accounts in demo mode).
3. Confirm presence shows both users and the UI transport label matches reality (polling on Vercel, live on persistent).
4. Exchange messages in General; on Vercel expect delivery within ~2 seconds, on persistent immediately. Check typing indicator, unread badge on the other profile, edit/delete, search, and a small attachment upload/download.
5. Create a private room and a DM; confirm a third account cannot read them.
6. Restart/redeploy: with MongoDB configured, accounts, messages and unread state survive; in demo mode they reset — that reset is expected and must be described as such wherever the demo is linked.

## CI and repository automation

`.github/workflows/ci.yml` runs on pushes to `main` and pull requests: `npm ci` (root/server/client), lint, syntax check, server tests, client build, and Playwright E2E when specs exist under `tests/e2e/`. No secrets are needed (tests use the in-memory store).

Caveat: pushing workflow files requires the `workflows` permission on the pushing credential/GitHub App. If a push is rejected for `.github/workflows/ci.yml`, the rest of the change can still land, but CI will not exist on the remote until someone with workflow permission pushes that file — do not claim CI is running until the workflow is visible and green on GitHub.

## Rollback notes

- Vercel: redeploy a previous deployment from the dashboard; env var changes need a redeploy to take effect.
- Persistent host: redeploy the previous build/commit. Database schema changes so far are additive; the startup legacy import is insert-if-absent. Back up MongoDB before upgrades that touch models.
- Rotating `JWT_SECRET` signs everyone out; rotating `MONGODB_URI` credentials requires updating the env var everywhere the app runs.
