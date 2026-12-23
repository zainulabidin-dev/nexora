# Deploying NEXORA

## Live demo: single-service Vercel (free, no card)

The whole app deploys as one Vercel project from the repo root:

- `vercel.json` installs root + client dependencies, builds the client to
  `client/dist`, rewrites `/api/*` to the serverless function and everything
  else to the SPA.
- `api/index.js` runs the same Express app as the local server as a single
  function, so the browser talks to `/api` on the same origin.
- Serverless functions cannot hold a persistent Socket.io connection, so the
  production client polls the REST API every ~2 seconds (presence heartbeat,
  rooms, message history, typing). The UI labels this honestly as
  **"Live demo (polling)"** — two browser tabs genuinely exchange messages,
  presence and typing, just not over WebSocket.
- Without `MONGODB_URI`, the seeded in-memory demo store is used: demo rooms
  re-seed on cold starts and messages may reset between invocations. Set
  `MONGODB_URI` in Vercel project settings to persist rooms/messages.
- The deployment's own production/preview origins are allowed for CORS
  automatically; `CLIENT_ORIGIN` is only needed for extra origins.

Verify after deploy: `https://<deployment>/api/health` should return
`{"ok":true,"transport":"polling",...}`.

## Full real-time: persistent server (Socket.io)

For true WebSocket real-time, run the server on any persistent Node host
(Render/Railway/VPS) and point the client at it:

- Server: root directory `server`, build `npm install`, start `npm start`,
  env `CLIENT_ORIGIN` = client URL, optional `MONGODB_URI`.
- Client: build with `VITE_SERVER_URL` = the server URL. When set, the
  client uses Socket.io instead of polling, with no code change.

Local development uses this mode by default (server on :4000, client :5173).

## Smoke test

1. Open the live URL in two browsers/profiles with different display names.
2. Confirm presence shows both users and the badge reads "Live demo (polling)".
3. Send messages in General; confirm delivery within ~2 seconds and the
   typing indicator appears.
4. Create a room; confirm it appears for the other user.
5. Note: history persists only while the function stays warm (or with
   `MONGODB_URI` set).
