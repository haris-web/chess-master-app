/** Minimal synchronous key-value backend (MMKV in the app, memory in tests). */
export interface KeyValueBackend {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  remove(key: string): void;
  getAllKeys(): string[];
  clearAll(): void;
}
