import { createServer } from 'node:http';
import { config } from './config/env.js';
import { createChatService } from './bootstrap.js';
import { createApp } from './app.js';
import { attachSocket } from './socket/index.js';

async function start() {
  const { mode, chatService } = await createChatService();
  const app = createApp({
    chatService,
    storeMode: mode,
    clientOrigins: config.clientOrigins,
    transport: 'socket',
    cookieSecure: config.cookieSecure,
    trustProxy: config.trustProxy,
    serveClient: true,
  });
  const httpServer = createServer(app);
  attachSocket(httpServer, { chatService, clientOrigins: config.clientOrigins });

  httpServer.listen(config.port, () => {
    console.log(`NEXORA server listening on http://localhost:${config.port} (store: ${mode}, transport: socket.io)`);
  });
}

start().catch((error) => {
  console.error('Failed to start NEXORA server:', error.message);
  process.exit(1);
});
