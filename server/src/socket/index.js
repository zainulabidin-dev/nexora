import { Server } from 'socket.io';
import { AUTH_COOKIE, parseCookies } from '../middleware/auth.js';

export function attachSocket(httpServer, { chatService, clientOrigins }) {
  const io = new Server(httpServer, {
    cors: { origin: clientOrigins, methods: ['GET', 'POST'], credentials: true },
  });

  chatService.on('event', ({ type, conversationId, userIds, payload }) => {
    if (conversationId) io.to(`conversation:${conversationId}`).emit(type, payload);
    for (const userId of userIds || []) io.to(`user:${userId}`).emit(type, payload);
    if (!conversationId && !userIds?.length && type === 'presence:update') io.emit(type, payload);
  });

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie || '');
      const user = await chatService.userFromToken(cookies[AUTH_COOKIE]);
      if (!user) return next(new Error('Sign in to continue.'));
      socket.data.user = user;
      return next();
    } catch (error) {
      return next(error);
    }
  });

  io.on('connection', async (socket) => {
    const user = socket.data.user;
    socket.join(`user:${user.id}`);
    const memberships = await chatService.membershipsForUser(user.id);
    for (const membership of memberships) socket.join(`conversation:${membership.conversationId}`);
    chatService.socketConnected(user, socket.id);
    socket.emit('session:ready', { userId: user.id, presence: chatService.listPresence() });

    socket.on('conversation:join', async (payload = {}, ack) => {
      try {
        await chatService.requireConversation(payload.conversationId, user, { memberOnly: true });
        socket.join(`conversation:${payload.conversationId}`);
        ack?.({ ok: true });
      } catch (error) {
        ack?.({ ok: false, error: error.message });
      }
    });

    socket.on('typing:start', async (payload = {}) => {
      try {
        await chatService.setTyping(user, payload.conversationId, true);
      } catch {
        // Typing is best-effort; REST remains the source of truth.
      }
    });

    socket.on('typing:stop', async (payload = {}) => {
      try {
        await chatService.setTyping(user, payload.conversationId, false);
      } catch {
        // Ignore stale typing events.
      }
    });

    socket.on('disconnect', () => {
      chatService.socketDisconnected(user.id, socket.id);
    });
  });

  return io;
}
