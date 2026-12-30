// API tests: room create/list/search/sort/filter/paginate/join/leave,
// private-room privacy, member management, archive, and DM privacy.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers/harness.js';

let server;
let owner;
let guest;
let outsider;

before(async () => {
  server = await startTestServer({ seedDemoUsers: true });
  owner = await server.newUser({ displayName: 'Olive Owner' });
  guest = await server.newUser({ displayName: 'Gus Guest' });
  outsider = await server.newUser({ displayName: 'Omar Outsider' });
});

after(() => server.close());

async function createRoom(client, name, extra = {}) {
  const { status, body } = await client.post('/api/rooms', { name, ...extra });
  assert.equal(status, 201, JSON.stringify(body));
  return body.conversation;
}

test('create room: owner membership, slug id, deduped ids, validation', async () => {
  const room = await createRoom(owner, 'Design Critique!', { topic: 'UI reviews' });
  assert.equal(room.id, 'design-critique');
  assert.equal(room.type, 'room');
  assert.equal(room.visibility, 'public');
  assert.equal(room.joined, true);
  assert.equal(room.memberRole, 'owner');
  assert.equal(room.ownerId, owner.user.id);
  assert.equal(room.memberCount, 1);

  const again = await createRoom(owner, 'Design Critique!');
  assert.notEqual(again.id, 'design-critique');
  assert.match(again.id, /^design-critique-/);

  assert.equal((await owner.post('/api/rooms', { name: 'x' })).status, 400);
  assert.equal((await owner.post('/api/rooms', { name: 'Ok Name', visibility: 'secret' })).status, 400);
  assert.equal((await owner.post('/api/rooms', { name: 'Ok Name', topic: 't'.repeat(181) })).status, 400);
  assert.equal((await owner.post('/api/rooms', {})).status, 400);
});

test('list conversations: search, sort, filter, visibility, pagination', async () => {
  const alpha = await createRoom(owner, 'Alpha Planning', { topic: 'roadmap zebra' });
  const beta = await createRoom(owner, 'Beta Planning', { topic: 'roadmap' });
  await guest.post(`/api/rooms/${alpha.id}/join`, {});
  await outsider.post(`/api/rooms/${alpha.id}/join`, {});

  // Search matches name and topic, case-insensitively.
  const byTopic = await owner.get('/api/conversations?type=room&q=ZEBRA');
  assert.deepEqual(
    byTopic.body.conversations.map((c) => c.id),
    [alpha.id],
  );
  const byName = await owner.get('/api/conversations?type=room&q=planning&sort=name');
  assert.deepEqual(
    byName.body.conversations.map((c) => c.name),
    ['Alpha Planning', 'Beta Planning'],
  );

  // Sort by member count: alpha (3) ahead of beta (1).
  const byMembers = await owner.get('/api/conversations?type=room&q=planning&sort=members');
  assert.deepEqual(
    byMembers.body.conversations.map((c) => c.id),
    [alpha.id, beta.id],
  );
  assert.equal(byMembers.body.conversations[0].memberCount, 3);

  // Recent sort: posting in beta moves it ahead of alpha.
  await owner.sendMessage(beta.id, 'fresh activity');
  const recent = await owner.get('/api/conversations?type=room&q=planning&sort=recent');
  assert.equal(recent.body.conversations[0].id, beta.id);
  assert.equal(recent.body.conversations[0].lastMessagePreview, 'fresh activity');

  // Filters from the guest's point of view.
  const joined = await guest.get('/api/conversations?type=room&filter=joined&q=planning');
  assert.deepEqual(
    joined.body.conversations.map((c) => c.id),
    [alpha.id],
  );
  const discoverable = await guest.get('/api/conversations?type=room&filter=discoverable&q=planning');
  assert.deepEqual(
    discoverable.body.conversations.map((c) => c.id),
    [beta.id],
  );
  assert.equal(discoverable.body.conversations[0].joined, false);

  // Visibility filter.
  const priv = await createRoom(owner, 'Vault Planning', { visibility: 'private' });
  const privateOnly = await owner.get('/api/conversations?type=room&visibility=private&q=planning');
  assert.deepEqual(
    privateOnly.body.conversations.map((c) => c.id),
    [priv.id],
  );
  const publicOnly = await owner.get('/api/conversations?type=room&visibility=public&q=planning');
  assert.ok(!publicOnly.body.conversations.some((c) => c.id === priv.id));

  // Pagination over the full room list: stable, non-overlapping, honest totals.
  const page1 = await owner.get('/api/conversations?type=room&sort=name&limit=3&page=1');
  const page2 = await owner.get('/api/conversations?type=room&sort=name&limit=3&page=2');
  assert.equal(page1.body.limit, 3);
  assert.equal(page1.body.page, 1);
  assert.ok(page1.body.total >= 6);
  assert.equal(page1.body.totalPages, Math.ceil(page1.body.total / 3));
  const seen = new Set([...page1.body.conversations, ...page2.body.conversations].map((c) => c.id));
  assert.equal(seen.size, page1.body.conversations.length + page2.body.conversations.length);
  const clamped = await owner.get('/api/conversations?type=room&limit=9999');
  assert.equal(clamped.body.limit, 100);
});

test('join/leave public room, owner succession on leave', async () => {
  const room = await createRoom(owner, 'Join Leave Room');
  const joined = await guest.post(`/api/rooms/${room.id}/join`, {});
  assert.equal(joined.status, 200);
  assert.equal(joined.body.conversation.joined, true);
  assert.equal(joined.body.conversation.memberRole, 'member');
  // Joining twice is idempotent.
  assert.equal((await guest.post(`/api/rooms/${room.id}/join`, {})).status, 200);
  const members = await owner.get(`/api/conversations/${room.id}/members`);
  assert.deepEqual(members.body.members.map((m) => m.id).sort(), [guest.user.id, owner.user.id].sort());

  const left = await guest.post(`/api/rooms/${room.id}/leave`, {});
  assert.equal(left.status, 200);
  assert.equal(left.body.left, true);
  // Leaving again: no longer a member.
  assert.equal((await guest.post(`/api/rooms/${room.id}/leave`, {})).status, 403);

  // Owner leaves -> remaining member succeeds as owner.
  await guest.post(`/api/rooms/${room.id}/join`, {});
  await owner.post(`/api/rooms/${room.id}/leave`, {});
  const afterLeave = await guest.get(`/api/conversations/${room.id}`);
  assert.equal(afterLeave.body.conversation.memberRole, 'owner');
  assert.equal(afterLeave.body.conversation.ownerId, guest.user.id);

  assert.equal((await guest.post('/api/rooms/no-such-room/join', {})).status, 404);
  assert.equal((await guest.get('/api/conversations/no-such-room')).status, 404);
});

test('private rooms are invisible and closed to non-members', async () => {
  const room = await createRoom(owner, 'Secret Vault', { visibility: 'private', topic: 'hidden plans' });
  await owner.sendMessage(room.id, 'vault secret message');

  const list = await outsider.get('/api/conversations?limit=100');
  assert.ok(!list.body.conversations.some((c) => c.id === room.id), 'private room must not be listed');
  assert.equal((await outsider.get(`/api/conversations/${room.id}`)).status, 403);
  assert.equal((await outsider.get(`/api/conversations/${room.id}/messages`)).status, 403);
  assert.equal((await outsider.post(`/api/rooms/${room.id}/join`, {})).status, 403);
  assert.equal((await outsider.sendMessage(room.id, 'let me in')).status, 403);
  assert.equal((await outsider.get(`/api/conversations/${room.id}/members`)).status, 403);

  // Owner adds the guest; then the guest can read and post.
  const added = await owner.post(`/api/conversations/${room.id}/members`, { userId: guest.user.id });
  assert.equal(added.status, 201);
  assert.equal(added.body.member.memberRole, 'member');
  const history = await guest.get(`/api/conversations/${room.id}/messages`);
  assert.equal(history.status, 200);
  assert.ok(history.body.messages.some((m) => m.text === 'vault secret message'));
  assert.equal((await guest.sendMessage(room.id, 'thanks for adding me')).status, 201);
});

test('room update/archive and member-role management enforce roles', async () => {
  const room = await createRoom(owner, 'Managed Room');
  await guest.post(`/api/rooms/${room.id}/join`, {});

  // Plain member cannot rename, add members, change roles, or archive.
  assert.equal((await guest.patch(`/api/rooms/${room.id}`, { topic: 'hijacked' })).status, 403);
  assert.equal((await guest.post(`/api/conversations/${room.id}/members`, { userId: outsider.user.id })).status, 403);
  assert.equal(
    (await guest.patch(`/api/conversations/${room.id}/members/${guest.user.id}`, { role: 'owner' })).status,
    403,
  );
  assert.equal((await guest.delete(`/api/rooms/${room.id}`)).status, 403);

  // Owner promotes guest to room moderator; moderator can update + add.
  const promoted = await owner.patch(`/api/conversations/${room.id}/members/${guest.user.id}`, {
    role: 'moderator',
  });
  assert.equal(promoted.status, 200);
  assert.equal(promoted.body.membership.role, 'moderator');
  const renamed = await guest.patch(`/api/rooms/${room.id}`, { topic: 'moderated topic' });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.conversation.topic, 'moderated topic');
  assert.equal((await guest.post(`/api/conversations/${room.id}/members`, { userId: outsider.user.id })).status, 201);
  // But a room moderator cannot hand out ownership or archive.
  assert.equal(
    (await guest.post(`/api/conversations/${room.id}/members`, { userId: outsider.user.id, role: 'owner' })).status,
    403,
  );
  assert.equal((await guest.delete(`/api/rooms/${room.id}`)).status, 403);
  // Invalid member role / unknown member are honest errors.
  assert.equal(
    (await owner.patch(`/api/conversations/${room.id}/members/${guest.user.id}`, { role: 'admin' })).status,
    400,
  );
  assert.equal(
    (await owner.patch(`/api/conversations/${room.id}/members/no-such-user`, { role: 'member' })).status,
    404,
  );

  // The only owner cannot be demoted until another owner exists.
  const demoteOwner = await owner.patch(`/api/conversations/${room.id}/members/${owner.user.id}`, {
    role: 'member',
  });
  assert.equal(demoteOwner.status, 400);

  // Owner archives: room disappears from lists and reads.
  const archived = await owner.delete(`/api/rooms/${room.id}`);
  assert.equal(archived.status, 200);
  assert.equal(archived.body.archived, true);
  assert.equal((await owner.get(`/api/conversations/${room.id}`)).status, 404);
  const list = await owner.get('/api/conversations?limit=100');
  assert.ok(!list.body.conversations.some((c) => c.id === room.id));
});

test('global moderator/admin can see and moderate private rooms', async () => {
  const moderator = server.client();
  await moderator.login('moderator@nexora.demo', 'Moderator123!');
  const room = await createRoom(owner, 'Mod Visible Vault', { visibility: 'private' });
  const list = await moderator.get('/api/conversations?limit=100');
  assert.ok(list.body.conversations.some((c) => c.id === room.id));
  assert.equal((await moderator.get(`/api/conversations/${room.id}`)).status, 200);
  const joined = await moderator.post(`/api/rooms/${room.id}/join`, {});
  assert.equal(joined.status, 200, 'moderator may join a private room to moderate it');
});

test('DMs: create is idempotent, private to the two participants', async () => {
  const created = await owner.post('/api/dms', { userId: guest.user.id });
  assert.equal(created.status, 201);
  const dm = created.body.conversation;
  assert.equal(dm.type, 'dm');
  assert.equal(dm.otherUser.id, guest.user.id);
  assert.equal(dm.name, guest.user.displayName);

  const reverse = await guest.post('/api/dms', { userId: owner.user.id });
  assert.equal(reverse.body.conversation.id, dm.id, 'same pair, same DM');
  const again = await owner.post('/api/dms', { userId: guest.user.id });
  assert.equal(again.body.conversation.id, dm.id);

  assert.equal((await owner.post('/api/dms', { userId: owner.user.id })).status, 400);
  assert.equal((await owner.post('/api/dms', { userId: 'no-such-user' })).status, 404);
  assert.equal((await owner.post('/api/dms', {})).status, 400);

  await owner.sendMessage(dm.id, 'private dm hello');
  const guestHistory = await guest.get(`/api/conversations/${dm.id}/messages`);
  assert.ok(guestHistory.body.messages.some((m) => m.text === 'private dm hello'));

  // Third party: not listed, cannot read/post/join/leave/archive/add.
  const outsiderList = await outsider.get('/api/conversations?limit=100');
  assert.ok(!outsiderList.body.conversations.some((c) => c.id === dm.id));
  assert.equal((await outsider.get(`/api/conversations/${dm.id}`)).status, 403);
  assert.equal((await outsider.get(`/api/conversations/${dm.id}/messages`)).status, 403);
  assert.equal((await outsider.sendMessage(dm.id, 'eavesdrop')).status, 403);
  assert.equal((await owner.post(`/api/rooms/${dm.id}/leave`, {})).status, 400);
  assert.equal((await owner.delete(`/api/rooms/${dm.id}`)).status, 400);
  assert.equal((await owner.post(`/api/conversations/${dm.id}/members`, { userId: outsider.user.id })).status, 400);

  // DM filter + search by other user.
  const dms = await owner.get('/api/conversations?type=dm');
  assert.ok(dms.body.conversations.every((c) => c.type === 'dm'));
  assert.ok(dms.body.conversations.some((c) => c.id === dm.id));
  const searched = await owner.get(`/api/conversations?type=dm&q=${encodeURIComponent(guest.user.username)}`);
  assert.ok(searched.body.conversations.some((c) => c.id === dm.id));
});
