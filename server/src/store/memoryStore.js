import { randomUUID } from 'node:crypto';
import { slugify } from '../utils/validation.js';

const SEED_ROOMS = [
  { id: 'general', name: 'General', topic: 'Everyday conversation for everyone.' },
  { id: 'announcements', name: 'Announcements', topic: 'Product updates and important notices.' },
  { id: 'dev-talk', name: 'Dev Talk', topic: 'Code, architecture and shipping ideas.' },
];

/**
 * In-memory repository. Implements the same interface as the MongoDB
 * repository so the app runs demo-ready with zero database setup.
 * Data resets when the server restarts.
 */
export class MemoryStore {
  constructor() {
    this.rooms = new Map();
    this.messages = new Map();
    for (const room of SEED_ROOMS) {
      this.rooms.set(room.id, { ...room, createdBy: 'NEXORA', createdAt: new Date().toISOString() });
      this.messages.set(room.id, []);
    }
  }

  async init() {
    return this;
  }

  async listRooms() {
    return [...this.rooms.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  async getRoom(roomId) {
    return this.rooms.get(roomId) || null;
  }

  async createRoom({ name, topic, createdBy }) {
    let id = slugify(name);
    if (this.rooms.has(id)) id = `${id}-${randomUUID().slice(0, 6)}`;
    const room = { id, name, topic: topic || '', createdBy, createdAt: new Date().toISOString() };
    this.rooms.set(id, room);
    this.messages.set(id, []);
    return room;
  }

  async listMessages(roomId, limit = 100) {
    const list = this.messages.get(roomId) || [];
    return list.slice(-limit);
  }

  async addMessage({ roomId, author, text }) {
    const message = {
      id: randomUUID(),
      roomId,
      author,
      text,
      createdAt: new Date().toISOString(),
    };
    if (!this.messages.has(roomId)) this.messages.set(roomId, []);
    this.messages.get(roomId).push(message);
    return message;
  }
}
