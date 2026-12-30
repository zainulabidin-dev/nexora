import { Router } from 'express';
import multer from 'multer';
import { LIMITS } from '../../../shared/constants.js';
import { AUTH_COOKIE, cookieOptions, requireAuth } from '../middleware/auth.js';
import { authRateLimit, uploadRateLimit } from '../middleware/security.js';
import { publicUser } from '../services/chatService.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.fileBytes, files: 1, fields: 5 },
});

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export function createApiRouter({ chatService, storeMode, transport = 'socket', cookieSecure = false }) {
  const router = Router();
  const auth = requireAuth(chatService);
  const demo = storeMode === 'memory';

  router.get(
    '/health',
    asyncRoute(async (req, res) => {
      res.json({
        ok: true,
        service: 'nexora-api',
        store: storeMode,
        persistence: demo ? 'demo-memory' : 'mongodb',
        transport,
        realtime: transport === 'socket' ? 'socket.io' : 'polling',
        demo,
        counts: await chatService.counts(),
        timestamp: new Date().toISOString(),
      });
    }),
  );

  router.post(
    '/auth/register',
    authRateLimit(),
    asyncRoute(async (req, res) => {
      const { user, token } = await chatService.register(req.body || {});
      res.cookie(AUTH_COOKIE, token, cookieOptions({ secure: cookieSecure }));
      res.status(201).json({ user: publicUser(user, chatService.onlineUserIds()), demo });
    }),
  );

  router.post(
    '/auth/login',
    authRateLimit(),
    asyncRoute(async (req, res) => {
      const { user, token } = await chatService.login(req.body || {});
      res.cookie(AUTH_COOKIE, token, cookieOptions({ secure: cookieSecure }));
      res.json({ user: publicUser(user, chatService.onlineUserIds()), demo });
    }),
  );

  router.post('/auth/logout', (req, res) => {
    res.clearCookie(AUTH_COOKIE, { ...cookieOptions({ secure: cookieSecure }), maxAge: undefined });
    res.json({ ok: true });
  });

  router.get(
    '/auth/me',
    auth,
    asyncRoute(async (req, res) => {
      res.json({ user: publicUser(req.user, chatService.onlineUserIds()), demo, transport });
    }),
  );

  router.patch(
    '/auth/profile',
    auth,
    asyncRoute(async (req, res) => {
      const user = await chatService.updateProfile(req.user, req.body || {});
      res.json({ user: publicUser(user, chatService.onlineUserIds()) });
    }),
  );

  router.get(
    '/users',
    auth,
    asyncRoute(async (req, res) => {
      res.json(await chatService.listUsers(req.user, req.query));
    }),
  );

  router.get(
    '/users/:userId',
    auth,
    asyncRoute(async (req, res) => {
      res.json({ user: await chatService.getUser(req.params.userId) });
    }),
  );

  router.patch(
    '/users/:userId/role',
    auth,
    asyncRoute(async (req, res) => {
      res.json({ user: await chatService.updateUserRole(req.user, req.params.userId, req.body?.role) });
    }),
  );

  router.get(
    '/conversations',
    auth,
    asyncRoute(async (req, res) => {
      res.json({
        ...(await chatService.listConversations(req.user, req.query)),
        presence: chatService.listPresence(),
        demo,
        transport,
      });
    }),
  );

  router.post(
    '/rooms',
    auth,
    asyncRoute(async (req, res) => {
      res.status(201).json({ conversation: await chatService.createRoom(req.user, req.body || {}) });
    }),
  );

  router.post(
    '/dms',
    auth,
    asyncRoute(async (req, res) => {
      res.status(201).json({ conversation: await chatService.createDm(req.user, req.body?.userId) });
    }),
  );

  router.get(
    '/conversations/:conversationId',
    auth,
    asyncRoute(async (req, res) => {
      res.json({ conversation: await chatService.getConversation(req.user, req.params.conversationId) });
    }),
  );

  router.patch(
    '/rooms/:roomId',
    auth,
    asyncRoute(async (req, res) => {
      res.json({ conversation: await chatService.updateRoom(req.user, req.params.roomId, req.body || {}) });
    }),
  );

  router.delete(
    '/rooms/:roomId',
    auth,
    asyncRoute(async (req, res) => {
      res.json(await chatService.archiveRoom(req.user, req.params.roomId));
    }),
  );

  router.post(
    '/rooms/:roomId/join',
    auth,
    asyncRoute(async (req, res) => {
      res.json({ conversation: await chatService.joinRoom(req.user, req.params.roomId) });
    }),
  );

  router.post(
    '/rooms/:roomId/leave',
    auth,
    asyncRoute(async (req, res) => {
      res.json(await chatService.leaveRoom(req.user, req.params.roomId));
    }),
  );

  router.get(
    '/conversations/:conversationId/members',
    auth,
    asyncRoute(async (req, res) => {
      res.json({ members: await chatService.listMembers(req.user, req.params.conversationId) });
    }),
  );

  router.post(
    '/conversations/:conversationId/members',
    auth,
    asyncRoute(async (req, res) => {
      res.status(201).json({
        member: await chatService.addMember(
          req.user,
          req.params.conversationId,
          req.body?.userId,
          req.body?.role || 'member',
        ),
      });
    }),
  );

  router.patch(
    '/conversations/:conversationId/members/:userId',
    auth,
    asyncRoute(async (req, res) => {
      res.json({
        membership: await chatService.updateMemberRole(
          req.user,
          req.params.conversationId,
          req.params.userId,
          req.body?.role,
        ),
      });
    }),
  );

  router.get(
    '/conversations/:conversationId/messages',
    auth,
    asyncRoute(async (req, res) => {
      res.json(await chatService.listMessages(req.user, req.params.conversationId, req.query));
    }),
  );

  router.post(
    '/conversations/:conversationId/messages',
    auth,
    uploadRateLimit(),
    upload.single('file'),
    asyncRoute(async (req, res) => {
      const message = await chatService.postMessage(req.user, req.params.conversationId, {
        text: req.body?.text || '',
        file: req.file || null,
      });
      res.status(201).json({ message });
    }),
  );

  router.post(
    '/conversations/:conversationId/read',
    auth,
    asyncRoute(async (req, res) => {
      res.json(await chatService.markRead(req.user, req.params.conversationId));
    }),
  );

  router.patch(
    '/messages/:messageId',
    auth,
    asyncRoute(async (req, res) => {
      res.json({ message: await chatService.editMessage(req.user, req.params.messageId, req.body?.text) });
    }),
  );

  router.delete(
    '/messages/:messageId',
    auth,
    asyncRoute(async (req, res) => {
      res.json({ message: await chatService.deleteMessage(req.user, req.params.messageId) });
    }),
  );

  router.get(
    '/messages/search',
    auth,
    asyncRoute(async (req, res) => {
      res.json(
        await chatService.searchMessages(req.user, req.query.q, {
          conversationId: req.query.conversationId || req.query.roomId || null,
          cursor: req.query.cursor || '',
          limit: req.query.limit,
        }),
      );
    }),
  );

  router.get(
    '/attachments/:attachmentId/download',
    auth,
    asyncRoute(async (req, res) => {
      const attachment = await chatService.downloadAttachment(req.user, req.params.attachmentId);
      res.setHeader('Content-Type', attachment.mime);
      res.setHeader('Content-Length', attachment.data.length);
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(attachment.data);
    }),
  );

  router.get('/presence', auth, (req, res) => {
    res.json({ presence: chatService.listPresence() });
  });

  router.post(
    '/presence',
    auth,
    asyncRoute(async (req, res) => {
      const presence = await chatService.heartbeat(req.user, req.body?.conversationId || null);
      res.json({
        presence,
        ...(await chatService.listConversations(req.user, { type: 'all', filter: 'all', limit: 100 })),
        demo,
        transport,
      });
    }),
  );

  router.post(
    '/typing',
    auth,
    asyncRoute(async (req, res) => {
      const typing = await chatService.setTyping(req.user, req.body?.conversationId, Boolean(req.body?.typing));
      res.json({ conversationId: req.body?.conversationId, typing });
    }),
  );

  // Compatibility aliases for room-shaped clients; all require auth now.
  router.get(
    '/rooms',
    auth,
    asyncRoute(async (req, res) => {
      const result = await chatService.listConversations(req.user, { ...req.query, type: 'room' });
      res.json({ rooms: result.conversations, ...result, presence: chatService.listPresence() });
    }),
  );

  return router;
}
