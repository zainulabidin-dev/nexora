// API tests: DB-backed attachments — upload validation (type/size),
// download authorisation, byte-for-byte round trip, deleted-message rule.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { startTestServer } from './helpers/harness.js';

let server;
let alice;
let bob;
let carol;
let roomId;
let privateRoomId;

before(async () => {
  server = await startTestServer({ seedDemoUsers: true });
  alice = await server.newUser({ displayName: 'Alice Uploader' });
  bob = await server.newUser({ displayName: 'Bob Downloader' });
  carol = await server.newUser({ displayName: 'Carol Outsider' });
  roomId = (await alice.post('/api/rooms', { name: 'Files Room' })).body.conversation.id;
  await bob.post(`/api/rooms/${roomId}/join`, {});
  privateRoomId = (await alice.post('/api/rooms', { name: 'Files Vault', visibility: 'private' })).body.conversation.id;
});

after(() => server.close());

test('upload txt with a message, download returns identical bytes and headers', async () => {
  const data = Buffer.from('hello attachment\nsecond line\n', 'utf8');
  const sent = await alice.sendMessage(roomId, 'see attached', {
    name: 'notes.txt',
    type: 'text/plain',
    data,
  });
  assert.equal(sent.status, 201);
  const [attachment] = sent.body.message.attachments;
  assert.equal(attachment.filename, 'notes.txt');
  assert.equal(attachment.mime, 'text/plain');
  assert.equal(attachment.size, data.length);
  assert.equal(attachment.sha256, createHash('sha256').update(data).digest('hex'));

  const download = await bob.get(`/api/attachments/${attachment.id}/download`);
  assert.equal(download.status, 200);
  assert.deepEqual(download.buffer, data);
  assert.equal(download.headers.get('content-type'), 'text/plain');
  assert.equal(download.headers.get('x-content-type-options'), 'nosniff');
  assert.match(download.headers.get('content-disposition'), /attachment; filename\*=UTF-8''notes\.txt/);
  assert.equal(Number(download.headers.get('content-length')), data.length);
});

test('file-only message (no text) is allowed; binary types round-trip', async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const sent = await alice.sendMessage(roomId, '', { name: 'pixel.png', type: 'image/png', data: png });
  assert.equal(sent.status, 201);
  assert.equal(sent.body.message.text, '');
  const download = await alice.get(`/api/attachments/${sent.body.message.attachments[0].id}/download`);
  assert.deepEqual(download.buffer, png);
  assert.equal(download.headers.get('content-type'), 'image/png');
});

test('download authorisation: members only, anonymous and outsiders denied', async () => {
  const sent = await alice.sendMessage(privateRoomId, 'vault file', {
    name: 'secret.txt',
    type: 'text/plain',
    data: Buffer.from('top secret'),
  });
  const attachmentId = sent.body.message.attachments[0].id;
  assert.equal((await alice.get(`/api/attachments/${attachmentId}/download`)).status, 200);
  assert.equal((await bob.get(`/api/attachments/${attachmentId}/download`)).status, 403, 'not a vault member');
  assert.equal((await carol.get(`/api/attachments/${attachmentId}/download`)).status, 403);
  assert.equal((await server.client().get(`/api/attachments/${attachmentId}/download`)).status, 401);
  assert.equal((await alice.get('/api/attachments/no-such-attachment/download')).status, 404);

  // Even in a public room, download requires membership (join first).
  const publicSent = await alice.sendMessage(roomId, 'public file', {
    name: 'public.txt',
    type: 'text/plain',
    data: Buffer.from('public bytes'),
  });
  const publicId = publicSent.body.message.attachments[0].id;
  assert.equal((await carol.get(`/api/attachments/${publicId}/download`)).status, 403);
  await carol.post(`/api/rooms/${roomId}/join`, {});
  assert.equal((await carol.get(`/api/attachments/${publicId}/download`)).status, 200);
});

test('upload validation: disallowed type, mismatched type, empty, oversize', async () => {
  const exe = await alice.sendMessage(roomId, 'run this', {
    name: 'run.exe',
    type: 'application/x-msdownload',
    data: Buffer.from('MZ'),
  });
  assert.equal(exe.status, 415);
  assert.match(exe.body.error, /Allowed files/);

  const mismatched = await alice.sendMessage(roomId, 'sneaky', {
    name: 'photo.txt',
    type: 'image/png',
    data: Buffer.from('not a png'),
  });
  assert.equal(mismatched.status, 415);

  const empty = await alice.sendMessage(roomId, 'empty', {
    name: 'empty.txt',
    type: 'text/plain',
    data: Buffer.alloc(0),
  });
  assert.equal(empty.status, 400);
  assert.match(empty.body.error, /empty/);

  const oversize = await alice.sendMessage(roomId, 'too big', {
    name: 'big.txt',
    type: 'text/plain',
    data: Buffer.alloc(2 * 1024 * 1024 + 1, 'a'),
  });
  assert.equal(oversize.status, 413);
  assert.match(oversize.body.error, /2 MB/);

  // Exactly at the 2 MB cap is accepted.
  const atCap = await alice.sendMessage(roomId, 'at cap', {
    name: 'cap.txt',
    type: 'text/plain',
    data: Buffer.alloc(2 * 1024 * 1024, 'b'),
  });
  assert.equal(atCap.status, 201);
  assert.equal(atCap.body.message.attachments[0].size, 2 * 1024 * 1024);
});

test('non-member cannot upload into a room they have not joined', async () => {
  const outsider = await server.newUser({ displayName: 'Uma Unjoined' });
  const sent = await outsider.sendMessage(roomId, 'drive-by file', {
    name: 'x.txt',
    type: 'text/plain',
    data: Buffer.from('x'),
  });
  assert.equal(sent.status, 403);
});

test('filename traversal is neutralised in metadata and download header', async () => {
  const sent = await alice.sendMessage(roomId, 'traversal attempt', {
    name: '../../evil.txt',
    type: 'text/plain',
    data: Buffer.from('harmless'),
  });
  assert.equal(sent.status, 201);
  const [attachment] = sent.body.message.attachments;
  assert.ok(!attachment.filename.includes('/'), attachment.filename);
  const download = await alice.get(`/api/attachments/${attachment.id}/download`);
  assert.equal(download.status, 200);
  assert.ok(!download.headers.get('content-disposition').includes('../'));
});

test('deleted message attachment: 404 for members, admin can still fetch', async () => {
  const sent = await alice.sendMessage(roomId, 'delete me with file', {
    name: 'gone.txt',
    type: 'text/plain',
    data: Buffer.from('soon gone'),
  });
  const attachmentId = sent.body.message.attachments[0].id;
  await alice.delete(`/api/messages/${sent.body.message.id}`);
  assert.equal((await alice.get(`/api/attachments/${attachmentId}/download`)).status, 404);
  assert.equal((await bob.get(`/api/attachments/${attachmentId}/download`)).status, 404);
  const admin = server.client();
  await admin.login('admin@nexora.demo', 'Admin123!');
  // Admin is not a room member, so membership still gates the download;
  // joining first proves the deleted-message exception is admin-only.
  await admin.post(`/api/rooms/${roomId}/join`, {});
  const adminDownload = await admin.get(`/api/attachments/${attachmentId}/download`);
  assert.equal(adminDownload.status, 200);
  assert.equal(adminDownload.text, 'soon gone');
});
