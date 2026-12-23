# Deploying NEXORA

## Recommended: Vercel client + Render/Railway server

### 1. Server (Render or Railway)

- Root directory: `server`
- Build command: `npm install`
- Start command: `npm start`
- Environment variables:
  - `CLIENT_ORIGIN` = your Vercel client URL (e.g. `https://nexora.vercel.app`)
  - `MONGODB_URI` = MongoDB Atlas connection string (recommended so history persists; omit for in-memory demo)
  - `PORT` is provided by the host automatically.

Verify after deploy: open `https://<server-host>/api/health` — it should return `{"ok":true,...}`.

### 2. Client (Vercel)

- Root directory: `client`
- Framework preset: Vite
- Build command: `npm run build`, output directory: `dist`
- Environment variable:
  - `VITE_SERVER_URL` = your deployed server URL (e.g. `https://nexora-server.onrender.com`)

Redeploy the client after setting `VITE_SERVER_URL` (Vite bakes env vars at build time).

### 3. Smoke test

1. Open the client URL in two browsers/profiles with different display names.
2. Confirm presence list shows both users.
3. Send messages in General; confirm instant delivery, timestamps and typing indicator.
4. Create a room; confirm it appears for the other user.
5. Refresh; confirm history loads (persistent only with `MONGODB_URI` set).

## Single-service option

Serve the built client from the Express server: run `npm run build` in `client/`, copy `client/dist` into a `public/` folder the server serves statically, and set `CLIENT_ORIGIN` to the same origin. This keeps one deployment but couples client releases to server restarts; the split deployment above is preferred for the portfolio demo.
