import mongoose from 'mongoose';
import { MODELS } from '../models/index.js';
import { toMongoFilter } from '../repositories/filter.js';

const DATE_FIELDS = new Set([
  'createdAt',
  'updatedAt',
  'lastSeenAt',
  'lastMessageAt',
  'deletedAt',
  'joinedAt',
  'lastReadAt',
  'editedAt',
]);

function toMongoDoc(doc) {
  const result = {};
  for (const [key, value] of Object.entries(doc)) {
    if (key === 'id') result._id = value;
    else if (DATE_FIELDS.has(key) && value) result[key] = new Date(value);
    else result[key] = value;
  }
  return result;
}

function fromMongoDoc(doc) {
  if (!doc) return null;
  const result = {};
  for (const [key, value] of Object.entries(doc)) {
    if (key === '_id') result.id = String(value);
    else if (value instanceof Date) result[key] = value.toISOString();
    else if (Buffer.isBuffer(value)) result[key] = Buffer.from(value);
    else if (value?.buffer && value?._bsontype === 'Binary') result[key] = Buffer.from(value.buffer);
    else result[key] = value;
  }
  return result;
}

/**
 * MongoDB repository. New collections are additive; legacy
 * nexorarooms/nexoramessages are imported idempotently and left untouched.
 */
export class MongoStore {
  constructor(uri) {
    this.mode = 'mongodb';
    this.uri = uri;
  }

  async init() {
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(this.uri, { serverSelectionTimeoutMS: 10000 });
    }
    await Promise.all(Object.values(MODELS).map((model) => model.init()));
    await this.importLegacy();
    return this;
  }

  async close() {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }

  model(collection) {
    const model = MODELS[collection];
    if (!model) throw new Error(`Unknown collection: ${collection}`);
    return model;
  }

  async importLegacy() {
    const db = mongoose.connection.db;
    if (!db) return;
    const collections = await db.listCollections().toArray();
    const names = new Set(collections.map((item) => item.name));

    if (names.has('nexorarooms')) {
      const rooms = await db.collection('nexorarooms').find({}).toArray();
      for (const room of rooms) {
        const id = String(room._id);
        await this.insertIfAbsent('conversations', {
          id,
          type: 'room',
          name: room.name || id,
          topic: room.topic || '',
          visibility: 'public',
          ownerId: null,
          createdByName: room.createdBy || 'NEXORA',
          participantIds: [],
          lastMessageAt: null,
          deletedAt: null,
          createdAt: room.createdAt ? new Date(room.createdAt).toISOString() : new Date().toISOString(),
          updatedAt: room.updatedAt ? new Date(room.updatedAt).toISOString() : new Date().toISOString(),
        });
      }
    }

    if (names.has('nexoramessages')) {
      const messages = await db.collection('nexoramessages').find({}).toArray();
      for (const message of messages) {
        const conversationId = String(message.roomId || '');
        if (!conversationId || !(await this.get('conversations', conversationId))) continue;
        const createdAt = message.createdAt ? new Date(message.createdAt).toISOString() : new Date().toISOString();
        await this.insertIfAbsent('messages', {
          id: `legacy-${String(message._id)}`,
          conversationId,
          authorId: null,
          authorName: message.author || 'Former member',
          text: message.text || '',
          attachmentIds: [],
          attachments: [],
          editedAt: null,
          deletedAt: null,
          deletedBy: null,
          createdAt,
          updatedAt: message.updatedAt ? new Date(message.updatedAt).toISOString() : createdAt,
        });
      }
    }
  }

  async get(collection, id) {
    const query = this.model(collection).findById(id).lean();
    if (collection === 'users') query.select('+passwordHash');
    if (collection === 'attachments') query.select('+data');
    return fromMongoDoc(await query);
  }

  async findOne(collection, filter = {}) {
    const query = this.model(collection).findOne(toMongoFilter(filter)).lean();
    if (collection === 'users') query.select('+passwordHash');
    if (collection === 'attachments') query.select('+data');
    return fromMongoDoc(await query);
  }

  async find(collection, { filter = {}, sort = {}, limit = 0, skip = 0 } = {}) {
    let query = this.model(collection).find(toMongoFilter(filter)).sort(sort).skip(skip).lean();
    if (collection === 'users') query = query.select('+passwordHash');
    if (collection === 'attachments') query = query.select('+data');
    if (limit) query = query.limit(limit);
    return (await query).map(fromMongoDoc);
  }

  async count(collection, filter = {}) {
    return this.model(collection).countDocuments(toMongoFilter(filter));
  }

  async insert(collection, doc) {
    const created = await this.model(collection).create(toMongoDoc(doc));
    return fromMongoDoc(created.toObject());
  }

  async insertIfAbsent(collection, doc) {
    const existing = await this.get(collection, doc.id);
    if (existing) return existing;
    try {
      return await this.insert(collection, doc);
    } catch (error) {
      if (error?.code === 11000) return this.get(collection, doc.id);
      throw error;
    }
  }

  async update(collection, id, patch) {
    const mongoPatch = toMongoDoc({ ...patch, updatedAt: patch.updatedAt || new Date().toISOString() });
    delete mongoPatch._id;
    const query = this.model(collection).findByIdAndUpdate(id, { $set: mongoPatch }, { new: true }).lean();
    if (collection === 'users') query.select('+passwordHash');
    if (collection === 'attachments') query.select('+data');
    return fromMongoDoc(await query);
  }

  async remove(collection, id) {
    const result = await this.model(collection).deleteOne({ _id: id });
    return result.deletedCount > 0;
  }
}
