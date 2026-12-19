import type { KeyValueBackend } from './storageTypes';

/** In-memory storage for tests. */
export function createMemoryBackend(initial: Record<string, string> = {}): KeyValueBackend {
  const map = new Map(Object.entries(initial));
  return {
    getString: (key) => map.get(key),
    set: (key, value) => {
      map.set(key, value);
    },
    remove: (key) => {
      map.delete(key);
    },
    getAllKeys: () => [...map.keys()],
    clearAll: () => map.clear(),
  };
}
