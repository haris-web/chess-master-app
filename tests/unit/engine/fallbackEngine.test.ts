import { fallbackSearch } from '@/features/engine/fallbackEngine';
import { legalMoves, playMove, uciToMove } from '@/lib/chess/chessAdapter';
import { START_FEN } from '@/lib/chess/types';

describe('fallback engine', () => {
  it('finds mate in one', async () => {
    const r = await fallbackSearch('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', { depth: 3, timeMs: 3000 });
    expect(r.bestmove).toBe('a1a8');
    expect(r.score).toEqual({ type: 'mate', value: 1 });
  });

  it('takes a hanging queen', async () => {
    const r = await fallbackSearch('4k3/8/8/3q4/8/8/3R4/4K3 w - - 0 1', { depth: 3, timeMs: 3000 });
    expect(r.bestmove).toBe('d2d5');
  });

  it('returns null when there is no legal move', async () => {
    const r = await fallbackSearch('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', { depth: 3, timeMs: 1000 });
    expect(r.bestmove).toBeNull();
  });

  it('respects the time limit', async () => {
    const t = Date.now();
    await fallbackSearch(START_FEN, { depth: 30, timeMs: 400 });
    expect(Date.now() - t).toBeLessThan(1500);
  });

  it('never returns an illegal move over many random positions', async () => {
    let seed = 12345;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    for (let game = 0; game < 12; game++) {
      let fen = START_FEN;
      const plies = 4 + rand(40);
      for (let i = 0; i < plies; i++) {
        const moves = legalMoves(fen);
        if (moves.length === 0) break;
        const m = moves[rand(moves.length)]!;
        fen = playMove(fen, { from: m.from, to: m.to, promotion: m.promotion })!.fenAfter;
      }
      if (legalMoves(fen).length === 0) continue;
      const r = await fallbackSearch(fen, { depth: 2, timeMs: 300 });
      expect(r.bestmove).not.toBeNull();
      expect(uciToMove(fen, r.bestmove!)).not.toBeNull();
    }
  });
});
