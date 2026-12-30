// API tests: registration, login, logout, /me, profile, and global-role
// authorisation (including no self-promotion by any route).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, userPayload } from './helpers/harness.js';

const ADMIN_EMAIL = 'root-admin@example.test';
let server;
let admin;
let member;
let second;

before(async () => {
  server = await startTestServer({ adminEmail: ADMIN_EMAIL });
  admin = await server.newUser({ displayName: 'Root Admin', email: ADMIN_EMAIL });
  member = await server.newUser({ displayName: 'Mina Member' });
  second = await server.newUser({ displayName: 'Sam Second' });
});

after(() => server.close());

test('health reports store/transport and counts without auth', async () => {
  const anon = server.client();
  const { status, body } = await anon.get('/api/health');
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.store, 'memory');
  assert.equal(body.persistence, 'demo-memory');
  assert.equal(body.demo, true);
  assert.equal(body.transport, 'socket');
  assert.ok(body.counts.users >= 3);
  assert.ok(body.counts.conversations >= 3);
});

test('register sets an httpOnly session cookie and returns a safe user', async () => {
  const client = server.client();
  const payload = userPayload({ displayName: 'Cookie Check' });
  const { status, body, setCookies } = await client.post('/api/auth/register', payload);
  assert.equal(status, 201);
  assert.equal(body.user.email, payload.email);
  assert.equal(body.user.role, 'member');
  assert.equal('passwordHash' in body.user, false);
  assert.equal('password' in body.user, false);
  const session = setCookies.find((c) => c.startsWith('nexora_session='));
  assert.ok(session, `expected session cookie, got ${setCookies}`);
  assert.match(session, /HttpOnly/i);
  assert.match(session, /SameSite=Lax/i);
  assert.match(session, /Path=\//i);
  // The cookie alone authenticates /me.
  const me = await client.get('/api/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.user.id, body.user.id);
  // A new account is auto-joined to the seed rooms.
  const conversations = await client.get('/api/conversations?type=room');
  assert.deepEqual(conversations.body.conversations.map((c) => c.id).sort(), ['announcements', 'dev-talk', 'general']);
});

test('register validation failures are 400 and create no session', async () => {
  const client = server.client();
  const cases = [
    [{}, /Display name/],
    [userPayload({ displayName: 'x' }), /Display name/],
    [userPayload({ email: 'not-an-email' }), /valid email/],
    [userPayload({ password: 'short' }), /at least 8/],
    [userPayload({ password: 'p'.repeat(129) }), /too long/],
    [userPayload({ username: 'ab' }), /Username/],
  ];
  for (const [payload, pattern] of cases) {
    const { status, body } = await client.post('/api/auth/register', payload);
    assert.equal(status, 400, JSON.stringify(payload));
    assert.match(body.error, pattern);
  }
  const me = await client.get('/api/auth/me');
  assert.equal(me.status, 401);
});

test('duplicate email or username is a 409, case-insensitively for email', async () => {
  const client = server.client();
  const dupEmail = await client.post('/api/auth/register', userPayload({ email: member.payload.email.toUpperCase() }));
  assert.equal(dupEmail.status, 409);
  assert.match(dupEmail.body.error, /email already exists/);
  const dupUsername = await client.post('/api/auth/register', userPayload({ username: member.payload.username }));
  assert.equal(dupUsername.status, 409);
  assert.match(dupUsername.body.error, /username is already taken/);
});

test('no self-promotion: role in register/profile payloads is ignored', async () => {
  const client = server.client();
  const payload = userPayload({ displayName: 'Wannabe Admin' });
  const registered = await client.post('/api/auth/register', { ...payload, role: 'admin' });
  assert.equal(registered.status, 201);
  assert.equal(registered.body.user.role, 'member');

  const profile = await client.patch('/api/auth/profile', { displayName: 'Still Member', role: 'admin' });
  assert.equal(profile.status, 200);
  assert.equal(profile.body.user.role, 'member');
  assert.equal(profile.body.user.displayName, 'Still Member');

  const me = await client.get('/api/auth/me');
  assert.equal(me.body.user.role, 'member');
});

test('the configured ADMIN_EMAIL account, and only it, starts as admin', () => {
  assert.equal(admin.user.role, 'admin');
  assert.equal(member.user.role, 'member');
});

test('login succeeds with correct credentials and rejects wrong ones generically', async () => {
  const client = server.client();
  const wrongPassword = await client.post('/api/auth/login', {
    email: member.payload.email,
    password: 'WrongPassword1!',
  });
  assert.equal(wrongPassword.status, 401);
  const unknownUser = await client.post('/api/auth/login', {
    email: 'nobody-here@example.test',
    password: 'Whatever123!',
  });
  assert.equal(unknownUser.status, 401);
  // Same message either way: no account-enumeration oracle.
  assert.equal(wrongPassword.body.error, unknownUser.body.error);
  assert.equal((await client.get('/api/auth/me')).status, 401);

  const badShape = await client.post('/api/auth/login', { email: 'nope', password: '' });
  assert.equal(badShape.status, 400);

  const ok = await client.login(member.payload.email, member.payload.password);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.id, member.user.id);
  assert.equal((await client.get('/api/auth/me')).status, 200);
});

test('logout clears the cookie and /me then requires sign-in', async () => {
  const client = server.client();
  await client.login(second.payload.email, second.payload.password);
  assert.equal((await client.get('/api/auth/me')).status, 200);
  const logout = await client.post('/api/auth/logout', {});
  assert.equal(logout.status, 200);
  assert.equal(logout.body.ok, true);
  assert.equal(client.cookies.has('nexora_session'), false, 'jar must drop the cleared cookie');
  const me = await client.get('/api/auth/me');
  assert.equal(me.status, 401);
  assert.match(me.body.error, /Sign in/);
});

test('protected endpoints reject anonymous and tampered-cookie requests', async () => {
  const anon = server.client();
  for (const path of [
    '/api/auth/me',
    '/api/conversations',
    '/api/users',
    '/api/rooms',
    '/api/presence',
    '/api/messages/search?q=hello',
  ]) {
    assert.equal((await anon.get(path)).status, 401, path);
  }
  assert.equal((await anon.post('/api/rooms', { name: 'Anon Room' })).status, 401);
  assert.equal((await anon.post('/api/dms', { userId: member.user.id })).status, 401);

  const tampered = server.client();
  const real = member.cookieHeader().split('=')[1];
  tampered.cookies.set('nexora_session', `${real}tampered`);
  assert.equal((await tampered.get('/api/auth/me')).status, 401);
  tampered.cookies.set('nexora_session', 'not.a.jwt');
  assert.equal((await tampered.get('/api/auth/me')).status, 401);
});

test('profile update validates input and persists', async () => {
  const updated = await member.patch('/api/auth/profile', { bio: 'Ships chat features.' });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.user.bio, 'Ships chat features.');
  assert.equal((await member.patch('/api/auth/profile', {})).status, 400);
  assert.equal((await member.patch('/api/auth/profile', { bio: 'b'.repeat(241) })).status, 400);
  assert.equal((await member.patch('/api/auth/profile', { displayName: 'x' })).status, 400);
  const me = await member.get('/api/auth/me');
  assert.equal(me.body.user.bio, 'Ships chat features.');
});

test('users directory: list, search, sort, paginate, get one', async () => {
  const list = await member.get('/api/users?limit=100&sort=name');
  assert.equal(list.status, 200);
  assert.ok(list.body.total >= 3);
  assert.equal(list.body.currentUserId, member.user.id);
  assert.ok(list.body.users.every((u) => !('passwordHash' in u)));

  const search = await member.get(`/api/users?q=${encodeURIComponent('mina')}`);
  assert.ok(search.body.users.some((u) => u.id === member.user.id));
  assert.ok(search.body.users.every((u) => JSON.stringify(u).toLowerCase().includes('mina')));

  const page1 = await member.get('/api/users?limit=2&page=1&sort=name');
  const page2 = await member.get('/api/users?limit=2&page=2&sort=name');
  assert.equal(page1.body.users.length, 2);
  assert.ok(page1.body.totalPages >= 2);
  const ids = new Set([...page1.body.users, ...page2.body.users].map((u) => u.id));
  assert.equal(ids.size, page1.body.users.length + page2.body.users.length, 'pages must not overlap');

  const one = await member.get(`/api/users/${admin.user.id}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.user.role, 'admin');
  assert.equal((await member.get('/api/users/no-such-user')).status, 404);
});

test('global role changes: member/moderator denied, admin allowed, guards hold', async () => {
  // A member cannot promote themselves or anyone else.
  const selfPromote = await member.patch(`/api/users/${member.user.id}/role`, { role: 'admin' });
  assert.equal(selfPromote.status, 403);
  assert.equal((await member.get('/api/auth/me')).body.user.role, 'member');
  assert.equal((await member.patch(`/api/users/${second.user.id}/role`, { role: 'moderator' })).status, 403);

  // Admin promotes second to moderator; a moderator still cannot change roles.
  const promoted = await admin.patch(`/api/users/${second.user.id}/role`, { role: 'moderator' });
  assert.equal(promoted.status, 200);
  assert.equal(promoted.body.user.role, 'moderator');
  assert.equal((await second.get('/api/auth/me')).body.user.role, 'moderator');
  assert.equal((await second.patch(`/api/users/${member.user.id}/role`, { role: 'admin' })).status, 403);
  assert.equal((await second.patch(`/api/users/${second.user.id}/role`, { role: 'admin' })).status, 403);

  // Invalid role and unknown user are honest errors, admin cannot self-demote.
  assert.equal((await admin.patch(`/api/users/${member.user.id}/role`, { role: 'owner' })).status, 400);
  assert.equal((await admin.patch('/api/users/no-such-user/role', { role: 'member' })).status, 404);
  const selfDemote = await admin.patch(`/api/users/${admin.user.id}/role`, { role: 'member' });
  assert.equal(selfDemote.status, 400);
  assert.match(selfDemote.body.error, /demote yourself/);
  assert.equal((await admin.get('/api/auth/me')).body.user.role, 'admin');

  // Restore for any later suite sharing this server.
  const restored = await admin.patch(`/api/users/${second.user.id}/role`, { role: 'member' });
  assert.equal(restored.body.user.role, 'member');
});
