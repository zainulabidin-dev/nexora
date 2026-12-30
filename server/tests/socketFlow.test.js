// Socket.io tests: authenticated realtime delivery, typing, presence,
// conversation join authorisation, DM isolation, unauthenticated denial.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { startTestServer, waitFor } from './helpers/harness.js';

let server;
let alice;
let bob;
let carol;
let roomId;
const sockets = [];

before(async () => {
  server = await startTestServer({ withSocket: true });
  alice = await server.newUser({ displayName: 'Alice Socket' });
  bob = await server.newUser({ displayName: 'Bob Socket' });
  carol = await server.newUser({ displayName: 'Carol Socket' });
  roomId = (await alice.post('/api/rooms', { name: 'Socket Room' })).body.conversation.id;
  await bob.post(`/api/rooms/${roomId}/join`, {});
});

after(async () => {
  for (const socket of sockets) socket.disconnect();
  await server.close();
});

function connect(client) {
  const socket = ioClient(server.base, {
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: client ? { cookie: client.cookieHeader() } : {},
  });
  sockets.push(socket);
  return socket;
}

function once(socket, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

async function connectReady(client) {
  const socket = connect(client);
  const ready = await once(socket, 'session:ready');
  return { socket, ready };
}

test('unauthenticated and bad-cookie sockets are denied', async () => {
  const anon = connect(null);
  const anonError = await once(anon, 'connect_error');
  assert.match(anonError.message, /Sign in/);
  assert.equal(anon.connected, false);
  anon.disconnect();

  const forged = ioClient(server.base, {
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: { cookie: 'nexora_session=forged.token.value' },
  });
  sockets.push(forged);
  const forgedError = await once(forged, 'connect_error');
  assert.match(forgedError.message, /Sign in/);
  forged.disconnect();
});

test('authenticated sockets get session:ready and see each other in presence', async () => {
  const a = await connectReady(alice);
  assert.equal(a.ready.userId, alice.user.id);
  assert.ok(a.ready.presence.some((p) => p.id === alice.user.id));

  const presencePromise = once(a.socket, 'presence:update');
  const b = await connectReady(bob);
  assert.equal(b.ready.userId, bob.user.id);
  const presence = await presencePromise;
  const ids = presence.presence.map((p) => p.id);
  assert.ok(ids.includes(alice.user.id) && ids.includes(bob.user.id), JSON.stringify(ids));

  // REST presence agrees.
  const rest = await alice.get('/api/presence');
  assert.ok(rest.body.presence.some((p) => p.id === bob.user.id && p.online));

  a.socket.disconnect();
  b.socket.disconnect();
});

test('realtime message, edit, delete and typing reach other members', async () => {
  const a = await connectReady(alice);
  const b = await connectReady(bob);
  try {
    // Typing start/stop.
    const typingOn = once(b.socket, 'typing:update');
    a.socket.emit('typing:start', { conversationId: roomId });
    const typingPayload = await typingOn;
    assert.equal(typingPayload.conversationId, roomId);
    assert.ok(typingPayload.typing.some((t) => t.userId === alice.user.id));
    const typingOff = once(b.socket, 'typing:update');
    a.socket.emit('typing:stop', { conversationId: roomId });
    const cleared = await typingOff;
    assert.ok(!cleared.typing.some((t) => t.userId === alice.user.id));

    // Message posted over REST is pushed to the other member's socket.
    const newMessage = once(b.socket, 'message:new');
    const sent = await alice.sendMessage(roomId, 'realtime hello');
    const received = await newMessage;
    assert.equal(received.message.id, sent.body.message.id);
    assert.equal(received.message.text, 'realtime hello');
    assert.equal(received.conversationId, roomId);

    const updated = once(b.socket, 'message:updated');
    await alice.patch(`/api/messages/${sent.body.message.id}`, { text: 'realtime edited' });
    assert.equal((await updated).message.text, 'realtime edited');

    const deleted = once(b.socket, 'message:deleted');
    await alice.delete(`/api/messages/${sent.body.message.id}`);
    const deletedPayload = await deleted;
    assert.ok(deletedPayload.message.deletedAt);
    assert.equal(deletedPayload.message.text, '');
  } finally {
    a.socket.disconnect();
    b.socket.disconnect();
  }
});

test('conversation:join ack enforces membership', async () => {
  const privateRoom = (await alice.post('/api/rooms', { name: 'Socket Vault', visibility: 'private' })).body
    .conversation;
  const c = await connectReady(carol);
  const a = await connectReady(alice);
  try {
    const denied = await new Promise((resolve) =>
      c.socket.emit('conversation:join', { conversationId: privateRoom.id }, resolve),
    );
    assert.equal(denied.ok, false);
    assert.match(denied.error, /access|Join/);

    const allowed = await new Promise((resolve) =>
      a.socket.emit('conversation:join', { conversationId: privateRoom.id }, resolve),
    );
    assert.deepEqual(allowed, { ok: true });

    // Carol must not receive private-room traffic she was denied joining.
    let leaked = null;
    c.socket.on('message:new', (payload) => {
      if (payload.conversationId === privateRoom.id) leaked = payload;
    });
    const receivedByAlice = once(a.socket, 'message:new');
    await alice.sendMessage(privateRoom.id, 'vault realtime secret');
    await receivedByAlice;
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(leaked, null);
  } finally {
    c.socket.disconnect();
    a.socket.disconnect();
  }
});

test('DM realtime traffic reaches only the two participants', async () => {
  const dm = (await alice.post('/api/dms', { userId: bob.user.id })).body.conversation;
  const a = await connectReady(alice);
  const b = await connectReady(bob);
  const c = await connectReady(carol);
  try {
    let leaked = null;
    c.socket.on('message:new', (payload) => {
      if (payload.conversationId === dm.id) leaked = payload;
    });
    const received = once(b.socket, 'message:new');
    await alice.sendMessage(dm.id, 'dm realtime secret');
    assert.equal((await received).message.text, 'dm realtime secret');
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(leaked, null);
  } finally {
    a.socket.disconnect();
    b.socket.disconnect();
    c.socket.disconnect();
  }
});

test('disconnect removes the user from presence', async () => {
  const a = await connectReady(alice);
  const b = await connectReady(bob);
  try {
    const presencePromise = waitFor(
      async () => {
        const { body } = await alice.get('/api/presence');
        return body.presence.some((p) => p.id === bob.user.id) ? null : body.presence;
      },
      { label: 'bob to leave presence' },
    );
    b.socket.disconnect();
    const presence = await presencePromise;
    assert.ok(!presence.some((p) => p.id === bob.user.id));
    assert.ok(presence.some((p) => p.id === alice.user.id));
  } finally {
    a.socket.disconnect();
    b.socket.disconnect();
  }
});
