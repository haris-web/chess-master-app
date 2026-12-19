import {
  applyMove,
  claimDraw,
  createGame,
  currentFen,
  getLegalTargets,
  getStatus,
  isPromotionMove,
  repetitionCount,
} from '@/features/game/gameService';
import type { GameCore } from '@/features/game/gameTypes';
import { legalMoves, playSan, validateFen } from '@/lib/chess/chessAdapter';
import { positionKey } from '@/lib/chess/positionKey';
import type { PromotionPiece, Square } from '@/lib/chess/types';

import { FOOLS_MATE, KNIGHT_SHUFFLE, P } from '../fixtures/positions';

/** Plays SAN moves through the game service; fails the test on an illegal move. */
function play(core: GameCore, sans: readonly string[]): GameCore {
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

const targetsOf = (g: GameCore, sq: Square) =>
  getLegalTargets(g, sq)
    .map((t) => t.to)
    .sort();
const canMove = (g: GameCore, from: Square, to: Square) => applyMove(g, { from, to }) !== null;

describe('piece movement', () => {
  const start = createGame();

  it('has 20 legal moves in the starting position', () => {
    expect(legalMoves(currentFen(start))).toHaveLength(20);
  });

  it('pawns move one or two squares from the start, one square afterwards', () => {
    expect(targetsOf(start, 'e2')).toEqual(['e3', 'e4']);
    const g = play(start, ['e4', 'a6']);
    expect(targetsOf(g, 'e4')).toEqual(['e5']);
  });

  it('pawns cannot move forward into an occupied square', () => {
    const g = play(start, ['e4', 'e5']);
    expect(targetsOf(g, 'e4')).toEqual([]);
  });

  it('knights jump', () => {
    expect(targetsOf(start, 'b1')).toEqual(['a3', 'c3']);
  });

  it('bishops, rooks and queens are blocked by their own pieces', () => {
    expect(targetsOf(start, 'c1')).toEqual([]);
    expect(targetsOf(start, 'a1')).toEqual([]);
    expect(targetsOf(start, 'd1')).toEqual([]);
    const g = play(start, ['e4', 'e5']);
    expect(targetsOf(g, 'f1')).toEqual(['a6', 'b5', 'c4', 'd3', 'e2']);
    expect(targetsOf(g, 'd1')).toEqual(['e2', 'f3', 'g4', 'h5']);
  });

  it('rooks move along files and ranks', () => {
    const g = createGame(P.sufficientKR);
    expect(targetsOf(g, 'a1')).toEqual(
      ['a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'b1', 'c1', 'd1'].sort(),
    );
  });
});

describe('king safety', () => {
  it('the king cannot move into check', () => {
    const g = createGame(P.kingVsRook);
    expect(canMove(g, 'e1', 'e2')).toBe(false);
    expect(canMove(g, 'e1', 'f2')).toBe(false);
    expect(canMove(g, 'e1', 'd2')).toBe(true); // capturing the undefended rook
  });

  it('moves that do not resolve check are illegal', () => {
    const g = createGame(P.inCheckRank);
    expect(getStatus(g).inCheck).toBe(true);
    expect(getStatus(g).checkedKingSquare).toBe('e1');
    expect(canMove(g, 'h1', 'g3')).toBe(false);
    expect(canMove(g, 'e1', 'e2')).toBe(true);
  });
});

describe('castling', () => {
  it('allows both sides when all conditions hold', () => {
    const g = createGame(P.castleBoth);
    expect(targetsOf(g, 'e1')).toEqual(expect.arrayContaining(['c1', 'g1']));
    const res = applyMove(g, { from: 'e1', to: 'g1' });
    expect(res?.move.san).toBe('O-O');
    expect(res?.move.flags.kingsideCastle).toBe(true);
    expect(currentFen(res!.core).split(' ')[0]).toBe('r3k2r/8/8/8/8/8/8/R4RK1');
    const q = applyMove(g, { from: 'e1', to: 'c1' });
    expect(q?.move.san).toBe('O-O-O');
    expect(currentFen(q!.core).split(' ')[0]).toBe('r3k2r/8/8/8/8/8/8/2KR3R');
  });

  it('is illegal without castling rights', () => {
    expect(canMove(createGame(P.castleNoRights), 'e1', 'g1')).toBe(false);
    expect(canMove(createGame(P.castleNoRights), 'e1', 'c1')).toBe(false);
  });

  it('is illegal after the king has moved and returned', () => {
    const g = play(createGame(P.castleBoth), ['Ke2', 'Ke7', 'Ke1', 'Ke8']);
    expect(canMove(g, 'e1', 'g1')).toBe(false);
    expect(canMove(g, 'e1', 'c1')).toBe(false);
  });

  it('loses only the side whose rook moved', () => {
    const g = play(createGame(P.castleBoth), ['Rh2', 'Rh7', 'Rh1', 'Rh8']);
    expect(canMove(g, 'e1', 'g1')).toBe(false);
    expect(canMove(g, 'e1', 'c1')).toBe(true);
  });

  it('is illegal with pieces between king and rook', () => {
    expect(canMove(createGame(P.castleBlocked), 'e1', 'g1')).toBe(false);
    expect(canMove(createGame(P.castleBlocked), 'e1', 'c1')).toBe(true);
  });

  it('is illegal while in check', () => {
    const g = createGame(P.castleInCheck);
    expect(canMove(g, 'e1', 'g1')).toBe(false);
    expect(canMove(g, 'e1', 'c1')).toBe(false);
  });

  it('is illegal through an attacked square', () => {
    const g = createGame(P.castleThroughCheck);
    expect(canMove(g, 'e1', 'g1')).toBe(false);
    expect(canMove(g, 'e1', 'c1')).toBe(true);
  });

  it('is illegal onto an attacked square', () => {
    expect(canMove(createGame(P.castleIntoCheck), 'e1', 'g1')).toBe(false);
  });

  it('queenside is legal when only b1 is attacked', () => {
    expect(canMove(createGame(P.castleB1Attacked), 'e1', 'c1')).toBe(true);
  });
});

describe('en passant', () => {
  const ready = () => play(createGame(), ['e4', 'a6', 'e5', 'd5']);

  it('is available immediately after the double step', () => {
    const g = ready();
    expect(targetsOf(g, 'e5')).toEqual(expect.arrayContaining(['d6']));
    const res = applyMove(g, { from: 'e5', to: 'd6' });
    expect(res?.move.flags.enPassant).toBe(true);
    expect(res?.move.captured).toBe('p');
    // The captured pawn on d5 is removed.
    expect(currentFen(res!.core).split(' ')[0]).toBe(
      'rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR',
    );
  });

  it('expires after one move', () => {
    const g = play(ready(), ['a3', 'h6']);
    expect(canMove(g, 'e5', 'd6')).toBe(false);
  });

  it('is not available when the capturing pawn is pinned', () => {
    const g = createGame(P.enPassantPinned);
    expect(canMove(g, 'b5', 'c6')).toBe(false);
  });
});

describe('promotion', () => {
  it.each<PromotionPiece>(['q', 'r', 'b', 'n'])('promotes to %s', (piece) => {
    const g = createGame(P.promotion);
    expect(isPromotionMove(g, 'a7', 'a8')).toBe(true);
    const res = applyMove(g, { from: 'a7', to: 'a8', promotion: piece });
    expect(res?.move.promotion).toBe(piece);
    expect(currentFen(res!.core).startsWith(`${piece.toUpperCase()}7/7k/`)).toBe(true);
  });

  it('requires a promotion piece', () => {
    expect(applyMove(createGame(P.promotion), { from: 'a7', to: 'a8' })).toBeNull();
  });

  it('works with a capture', () => {
    const res = applyMove(createGame(P.promotionCapture), { from: 'a7', to: 'b8', promotion: 'n' });
    expect(res?.move.captured).toBe('r');
    expect(res?.move.san).toBe('axb8=N');
  });
});

describe('game end', () => {
  it("detects checkmate (Fool's mate)", () => {
    const g = play(createGame(), FOOLS_MATE);
    const s = getStatus(g);
    expect(s).toMatchObject({ status: 'checkmate', result: '0-1', isOver: true });
    expect(s.reason).toBe('Black wins by checkmate');
    expect(getLegalTargets(g, 'a2')).toEqual([]);
    expect(applyMove(g, { from: 'a2', to: 'a3' })).toBeNull();
  });

  it('detects stalemate', () => {
    const s = getStatus(createGame(P.stalemate));
    expect(s).toMatchObject({ status: 'stalemate', result: '1/2-1/2', inCheck: false });
  });

  it('detects insufficient material (K vs K, K+B vs K) but not K+R vs K', () => {
    expect(getStatus(createGame(P.insufficientKK)).status).toBe('insufficient_material');
    expect(getStatus(createGame(P.insufficientKB)).status).toBe('insufficient_material');
    expect(getStatus(createGame(P.sufficientKR)).status).toBe('playing');
  });
});

describe('repetition (claimable threefold, automatic fivefold)', () => {
  it('threefold repetition is claimable, not automatic', () => {
    const g = play(createGame(), [...KNIGHT_SHUFFLE, ...KNIGHT_SHUFFLE]);
    expect(repetitionCount(g)).toBe(3);
    const s = getStatus(g);
    expect(s.status).toBe('playing');
    expect(s.claimable).toBe('repetition');
    const claimed = claimDraw(g);
    expect(getStatus(claimed!)).toMatchObject({
      status: 'draw_claimed_repetition',
      result: '1/2-1/2',
      reason: 'Draw by threefold repetition (claimed)',
    });
  });

  it('is not claimable at two occurrences', () => {
    const g = play(createGame(), KNIGHT_SHUFFLE);
    expect(getStatus(g).claimable).toBeNull();
    expect(claimDraw(g)).toBeNull();
  });

  it('fivefold repetition ends the game automatically', () => {
    const g = play(createGame(), [
      ...KNIGHT_SHUFFLE,
      ...KNIGHT_SHUFFLE,
      ...KNIGHT_SHUFFLE,
      ...KNIGHT_SHUFFLE,
    ]);
    expect(repetitionCount(g)).toBe(5);
    expect(getStatus(g)).toMatchObject({ status: 'fivefold_repetition', isOver: true });
  });

  it('positions with different castling rights are not repetitions', () => {
    // After Ke2/Ke1 the placement returns but White has lost castling rights.
    const g = play(createGame(), ['e4', 'e5', 'Ke2', 'Ke7', 'Ke1', 'Ke8']);
    const afterE5 = g.moves[1]!.positionKey;
    expect(g.moves[5]!.positionKey).not.toBe(afterE5);
    expect(g.moves[5]!.positionKey.split(' ')[0]).toBe(afterE5.split(' ')[0]);
  });
});

describe('position key', () => {
  it('includes the en passant square only when a capture is legal', () => {
    const live = play(createGame(), ['e4', 'a6', 'e5', 'd5']);
    expect(live.moves.at(-1)!.positionKey.endsWith(' d6')).toBe(true);
    expect(positionKey(P.enPassantPinned).endsWith(' -')).toBe(true);
    // A double step with no adjacent enemy pawn never records an en passant square.
    expect(play(createGame(), ['e4']).moves[0]!.positionKey.endsWith(' -')).toBe(true);
  });

  it('ignores move counters', () => {
    expect(positionKey('8/8/8/4k3/8/8/8/R3K3 w - - 0 1')).toBe(
      positionKey('8/8/8/4k3/8/8/8/R3K3 w - - 12 40'),
    );
  });
});

describe('fifty- and seventy-five-move rules', () => {
  it('fifty moves without capture or pawn move is claimable', () => {
    const before = createGame(P.fiftyMinusOne);
    expect(getStatus(before).claimable).toBeNull();
    const g = applyMove(before, { from: 'a1', to: 'a2' })!.core;
    expect(getStatus(g)).toMatchObject({
      status: 'playing',
      claimable: 'fifty',
      halfmoveClock: 100,
    });
    expect(getStatus(claimDraw(g)!)).toMatchObject({
      status: 'draw_claimed_fifty',
      reason: 'Draw by the fifty-move rule (claimed)',
    });
  });

  it('seventy-five moves ends the game automatically', () => {
    const g = applyMove(createGame(P.seventyFiveMinusOne), { from: 'a1', to: 'a2' })!.core;
    expect(getStatus(g)).toMatchObject({ status: 'seventy_five_move', isOver: true });
  });

  it('checkmate on the 150th half-move is checkmate, not a draw', () => {
    const g = applyMove(createGame(P.mateOnSeventyFive), { from: 'a1', to: 'a8' })!.core;
    expect(getStatus(g)).toMatchObject({ status: 'checkmate', result: '1-0' });
  });
});

describe('FEN validation', () => {
  it('accepts valid and rejects invalid FEN', () => {
    expect(validateFen(P.castleBoth).ok).toBe(true);
    expect(validateFen('not a fen').ok).toBe(false);
    expect(validateFen('8/8/8/8/8/8/8/8 w - - 0 1').ok).toBe(false);
    expect(() => createGame('rubbish')).toThrow(/Invalid starting position/);
  });
});
