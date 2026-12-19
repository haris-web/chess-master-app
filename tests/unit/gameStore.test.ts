import { selectCanInteract, selectLayout } from '@/features/game/gameSelectors';
import { currentFen } from '@/features/game/gameService';
import { createGameStore, useGameStore } from '@/store/gameStore';
import { useSettingsStore } from '@/store/settingsStore';

import { KNIGHT_SHUFFLE, P } from '../fixtures/positions';

const store = () => useGameStore.getState();

beforeEach(() => {
  store().newGame();
});

describe('gameStore — tap interaction', () => {
  it('selects an own piece and lists its targets', () => {
    store().selectSquare('g1');
    expect(store().selected).toBe('g1');
    expect(
      store()
        .targets.map((t) => t.to)
        .sort(),
    ).toEqual(['f3', 'h3']);
  });

  it('ignores opponent pieces and empty squares', () => {
    store().selectSquare('e7');
    expect(store().selected).toBeNull();
    store().selectSquare('e4');
    expect(store().selected).toBeNull();
  });

  it('tapping a target moves; tapping another own piece switches; tapping elsewhere clears', () => {
    store().selectSquare('g1');
    store().selectSquare('b1');
    expect(store().selected).toBe('b1');
    store().selectSquare('h5');
    expect(store().selected).toBeNull();
    store().selectSquare('b1');
    store().selectSquare('c3');
    expect(store().core.moves.map((m) => m.san)).toEqual(['Nc3']);
    expect(store().status.turn).toBe('b');
    expect(store().selected).toBeNull();
  });

  it('tapping the selected piece again deselects it', () => {
    store().selectSquare('e2');
    store().selectSquare('e2');
    expect(store().selected).toBeNull();
  });
});

describe('gameStore — drag uses the same path', () => {
  it('beginDrag selects without toggling, tryMove plays', () => {
    store().beginDrag('e2');
    store().beginDrag('e2');
    expect(store().selected).toBe('e2');
    expect(store().tryMove('e2', 'e4')).toBe('moved');
    expect(currentFen(store().core).split(' ')[0]).toBe(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR',
    );
  });

  it('rejects an illegal drop and clears the selection', () => {
    store().beginDrag('e2');
    expect(store().tryMove('e2', 'e5')).toBe('illegal');
    expect(store().core.moves).toHaveLength(0);
    expect(store().selected).toBeNull();
  });

  it('beginDrag ignores pieces of the side not to move', () => {
    store().beginDrag('e7');
    expect(store().selected).toBeNull();
  });
});

describe('gameStore — promotion', () => {
  beforeEach(() => store().newGame({ initialFen: P.promotion }));

  it('opens the picker and completes with the chosen piece', () => {
    expect(store().tryMove('a7', 'a8')).toBe('promotion');
    expect(store().pendingPromotion).toEqual({ from: 'a7', to: 'a8' });
    expect(selectCanInteract(store())).toBe(false);
    expect(store().completePromotion('r')).toBe(true);
    expect(store().core.moves[0]?.san).toBe('a8=R');
    expect(store().pendingPromotion).toBeNull();
  });

  it('cancel returns the pawn', () => {
    store().tryMove('a7', 'a8');
    store().cancelPromotion();
    expect(store().pendingPromotion).toBeNull();
    expect(store().core.moves).toHaveLength(0);
    expect(Object.values(selectLayout(store())).some((p) => p.square === 'a7')).toBe(true);
  });

  it('auto-queens without the picker when the setting is on', () => {
    useSettingsStore.getState().setGameplay({ autoQueen: true });
    expect(store().tryMove('a7', 'a8')).toBe('moved');
    expect(store().core.moves[0]?.promotion).toBe('q');
  });
});

describe('gameStore — review mode', () => {
  it('blocks input while reviewing and returns to live', () => {
    for (const [from, to] of [
      ['e2', 'e4'],
      ['e7', 'e5'],
    ] as const) {
      store().tryMove(from, to);
    }
    store().goBack();
    expect(store().viewPly).toBe(1);
    store().selectSquare('d7');
    expect(store().selected).toBeNull();
    expect(store().tryMove('g1', 'f3')).toBe('illegal');
    store().goToStart();
    expect(store().viewPly).toBe(0);
    expect(Object.values(selectLayout(store())).find((p) => p.id === 'wP@e2')?.square).toBe('e2');
    store().goForward();
    store().goForward();
    expect(store().viewPly).toBeNull();
    store().goToMove(1);
    store().goToLive();
    expect(store().viewPly).toBeNull();
    expect(store().tryMove('g1', 'f3')).toBe('moved');
  });
});

describe('gameStore — draws, orientation, players', () => {
  it('offers a threefold claim and ends the game when claimed', () => {
    const moves = [...KNIGHT_SHUFFLE, ...KNIGHT_SHUFFLE];
    const squares: Record<string, [string, string]> = {
      Nf3: ['g1', 'f3'],
      Nf6: ['g8', 'f6'],
      Ng1: ['f3', 'g1'],
      Ng8: ['f6', 'g8'],
    };
    for (const san of moves) {
      const [from, to] = squares[san]!;
      expect(store().tryMove(from as never, to as never)).toBe('moved');
    }
    expect(store().status.claimable).toBe('repetition');
    expect(store().status.isOver).toBe(false);
    expect(store().claimDraw()).toBe(true);
    expect(store().status.status).toBe('draw_claimed_repetition');
    expect(store().status.result).toBe('1/2-1/2');
    expect(store().tryMove('g1', 'f3')).toBe('illegal');
  });

  it('flips the board and auto-flips to the side to move', () => {
    store().flipBoard();
    expect(store().orientation).toBe('b');
    store().flipBoard();
    store().setAutoFlip(true);
    store().tryMove('e2', 'e4');
    expect(store().orientation).toBe('b');
    store().tryMove('e7', 'e5');
    expect(store().orientation).toBe('w');
  });

  it('starts a new game with player names and only the controllable colours', () => {
    store().newGame({ players: { white: 'Ana', black: 'Ben' }, controllable: ['w'] });
    expect(store().players).toEqual({ white: 'Ana', black: 'Ben' });
    store().tryMove('e2', 'e4');
    expect(store().tryMove('e7', 'e5')).toBe('illegal');
  });
});

describe('confirm moves setting', () => {
  afterEach(() => useSettingsStore.getState().setGameplay({ confirmMoves: false }));

  it('holds a move until confirmed, and cancel drops it', () => {
    useSettingsStore.getState().setGameplay({ confirmMoves: true });
    const store = createGameStore();
    store.getState().newGame({ mode: 'friend' });
    expect(store.getState().tryMove('e2', 'e4')).toBe('confirm');
    expect(store.getState().core.moves).toHaveLength(0);
    expect(store.getState().pendingConfirm).toEqual({ from: 'e2', to: 'e4', promotion: undefined });
    // Input is locked while a move waits.
    store.getState().selectSquare('d2');
    expect(store.getState().selected).toBe('e2');
    store.getState().cancelMove();
    expect(store.getState().pendingConfirm).toBeNull();
    expect(store.getState().tryMove('e2', 'e4')).toBe('confirm');
    expect(store.getState().confirmMove()).toBe(true);
    expect(store.getState().core.moves.map((m) => m.uci)).toEqual(['e2e4']);
  });

  it('never applies where confirmation is not allowed (analysis, puzzles)', () => {
    useSettingsStore.getState().setGameplay({ confirmMoves: true });
    const store = createGameStore();
    store.getState().newGame({ mode: 'friend', allowConfirm: false });
    expect(store.getState().tryMove('e2', 'e4')).toBe('moved');
  });
});
