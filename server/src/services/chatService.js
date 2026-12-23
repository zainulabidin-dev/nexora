import { validateDisplayName, validateMessageInput, validateRoomInput } from '../utils/validation.js';

/** Business logic for rooms, messages and presence — transport-agnostic. */
export class ChatService {
  constructor(store) {
    this.store = store;
    this.presence = new Map(); // sessionId -> { name, roomId, joinedAt, lastSeenAt }
    this.typing = new Map(); // sessionId -> { name, roomId, expiresAt }
  }

  joinPresence(socketId, rawName) {
    const result = validateDisplayName(rawName);
    if (!result.ok) return result;
    const user = { socketId, name: result.value, roomId: null, joinedAt: new Date().toISOString() };
    this.presence.set(socketId, user);
    return { ok: true, value: user };
  }

  /**
   * REST polling heartbeat: registers/refreshes a browser session so
   * presence works without a persistent socket (serverless hosting).
   * Sessions that stop heartbeating expire from listPresence().
   */
  heartbeatPresence(sessionId, rawName, roomId = null) {
    if (typeof sessionId !== 'string' || !sessionId.trim()) {
      return { ok: false, error: 'A session id is required.' };
    }
    const result = validateDisplayName(rawName);
    if (!result.ok) return result;
    const existing = this.presence.get(sessionId);
    const user = {
      socketId: sessionId,
      name: result.value,
      roomId: roomId || null,
      joinedAt: existing?.joinedAt || new Date().toISOString(),
      lastSeenAt: Date.now(),
    };
    this.presence.set(sessionId, user);
    return { ok: true, value: user };
  }

  setTyping(sessionId, rawName, roomId, typing) {
    const result = validateDisplayName(rawName);
    if (!result.ok) return result;
    if (!roomId) return { ok: false, error: 'A room is required.' };
    if (typing) {
      this.typing.set(sessionId, { name: result.value, roomId, expiresAt: Date.now() + 4000 });
    } else {
      this.typing.delete(sessionId);
    }
    return { ok: true, value: { roomId, typing: this.listTyping(roomId) } };
  }

  listTyping(roomId) {
    const now = Date.now();
    const names = [];
    for (const [sessionId, entry] of this.typing) {
      if (entry.expiresAt <= now) this.typing.delete(sessionId);
      else if (entry.roomId === roomId) names.push(entry.name);
    }
    return names.sort((a, b) => a.localeCompare(b));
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
    const cutoff = Date.now() - 15000;
    for (const [sessionId, user] of this.presence) {
      if (user.lastSeenAt && user.lastSeenAt < cutoff) this.presence.delete(sessionId);
    }
    return [...this.presence.values()]
      .map(({ name, roomId, joinedAt }) => ({ name, roomId, joinedAt }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  presenceInRoom(roomId) {
    return this.listPresence().filter((user) => user.roomId === roomId);
  }

  async listRooms() {
    const rooms = await this.store.listRooms();
    return Promise.all(
      rooms.map(async (room) => ({
        ...room,
        onlineCount: this.presenceInRoom(room.id).length,
        messageCount: (await this.store.listMessages(room.id, 1000)).length,
      })),
    );
  }

  async createRoom(input, createdBy) {
    const result = validateRoomInput(input);
    if (!result.ok) return result;
    const room = await this.store.createRoom({ ...result.value, createdBy });
    return { ok: true, value: { ...room, onlineCount: 0, messageCount: 0 } };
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
