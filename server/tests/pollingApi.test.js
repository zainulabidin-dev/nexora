// Polling transport tests (the Vercel/serverless mode): the same
// authenticated REST API carries presence heartbeats, typing, unread
// counts and messages without a persistent socket.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers/harness.js';

let server;
let alice;
let bob;
let roomId;

before(async () => {
  server = await startTestServer({ transport: 'polling' });
  alice = await server.newUser({ displayName: 'Alice Polling' });
  bob = await server.newUser({ displayName: 'Bob Polling' });
  roomId = (await alice.post('/api/rooms', { name: 'Polling Room' })).body.conversation.id;
  await bob.post(`/api/rooms/${roomId}/join`, {});
});

after(() => server.close());

test('health and /me label the polling transport honestly', async () => {
  const health = await server.client().get('/api/health');
  assert.equal(health.body.transport, 'polling');
  assert.equal(health.body.realtime, 'polling');
  assert.equal(health.body.demo, true);
  const me = await alice.get('/api/auth/me');
  assert.equal(me.body.transport, 'polling');
  assert.equal(me.body.demo, true);
});

test('presence heartbeat registers both users and returns conversations', async () => {
  const a = await alice.post('/api/presence', { conversationId: roomId });
  assert.equal(a.status, 200);
  assert.ok(a.body.presence.some((p) => p.id === alice.user.id));
  assert.ok(Array.isArray(a.body.conversations));
  assert.equal(a.body.transport, 'polling');

  const b = await bob.post('/api/presence', { conversationId: roomId });
  const ids = b.body.presence.map((p) => p.id);
  assert.ok(ids.includes(alice.user.id) && ids.includes(bob.user.id));
  const room = b.body.conversations.find((c) => c.id === roomId);
  assert.equal(room.onlineCount, 2);

  // Heartbeat requires auth like everything else.
  assert.equal((await server.client().post('/api/presence', {})).status, 401);
});

test('two polling clients exchange messages and unread counts', async () => {
  await alice.sendMessage(roomId, 'hello over polling');
  // Bob's next heartbeat surfaces the unread badge without a socket.
  const heartbeat = await bob.post('/api/presence', { conversationId: null });
  const room = heartbeat.body.conversations.find((c) => c.id === roomId);
  assert.equal(room.unreadCount, 1);
  assert.equal(room.lastMessagePreview, 'hello over polling');

  const history = await bob.get(`/api/conversations/${roomId}/messages`);
  assert.ok(history.body.messages.some((m) => m.text === 'hello over polling'));
  await bob.post(`/api/conversations/${roomId}/read`, {});
  const afterRead = await bob.post('/api/presence', {});
  assert.equal(afterRead.body.conversations.find((c) => c.id === roomId).unreadCount, 0);
});

test('typing over REST is visible to the other client and clears', async () => {
  const on = await alice.post('/api/typing', { conversationId: roomId, typing: true });
  assert.equal(on.status, 200);
  assert.ok(on.body.typing.some((t) => t.userId === alice.user.id));

  const during = await bob.get(`/api/conversations/${roomId}/messages`);
  assert.ok(during.body.typing.some((t) => t.userId === alice.user.id && t.displayName === 'Alice Polling'));
  // The typer does not see themselves.
  const ownView = await alice.get(`/api/conversations/${roomId}/messages`);
  assert.ok(!ownView.body.typing.some((t) => t.userId === alice.user.id));

  await alice.post('/api/typing', { conversationId: roomId, typing: false });
  const afterStop = await bob.get(`/api/conversations/${roomId}/messages`);
  assert.deepEqual(afterStop.body.typing, []);

  // Typing in a conversation you have not joined is refused.
  const carol = await server.newUser({ displayName: 'Carol Polling' });
  assert.equal((await carol.post('/api/typing', { conversationId: roomId, typing: true })).status, 403);
});
