// Vercel serverless entry point. The same Express app used by the local
// persistent server runs here as a single function; the React client build
// is served as static files from the same deployment.
//
// Serverless functions cannot hold a persistent Socket.io connection, so
// the hosted client polls the authenticated REST API (~2s) for messages,
// presence, typing, and unread counts. The UI labels this as polling.
// Socket.io remains the transport for local/self-hosted persistent runs.
//
// Without MONGODB_URI the app uses the seeded in-memory demo store and an
// ephemeral demo JWT secret: accounts/messages may reset on cold start.
// Set MONGODB_URI and JWT_SECRET in Vercel to persist data and sessions.
import { config } from '../server/src/config/env.js';
import { createChatService } from '../server/src/bootstrap.js';
import { createApp } from '../server/src/app.js';

let appPromise;

function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const { mode, chatService } = await createChatService();
      return createApp({
        chatService,
        storeMode: mode,
        clientOrigins: config.clientOrigins,
        transport: 'polling',
        cookieSecure: config.cookieSecure,
        trustProxy: config.trustProxy,
      });
    })();
  }
  return appPromise;
}

export default async function handler(req, res) {
  const app = await getApp();
  return app(req, res);
}
