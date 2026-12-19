import { createMMKV, type MMKV } from 'react-native-mmkv';

import type { KeyValueBackend } from './storageTypes';

/** MMKV-backed storage (react-native-mmkv v4, New Architecture). */
export function createMmkvBackend(id = 'chess-master'): KeyValueBackend {
  let mmkv: MMKV | null = null;
  const get = () => (mmkv ??= createMMKV({ id }));
  return {
    getString: (key) => get().getString(key),
    set: (key, value) => get().set(key, value),
    remove: (key) => {
      get().remove(key);
    },
    getAllKeys: () => get().getAllKeys(),
    clearAll: () => get().clearAll(),
  };
}
