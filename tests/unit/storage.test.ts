import {
  clearAll,
  listKeys,
  readJSON,
  removeKey,
  writeJSON,
  zustandStorage,
} from '@/lib/storage/storage';

describe('storage', () => {
  it('round-trips JSON values', () => {
    writeJSON('k', { a: 1, b: ['x'] });
    expect(readJSON('k')).toEqual({ a: 1, b: ['x'] });
  });

  it('returns null for missing keys', () => {
    expect(readJSON('missing')).toBeNull();
  });

  it('returns null (not a crash) for corrupt JSON', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    zustandStorage.setItem('bad', '{not json');
    expect(readJSON('bad')).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('removes single keys and clears everything', () => {
    writeJSON('a', 1);
    writeJSON('b', 2);
    removeKey('a');
    expect(listKeys()).toEqual(['b']);
    clearAll();
    expect(listKeys()).toEqual([]);
  });

  it('implements the zustand StateStorage contract', () => {
    expect(zustandStorage.getItem('x')).toBeNull();
    zustandStorage.setItem('x', 'value');
    expect(zustandStorage.getItem('x')).toBe('value');
    zustandStorage.removeItem('x');
    expect(zustandStorage.getItem('x')).toBeNull();
  });
});
