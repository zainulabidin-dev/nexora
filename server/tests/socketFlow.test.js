import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { io as ioClient } from 'socket.io-client';
import { MemoryStore } from '../src/store/memoryStore.js';
import { ChatService } from '../src/services/chatService.js';
import { createApp } from '../src/app.js';
import { attachSocket } from '../src/socket/index.js';

let httpServer;
let baseUrl;

function once(socket, event, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function connect() {
  return ioClient(baseUrl, { transports: ['websocket'], reconnection: false });
}

before(async () => {
  const store = new MemoryStore();
  await store.init();
  const chatService = new ChatService(store);
  const app = createApp({ chatService, storeMode: 'memory', clientOrigins: ['http://localhost:5173'] });
  httpServer = createServer(app);
  attachSocket(httpServer, { chatService, clientOrigins: ['http://localhost:5173'] });
  await new Promise((resolve) => httpServer.listen(0, resolve));
  baseUrl = `http://localhost:${httpServer.address().port}`;
});

after(async () => {
  await new Promise((resolve) => httpServer.close(resolve));
});

test('REST health and rooms endpoints respond', async () => {
  const health = await (await fetch(`${baseUrl}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.store, 'memory');
  const { rooms } = await (await fetch(`${baseUrl}/api/rooms`)).json();
  assert.ok(rooms.some((room) => room.id === 'general'));
});

test('two users join, message in real time, typing and presence flow', async () => {
  const zain = connect();
  const ayesha = connect();
  try {
    await Promise.all([once(zain, 'connect'), once(ayesha, 'connect')]);

    zain.emit('user:join', { name: 'Zain' });
    ayesha.emit('user:join', { name: 'Ayesha' });
    const [zainSession, ayeshaSession] = await Promise.all([
      once(zain, 'session:ready'),
      once(ayesha, 'session:ready'),
    ]);
    assert.equal(zainSession.name, 'Zain');
    assert.equal(ayeshaSession.name, 'Ayesha');

    zain.emit('room:join', { roomId: 'general' });
    ayesha.emit('room:join', { roomId: 'general' });
    const [zainHistory, ayeshaHistory] = await Promise.all([
      once(zain, 'room:history'),
      once(ayesha, 'room:history'),
    ]);
    assert.equal(zainHistory.room.id, 'general');
    assert.ok(Array.isArray(ayeshaHistory.messages));

    const typingPromise = once(ayesha, 'typing:update');
    zain.emit('typing:start', { roomId: 'general' });
    const typing = await typingPromise;
    assert.deepEqual(typing, { roomId: 'general', name: 'Zain', typing: true });

    const messagePromise = once(ayesha, 'message:new');
    zain.emit('message:send', { roomId: 'general', text: 'Real-time hello from Zain' });
    const message = await messagePromise;
    assert.equal(message.text, 'Real-time hello from Zain');
    assert.equal(message.author, 'Zain');
    assert.ok(message.createdAt);

    // History persists for a late joiner.
    const late = connect();
    try {
      await once(late, 'connect');
      late.emit('user:join', { name: 'Late Joiner' });
      await once(late, 'session:ready');
      late.emit('room:join', { roomId: 'general' });
      const lateHistory = await once(late, 'room:history');
      assert.ok(lateHistory.messages.some((m) => m.text === 'Real-time hello from Zain'));
    } finally {
      late.disconnect();
    }
  } finally {
    zain.disconnect();
    ayesha.disconnect();
  }
});

test('creating a room broadcasts it to everyone', async () => {
  const creator = connect();
  const watcher = connect();
  try {
    await Promise.all([once(creator, 'connect'), once(watcher, 'connect')]);
    creator.emit('user:join', { name: 'Creator' });
    watcher.emit('user:join', { name: 'Watcher' });
    await Promise.all([once(creator, 'session:ready'), once(watcher, 'session:ready')]);

    const createdPromise = once(watcher, 'room:created');
    creator.emit('room:create', { name: 'Launch Room', topic: 'Shipping NEXORA' });
    const created = await createdPromise;
    assert.equal(created.id, 'launch-room');
    assert.equal(created.topic, 'Shipping NEXORA');
  } finally {
    creator.disconnect();
    watcher.disconnect();
  }
});
