import { randomBytes } from 'node:crypto';
import { config } from './config/env.js';
import { createStore } from './store/index.js';
import { ChatService } from './services/chatService.js';

export async function createChatService() {
  const { store, mode } = await createStore({ mongoUri: config.mongoUri });
  let jwtSecret = config.jwtSecret;
  if (!jwtSecret) {
    if (mode === 'mongodb') {
      throw new Error('JWT_SECRET must be set when MONGODB_URI is configured.');
    }
    // Demo-only ephemeral secret. Sessions may reset when the process or
    // serverless instance restarts; the UI labels this mode as demo.
    jwtSecret = randomBytes(32).toString('hex');
  }
  const chatService = new ChatService(store, {
    jwtSecret,
    adminEmail: config.adminEmail,
    seedDemoUsers: mode === 'memory' || config.seedDemoUsers,
    storeMode: mode,
  });
  await chatService.init();
  return { store, mode, chatService };
}
