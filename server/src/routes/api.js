import { Router } from 'express';
import { validateDisplayName } from '../utils/validation.js';

/**
 * REST API. On a persistent server Socket.io carries live events and these
 * routes serve health/rooms/history. On serverless hosting (Vercel) there
 * is no persistent socket, so the client polls these endpoints instead:
 * presence heartbeat, room list, message history, post message, typing.
 */
export function createApiRouter({ chatService, storeMode, transport = 'socket' }) {
  const router = Router();

  router.get('/health', (req, res) => {
    res.json({
      ok: true,
      service: 'nexora-api',
      store: storeMode,
      transport,
      demo: storeMode === 'memory',
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/rooms', async (req, res, next) => {
    try {
      res.json({ rooms: await chatService.listRooms(), presence: chatService.listPresence() });
    } catch (error) {
      next(error);
    }
  });

  router.post('/rooms', async (req, res, next) => {
    try {
      const author = validateDisplayName(req.body?.createdBy);
      if (!author.ok) return res.status(400).json({ error: author.error });
      const result = await chatService.createRoom(req.body || {}, author.value);
      if (!result.ok) return res.status(400).json({ error: result.error });
      res.status(201).json({ room: result.value });
    } catch (error) {
      next(error);
    }
  });

  router.get('/rooms/:roomId/messages', async (req, res, next) => {
    try {
      const history = await chatService.getRoomHistory(req.params.roomId);
      if (!history.ok) return res.status(404).json({ error: history.error });
      res.json({
        ...history.value,
        typing: chatService.listTyping(req.params.roomId),
        presence: chatService.listPresence(),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/rooms/:roomId/messages', async (req, res, next) => {
    try {
      const author = validateDisplayName(req.body?.author);
      if (!author.ok) return res.status(400).json({ error: author.error });
      const result = await chatService.postMessage(
        { roomId: req.params.roomId, text: req.body?.text },
        author.value,
      );
      if (!result.ok) {
        const status = result.error === 'Room not found.' ? 404 : 400;
        return res.status(status).json({ error: result.error });
      }
      res.status(201).json({ message: result.value });
    } catch (error) {
      next(error);
    }
  });

  // Message search: GET /api/messages/search?q=hello[&roomId=general][&limit=20]
  router.get('/messages/search', async (req, res, next) => {
    try {
      const result = await chatService.searchMessages(req.query.q, {
        roomId: req.query.roomId,
        limit: req.query.limit,
      });
      if (!result.ok) {
        const status = result.error === 'Room not found.' ? 404 : 400;
        return res.status(status).json({ error: result.error });
      }
      res.json({ ...result.value, count: result.value.results.length });
    } catch (error) {
      next(error);
    }
  });

  router.get('/presence', (req, res) => {
    res.json({ presence: chatService.listPresence() });
  });

  router.post('/presence', async (req, res, next) => {
    try {
      const { sessionId, name, roomId } = req.body || {};
      const result = chatService.heartbeatPresence(sessionId, name, roomId || null);
      if (!result.ok) return res.status(400).json({ error: result.error });
      res.json({
        user: { name: result.value.name, roomId: result.value.roomId },
        presence: chatService.listPresence(),
        rooms: await chatService.listRooms(),
        typing: roomId ? chatService.listTyping(roomId) : [],
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/typing', (req, res) => {
    const { sessionId, name, roomId, typing } = req.body || {};
    if (typeof sessionId !== 'string' || !sessionId.trim()) {
      return res.status(400).json({ error: 'A session id is required.' });
    }
    const result = chatService.setTyping(sessionId, name, roomId, Boolean(typing));
    if (!result.ok) return res.status(400).json({ error: result.error });
    res.json(result.value);
  });

  return router;
}
