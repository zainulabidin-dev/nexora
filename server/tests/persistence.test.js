// Persistence restart test against a real MongoDB.
//
// Starts a throwaway mongod (cached binary under ~/.cache/mongodb-binaries
// when present) with a persistent dbPath in a temp dir, runs the real
// server entry point (src/index.js) against it, creates a user pair, a
// room, a DM, messages, an attachment and unread state — then kills BOTH
// the server and mongod, restarts both on the same dbPath, and proves
// everything survived. Only temp dirs and a uniquely named test database
// are touched; no existing data is read or deleted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { accessSync, constants, existsSync, readdirSync } from 'node:fs';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { createServer as createNetServer } from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, waitFor } from './helpers/harness.js';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function findMongod() {
  const candidates = [];
  if (process.env.MONGOD_BIN) candidates.push(process.env.MONGOD_BIN);
  const cacheDir = path.join(homedir(), '.cache', 'mongodb-binaries');
  if (existsSync(cacheDir)) {
    for (const name of readdirSync(cacheDir).sort()) {
      if (name.startsWith('mongod-')) candidates.push(path.join(cacheDir, name));
    }
  }
  candidates.push('/usr/bin/mongod', '/usr/local/bin/mongod');
  for (const candidate of candidates) {
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // keep looking
    }
  }
  return null;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function spawnLogged(command, args, options = {}) {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
  child.captured = '';
  const capture = (chunk) => {
    child.captured = `${child.captured}${chunk}`.slice(-8000);
  };
  child.stdout.on('data', capture);
  child.stderr.on('data', capture);
  return child;
}

async function stopChild(child, label) {
  if (!child || child.exitCode !== null || child.signalCode) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGTERM');
  const graceful = await Promise.race([
    exited.then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), 15000)),
  ]);
  if (!graceful) {
    child.kill('SIGKILL');
    await exited;
    throw new Error(`${label} did not stop on SIGTERM; had to SIGKILL. Output:\n${child.captured}`);
  }
}

test(
  'user, room, DM, messages, attachment and unread survive server + MongoDB restart',
  { timeout: 240000 },
  async (t) => {
    const mongodBin = findMongod();
    if (!mongodBin) {
      t.skip('No mongod binary found (set MONGOD_BIN or populate ~/.cache/mongodb-binaries)');
      return;
    }

    // Not os.tmpdir(): on this machine /tmp is a 512 MB tmpfs and a
    // WiredTiger dbPath alone is ~300 MB, which ENOSPCs index builds.
    const tmpRoot = path.join(homedir(), '.cache', 'nexora-test-tmp');
    await mkdir(tmpRoot, { recursive: true });
    const workDir = await mkdtemp(path.join(tmpRoot, 'nexora-persistence-'));
    const dbPath = path.join(workDir, 'db');
    await mkdir(dbPath, { recursive: true });
    const mongoPort = await freePort();
    const serverPort = await freePort();
    const base = `http://127.0.0.1:${serverPort}`;
    const dbName = `nexora_test_${Date.now().toString(36)}`;
    const mongoUri = `mongodb://127.0.0.1:${mongoPort}/${dbName}`;

    let mongod = null;
    let appServer = null;

    async function startMongo() {
      mongod = spawnLogged(mongodBin, [
        '--dbpath',
        dbPath,
        '--bind_ip',
        '127.0.0.1',
        '--port',
        String(mongoPort),
        '--quiet',
      ]);
      await waitFor(
        async () => {
          if (mongod.exitCode !== null) throw new Error(`mongod exited early:\n${mongod.captured}`);
          return mongod.captured.includes('Waiting for connections') || undefined;
        },
        { timeoutMs: 60000, intervalMs: 200, label: 'mongod to accept connections' },
      );
    }

    async function startApp() {
      appServer = spawnLogged(process.execPath, ['src/index.js'], {
        cwd: serverDir,
        env: {
          ...process.env,
          PORT: String(serverPort),
          MONGODB_URI: mongoUri,
          JWT_SECRET: 'nexora-persistence-test-secret',
          CLIENT_ORIGIN: base,
          COOKIE_SECURE: 'false',
          SEED_DEMO_USERS: 'false',
          ADMIN_EMAIL: '',
        },
      });
      await waitFor(
        async () => {
          if (appServer.exitCode !== null) throw new Error(`server exited early:\n${appServer.captured}`);
          try {
            const response = await fetch(`${base}/api/health`);
            if (!response.ok) return undefined;
            const body = await response.json();
            return body.store === 'mongodb' ? body : undefined;
          } catch {
            return undefined;
          }
        },
        { timeoutMs: 60000, intervalMs: 250, label: 'app server health (mongodb)' },
      );
    }

    try {
      await startMongo();
      await startApp();

      const health = await (await fetch(`${base}/api/health`)).json();
      assert.equal(health.persistence, 'mongodb');
      assert.equal(health.demo, false);

      const alice = new Client(base);
      await alice.register({ displayName: 'Persist Alice' });
      const bob = new Client(base);
      await bob.register({ displayName: 'Persist Bob' });

      // All three seed rooms exist in MongoDB mode and new rooms can be
      // created (regression: participantKey:null once collided with the
      // unique index, leaving one seed room and 409 on create).
      assert.ok(health.counts.conversations >= 3, `expected 3 seed rooms, got ${health.counts.conversations}`);
      const created = await alice.post('/api/rooms', { name: 'Persistence Room', topic: 'survives restart' });
      assert.equal(created.status, 201, created.text);
      const room = created.body.conversation;
      assert.equal((await bob.post(`/api/rooms/${room.id}/join`, {})).status, 200);

      const attachmentBytes = Buffer.from('attachment bytes that must survive restart\n', 'utf8');
      const withFile = await alice.sendMessage(room.id, 'restart-proof-token with file', {
        name: 'survivor.txt',
        type: 'text/plain',
        data: attachmentBytes,
      });
      assert.equal(withFile.status, 201);
      const attachmentId = withFile.body.message.attachments[0].id;
      await alice.sendMessage(room.id, 'second restart-proof message');

      const dm = (await bob.post('/api/dms', { userId: alice.user.id })).body.conversation;
      await bob.sendMessage(dm.id, 'dm restart-proof hello');

      // Unread state before shutdown: Bob has 2 room messages, Alice 1 DM.
      const bobBefore = await bob.get('/api/conversations?limit=100');
      assert.equal(bobBefore.body.conversations.find((c) => c.id === room.id).unreadCount, 2);
      const aliceBefore = await alice.get('/api/conversations?limit=100');
      assert.equal(aliceBefore.body.conversations.find((c) => c.id === dm.id).unreadCount, 1);

      const alicePayload = alice.payload;
      const bobPayload = bob.payload;
      const aliceId = alice.user.id;
      const bobId = bob.user.id;

      // Full stop: app server first, then MongoDB (clean SIGTERM shutdown).
      await stopChild(appServer, 'app server');
      appServer = null;
      await stopChild(mongod, 'mongod');
      mongod = null;

      // Restart both on the same dbPath / database.
      await startMongo();
      await startApp();

      const alice2 = new Client(base);
      const loginA = await alice2.login(alicePayload.email, alicePayload.password);
      assert.equal(loginA.status, 200, 'Alice can still log in after restart');
      assert.equal(loginA.body.user.id, aliceId);
      const bob2 = new Client(base);
      const loginB = await bob2.login(bobPayload.email, bobPayload.password);
      assert.equal(loginB.status, 200, 'Bob can still log in after restart');
      assert.equal(loginB.body.user.id, bobId);

      // Room + DM + unread counts survived.
      const bobAfter = await bob2.get('/api/conversations?limit=100');
      const roomAfter = bobAfter.body.conversations.find((c) => c.id === room.id);
      assert.ok(roomAfter, 'room still listed for Bob');
      assert.equal(roomAfter.name, 'Persistence Room');
      assert.equal(roomAfter.unreadCount, 2, 'Bob room unread survived restart');
      const aliceAfter = await alice2.get('/api/conversations?limit=100');
      const dmAfter = aliceAfter.body.conversations.find((c) => c.id === dm.id);
      assert.ok(dmAfter, 'DM still listed for Alice');
      assert.equal(dmAfter.unreadCount, 1, 'Alice DM unread survived restart');

      // Messages + attachment metadata and bytes survived.
      const history = await bob2.get(`/api/conversations/${room.id}/messages`);
      const texts = history.body.messages.map((m) => m.text);
      assert.ok(texts.includes('restart-proof-token with file'));
      assert.ok(texts.includes('second restart-proof message'));
      const fileMessage = history.body.messages.find((m) => m.attachments.length);
      assert.equal(fileMessage.attachments[0].id, attachmentId);
      const download = await bob2.get(`/api/attachments/${attachmentId}/download`);
      assert.equal(download.status, 200);
      assert.deepEqual(download.buffer, attachmentBytes);

      const dmHistory = await alice2.get(`/api/conversations/${dm.id}/messages`);
      assert.ok(dmHistory.body.messages.some((m) => m.text === 'dm restart-proof hello'));

      // Search and mark-read still work on the restarted data.
      const found = await bob2.get('/api/messages/search?q=restart-proof-token');
      assert.equal(found.body.count, 1);
      await bob2.post(`/api/conversations/${room.id}/read`, {});
      const bobFinal = await bob2.get('/api/conversations?limit=100');
      assert.equal(bobFinal.body.conversations.find((c) => c.id === room.id).unreadCount, 0);

      // Wrong password is still rejected against the persisted hash.
      const intruder = new Client(base);
      assert.equal((await intruder.login(alicePayload.email, 'WrongPassword1!')).status, 401);
    } finally {
      await stopChild(appServer, 'app server').catch(() => {});
      await stopChild(mongod, 'mongod').catch(() => {});
      await rm(workDir, { recursive: true, force: true });
    }
  },
);
