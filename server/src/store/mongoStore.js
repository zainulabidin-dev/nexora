import mongoose from 'mongoose';
import { slugify } from '../utils/validation.js';

const roomSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    topic: { type: String, default: '' },
    createdBy: { type: String, default: '' },
  },
  { timestamps: true },
);

const messageSchema = new mongoose.Schema(
  {
    roomId: { type: String, required: true, index: true },
    author: { type: String, required: true },
    text: { type: String, required: true },
  },
  { timestamps: true },
);

const Room = mongoose.models.NexoraRoom || mongoose.model('NexoraRoom', roomSchema);
const Message = mongoose.models.NexoraMessage || mongoose.model('NexoraMessage', messageSchema);

const SEED_ROOMS = [
  { _id: 'general', name: 'General', topic: 'Everyday conversation for everyone.', createdBy: 'NEXORA' },
  { _id: 'announcements', name: 'Announcements', topic: 'Product updates and important notices.', createdBy: 'NEXORA' },
  { _id: 'dev-talk', name: 'Dev Talk', topic: 'Code, architecture and shipping ideas.', createdBy: 'NEXORA' },
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toRoom(doc) {
  return {
    id: doc._id,
    name: doc.name,
    topic: doc.topic || '',
    createdBy: doc.createdBy || '',
    createdAt: doc.createdAt?.toISOString?.() || new Date().toISOString(),
  };
}

function toMessage(doc) {
  return {
    id: String(doc._id),
    roomId: doc.roomId,
    author: doc.author,
    text: doc.text,
    createdAt: doc.createdAt?.toISOString?.() || new Date().toISOString(),
  };
}

/** MongoDB repository — same interface as MemoryStore. */
export class MongoStore {
  constructor(uri) {
    this.uri = uri;
  }

  async init() {
    await mongoose.connect(this.uri);
    for (const room of SEED_ROOMS) {
      await Room.updateOne({ _id: room._id }, { $setOnInsert: room }, { upsert: true });
    }
    return this;
  }

  async listRooms() {
    const rooms = await Room.find().sort({ name: 1 }).lean();
    return rooms.map(toRoom);
  }

  async getRoom(roomId) {
    const room = await Room.findById(roomId).lean();
    return room ? toRoom(room) : null;
  }

  async createRoom({ name, topic, createdBy }) {
    let id = slugify(name);
    if (await Room.exists({ _id: id })) id = `${id}-${Date.now().toString(36)}`;
    const room = await Room.create({ _id: id, name, topic: topic || '', createdBy });
    return toRoom(room.toObject());
  }

  async listMessages(roomId, limit = 100) {
    const messages = await Message.find({ roomId }).sort({ createdAt: -1 }).limit(limit).lean();
    return messages.reverse().map(toMessage);
  }

  /** Case-insensitive substring search over message text and author. Newest first. */
  async searchMessages(query, { roomId = null, limit = 20 } = {}) {
    const pattern = new RegExp(escapeRegExp(query), 'i');
    const filter = { $or: [{ text: pattern }, { author: pattern }] };
    if (roomId) filter.roomId = roomId;
    const messages = await Message.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
    return messages.map(toMessage);
  }

  async addMessage({ roomId, author, text }) {
    const message = await Message.create({ roomId, author, text });
    return toMessage(message.toObject());
  }
}
