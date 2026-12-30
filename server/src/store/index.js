import { MemoryStore } from './memoryStore.js';
import { MongoStore } from './mongoStore.js';

/**
 * Repository factory. MongoDB is the persistent store. Memory mode is an
 * explicitly labelled demo/test fallback and resets on restart.
 */
export async function createStore({ mongoUri = '' } = {}) {
  if (mongoUri) {
    const store = new MongoStore(mongoUri);
    await store.init();
    return { store, mode: 'mongodb' };
  }
  const store = new MemoryStore();
  await store.init();
  return { store, mode: 'memory' };
}
