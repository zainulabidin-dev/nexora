// API tests: message send/list pagination, edit/delete authorisation
// (author, room moderator, global moderator/admin, DM rules), and
// persisted unread counts with mark-read.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers/harness.js';

let server;
let alice;
let bob;
let carol;
let roomId;

before(async () => {
  server = await startTestServer({ seedDemoUsers: true });
  alice = await server.newUser({ displayName: 'Alice Author' });
  bob = await server.newUser({ displayName: 'Bob Reader' });
  carol = await server.newUser({ displayName: 'Carol Third' });
  const created = await alice.post('/api/rooms', { name: 'Message Lab' });
  roomId = created.body.conversation.id;
  await bob.post(`/api/rooms/${roomId}/join`, {});
});

after(() => server.close());

async function unreadFor(client, conversationId) {
  const { body } = await client.get('/api/conversations?limit=100');
  return body.conversations.find((c) => c.id === conversationId)?.unreadCount;
}

test('send and list messages in order with author metadata', async () => {
  const one = await alice.sendMessage(roomId, 'first message');
  assert.equal(one.status, 201);
  assert.equal(one.body.message.text, 'first message');
  assert.equal(one.body.message.authorId, alice.user.id);
  assert.equal(one.body.message.authorName, 'Alice Author');
  assert.ok(one.body.message.createdAt);
  const two = await bob.sendMessage(roomId, 'second message');
  assert.equal(two.status, 201);

  const history = await alice.get(`/api/conversations/${roomId}/messages`);
  assert.equal(history.status, 200);
  const texts = history.body.messages.map((m) => m.text);
  assert.ok(texts.indexOf('first message') < texts.indexOf('second message'));
  assert.equal(history.body.conversation.id, roomId);
});

test('message validation: empty, whitespace, over-long, unknown conversation', async () => {
  assert.equal((await alice.sendMessage(roomId, '')).status, 400);
  assert.equal((await alice.sendMessage(roomId, '   ')).status, 400);
  assert.equal((await alice.sendMessage(roomId, 'm'.repeat(4001))).status, 400);
  assert.equal((await alice.sendMessage(roomId, 'm'.repeat(4000))).status, 201);
  assert.equal((await alice.sendMessage('no-such-conversation', 'hello')).status, 404);
  assert.equal((await alice.get('/api/conversations/no-such-conversation/messages')).status, 404);
});

test('public room preview: non-member can read but cannot post or mark read', async () => {
  const history = await carol.get(`/api/conversations/${roomId}/messages`);
  assert.equal(history.status, 200);
  assert.equal(history.body.conversation.joined, false);
  const post = await carol.sendMessage(roomId, 'drive-by');
  assert.equal(post.status, 403);
  assert.match(post.body.error, /access to this conversation|Join this room/);
  assert.equal((await carol.post(`/api/conversations/${roomId}/read`, {})).status, 403);
});

test('list pagination walks backwards with cursors, no dupes or gaps', async () => {
  const created = await alice.post('/api/rooms', { name: 'Pagination Room' });
  const id = created.body.conversation.id;
  const sent = [];
  for (let i = 1; i <= 7; i += 1) {
    const { body } = await alice.sendMessage(id, `page-msg-${i}`);
    sent.push(body.message.id);
  }
  const page1 = await alice.get(`/api/conversations/${id}/messages?limit=3`);
  assert.deepEqual(
    page1.body.messages.map((m) => m.text),
    ['page-msg-5', 'page-msg-6', 'page-msg-7'],
  );
  assert.ok(page1.body.nextCursor);
  const page2 = await alice.get(
    `/api/conversations/${id}/messages?limit=3&cursor=${encodeURIComponent(page1.body.nextCursor)}`,
  );
  assert.deepEqual(
    page2.body.messages.map((m) => m.text),
    ['page-msg-2', 'page-msg-3', 'page-msg-4'],
  );
  const page3 = await alice.get(
    `/api/conversations/${id}/messages?limit=3&cursor=${encodeURIComponent(page2.body.nextCursor)}`,
  );
  assert.deepEqual(
    page3.body.messages.map((m) => m.text),
    ['page-msg-1'],
  );
  assert.equal(page3.body.nextCursor, null);

  const allIds = [...page1.body.messages, ...page2.body.messages, ...page3.body.messages].map((m) => m.id);
  assert.deepEqual([...allIds].sort(), [...sent].sort());
  assert.equal((await alice.get(`/api/conversations/${id}/messages?cursor=garbage!!`)).status, 400);
  const clamped = await alice.get(`/api/conversations/${id}/messages?limit=9999`);
  assert.ok(clamped.body.messages.length <= 100);
});

test('edit: only the author, sets editedAt, validates text', async () => {
  const { body } = await alice.sendMessage(roomId, 'edit me please');
  const id = body.message.id;
  assert.equal((await bob.patch(`/api/messages/${id}`, { text: 'hijacked' })).status, 403);

  const moderator = server.client();
  await moderator.login('moderator@nexora.demo', 'Moderator123!');
  assert.equal(
    (await moderator.patch(`/api/messages/${id}`, { text: 'mod edit' })).status,
    403,
    "even moderators cannot edit someone else's words",
  );

  assert.equal((await alice.patch(`/api/messages/${id}`, { text: '  ' })).status, 400);
  assert.equal((await alice.patch('/api/messages/no-such-message', { text: 'x' })).status, 404);

  const edited = await alice.patch(`/api/messages/${id}`, { text: 'edited text' });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.message.text, 'edited text');
  assert.ok(edited.body.message.editedAt);
  const history = await bob.get(`/api/conversations/${roomId}/messages?limit=100`);
  const stored = history.body.messages.find((m) => m.id === id);
  assert.equal(stored.text, 'edited text');
  assert.ok(stored.editedAt);
});

test('delete: author, room moderator, global moderator; plain member denied', async () => {
  // Plain member cannot delete another member's message.
  const { body: aliceMsg } = await alice.sendMessage(roomId, 'alice protected');
  assert.equal((await bob.delete(`/api/messages/${aliceMsg.message.id}`)).status, 403);

  // Author deletes own: tombstone keeps place, hides text/attachments.
  const { body: ownMsg } = await bob.sendMessage(roomId, 'bob will delete this');
  const deleted = await bob.delete(`/api/messages/${ownMsg.message.id}`);
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.message.text, '');
  assert.deepEqual(deleted.body.message.attachments, []);
  assert.ok(deleted.body.message.deletedAt);
  assert.equal(deleted.body.message.deletedBy, bob.user.id);
  // Deleting or editing a tombstone is a 404.
  assert.equal((await bob.delete(`/api/messages/${ownMsg.message.id}`)).status, 404);
  assert.equal((await bob.patch(`/api/messages/${ownMsg.message.id}`, { text: 'revive' })).status, 404);

  // Room moderator (memberRole) can delete another member's message.
  await alice.patch(`/api/conversations/${roomId}/members/${bob.user.id}`, { role: 'moderator' });
  const { body: spam } = await alice.sendMessage(roomId, 'spam to moderate');
  const modDeleted = await bob.delete(`/api/messages/${spam.message.id}`);
  assert.equal(modDeleted.status, 200);
  assert.equal(modDeleted.body.message.deletedBy, bob.user.id);
  await alice.patch(`/api/conversations/${roomId}/members/${bob.user.id}`, { role: 'member' });

  // Global moderator can delete in a room they then join.
  const moderator = server.client();
  await moderator.login('moderator@nexora.demo', 'Moderator123!');
  await moderator.post(`/api/rooms/${roomId}/join`, {});
  const { body: spam2 } = await alice.sendMessage(roomId, 'more spam');
  assert.equal((await moderator.delete(`/api/messages/${spam2.message.id}`)).status, 200);

  assert.equal((await alice.delete('/api/messages/no-such-message')).status, 404);
});

test('DM delete rules: author or admin only, moderator denied', async () => {
  const dm = (await alice.post('/api/dms', { userId: bob.user.id })).body.conversation;
  const { body } = await alice.sendMessage(dm.id, 'dm secret');
  assert.equal((await bob.delete(`/api/messages/${body.message.id}`)).status, 403, 'other participant');
  const moderator = server.client();
  await moderator.login('moderator@nexora.demo', 'Moderator123!');
  assert.equal((await moderator.delete(`/api/messages/${body.message.id}`)).status, 403, 'global moderator');
  assert.equal((await carol.delete(`/api/messages/${body.message.id}`)).status, 403, 'third party');
  const admin = server.client();
  await admin.login('admin@nexora.demo', 'Admin123!');
  assert.equal((await admin.delete(`/api/messages/${body.message.id}`)).status, 200, 'admin may delete');
});

test('unread counts persist per user, ignore own/deleted, mark-read clears', async () => {
  const created = await alice.post('/api/rooms', { name: 'Unread Room' });
  const id = created.body.conversation.id;
  await bob.post(`/api/rooms/${id}/join`, {});
  assert.equal(await unreadFor(bob, id), 0);

  await alice.sendMessage(id, 'unread one');
  const { body: second } = await alice.sendMessage(id, 'unread two');
  assert.equal(await unreadFor(bob, id), 2);
  assert.equal(await unreadFor(alice, id), 0, 'own messages are never unread');

  // Bob replying marks the room read for Bob (posting advances lastReadAt).
  await bob.sendMessage(id, 'bob reply');
  assert.equal(await unreadFor(bob, id), 0);
  assert.equal(await unreadFor(alice, id), 1);

  // A deleted message stops counting as unread.
  const { body: third } = await alice.sendMessage(id, 'unread three');
  assert.equal(await unreadFor(bob, id), 1);
  await alice.delete(`/api/messages/${third.message.id}`);
  assert.equal(await unreadFor(bob, id), 0);
  assert.ok(second.message.id);

  // Persisted, not session state: a fresh login still sees the unread.
  await alice.sendMessage(id, 'unread four');
  const bobRelogin = server.client();
  await bobRelogin.login(bob.payload.email, bob.payload.password);
  assert.equal(await unreadFor(bobRelogin, id), 1);

  const read = await bobRelogin.post(`/api/conversations/${id}/read`, {});
  assert.equal(read.status, 200);
  assert.equal(read.body.unreadCount, 0);
  assert.ok(read.body.lastReadAt);
  assert.equal(await unreadFor(bob, id), 0);
  // Posting advances the poster's own lastReadAt, so Alice has nothing
  // unread until Bob writes again; Bob's mark-read never touched Alice.
  assert.equal(await unreadFor(alice, id), 0);
  await bob.sendMessage(id, 'bob again');
  assert.equal(await unreadFor(alice, id), 1, 'mark-read is per user');
  assert.equal(await unreadFor(bob, id), 0);
});
