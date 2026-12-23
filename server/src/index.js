import { createServer } from 'node:http';
import { config } from './config/env.js';
import { createStore } from './store/index.js';
import { ChatService } from './services/chatService.js';
import { createApp } from './app.js';
import { attachSocket } from './socket/index.js';

async function start() {
  const { store, mode } = await createStore({ mongoUri: config.mongoUri });
  const chatService = new ChatService(store);
  const app = createApp({ chatService, storeMode: mode, clientOrigins: config.clientOrigins });
  const httpServer = createServer(app);
  attachSocket(httpServer, { chatService, clientOrigins: config.clientOrigins });

  httpServer.listen(config.port, () => {
    console.log(`NEXORA server listening on http://localhost:${config.port} (store: ${mode})`);
  });
}

start().catch((error) => {
  console.error('Failed to start NEXORA server:', error);
  process.exit(1);
});
