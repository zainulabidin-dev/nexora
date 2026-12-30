import { cloneDoc, matchesFilter, sortDocs } from '../repositories/filter.js';

const COLLECTIONS = ['users', 'conversations', 'memberships', 'messages', 'attachments'];

/**
 * In-memory repository with the same document primitives as MongoStore.
 * This is a clearly labelled demo/test store: data resets on restart.
 */
export class MemoryStore {
  constructor() {
    this.mode = 'memory';
    this.data = Object.fromEntries(COLLECTIONS.map((name) => [name, new Map()]));
  }

  async init() {
    return this;
  }

  async close() {}

  collection(name) {
    const collection = this.data[name];
    if (!collection) throw new Error(`Unknown collection: ${name}`);
    return collection;
  }

  async get(collection, id) {
    return cloneDoc(this.collection(collection).get(id) || null);
  }

  async findOne(collection, filter = {}) {
    return cloneDoc([...this.collection(collection).values()].find((doc) => matchesFilter(doc, filter)) || null);
  }

  async find(collection, { filter = {}, sort = {}, limit = 0, skip = 0 } = {}) {
    let docs = [...this.collection(collection).values()].filter((doc) => matchesFilter(doc, filter));
    docs = sortDocs(docs, sort);
    if (skip) docs = docs.slice(skip);
    if (limit) docs = docs.slice(0, limit);
    return docs.map(cloneDoc);
  }

  async count(collection, filter = {}) {
    return [...this.collection(collection).values()].filter((doc) => matchesFilter(doc, filter)).length;
  }

  async insert(collection, doc) {
    const map = this.collection(collection);
    if (map.has(doc.id)) {
      const error = new Error('Duplicate record.');
      error.code = 11000;
      throw error;
    }
    map.set(doc.id, cloneDoc(doc));
    return cloneDoc(doc);
  }

  async insertIfAbsent(collection, doc) {
    const existing = await this.get(collection, doc.id);
    if (existing) return existing;
    return this.insert(collection, doc);
  }

  async update(collection, id, patch) {
    const map = this.collection(collection);
    const existing = map.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id, updatedAt: patch.updatedAt || new Date().toISOString() };
    map.set(id, cloneDoc(updated));
    return cloneDoc(updated);
  }

  async remove(collection, id) {
    return this.collection(collection).delete(id);
  }
}
