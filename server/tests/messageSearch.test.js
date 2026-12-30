// API tests: message search only ever returns conversations the caller
// belongs to (rooms joined + own DMs), newest first, with cursor paging.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers/harness.js';

let server;
let alice;
let bob;
let carol;
let sharedRoomId;
let privateRoomId;
let dmId;

before(async () => {
  server = await startTestServer();
  alice = await server.newUser({ displayName: 'Alice Searcher' });
  bob = await server.newUser({ displayName: 'Bob Finder' });
  carol = await server.newUser({ displayName: 'Carol Outsider' });

  sharedRoomId = (await alice.post('/api/rooms', { name: 'Search Shared' })).body.conversation.id;
  await bob.post(`/api/rooms/${sharedRoomId}/join`, {});
  privateRoomId = (await alice.post('/api/rooms', { name: 'Search Private', visibility: 'private' })).body.conversation
    .id;
  dmId = (await alice.post('/api/dms', { userId: bob.user.id })).body.conversation.id;

  await alice.sendMessage(sharedRoomId, 'Deploy checklist is ready');
  await bob.sendMessage(sharedRoomId, 'The deploy pipeline uses Actions');
  await alice.sendMessage(sharedRoomId, 'Lunch at one?');
  await alice.sendMessage(sharedRoomId, 'Price is $5.00 (approx.)');
  await alice.sendMessage(privateRoomId, 'deploy secret in private room');
  await alice.sendMessage(dmId, 'deploy secret in dm');
  await alice.sendMessage('general', 'deploy note in general');
});

after(() => server.close());

async function search(client, params) {
  return client.get(`/api/messages/search?${new URLSearchParams(params)}`);
}

test('search matches text case-insensitively, newest first, with conversation names', async () => {
  const { status, body } = await search(alice, { q: 'DEPLOY' });
  assert.equal(status, 200);
  const texts = body.results.map((m) => m.text);
  assert.ok(texts.includes('Deploy checklist is ready'));
  assert.ok(texts.includes('The deploy pipeline uses Actions'));
  assert.ok(texts.includes('deploy secret in private room'), 'member of the private room finds it');
  assert.ok(texts.includes('deploy secret in dm'), 'DM participant finds it');
  const times = body.results.map((m) => m.createdAt);
  assert.deepEqual(times, [...times].sort().reverse(), 'newest first');
  const shared = body.results.find((m) => m.conversationId === sharedRoomId);
  assert.equal(shared.conversationName, 'Search Shared');
  assert.equal(shared.conversationType, 'room');
  const dm = body.results.find((m) => m.conversationId === dmId);
  assert.equal(dm.conversationType, 'dm');
});

test('search never leaks private rooms or DMs to non-members', async () => {
  // Carol is only in the seed rooms.
  const { body } = await search(carol, { q: 'deploy' });
  const texts = body.results.map((m) => m.text);
  assert.deepEqual(texts, ['deploy note in general']);
  // Even the public-but-unjoined shared room is not searched until joined.
  await carol.post(`/api/rooms/${sharedRoomId}/join`, {});
  const afterJoin = await search(carol, { q: 'deploy' });
  assert.ok(afterJoin.body.results.some((m) => m.text === 'Deploy checklist is ready'));
  assert.ok(!afterJoin.body.results.some((m) => m.text.includes('secret')));
});

test('scoped search requires membership of that conversation', async () => {
  const scoped = await search(alice, { q: 'deploy', conversationId: sharedRoomId });
  assert.equal(scoped.status, 200);
  assert.ok(scoped.body.results.every((m) => m.conversationId === sharedRoomId));
  assert.equal(scoped.body.count, 2);

  // roomId alias behaves the same.
  const alias = await search(alice, { q: 'deploy', roomId: sharedRoomId });
  assert.equal(alias.body.count, 2);

  assert.equal((await search(carol, { q: 'deploy', conversationId: privateRoomId })).status, 403);
  assert.equal((await search(carol, { q: 'deploy', conversationId: dmId })).status, 403);
  assert.equal((await search(alice, { q: 'deploy', conversationId: 'no-such-room' })).status, 404);
});

test('search matches author names and treats regex characters literally', async () => {
  const byAuthor = await search(alice, { q: 'bob finder' });
  assert.ok(byAuthor.body.results.length >= 1);
  assert.ok(byAuthor.body.results.every((m) => m.authorName === 'Bob Finder'));

  const literal = await search(alice, { q: '$5.00 (approx.)' });
  assert.equal(literal.body.count, 1);
  assert.equal(literal.body.results[0].text, 'Price is $5.00 (approx.)');
  // A pattern that would match everything as regex matches nothing literally.
  const pattern = await search(alice, { q: '.*' });
  assert.equal(pattern.body.count, 0);
});

test('deleted messages leave search; empty result is honest, not an error', async () => {
  const { body: sent } = await alice.sendMessage(sharedRoomId, 'ephemeral searchable token');
  assert.equal((await search(bob, { q: 'ephemeral searchable' })).body.count, 1);
  await alice.delete(`/api/messages/${sent.message.id}`);
  const afterDelete = await search(bob, { q: 'ephemeral searchable' });
  assert.equal(afterDelete.status, 200);
  assert.equal(afterDelete.body.count, 0);

  const none = await search(alice, { q: 'nonexistent-topic-xyz' });
  assert.equal(none.status, 200);
  assert.deepEqual(none.body.results, []);
  assert.equal(none.body.nextCursor, null);
});

test('search validation and limit/cursor pagination', async () => {
  assert.equal((await search(alice, { q: 'a' })).status, 400);
  assert.equal((await search(alice, {})).status, 400);
  assert.equal((await search(alice, { q: 'q'.repeat(121) })).status, 400);
  assert.equal((await search(alice, { q: 'deploy', cursor: 'garbage!!' })).status, 400);

  for (let i = 1; i <= 5; i += 1) await alice.sendMessage(sharedRoomId, `paginate-token ${i}`);
  const page1 = await search(bob, { q: 'paginate-token', limit: '2' });
  assert.equal(page1.body.count, 2);
  assert.deepEqual(
    page1.body.results.map((m) => m.text),
    ['paginate-token 5', 'paginate-token 4'],
  );
  assert.ok(page1.body.nextCursor);
  const page2 = await search(bob, { q: 'paginate-token', limit: '2', cursor: page1.body.nextCursor });
  assert.deepEqual(
    page2.body.results.map((m) => m.text),
    ['paginate-token 3', 'paginate-token 2'],
  );
  const page3 = await search(bob, { q: 'paginate-token', limit: '2', cursor: page2.body.nextCursor });
  assert.deepEqual(
    page3.body.results.map((m) => m.text),
    ['paginate-token 1'],
  );
  assert.equal(page3.body.nextCursor, null);

  const clamped = await search(bob, { q: 'paginate-token', limit: '9999' });
  assert.equal(clamped.body.count, 5, 'limit clamps to 50, all five fit');
});
