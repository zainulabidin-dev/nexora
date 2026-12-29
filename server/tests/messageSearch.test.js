import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { MemoryStore } from '../src/store/memoryStore.js';
import { ChatService } from '../src/services/chatService.js';
import { createApp } from '../src/app.js';
import { parseSearchLimit, validateSearchQuery } from '../src/utils/validation.js';

// Message search over the REST API (works for both polling and socket
// deployments, since search is a plain read endpoint).
let server;
let base;
let service;

before(async () => {
  const store = new MemoryStore();
  await store.init();
  service = new ChatService(store);
  await service.postMessage({ roomId: 'general', text: 'Deploy checklist is ready' }, 'Zain');
  await service.postMessage({ roomId: 'dev-talk', text: 'The deploy pipeline uses GitHub Actions' }, 'Ayesha');
  await service.postMessage({ roomId: 'general', text: 'Lunch at one?' }, 'Ayesha');
  await service.postMessage({ roomId: 'general', text: 'Price is $5.00 (approx.)' }, 'Zain');

  const app = createApp({
    chatService: service,
    storeMode: 'memory',
    clientOrigins: ['http://localhost:5173'],
    transport: 'polling',
  });
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

async function search(params) {
  const response = await fetch(`${base}/api/messages/search?${new URLSearchParams(params)}`);
  return { status: response.status, body: await response.json() };
}

test('search matches message text case-insensitively across rooms, newest first', async () => {
  const { status, body } = await search({ q: 'DEPLOY' });
  assert.equal(status, 200);
  assert.equal(body.count, 2);
  assert.deepEqual(body.results.map((m) => m.roomId), ['dev-talk', 'general']);
  assert.deepEqual(body.results.map((m) => m.roomName), ['Dev Talk', 'General']);
});

test('search also matches author names', async () => {
  const { body } = await search({ q: 'ayesha' });
  assert.equal(body.count, 2);
  assert.ok(body.results.every((m) => m.author === 'Ayesha'));
});

test('roomId scopes search to one room', async () => {
  const { body } = await search({ q: 'deploy', roomId: 'general' });
  assert.equal(body.count, 1);
  assert.equal(body.results[0].text, 'Deploy checklist is ready');
  assert.equal(body.roomId, 'general');
});

test('no matches returns an honest empty result, not an error', async () => {
  const { status, body } = await search({ q: 'nonexistent-topic' });
  assert.equal(status, 200);
  assert.equal(body.count, 0);
  assert.deepEqual(body.results, []);
});

test('regex-special characters are treated literally', async () => {
  const { body } = await search({ q: '$5.00 (approx.)' });
  assert.equal(body.count, 1);
  assert.equal(body.results[0].author, 'Zain');
});

test('short or missing query is a 400, unknown room is a 404', async () => {
  assert.equal((await search({ q: 'a' })).status, 400);
  assert.equal((await search({})).status, 400);
  assert.equal((await search({ q: 'deploy', roomId: 'nope' })).status, 404);
});

test('limit is honoured and clamped to 1-50', async () => {
  const limited = await search({ q: 'deploy', limit: '1' });
  assert.equal(limited.body.count, 1);
  assert.equal(limited.body.limit, 1);
  assert.equal(parseSearchLimit('999'), 50);
  assert.equal(parseSearchLimit('0'), 1);
  assert.equal(parseSearchLimit('junk'), 20);
  assert.equal(parseSearchLimit(undefined), 20);
});

test('validateSearchQuery trims and enforces minimum length', () => {
  assert.deepEqual(validateSearchQuery('  hello  '), { ok: true, value: 'hello' });
  assert.equal(validateSearchQuery(' x ').ok, false);
  assert.equal(validateSearchQuery(undefined).ok, false);
});

test('service search rejects unknown room without touching results', async () => {
  const result = await service.searchMessages('deploy', { roomId: 'missing' });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'Room not found.');
});
