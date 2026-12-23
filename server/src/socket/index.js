import { Server } from 'socket.io';

function fail(socket, error) {
  socket.emit('error:notice', { error });
}

export function attachSocket(httpServer, { chatService, clientOrigins }) {
  const io = new Server(httpServer, {
    cors: { origin: clientOrigins, methods: ['GET', 'POST'] },
  });

  async function broadcastRooms() {
    io.emit('rooms:list', await chatService.listRooms());
  }

  function broadcastPresence() {
    io.emit('presence:list', chatService.listPresence());
  }

  io.on('connection', (socket) => {
    socket.on('user:join', async (payload = {}) => {
      const result = chatService.joinPresence(socket.id, payload.name);
      if (!result.ok) return fail(socket, result.error);
      socket.data.name = result.value.name;
      socket.emit('session:ready', { name: result.value.name });
      socket.emit('rooms:list', await chatService.listRooms());
      broadcastPresence();
      await broadcastRooms();
    });

    socket.on('room:create', async (payload = {}) => {
      if (!socket.data.name) return fail(socket, 'Join with a display name first.');
      const result = await chatService.createRoom(payload, socket.data.name);
      if (!result.ok) return fail(socket, result.error);
      io.emit('room:created', result.value);
      await broadcastRooms();
      socket.emit('room:created:ack', result.value);
    });

    socket.on('room:join', async (payload = {}) => {
      if (!socket.data.name) return fail(socket, 'Join with a display name first.');
      const history = await chatService.getRoomHistory(payload.roomId);
      if (!history.ok) return fail(socket, history.error);
      for (const joined of socket.rooms) {
        if (joined !== socket.id) socket.leave(joined);
      }
      socket.join(payload.roomId);
      chatService.setUserRoom(socket.id, payload.roomId);
      socket.emit('room:history', history.value);
      broadcastPresence();
      await broadcastRooms();
    });

    socket.on('message:send', async (payload = {}) => {
      if (!socket.data.name) return fail(socket, 'Join with a display name first.');
      const result = await chatService.postMessage(payload, socket.data.name);
      if (!result.ok) return fail(socket, result.error);
      io.to(result.value.roomId).emit('message:new', result.value);
    });

    socket.on('typing:start', (payload = {}) => {
      if (!socket.data.name || !payload.roomId) return;
      socket.to(payload.roomId).emit('typing:update', { roomId: payload.roomId, name: socket.data.name, typing: true });
    });

    socket.on('typing:stop', (payload = {}) => {
      if (!socket.data.name || !payload.roomId) return;
      socket.to(payload.roomId).emit('typing:update', { roomId: payload.roomId, name: socket.data.name, typing: false });
    });

    socket.on('disconnect', async () => {
      chatService.leavePresence(socket.id);
      broadcastPresence();
      await broadcastRooms();
    });
  });

  return io;
}
