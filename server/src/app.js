import cors from 'cors';
import express from 'express';
import { createApiRouter } from './routes/api.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

export function createApp({ chatService, storeMode, clientOrigins, transport = 'socket' }) {
  const app = express();
  app.use(cors({ origin: clientOrigins }));
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', createApiRouter({ chatService, storeMode, transport }));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
