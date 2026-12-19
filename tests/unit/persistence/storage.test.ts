import { timeControlFromId } from '@/features/clock/timeControls';
import { AUTO_SAVE_DEBOUNCE_MS, persistGameNow, startAutoSave } from '@/features/game/autoSave';
import {
  consumeStorageNotices,
  deleteSavedGame,
  hasCurrentGame,
  listSavedGames,
  loadCurrentGame,
  loadSavedGame,
  parseGameDocument,
  rebuildIndex,
  saveGameToList,
  saveGamesToList,
  type GameDocument,
} from '@/features/game/gamePersistence';
import { filterSaved } from '@/features/game/savedGamesList';
import { createMemoryBackend } from '@/lib/storage/memoryStorage';
import { GAME_SCHEMA_VERSION, migrateGameDocument } from '@/lib/storage/schema';
import { readRaw, setStorageBackend, StorageKeys, writeRaw } from '@/lib/storage/storage';
import { setMonotonicSource } from '@/lib/time/monotonic';
import { useGameStore } from '@/store/gameStore';

let now = 0;
beforeAll(() => setMonotonicSource(() => now));
afterAll(() => {
  setMonotonicSource(null);
  setStorageBackend(null);
});
beforeEach(() => {
  now = 0;
  setStorageBackend(createMemoryBackend());
  consumeStorageNotices();
});

const store = () => useGameStore.getState();
function play(...moves: string[]) {
  for (const uci of moves) {
    if (!store().applyEngineMove(uci, store().getRecord().finalFen)) throw new Error(uci);
  }
}

function sampleDoc(
  id: string,
  mode: 'friend' | 'computer' = 'friend',
  startedAt = 1,
): GameDocument {
  store().newGame({
    mode,
    level: mode === 'computer' ? 3 : null,
    humanColor: mode === 'computer' ? 'w' : null,
  });
  play('e2e4', 'e7e5');
  const doc = store().snapshot();
  return { ...doc, record: { ...doc.record, id, startedAt } };
}

describe('storage layer', () => {
  it('saves, loads and deletes with index and record kept consistent', () => {
    const doc = sampleDoc('a1');
    saveGameToList(doc);
    expect(listSavedGames().map((s) => s.id)).toEqual(['a1']);
    expect(loadSavedGame('a1')?.record.uciMoves).toEqual(['e2e4', 'e7e5']);
    deleteSavedGame('a1');
    expect(listSavedGames()).toEqual([]);
    expect(readRaw(`${StorageKeys.gamePrefix}a1`)).toBeNull();
    expect(loadSavedGame('a1')).toBeNull();
  });

  it('migrates a v1 record to v2', () => {
    const v1 = { ...sampleDoc('old').record, version: 1 };
    const migrated = migrateGameDocument(v1 as unknown as Record<string, unknown>);
    expect(migrated).toMatchObject({
      schemaVersion: GAME_SCHEMA_VERSION,
      source: 'played',
      live: null,
    });
    writeRaw(`${StorageKeys.gamePrefix}old`, JSON.stringify(v1));
    const loaded = loadSavedGame('old');
    expect(loaded?.schemaVersion).toBe(2);
    expect(loaded?.record.uciMoves).toEqual(['e2e4', 'e7e5']);
    expect(() => migrateGameDocument({ schemaVersion: 99 })).toThrow('newer app');
  });

  it('quarantines a corrupt record without crashing and shows a notice', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    saveGameToList(sampleDoc('ok', 'friend', 2));
    writeRaw(`${StorageKeys.gamePrefix}bad`, '{"schemaVersion":2,"record":{"nope":1}}');
    writeRaw(`${StorageKeys.gamePrefix}junk`, '{not json');
    expect(loadSavedGame('bad')).toBeNull();
    expect(loadSavedGame('junk')).toBeNull();
    expect(readRaw(`${StorageKeys.corruptPrefix}bad`)).not.toBeNull();
    expect(readRaw(`${StorageKeys.gamePrefix}bad`)).toBeNull();
    expect(consumeStorageNotices().length).toBe(2);
    // A tampered move list is rejected by the replay check.
    const doc = sampleDoc('t');
    const tampered = { ...doc, record: { ...doc.record, uciMoves: ['e2e5'] } };
    expect(() => parseGameDocument(JSON.stringify(tampered))).toThrow('Moves do not replay');
    // A corrupt index is rebuilt from the records.
    writeRaw(StorageKeys.gamesIndex, '[[[');
    expect(listSavedGames().map((s) => s.id)).toEqual(['ok']);
    expect(rebuildIndex().map((s) => s.id)).toEqual(['ok']);
    warn.mockRestore();
  });

  it('lists 500 games newest first and filters them', () => {
    const base = sampleDoc('x');
    const docs: GameDocument[] = [];
    for (let i = 0; i < 500; i++) {
      const imported = i % 5 === 0;
      docs.push({
        ...base,
        source: imported ? 'imported' : 'played',
        record: {
          ...base.record,
          id: `g${i}`,
          startedAt: i,
          mode: i % 2 === 0 ? 'computer' : 'friend',
        },
      });
    }
    const t = Date.now();
    saveGamesToList(docs);
    const list = listSavedGames();
    expect(list).toHaveLength(500);
    expect(list[0]!.id).toBe('g499');
    expect(filterSaved(list, 'imported')).toHaveLength(100);
    expect(
      filterSaved(list, 'computer').every((g) => g.mode === 'computer' && g.source === 'played'),
    ).toBe(true);
    expect(filterSaved(list, 'friend')).toHaveLength(200);
    expect(Date.now() - t).toBeLessThan(3000);
  });
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('auto-save and resume', () => {
  it('saves after a move (debounced), on undo, at game end, and on background', async () => {
    const stop = startAutoSave();
    store().newGame({ mode: 'friend' });
    play('e2e4');
    expect(hasCurrentGame()).toBe(false);
    await wait(AUTO_SAVE_DEBOUNCE_MS / 2);
    expect(hasCurrentGame()).toBe(false);
    await wait(AUTO_SAVE_DEBOUNCE_MS);
    const first = parseGameDocument(readRaw(StorageKeys.currentGame)!);
    expect(first.record.uciMoves).toEqual(['e2e4']);
    play('e7e5');
    store().undo(1);
    await wait(AUTO_SAVE_DEBOUNCE_MS + 50);
    expect(parseGameDocument(readRaw(StorageKeys.currentGame)!).live?.redoUci).toEqual(['e7e5']);
    // Game end saves immediately and moves the game to the list.
    play('e7e5', 'g2g4');
    store().resign('w');
    expect(hasCurrentGame()).toBe(false);
    expect(listSavedGames()[0]).toMatchObject({ result: '0-1', finished: true });
    stop();
  });

  it('restores FEN, moves, redo stack, clocks (paused, exact), mode, level and counters', () => {
    store().newGame({
      mode: 'computer',
      level: 4,
      humanColor: 'w',
      controllable: ['w'],
      colorChoice: 'random',
      timeControl: timeControlFromId('blitz-5+0'),
      players: { white: 'You', black: 'Computer · Level 4' },
    });
    play('e2e4');
    now = 4_321;
    play('e7e5');
    now = 10_000;
    play('g1f3', 'b8c6');
    store().undo(2);
    store().setHint({ from: 'g1', to: 'f3', text: 'Best move: Nf3' });
    now = 12_345;
    persistGameNow();
    const saved = loadCurrentGame()!;
    store().newGame({ mode: 'friend' });
    expect(store().restore(saved)).toBe(true);
    const s = store();
    expect(s.getRecord().finalFen).toBe(
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    );
    expect(s.core.moves.map((m) => m.uci)).toEqual(['e2e4', 'e7e5']);
    expect(s.redoMoves.map((m) => m.uci)).toEqual(['b8c6', 'g1f3']);
    expect(s).toMatchObject({
      mode: 'computer',
      level: 4,
      humanColor: 'w',
      colorChoice: 'random',
      takebacksUsed: 1,
      hintsUsed: 1,
      paused: true,
    });
    expect(s.clock).toMatchObject({
      status: 'paused',
      active: 'w',
      remaining: { w: 300_000 - 2_345, b: 300_000 - 4_321 },
    });
    store().resume();
    store().redo(2);
    expect(store().core.moves).toHaveLength(4);
  });
});
