// Unit tests: input validation, cursor/limit parsing, repository filter
// translation, and ChatService behaviour that does not need HTTP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../src/store/memoryStore.js';
import { ChatService, publicUser } from '../src/services/chatService.js';
import {
  HttpError,
  decodeCursor,
  encodeCursor,
  parseLimit,
  parsePage,
  parseSearchLimit,
  slugify,
  validateDisplayName,
  validateFile,
  validateLogin,
  validateMemberRole,
  validateMessageText,
  validateProfile,
  validateRegistration,
  validateRole,
  validateRoomInput,
  validateSearchQuery,
} from '../src/utils/validation.js';
import { matchesFilter, sortDocs, toMongoFilter } from '../src/repositories/filter.js';
import { TEST_JWT_SECRET, userPayload } from './helpers/harness.js';

function assertHttpError(fn, status, messagePattern) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof HttpError, `expected HttpError, got ${error}`);
    assert.equal(error.status, status);
    if (messagePattern) assert.match(error.message, messagePattern);
    return true;
  });
}

test('validateRegistration normalises and rejects bad input', () => {
  const value = validateRegistration({
    displayName: '  Ayesha   Khan ',
    username: 'Ayesha Khan!',
    email: '  AYESHA@Example.COM ',
    password: 'Password123!',
    role: 'admin', // must be dropped, never honoured
  });
  assert.deepEqual(value, {
    displayName: 'Ayesha Khan',
    email: 'ayesha@example.com',
    username: 'ayesha-khan',
    password: 'Password123!',
  });
  assert.equal(
    validateRegistration({ displayName: 'Bo Li', email: 'bo.li@example.com', password: 'Password123!' }).username,
    'bo-li',
  );
  const base = { displayName: 'Valid Name', email: 'valid@example.com', password: 'Password123!' };
  assertHttpError(() => validateRegistration({ ...base, displayName: 'x' }), 400, /Display name/);
  assertHttpError(() => validateRegistration({ ...base, displayName: 'n'.repeat(49) }), 400, /48/);
  assertHttpError(() => validateRegistration({ ...base, displayName: 42 }), 400);
  assertHttpError(() => validateRegistration({ ...base, email: 'not-an-email' }), 400, /valid email/);
  assertHttpError(() => validateRegistration({ ...base, email: 'a@b' }), 400, /valid email/);
  assertHttpError(() => validateRegistration({ ...base, username: 'ab' }), 400, /Username/);
  assertHttpError(() => validateRegistration({ ...base, username: '!!!' }), 400, /Username/);
  assertHttpError(() => validateRegistration({ ...base, password: 'short' }), 400, /at least 8/);
  assertHttpError(() => validateRegistration({ ...base, password: 'p'.repeat(129) }), 400, /too long/);
  assertHttpError(() => validateRegistration({ ...base, password: 12345678 }), 400, /at least 8/);
  assertHttpError(() => validateRegistration({}), 400);
});

test('validateLogin requires a plausible email and a password', () => {
  assert.deepEqual(validateLogin({ email: ' A@B.co ', password: 'x' }), { email: 'a@b.co', password: 'x' });
  assertHttpError(() => validateLogin({ email: 'nope', password: 'x' }), 400, /valid email/);
  assertHttpError(() => validateLogin({ email: 'a@b.co', password: '' }), 400, /Password is required/);
  assertHttpError(() => validateLogin({ email: 'a@b.co' }), 400, /Password is required/);
});

test('validateProfile only allows displayName/bio and enforces limits', () => {
  assert.deepEqual(validateProfile({ displayName: ' New  Name ', bio: ' hi ', role: 'admin', email: 'x@y.z' }), {
    displayName: 'New Name',
    bio: 'hi',
  });
  assertHttpError(() => validateProfile({ role: 'admin' }), 400, /Nothing to update/);
  assertHttpError(() => validateProfile({}), 400, /Nothing to update/);
  assertHttpError(() => validateProfile({ bio: 'b'.repeat(241) }), 400, /240/);
  assertHttpError(() => validateProfile({ bio: 7 }), 400, /Bio must be text/);
  assertHttpError(() => validateProfile({ displayName: 'x' }), 400, /Display name/);
});

test('validateRoomInput covers create and partial update', () => {
  assert.deepEqual(validateRoomInput({ name: ' Design Critique ', topic: ' UI  reviews ' }), {
    name: 'Design Critique',
    topic: 'UI reviews',
    visibility: 'public',
  });
  assert.deepEqual(validateRoomInput({ visibility: 'private' }, { partial: true }), { visibility: 'private' });
  assertHttpError(() => validateRoomInput({ name: 'x' }), 400, /Room name/);
  assertHttpError(() => validateRoomInput({ name: '!!!' }), 400, /letters or numbers/);
  assertHttpError(() => validateRoomInput({ name: 'n'.repeat(65) }), 400, /64/);
  assertHttpError(() => validateRoomInput({ name: 'Ok Room', topic: 't'.repeat(181) }), 400, /180/);
  assertHttpError(() => validateRoomInput({ name: 'Ok Room', visibility: 'secret' }), 400, /public or private/);
  assertHttpError(() => validateRoomInput({}, { partial: true }), 400, /Nothing to update/);
});

test('validateMessageText trims, allows empty only with a file, caps length', () => {
  assert.equal(validateMessageText('  hello  '), 'hello');
  assert.equal(validateMessageText('', { allowEmpty: true }), '');
  assert.equal(validateMessageText(undefined, { allowEmpty: true }), '');
  assertHttpError(() => validateMessageText('   '), 400, /cannot be empty/);
  assertHttpError(() => validateMessageText(null), 400, /cannot be empty/);
  assertHttpError(() => validateMessageText('m'.repeat(4001)), 400, /4000/);
  assert.equal(validateMessageText('m'.repeat(4000)).length, 4000);
});

test('validateSearchQuery / display name / slugify', () => {
  assert.deepEqual(validateSearchQuery('  deploy  '), { ok: true, value: 'deploy' });
  assert.equal(validateSearchQuery(' x ').ok, false);
  assert.equal(validateSearchQuery('q'.repeat(121)).ok, false);
  assert.equal(validateSearchQuery(undefined).ok, false);
  assert.deepEqual(validateDisplayName('  Zain   Ul Abidin '), { ok: true, value: 'Zain Ul Abidin' });
  assert.equal(validateDisplayName('Z').ok, false);
  assert.equal(validateDisplayName(null).ok, false);
  assert.equal(slugify('Hello, World!'), 'hello-world');
  assert.equal(slugify('Café Über'), 'cafe-uber');
  assert.equal(slugify('---'), '');
});

test('role validators accept only the known roles', () => {
  for (const role of ['member', 'moderator', 'admin']) assert.equal(validateRole(role), role);
  for (const role of ['owner', 'superuser', '', null, undefined]) {
    assertHttpError(() => validateRole(role), 400, /member, moderator, or admin/);
  }
  for (const role of ['member', 'moderator', 'owner']) assert.equal(validateMemberRole(role), role);
  assertHttpError(() => validateMemberRole('admin'), 400, /member, moderator, or owner/);
});

test('validateFile enforces type/extension pairing, emptiness and the 2 MB cap', () => {
  const ok = validateFile({ originalname: 'notes.txt', mimetype: 'text/plain', size: 5, buffer: Buffer.from('hello') });
  assert.deepEqual(
    { filename: ok.filename, mime: ok.mime, size: ok.size },
    { filename: 'notes.txt', mime: 'text/plain', size: 5 },
  );
  assert.equal(validateFile(null), null);
  const traversal = validateFile({
    originalname: '../../etc/evil.txt',
    mimetype: 'text/plain',
    size: 1,
    buffer: Buffer.from('x'),
  });
  assert.ok(!traversal.filename.includes('/'), traversal.filename);
  assert.ok(!traversal.filename.includes('\\'), traversal.filename);
  assertHttpError(
    () => validateFile({ originalname: 'empty.txt', mimetype: 'text/plain', size: 0, buffer: Buffer.alloc(0) }),
    400,
    /empty/,
  );
  assertHttpError(
    () =>
      validateFile({
        originalname: 'big.txt',
        mimetype: 'text/plain',
        size: 2 * 1024 * 1024 + 1,
        buffer: Buffer.from('x'),
      }),
    413,
    /2 MB/,
  );
  assertHttpError(
    () =>
      validateFile({
        originalname: 'run.exe',
        mimetype: 'application/x-msdownload',
        size: 1,
        buffer: Buffer.from('x'),
      }),
    415,
    /Allowed files/,
  );
  assertHttpError(
    () => validateFile({ originalname: 'photo.txt', mimetype: 'image/png', size: 1, buffer: Buffer.from('x') }),
    415,
  );
  assertHttpError(
    () => validateFile({ originalname: 'photo.png', mimetype: 'text/plain', size: 1, buffer: Buffer.from('x') }),
    415,
  );
  assertHttpError(
    () => validateFile({ originalname: 'noextension', mimetype: 'text/plain', size: 1, buffer: Buffer.from('x') }),
    415,
  );
});

test('limit/page/cursor parsing clamps and rejects garbage cursors', () => {
  assert.equal(parseLimit('10', 30, 100), 10);
  assert.equal(parseLimit('999', 30, 100), 100);
  assert.equal(parseLimit('0', 30, 100), 1);
  assert.equal(parseLimit('-5', 30, 100), 1);
  assert.equal(parseLimit('junk', 30, 100), 30);
  assert.equal(parseLimit(undefined, 30, 100), 30);
  assert.equal(parseSearchLimit('999'), 50);
  assert.equal(parseSearchLimit('junk'), 20);
  assert.equal(parsePage('3'), 3);
  assert.equal(parsePage('0'), 1);
  assert.equal(parsePage('junk'), 1);
  const message = { createdAt: '2026-12-30T00:00:00.000Z', id: 'abc-123' };
  assert.deepEqual(decodeCursor(encodeCursor(message)), message);
  assert.equal(decodeCursor(''), null);
  assert.equal(decodeCursor(null), null);
  assertHttpError(() => decodeCursor('not-a-cursor!!!'), 400, /Invalid pagination cursor/);
  assertHttpError(() => decodeCursor(Buffer.from('nope|also-nope').toString('base64url')), 400, /cursor/);
});

test('repository filter matching and Mongo translation agree', () => {
  const doc = { id: 'm1', conversationId: 'general', authorId: 'u1', text: 'Price $5.00 (approx.)', deletedAt: null };
  assert.equal(matchesFilter(doc, { conversationId: 'general' }), true);
  assert.equal(matchesFilter(doc, { conversationId: 'dev-talk' }), false);
  assert.equal(matchesFilter(doc, { authorId: { $ne: 'u2' } }), true);
  assert.equal(matchesFilter(doc, { authorId: { $ne: 'u1' } }), false);
  assert.equal(matchesFilter(doc, { conversationId: { $in: ['a', 'general'] } }), true);
  assert.equal(matchesFilter(doc, { text: { $contains: '$5.00 (APPROX.)' } }), true);
  assert.equal(matchesFilter(doc, { $or: [{ text: { $contains: 'zzz' } }, { authorId: 'u1' }] }), true);
  assert.equal(matchesFilter(doc, { $and: [{ authorId: 'u1' }, { conversationId: 'nope' }] }), false);
  assert.equal(matchesFilter(doc, { deletedAt: null }), true);
  const mongo = toMongoFilter({ id: 'm1', text: { $contains: '$5.00 (approx.)' }, $or: [{ authorId: { $ne: 'u2' } }] });
  assert.equal(mongo._id, 'm1');
  assert.equal(mongo.id, undefined);
  assert.equal(mongo.text.$regex, '\\$5\\.00 \\(approx\\.\\)');
  assert.equal(mongo.text.$options, 'i');
  assert.deepEqual(mongo.$or, [{ authorId: { $ne: 'u2' } }]);
  const sorted = sortDocs(
    [
      { id: 'b', createdAt: '2026-01-02T00:00:00.000Z' },
      { id: 'a', createdAt: '2026-01-01T00:00:00.000Z' },
    ],
    { createdAt: -1 },
  );
  assert.deepEqual(
    sorted.map((d) => d.id),
    ['b', 'a'],
  );
});

async function makeService(options = {}) {
  const store = new MemoryStore();
  await store.init();
  const service = new ChatService(store, { jwtSecret: TEST_JWT_SECRET, storeMode: 'memory', ...options });
  await service.init();
  return { store, service };
}

test('ChatService requires a JWT secret and seeds the three public rooms', async () => {
  assert.throws(() => new ChatService(new MemoryStore(), {}), /JWT_SECRET is required/);
  const { service } = await makeService();
  const { user } = await service.register(userPayload());
  const { conversations } = await service.listConversations(user, { type: 'room' });
  assert.deepEqual(conversations.map((c) => c.id).sort(), ['announcements', 'dev-talk', 'general']);
  assert.ok(conversations.every((c) => c.joined && c.visibility === 'public'));
});

test('publicUser never leaks the password hash', async () => {
  const { service } = await makeService();
  const { user } = await service.register(userPayload());
  assert.ok(user.passwordHash.startsWith('$2'), 'stored record holds a bcrypt hash');
  const pub = publicUser(user, new Set([user.id]));
  assert.equal('passwordHash' in pub, false);
  assert.equal(pub.online, true);
  assert.equal(pub.role, 'member');
});

test('tokens verify only for the issuing secret and a live user', async () => {
  const { service } = await makeService();
  const { user, token } = await service.register(userPayload());
  assert.equal((await service.userFromToken(token)).id, user.id);
  assert.equal(await service.userFromToken(''), null);
  assert.equal(await service.userFromToken(null), null);
  assert.equal(await service.userFromToken(`${token}tampered`), null);
  const { service: other } = await makeService();
  assert.equal(await other.userFromToken(token), null, 'different store must not accept the token');
});

test('seeded demo accounts exist only when seeding is enabled', async () => {
  const { service: seeded } = await makeService({ seedDemoUsers: true });
  const { user: admin } = await seeded.login({ email: 'admin@nexora.demo', password: 'Admin123!' });
  assert.equal(admin.role, 'admin');
  const { user: moderator } = await seeded.login({ email: 'moderator@nexora.demo', password: 'Moderator123!' });
  assert.equal(moderator.role, 'moderator');
  const { service: unseeded } = await makeService({ seedDemoUsers: false });
  await assert.rejects(
    () => unseeded.login({ email: 'admin@nexora.demo', password: 'Admin123!' }),
    (error) => error.status === 401,
  );
});
