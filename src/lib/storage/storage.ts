import type { StateStorage } from 'zustand/middleware';

import { createMmkvBackend } from './mmkvStorage';
import type { KeyValueBackend } from './storageTypes';

/**
 * All persistence goes through this module so the backend can be swapped
 * (MMKV in the app, memory in tests — DECISIONS.md D-003).
 */
let backend: KeyValueBackend | null = null;

function getStorage(): KeyValueBackend {
  if (backend === null) backend = createMmkvBackend();
  return backend;
}

/** Test hook: use another backend (e.g. createMemoryBackend()). */
export function setStorageBackend(next: KeyValueBackend | null): void {
  backend = next;
}

export const StorageKeys = {
  settings: 'settings',
  stats: 'stats',
  currentGame: 'currentGame',
  gamesIndex: 'savedGames:index',
  gamePrefix: 'savedGames:',
  corruptPrefix: 'corrupt:',
  schema: 'schemaVersion',
  lan: 'lan',
  puzzles: 'puzzles',
} as const;

export function readRaw(key: string): string | null {
  return getStorage().getString(key) ?? null;
}

export function writeRaw(key: string, value: string): void {
  getStorage().set(key, value);
}

export function readJSON<T>(key: string): T | null {
  const raw = getStorage().getString(key);
  if (raw === undefined) return null;
  try {
    return JSON.parse(raw) as T;
  } catch (error) {
    console.warn(`[storage] Corrupt JSON at "${key}", ignoring it.`, error);
    return null;
  }
}

export function writeJSON(key: string, value: unknown): void {
  getStorage().set(key, JSON.stringify(value));
}

export function removeKey(key: string): void {
  getStorage().remove(key);
}

export function listKeys(): string[] {
  return getStorage().getAllKeys();
}

/** Removes every key. Used only by "Reset all application data". */
export function clearAll(): void {
  getStorage().clearAll();
}

/** Synchronous adapter for zustand's `persist` middleware. */
export const zustandStorage: StateStorage = {
  getItem: (name) => getStorage().getString(name) ?? null,
  setItem: (name, value) => getStorage().set(name, value),
  removeItem: (name) => {
    getStorage().remove(name);
  },
};
