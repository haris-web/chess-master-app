import { applyMoveToClock, createClock, serializeClock } from '@/features/clock/clockService';
import { timeControlFromId, UNLIMITED } from '@/features/clock/timeControls';
import { buildGameRecord } from '@/features/game/gameRecord';
import { replayGame } from '@/features/game/gameService';
import { exportPgn, importPgn, PGN_MAX_BYTES } from '@/features/game/pgn';
import { START_FEN } from '@/lib/chess/types';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { readFileSync } = require('fs') as { readFileSync: (path: string, enc: 'utf8') => string };
const fixture = (name: string) => readFileSync(`tests/fixtures/pgn/${name}`, 'utf8');

function record(
  uci: string[],
  opts: { fen?: string; tcId?: string; mode?: 'friend' | 'computer' } = {},
) {
  const core = replayGame(opts.fen ?? START_FEN, uci)!;
  return buildGameRecord({
    id: 'g1',
    mode: opts.mode ?? 'friend',
    core,
    players:
      opts.mode === 'computer'
        ? { white: 'You', black: 'Computer · Level 5' }
        : { white: 'Ana "the rook"', black: 'Ben' },
    timeControl: opts.tcId ? timeControlFromId(opts.tcId) : UNLIMITED,
    clock: null,
    level: opts.mode === 'computer' ? 5 : null,
    humanColor: opts.mode === 'computer' ? 'w' : null,
    takebacksUsed: 0,
    hintsUsed: 0,
    startedAt: new Date(2026, 11, 18).getTime(),
    now: new Date(2026, 11, 18).getTime(),
  });
}

describe('PGN export', () => {
  it('writes the seven tag roster and extras', () => {
    const pgn = exportPgn(
      record(['f2f3', 'e7e5', 'g2g4', 'd8h4'], { tcId: 'blitz-3+2', mode: 'computer' }),
    );
    expect(pgn).toContain('[Event "Casual game"]');
    expect(pgn).toContain('[Site "Chess Master (Android)"]');
    expect(pgn).toContain('[Date "2026.12.18"]');
    expect(pgn).toContain('[Round "-"]');
    expect(pgn).toContain('[White "You"]');
    expect(pgn).toContain('[Black "Stockfish Level 5"]');
    expect(pgn).toContain('[Result "0-1"]');
    expect(pgn).toContain('[TimeControl "180+2"]');
    expect(pgn).toContain('[Termination "Black wins by checkmate"]');
    expect(pgn).toContain('[PlyCount "4"]');
    expect(pgn).not.toContain('[SetUp');
    expect(pgn.trim().endsWith('1. f3 e5 2. g4 Qh4# 0-1')).toBe(true);
  });

  it('escapes tag values, adds SetUp/FEN for custom starts and "-" for no clock', () => {
    const fen = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
    const pgn = exportPgn(record(['a1a8'], { fen }));
    expect(pgn).toContain('[White "Ana \\"the rook\\""]');
    expect(pgn).toContain('[TimeControl "-"]');
    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain(`[FEN "${fen}"]`);
  });

  it('adds %clk comments and wraps at 80 characters', () => {
    const uci = [
      'e2e4',
      'e7e5',
      'g1f3',
      'b8c6',
      'f1b5',
      'a7a6',
      'b5a4',
      'g8f6',
      'e1g1',
      'f8e7',
      'f1e1',
      'b7b5',
    ];
    const tc = timeControlFromId('blitz-3+2');
    let clock = createClock(tc);
    const history = [clock];
    uci.forEach((_, i) => {
      clock = applyMoveToClock(clock, i % 2 === 0 ? 'w' : 'b', (i + 1) * 3000);
      history.push(serializeClock(clock, (i + 1) * 3000));
    });
    const pgn = exportPgn(record(uci, { tcId: 'blitz-3+2' }), { clockHistory: history });
    expect(pgn).toContain('1. e4 {[%clk 0:03:00]} e5 {[%clk 0:02:59]}');
    const body = pgn.split('\n\n')[1]!;
    for (const line of body.trim().split('\n')) expect(line.length).toBeLessThanOrEqual(80);
    expect(body.trim().split('\n').length).toBeGreaterThan(1);
  });
});

describe('PGN round trip', () => {
  it('export → import gives the same moves, result and start position', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 12';
    const original = record(['e8d7', 'e2e4', 'd7e6'], { fen });
    const res = importPgn(exportPgn(original));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.games).toHaveLength(1);
    expect(res.games[0]).toMatchObject({
      initialFen: fen,
      uciMoves: original.uciMoves,
      result: '*',
    });
    const mate = record(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    const back = importPgn(exportPgn(mate));
    expect(back.ok && back.games[0]!.result).toBe('0-1');
    expect(back.ok && back.games[0]!.uciMoves).toEqual(mate.uciMoves);
  });
});

describe('PGN import fixtures', () => {
  it('handles comments, NAGs, glyphs and nested variations (main line kept)', () => {
    const res = importPgn(fixture('annotated.pgn'));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const g = res.games[0]!;
    expect(g.hadVariations).toBe(true);
    expect(g.sanMoves).toEqual([
      'e4',
      'e5',
      'Nf3',
      'Nc6',
      'Bb5',
      'a6',
      'Ba4',
      'Nf6',
      'O-O',
      'Be7',
      'Re1',
      'b5',
      'Bb3',
      'd6',
      'c3',
      'O-O',
      'h3',
    ]);
    expect(g.result).toBe('1-0');
    expect(g.headers.White).toBe('Alice');
  });

  it('handles CRLF line endings and a BOM', () => {
    const res = importPgn(fixture('crlf-bom.pgn'));
    expect(res.ok && res.games[0]!.sanMoves).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(res.ok && res.games[0]!.headers.Event).toBe('CRLF test');
  });

  it('lists every game in a multi-game file', () => {
    const res = importPgn(fixture('multi.pgn'));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.games.map((g) => [g.headers.White, g.result, g.uciMoves.length])).toEqual([
      ['A', '1/2-1/2', 4],
      ['C', '*', 4],
      ['E', '0-1', 7],
    ]);
  });

  it('supports SetUp/FEN, including Black to move', () => {
    const a = importPgn(fixture('custom-fen.pgn'));
    expect(a.ok && a.games[0]!.uciMoves).toEqual(['a1a8']);
    const b = importPgn(fixture('black-first.pgn'));
    expect(b.ok && b.games[0]!.sanMoves).toEqual(['Kd7', 'e4', 'Ke6']);
  });

  it('rejects broken files with useful messages', () => {
    expect(importPgn(fixture('illegal-move.pgn'))).toEqual({
      ok: false,
      error: 'Game 1: move 3... "Ke6" is not legal (line 6).',
    });
    expect(importPgn(fixture('bad-header.pgn'))).toEqual({
      ok: false,
      error: 'Malformed header on line 1.',
    });
    expect(importPgn(fixture('truncated.pgn'))).toEqual({
      ok: false,
      error: 'Unclosed comment starting on line 5.',
    });
    expect(importPgn(fixture('empty.pgn'))).toEqual({
      ok: false,
      error: 'No games found: the text is empty.',
    });
    expect(importPgn('[White "x"]\n\n1. e4 e5')).toEqual({
      ok: false,
      error: 'Game 1: the game text ended without a result (file may be truncated).',
    });
    expect(importPgn('x'.repeat(PGN_MAX_BYTES + 1)).ok).toBe(false);
    expect(importPgn('1. e4 (1. d4 d5 *').ok).toBe(false);
  });
});
