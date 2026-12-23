import { validateDisplayName, validateMessageInput, validateRoomInput } from '../utils/validation.js';

/** Business logic for rooms, messages and presence — transport-agnostic. */
export class ChatService {
  constructor(store) {
    this.store = store;
    this.presence = new Map(); // socketId -> { name, roomId, joinedAt }
  }

  joinPresence(socketId, rawName) {
    const result = validateDisplayName(rawName);
    if (!result.ok) return result;
    const user = { socketId, name: result.value, roomId: null, joinedAt: new Date().toISOString() };
    this.presence.set(socketId, user);
    return { ok: true, value: user };
  }

  leavePresence(socketId) {
    const user = this.presence.get(socketId) || null;
    this.presence.delete(socketId);
    return user;
  }

  setUserRoom(socketId, roomId) {
    const user = this.presence.get(socketId);
    if (user) user.roomId = roomId;
    return user || null;
  }

  getUser(socketId) {
    return this.presence.get(socketId) || null;
  }

  listPresence() {
    return [...this.presence.values()]
      .map(({ name, roomId, joinedAt }) => ({ name, roomId, joinedAt }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  presenceInRoom(roomId) {
    return this.listPresence().filter((user) => user.roomId === roomId);
  }

  async listRooms() {
    const rooms = await this.store.listRooms();
    return rooms.map((room) => ({ ...room, onlineCount: this.presenceInRoom(room.id).length }));
  }

  async createRoom(input, createdBy) {
    const result = validateRoomInput(input);
    if (!result.ok) return result;
    const room = await this.store.createRoom({ ...result.value, createdBy });
    return { ok: true, value: { ...room, onlineCount: 0 } };
  }

  async getRoomHistory(roomId) {
    const room = await this.store.getRoom(roomId);
    if (!room) return { ok: false, error: 'Room not found.' };
    const messages = await this.store.listMessages(roomId);
    return { ok: true, value: { room, messages } };
  }

  async postMessage(input, author) {
    const result = validateMessageInput(input);
    if (!result.ok) return result;
    const room = await this.store.getRoom(result.value.roomId);
    if (!room) return { ok: false, error: 'Room not found.' };
    const message = await this.store.addMessage({ ...result.value, author });
    return { ok: true, value: message };
  }
}
