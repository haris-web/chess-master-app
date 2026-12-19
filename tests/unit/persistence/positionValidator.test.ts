import { buildFen, parseFen, type EditorPosition } from '@/features/editor/fenBuilder';
import {
  availableCastling,
  possibleEnPassant,
  validatePosition,
} from '@/features/editor/positionValidator';
import { START_FEN } from '@/lib/chess/types';

const pos = (fen: string): EditorPosition => {
  const r = parseFen(fen);
  if (!r.ok) throw new Error(r.error);
  return r.position;
};

describe('FEN builder', () => {
  it('round-trips FEN', () => {
    for (const fen of [
      START_FEN,
      '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',
      'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3',
    ]) {
      expect(buildFen(pos(fen))).toBe(fen);
    }
  });
  it('reports syntax errors', () => {
    expect(parseFen('8/8 w - -')).toEqual({ ok: false, error: 'The board must have 8 ranks.' });
    expect(parseFen('9/8/8/8/8/8/8/8 w - - 0 1').ok).toBe(false);
    expect(parseFen('8/8/8/8/8/8/8/8 x - - 0 1')).toEqual({
      ok: false,
      error: 'Side to move must be w or b.',
    });
    expect(parseFen('8/8/8/8/8/8/8/7X w - - 0 1')).toEqual({
      ok: false,
      error: 'Unknown piece letter "X".',
    });
  });
});

describe('position validator', () => {
  it('accepts legal positions', () => {
    expect(validatePosition(pos(START_FEN))).toEqual([]);
    expect(validatePosition(pos('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1'))).toEqual([]);
  });

  it.each([
    ['8/8/8/8/8/8/8/4K3 w - - 0 1', 'Black king missing'],
    ['4k3/8/8/8/8/8/8/8 w - - 0 1', 'White king missing'],
    ['4k3/8/8/8/8/8/8/2K1K3 w - - 0 1', 'White has more than one king'],
    ['8/8/8/8/8/8/3k4/4K3 w - - 0 1', 'Kings are adjacent'],
    ['4k2P/8/8/8/8/8/8/4K3 w - - 0 1', 'Pawn on 8th rank (h8)'],
    ['4k3/8/8/8/8/8/8/p3K3 w - - 0 1', 'Pawn on 1st rank (a1)'],
    ['4k3/pppppppp/p7/8/8/8/8/4K3 w - - 0 1', 'Black has more than 8 pawns'],
    ['4k3/4Q3/8/8/8/8/8/4K3 w - - 0 1', 'Side not to move (Black) is in check'],
    [
      'QQQ1k3/8/8/8/8/8/PPPPPPPP/4K3 w - - 0 1',
      'White has more promoted pieces than missing pawns',
    ],
    [
      '4k3/8/8/8/8/8/8/4K3 w K - 0 1',
      'Castling right K needs the king and rook on their home squares',
    ],
    ['4k3/8/8/8/8/8/8/4K3 w - e6 0 1', 'En passant square e6 is not possible in this position'],
  ])('%s → %s', (fen, error) => {
    expect(validatePosition(pos(fen))).toContain(error);
  });

  it('rejects an impossible triple check on the side to move', () => {
    expect(validatePosition(pos('b3r2k/8/8/8/4K3/8/5n2/8 w - - 0 1'))).toContain(
      'White is in check from more than two pieces, which is impossible',
    );
  });

  it('shows all errors at once', () => {
    expect(validatePosition(pos('P7/8/8/8/8/8/8/8 w K - 0 1')).length).toBeGreaterThanOrEqual(4);
  });
});

describe('editor options', () => {
  it('enables castling only with king and rook at home', () => {
    expect(availableCastling(pos(START_FEN).board)).toEqual({ K: true, Q: true, k: true, q: true });
    expect(availableCastling(pos('r3k3/8/8/8/8/8/8/4K2R w - - 0 1').board)).toEqual({
      K: true,
      Q: false,
      k: false,
      q: true,
    });
  });
  it('offers only possible en passant squares', () => {
    const p = pos('4k3/8/8/3pP3/8/8/8/4K3 w - - 0 1');
    expect(possibleEnPassant(p.board, 'w')).toEqual(['d6']);
    expect(possibleEnPassant(p.board, 'b')).toEqual([]);
    expect(possibleEnPassant(pos('4k3/8/8/8/4P3/8/8/4K3 b - - 0 1').board, 'b')).toEqual(['e3']);
  });
});
