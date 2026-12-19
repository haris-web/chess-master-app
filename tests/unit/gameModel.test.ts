import { materialSummary } from '@/features/game/gameSelectors';
import {
  applyMove,
  createGame,
  currentFen,
  getFen,
  getLegalDestinations,
  getPgn,
} from '@/features/game/gameService';
import type { GameCore } from '@/features/game/gameTypes';
import { formatSanLine, jumpView, stepView, toMovePairs } from '@/features/game/moveHistory';
import { buildLayouts, initialLayout } from '@/features/game/pieceTracking';
import { playSan } from '@/lib/chess/chessAdapter';
import { START_FEN, type Square } from '@/lib/chess/types';

import { FOOLS_MATE, P } from '../fixtures/positions';

function play(core: GameCore, sans: string[]): GameCore {
  let g = core;
  for (const san of sans) {
    const info = playSan(currentFen(g), san);
    if (!info) throw new Error(`Illegal move in test: ${san}`);
    const res = applyMove(g, { from: info.from, to: info.to, promotion: info.promotion });
    if (!res) throw new Error(`gameService rejected ${san}`);
    g = res.core;
  }
  return g;
}

const squareOf = (layout: ReturnType<typeof initialLayout>, id: string) => layout[id]?.square;

describe('PGN and FEN export', () => {
  it('exports the current FEN and the FEN at any ply', () => {
    const g = play(createGame(), ['e4', 'e5']);
    expect(getFen(g)).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
    expect(getFen(g, 0)).toBe(START_FEN);
  });

  it('exports a finished game with result and termination', () => {
    const g = play(createGame(), FOOLS_MATE);
    const pgn = getPgn(g, { white: 'Ana', black: 'Ben', date: new Date(2026, 11, 18) });
    expect(pgn).toContain('[White "Ana"]');
    expect(pgn).toContain('[Black "Ben"]');
    expect(pgn).toContain('[Result "0-1"]');
    expect(pgn).toContain('[Date "2026.12.18"]');
    expect(pgn).toMatch(/1\. f3 e5 2\. g4 Qh4# 0-1\s*$/);
  });

  it('records SetUp and FEN for a custom start', () => {
    const pgn = getPgn(createGame(P.blackToMove));
    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain(`[FEN "${P.blackToMove}"]`);
    expect(pgn).toContain('[Result "*"]');
  });
});

describe('legal destinations for drag', () => {
  it('lists every movable piece of the side to move', () => {
    const d = getLegalDestinations(createGame());
    expect(Object.keys(d).sort()).toEqual(
      ['a2', 'b1', 'b2', 'c2', 'd2', 'e2', 'f2', 'g1', 'g2', 'h2'].sort(),
    );
    expect(d.e2?.map((t) => t.to).sort()).toEqual(['e3', 'e4']);
  });

  it('collapses the four promotion moves into one flagged target', () => {
    const d = getLegalDestinations(createGame(P.promotion));
    expect(d.a7).toEqual([{ to: 'a8', capture: false, promotion: true }]);
  });

  it('is empty once the game is over', () => {
    expect(getLegalDestinations(play(createGame(), FOOLS_MATE))).toEqual({});
  });
});

describe('move history', () => {
  it('pairs moves with numbers and keeps check and mate marks', () => {
    const g = play(createGame(), FOOLS_MATE);
    expect(toMovePairs(g.moves, g.initialFen)).toEqual([
      { number: 1, white: { san: 'f3', ply: 1 }, black: { san: 'e5', ply: 2 } },
      { number: 2, white: { san: 'g4', ply: 3 }, black: { san: 'Qh4#', ply: 4 } },
    ]);
    expect(formatSanLine(g.moves, g.initialFen)).toBe('1. f3 e5 2. g4 Qh4#');
  });

  it('starts with an empty White cell when Black moves first', () => {
    const g = play(createGame(P.blackToMove), ['e5', 'Nf3']);
    const rows = toMovePairs(g.moves, g.initialFen);
    expect(rows[0]).toEqual({ number: 1, white: null, black: { san: 'e5', ply: 1 } });
    expect(rows[1]).toEqual({ number: 2, white: { san: 'Nf3', ply: 2 }, black: null });
  });

  it('steps through review and returns to live at the end', () => {
    expect(stepView(null, 4, -1)).toBe(3);
    expect(stepView(3, 4, 1)).toBeNull();
    expect(stepView(0, 4, -1)).toBe(0);
    expect(jumpView(4, 4)).toBeNull();
    expect(jumpView(-3, 4)).toBe(0);
  });
});

describe('piece tracking for animation', () => {
  it('keeps a stable id as a piece moves', () => {
    const g = play(createGame(), ['e4']);
    const [start, after] = buildLayouts(g.initialFen, g.moves);
    expect(squareOf(start!, 'wP@e2')).toBe('e2');
    expect(squareOf(after!, 'wP@e2')).toBe('e4');
    // Untouched pieces keep object identity so their components skip re-rendering.
    expect(after!['wN@g1']).toBe(start!['wN@g1']);
  });

  it('moves both king and rook when castling', () => {
    const g = play(createGame(P.castleBoth), ['O-O']);
    const after = buildLayouts(g.initialFen, g.moves)[1]!;
    expect(squareOf(after, 'wK@e1')).toBe('g1');
    expect(squareOf(after, 'wR@h1')).toBe('f1');
    expect(squareOf(after, 'wR@a1')).toBe('a1');
  });

  it('moves the queenside rook to d1', () => {
    const g = play(createGame(P.castleBoth), ['O-O-O']);
    const after = buildLayouts(g.initialFen, g.moves)[1]!;
    expect(squareOf(after, 'wK@e1')).toBe('c1');
    expect(squareOf(after, 'wR@a1')).toBe('d1');
  });

  it('removes the pawn captured en passant, not a piece on the target square', () => {
    const g = play(createGame(), ['e4', 'a6', 'e5', 'd5', 'exd6']);
    const after = buildLayouts(g.initialFen, g.moves).at(-1)!;
    expect(after['bP@d7']).toBeUndefined();
    expect(squareOf(after, 'wP@e2')).toBe('d6');
  });

  it('changes the code of a promoted pawn but keeps its id', () => {
    const g = play(createGame(P.promotion), ['a8=N']);
    const after = buildLayouts(g.initialFen, g.moves)[1]!;
    const pawn = Object.values(after).find((p) => p.square === ('a8' as Square));
    expect(pawn?.code).toBe('wN');
    expect(pawn?.id).toBe('wP@a7');
  });

  it('removes a captured piece', () => {
    const g = play(createGame(), ['e4', 'd5', 'exd5']);
    const after = buildLayouts(g.initialFen, g.moves).at(-1)!;
    expect(after['bP@d7']).toBeUndefined();
    expect(Object.keys(after)).toHaveLength(31);
  });
});

describe('material', () => {
  it('groups captures and reports the balance at a ply', () => {
    const g = play(createGame(), ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxa2', 'Rxa2']);
    const end = materialSummary(g, g.moves.length);
    expect(end.captured.byWhite).toEqual(['p', 'q']);
    expect(end.captured.byBlack).toEqual(['p', 'p']);
    expect(end.balance).toBe(8);
    const earlier = materialSummary(g, 3);
    expect(earlier.captured.byWhite).toEqual(['p']);
    expect(earlier.balance).toBe(1);
  });
});
