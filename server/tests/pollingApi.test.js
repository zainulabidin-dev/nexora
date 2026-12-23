import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { MemoryStore } from '../src/store/memoryStore.js';
import { ChatService } from '../src/services/chatService.js';
import { createApp } from '../src/app.js';

// REST polling transport used by the serverless (Vercel) deployment:
// two independent "tabs" exchange messages, presence and typing over HTTP.
let server;
let base;

before(async () => {
  const store = new MemoryStore();
  await store.init();
  const app = createApp({
    chatService: new ChatService(store),
    storeMode: 'memory',
    clientOrigins: ['http://localhost:5173'],
    transport: 'polling',
  });
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

async function call(path, options = {}) {
  const response = await fetch(`${base}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  return { status: response.status, body: await response.json() };
}

test('health reports polling transport and demo store', async () => {
  const { status, body } = await call('/api/health');
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.transport, 'polling');
  assert.equal(body.demo, true);
});

test('presence heartbeat registers both tabs and lists seed rooms', async () => {
  const a = await call('/api/presence', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'tab-a', name: 'Zain', roomId: 'general' }),
  });
  assert.equal(a.status, 200);
  assert.equal(a.body.rooms.length, 3);
  const b = await call('/api/presence', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'tab-b', name: 'Ayesha', roomId: 'general' }),
  });
  assert.deepEqual(b.body.presence.map((u) => u.name).sort(), ['Ayesha', 'Zain']);
  const general = b.body.rooms.find((r) => r.id === 'general');
  assert.equal(general.onlineCount, 2);
  assert.equal(general.messageCount, 0);
});

test('message posted by one tab is fetched by the other', async () => {
  const posted = await call('/api/rooms/general/messages', {
    method: 'POST',
    body: JSON.stringify({ author: 'Zain', text: 'Hello from tab A' }),
  });
  assert.equal(posted.status, 201);
  assert.equal(posted.body.message.author, 'Zain');
  const history = await call('/api/rooms/general/messages');
  assert.equal(history.status, 200);
  assert.deepEqual(history.body.messages.map((m) => m.text), ['Hello from tab A']);
  const rooms = await call('/api/rooms');
  assert.equal(rooms.body.rooms.find((r) => r.id === 'general').messageCount, 1);
});

test('typing indicator is visible to the other tab and clears', async () => {
  await call('/api/typing', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'tab-a', name: 'Zain', roomId: 'general', typing: true }),
  });
  const during = await call('/api/rooms/general/messages');
  assert.deepEqual(during.body.typing, ['Zain']);
  await call('/api/typing', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'tab-a', name: 'Zain', roomId: 'general', typing: false }),
  });
  const afterStop = await call('/api/rooms/general/messages');
  assert.deepEqual(afterStop.body.typing, []);
});

test('create room over REST, then post into it', async () => {
  const created = await call('/api/rooms', {
    method: 'POST',
    body: JSON.stringify({ name: 'Polling Room', topic: 'REST only', createdBy: 'Zain' }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.room.id, 'polling-room');
  const posted = await call('/api/rooms/polling-room/messages', {
    method: 'POST',
    body: JSON.stringify({ author: 'Ayesha', text: 'Works over polling' }),
  });
  assert.equal(posted.status, 201);
});

test('validation errors are honest HTTP errors', async () => {
  assert.equal((await call('/api/rooms/nope/messages')).status, 404);
  assert.equal(
    (await call('/api/rooms/general/messages', { method: 'POST', body: JSON.stringify({ author: 'Zain', text: '  ' }) })).status,
    400,
  );
  assert.equal(
    (await call('/api/presence', { method: 'POST', body: JSON.stringify({ name: 'Zain' }) })).status,
    400,
  );
});
