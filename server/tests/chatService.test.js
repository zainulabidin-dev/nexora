import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from '../src/store/memoryStore.js';
import { ChatService } from '../src/services/chatService.js';
import { slugify, validateDisplayName, validateMessageInput, validateRoomInput } from '../src/utils/validation.js';

async function makeService() {
  const store = new MemoryStore();
  await store.init();
  return new ChatService(store);
}

test('seed rooms exist and are listed with online counts', async () => {
  const service = await makeService();
  const rooms = await service.listRooms();
  assert.deepEqual(rooms.map((r) => r.id).sort(), ['announcements', 'dev-talk', 'general']);
  assert.ok(rooms.every((r) => r.onlineCount === 0));
});

test('display name validation trims and rejects short names', () => {
  assert.equal(validateDisplayName('  Zain   Ul Abidin ').value, 'Zain Ul Abidin');
  assert.equal(validateDisplayName('Z').ok, false);
  assert.equal(validateDisplayName('').ok, false);
  assert.equal(validateDisplayName(null).ok, false);
});

test('presence join, room assignment and leave', async () => {
  const service = await makeService();
  const joined = service.joinPresence('s1', 'Zain');
  assert.equal(joined.ok, true);
  service.setUserRoom('s1', 'general');
  assert.equal(service.presenceInRoom('general').length, 1);
  assert.equal(service.listPresence()[0].name, 'Zain');
  service.leavePresence('s1');
  assert.equal(service.listPresence().length, 0);
});

test('create room slugifies name and de-duplicates ids', async () => {
  const service = await makeService();
  const first = await service.createRoom({ name: 'Design Critique!', topic: 'UI reviews' }, 'Zain');
  assert.equal(first.ok, true);
  assert.equal(first.value.id, 'design-critique');
  const second = await service.createRoom({ name: 'Design Critique!' }, 'Zain');
  assert.notEqual(second.value.id, 'design-critique');
  assert.equal(validateRoomInput({ name: 'x' }).ok, false);
  assert.equal(slugify('Hello, World'), 'hello-world');
});

test('post message stores history in order with timestamps', async () => {
  const service = await makeService();
  const one = await service.postMessage({ roomId: 'general', text: 'Hello NEXORA' }, 'Zain');
  const two = await service.postMessage({ roomId: 'general', text: 'Second message' }, 'Ayesha');
  assert.equal(one.ok, true);
  assert.ok(one.value.createdAt);
  const history = await service.getRoomHistory('general');
  assert.deepEqual(history.value.messages.map((m) => m.text), ['Hello NEXORA', 'Second message']);
  assert.equal(two.value.author, 'Ayesha');
});

test('message validation rejects empty text and unknown rooms', async () => {
  const service = await makeService();
  assert.equal(validateMessageInput({ roomId: 'general', text: '   ' }).ok, false);
  assert.equal((await service.postMessage({ roomId: 'nope', text: 'hi' }, 'Zain')).ok, false);
  assert.equal((await service.getRoomHistory('nope')).ok, false);
});
