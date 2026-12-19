import { act } from '@testing-library/react-native';

import { timeControlFromId } from '@/features/clock/timeControls';
import { shouldAcceptDraw, nonPawnMaterial } from '@/features/game/drawPolicy';
import { gameEvents, type GameEvent } from '@/features/game/gameEvents';
import {
  canOfferDraw,
  redoPlies,
  undoPlies,
  type ControlState,
} from '@/features/game/gameControls';
import { START_FEN } from '@/lib/chess/types';
import { setMonotonicSource } from '@/lib/time/monotonic';
import { useGameStore } from '@/store/gameStore';

let now = 0;
beforeAll(() => setMonotonicSource(() => now));
afterAll(() => setMonotonicSource(null));
beforeEach(() => {
  now = 0;
});

const store = () => useGameStore.getState();

function play(...moves: string[]) {
  for (const uci of moves) {
    const ok = store().applyEngineMove(uci, store().getRecord().finalFen);
    if (!ok) throw new Error(`illegal ${uci}`);
  }
}

function control(over: Partial<ControlState> = {}): ControlState {
  const s = store();
  return {
    mode: s.mode,
    core: s.core,
    status: s.status,
    humanColor: s.humanColor,
    engineThinking: false,
    redoMoves: s.redoMoves,
    ...over,
  };
}

describe('undo / redo vs Friend with clocks', () => {
  it('undoes one ply at a time, restores clocks exactly and redoes', () => {
    act(() => store().newGame({ mode: 'friend', timeControl: timeControlFromId('blitz-3+2') }));
    now = 1_000;
    play('e2e4'); // starts Black's clock
    now = 6_000;
    play('e7e5'); // Black used 5 s → 177 s
    now = 9_000;
    play('g1f3'); // White used 3 s → 179 s
    expect(store().clock!.remaining).toEqual({ w: 179_000, b: 177_000 });
    expect(undoPlies(control())).toBe(1);
    now = 20_000;
    act(() => {
      store().undo(1);
    });
    expect(store().core.moves).toHaveLength(2);
    expect(store().clock).toMatchObject({
      remaining: { w: 180_000, b: 177_000 },
      active: 'w',
      status: 'running',
      turnStartedAt: 20_000,
    });
    expect(store().takebacksUsed).toBe(1);
    expect(redoPlies(control())).toBe(1);
    act(() => {
      store().redo(1);
    });
    expect(store().core.moves.map((m) => m.uci)).toEqual(['e2e4', 'e7e5', 'g1f3']);
    expect(store().clock!.remaining).toEqual({ w: 179_000, b: 177_000 });
  });

  it('a new move clears the redo stack', () => {
    act(() => store().newGame({ mode: 'friend' }));
    play('e2e4', 'e7e5');
    act(() => {
      store().undo(1);
    });
    expect(store().redoMoves).toHaveLength(1);
    play('c7c5');
    expect(store().redoMoves).toHaveLength(0);
  });

  it('undo after checkmate reopens the game; not after resignation, timeout or agreement', () => {
    act(() => store().newGame({ mode: 'friend' }));
    play('f2f3', 'e7e5', 'g2g4', 'd8h4');
    expect(store().status.status).toBe('checkmate');
    expect(store().record).not.toBeNull();
    act(() => {
      store().undo(1);
    });
    expect(store().status.isOver).toBe(false);
    expect(store().record).toBeNull();

    act(() => store().newGame({ mode: 'friend' }));
    play('e2e4');
    act(() => {
      store().resign('b');
    });
    expect(store().status.reason).toBe('White wins by resignation');
    expect(undoPlies(control())).toBe(0);
    expect(store().undo(1)).toBe(false);

    act(() => store().newGame({ mode: 'friend' }));
    play('e2e4');
    act(() => {
      store().offerDraw('b');
      store().acceptDraw();
    });
    expect(store().status).toMatchObject({ status: 'draw_agreed', result: '1/2-1/2' });
    expect(store().undo(1)).toBe(false);
  });

  it('ends on time with a loss, or a draw against insufficient material', () => {
    act(() => store().newGame({ mode: 'friend', timeControl: timeControlFromId('bullet-1+0') }));
    play('e2e4');
    now = 60_000;
    act(() => {
      store().checkTime();
    });
    expect(store().status).toMatchObject({ status: 'timeout', result: '1-0' });
    expect(store().status.reason).toBe('White wins on time');
    expect(store().undo(1)).toBe(false);

    act(() =>
      store().newGame({
        mode: 'friend',
        timeControl: timeControlFromId('bullet-1+0'),
        initialFen: '4k3/8/8/8/8/8/4P3/4K1N1 w - - 0 1',
      }),
    );
    now = 0;
    play('e2e3');
    now = 61_000;
    // Black flags, but White has K+N+P → can mate → White wins.
    act(() => {
      store().checkTime();
    });
    expect(store().status.result).toBe('1-0');

    act(() =>
      store().newGame({
        mode: 'friend',
        timeControl: timeControlFromId('bullet-1+0'),
        initialFen: '4k3/4p3/8/8/8/8/8/4K1N1 w - - 0 1',
      }),
    );
    now = 0;
    play('g1f3');
    now = 61_000;
    act(() => {
      store().checkTime();
    });
    expect(store().status).toMatchObject({ status: 'timeout_insufficient', result: '1/2-1/2' });
  });

  it('a move after the flag ends the game on time instead', () => {
    act(() => store().newGame({ mode: 'friend', timeControl: timeControlFromId('bullet-1+0') }));
    play('e2e4');
    now = 70_000;
    expect(store().applyEngineMove('e7e5', store().getRecord().finalFen)).toBe(false);
    expect(store().status.status).toBe('timeout');
  });

  it('pause and resume lose no time', () => {
    act(() => store().newGame({ mode: 'friend', timeControl: timeControlFromId('blitz-5+0') }));
    play('e2e4');
    now = 10_000;
    act(() => store().pause());
    expect(store().paused).toBe(true);
    // Board input is blocked while paused.
    expect(store().tryMove('e7', 'e5')).toBe('illegal');
    now = 500_000;
    act(() => store().resume());
    now = 501_000;
    play('e7e5');
    expect(store().clock!.remaining.b).toBe(300_000 - 11_000);
  });

  it('emits move, capture, check, lowTime and gameEnd events', () => {
    const seen: GameEvent['type'][] = [];
    const off = gameEvents.on((e) => seen.push(e.type));
    act(() => store().newGame({ mode: 'friend' }));
    play('e2e4', 'd7d5', 'e4d5', 'e7e6', 'f1b5');
    act(() => {
      store().markLowTime('w');
      store().markLowTime('w');
      store().resign('b');
    });
    off();
    expect(seen.filter((t) => t === 'move')).toHaveLength(5);
    expect(seen).toContain('capture');
    expect(seen).toContain('check');
    expect(seen.filter((t) => t === 'lowTime')).toHaveLength(1);
    expect(seen.at(-1)).toBe('gameEnd');
  });
});

describe('undo vs Computer', () => {
  beforeEach(() => {
    act(() =>
      store().newGame({ mode: 'computer', humanColor: 'w', level: 3, controllable: ['w'] }),
    );
  });

  it('takes back the engine reply and the human move (2 plies)', () => {
    play('e2e4', 'e7e5');
    expect(undoPlies(control())).toBe(2);
    act(() => {
      store().undo(2);
    });
    expect(store().core.moves).toHaveLength(0);
    expect(redoPlies(control())).toBe(2);
  });

  it('while the engine thinks, takes back only the human move', () => {
    play('e2e4');
    expect(undoPlies(control({ engineThinking: true }))).toBe(1);
    const fenWhileThinking = store().getRecord().finalFen;
    act(() => {
      store().undo(1);
    });
    // The stale engine answer is rejected.
    expect(store().applyEngineMove('e7e5', fenWhileThinking)).toBe(false);
    expect(store().core.moves).toHaveLength(0);
  });

  it('is disabled when the human plays Black and only the engine has moved', () => {
    act(() =>
      store().newGame({ mode: 'computer', humanColor: 'b', level: 3, controllable: ['b'] }),
    );
    play('e2e4');
    expect(undoPlies(control())).toBe(0);
  });
});

describe('draw offers', () => {
  const base = {
    mode: 'friend' as const,
    humanColor: null,
    cooldownPlies: 20,
    offerPending: false,
  };
  const status = (turn: 'w' | 'b') => ({ ...store().status, turn, isOver: false });

  it('friend: side to move, once until the opponent has moved', () => {
    expect(
      canOfferDraw('w', { ...base, status: status('w'), plyCount: 4, lastOfferPly: null }),
    ).toBe(true);
    expect(
      canOfferDraw('b', { ...base, status: status('w'), plyCount: 4, lastOfferPly: null }),
    ).toBe(false);
    expect(canOfferDraw('w', { ...base, status: status('w'), plyCount: 4, lastOfferPly: 4 })).toBe(
      false,
    );
    expect(canOfferDraw('w', { ...base, status: status('w'), plyCount: 6, lastOfferPly: 4 })).toBe(
      true,
    );
  });

  it('computer: cooldown of 10 moves after a decline', () => {
    const c = { ...base, mode: 'computer' as const, humanColor: 'w' as const };
    expect(canOfferDraw('w', { ...c, status: status('w'), plyCount: 10, lastOfferPly: 0 })).toBe(
      false,
    );
    expect(canOfferDraw('w', { ...c, status: status('w'), plyCount: 20, lastOfferPly: 0 })).toBe(
      true,
    );
  });

  it('a move declines a pending offer', () => {
    act(() => store().newGame({ mode: 'friend' }));
    play('e2e4');
    act(() => {
      store().offerDraw('b');
    });
    expect(store().drawOffer).toEqual({ by: 'b' });
    act(() => store().declineDraw());
    play('e7e5');
    expect(store().drawOffer).toBeNull();
    expect(store().status.isOver).toBe(false);
  });

  it('draw policy bands and mate cases', () => {
    const open = START_FEN;
    const ending = '4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1';
    const p = (cp: number, moveNumber = 10, fen = open) =>
      shouldAcceptDraw({ score: { type: 'cp', value: cp }, engineColor: 'b', moveNumber, fen });
    // Scores are White-perspective; the engine plays Black.
    expect(p(150)).toBe(true); // engine −1.50 → accept
    expect(p(100)).toBe(true); // exactly −1.00 → accept
    expect(p(0)).toBe(false); // equal, early, full material → decline
    expect(p(0, 30)).toBe(true); // move 30 → accept
    expect(p(0, 10, ending)).toBe(true); // simplified → accept
    expect(p(-30, 30)).toBe(true); // engine +0.30 → still in band
    expect(p(-31, 40)).toBe(false); // engine better → decline
    expect(
      shouldAcceptDraw({
        score: { type: 'mate', value: -3 },
        engineColor: 'b',
        moveNumber: 5,
        fen: open,
      }),
    ).toBe(false); // mate for the engine
    expect(
      shouldAcceptDraw({
        score: { type: 'mate', value: 3 },
        engineColor: 'b',
        moveNumber: 5,
        fen: open,
      }),
    ).toBe(true); // mate against the engine
    expect(nonPawnMaterial(open, 'w')).toBe(31);
  });
});

describe('game record', () => {
  it('contains moves, PGN, FEN, result, reason, clocks, mode, level and counters', () => {
    act(() =>
      store().newGame({
        mode: 'computer',
        humanColor: 'w',
        level: 4,
        controllable: ['w'],
        players: { white: 'You', black: 'Computer · Level 4' },
        timeControl: timeControlFromId('rapid-10+0'),
      }),
    );
    play('f2f3', 'e7e5', 'g2g4', 'd8h4');
    const r = store().record!;
    expect(r).toMatchObject({
      mode: 'computer',
      level: 4,
      humanColor: 'w',
      uciMoves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
      sanMoves: ['f3', 'e5', 'g4', 'Qh4#'],
      result: '0-1',
      reason: 'Black wins by checkmate',
      status: 'checkmate',
      takebacksUsed: 0,
      hintsUsed: 0,
      timeControl: { id: 'rapid-10+0' },
    });
    expect(r.pgn).toContain('[Result "0-1"]');
    expect(r.pgn).toContain('2. g4 Qh4#');
    expect(r.finalFen).toBe('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
    expect(r.clock?.status).toBe('paused');
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });
});
