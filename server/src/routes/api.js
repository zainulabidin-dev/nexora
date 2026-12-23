import { Router } from 'express';

export function createApiRouter({ chatService, storeMode }) {
  const router = Router();

  router.get('/health', (req, res) => {
    res.json({ ok: true, service: 'nexora-api', store: storeMode, timestamp: new Date().toISOString() });
  });

  router.get('/rooms', async (req, res, next) => {
    try {
      res.json({ rooms: await chatService.listRooms() });
    } catch (error) {
      next(error);
    }
  });

  router.get('/rooms/:roomId/messages', async (req, res, next) => {
    try {
      const history = await chatService.getRoomHistory(req.params.roomId);
      if (!history.ok) return res.status(404).json({ error: history.error });
      res.json(history.value);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
