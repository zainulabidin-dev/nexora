import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { createApiRouter } from './routes/api.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { csrfOriginCheck, securityHeaders, writeRateLimit } from './middleware/security.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultClientDist = path.resolve(here, '../../client/dist');

export function createApp({
  chatService,
  storeMode,
  clientOrigins,
  transport = 'socket',
  cookieSecure = false,
  trustProxy = false,
  serveClient = false,
  clientDist = defaultClientDist,
}) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || clientOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use('/api', csrfOriginCheck(clientOrigins));
  app.use('/api', writeRateLimit({ max: 600 }));
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', createApiRouter({ chatService, storeMode, transport, cookieSecure }));

  if (serveClient && existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      return res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
