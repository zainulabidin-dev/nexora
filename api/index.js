// Vercel serverless entry point. The same Express app used by the local
// server (server/src/index.js) runs here as a single function; the React
// client build is served as static files from the same deployment, so the
// browser talks to /api on the same origin.
//
// Serverless functions cannot hold a persistent Socket.io connection, so
// the production client polls the REST API (~2s) for messages, presence
// and typing — the UI labels this honestly as "Live demo (polling)".
// Socket.io remains the transport for local/self-hosted runs.
//
// Without MONGODB_URI the app uses the seeded in-memory demo store:
// demo rooms re-seed on every cold start and messages may reset between
// invocations. Set MONGODB_URI in Vercel project settings to persist.
import { config } from '../server/src/config/env.js';
import { createStore } from '../server/src/store/index.js';
import { ChatService } from '../server/src/services/chatService.js';
import { createApp } from '../server/src/app.js';

let appPromise;

function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const { store, mode } = await createStore({ mongoUri: config.mongoUri });
      return createApp({
        chatService: new ChatService(store),
        storeMode: mode,
        clientOrigins: config.clientOrigins,
        transport: 'polling',
      });
    })();
  }
  return appPromise;
}

export default async function handler(req, res) {
  const app = await getApp();
  return app(req, res);
}
