import cors from 'cors';
import express from 'express';
import { createApiRouter } from './routes/api.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { securityHeaders, writeRateLimit } from './middleware/security.js';

export function createApp({ chatService, storeMode, clientOrigins, transport = 'socket' }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use('/api', writeRateLimit());
  app.use(cors({ origin: clientOrigins }));
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', createApiRouter({ chatService, storeMode, transport }));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
