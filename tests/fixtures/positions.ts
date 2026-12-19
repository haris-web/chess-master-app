/** Hand-checked positions for rule tests. */
export const P = {
  castleBoth: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',
  castleNoRights: 'r3k2r/8/8/8/8/8/8/R3K2R w - - 0 1',
  castleBlocked: 'r3k2r/8/8/8/8/8/8/R3KB1R w KQkq - 0 1',
  /** Black rook on e8 gives check: no castling either side. */
  castleInCheck: '4r1k1/8/8/8/8/8/8/R3K2R w KQ - 0 1',
  /** f1 attacked by the f8 rook: kingside passes through check. */
  castleThroughCheck: '5rk1/8/8/8/8/8/8/R3K2R w KQ - 0 1',
  /** g1 attacked by the g8 rook: kingside lands in check. */
  castleIntoCheck: '6rk/8/8/8/8/8/8/R3K2R w KQ - 0 1',
  /** Only b1 attacked: queenside is still legal (king never crosses b1). */
  castleB1Attacked: '1r4k1/8/8/8/8/8/8/R3K2R w KQ - 0 1',
  /** White pawn b5 may not capture en passant: the h5 rook would then attack the a5 king. */
  enPassantPinned: '8/8/8/KPp4r/8/8/8/7k w - c6 0 2',
  promotion: '8/P6k/8/8/8/8/8/K7 w - - 0 1',
  promotionCapture: '1r5k/P7/8/8/8/8/8/K7 w - - 0 1',
  stalemate: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1',
  insufficientKB: '8/8/8/4k3/8/8/8/4KB2 w - - 0 1',
  insufficientKK: '8/8/8/4k3/8/8/8/4K3 w - - 0 1',
  sufficientKR: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
  fiftyMinusOne: '8/8/8/4k3/8/8/8/R3K3 w - - 99 60',
  seventyFiveMinusOne: '8/8/8/4k3/8/8/8/R3K3 w - - 149 100',
  /** Ra8# is checkmate even though it is also the 150th half-move. */
  mateOnSeventyFive: '7k/8/6K1/8/8/8/8/R7 w - - 149 100',
  /** White king attacked along the first rank by the a1 rook. */
  inCheckRank: '4k3/8/8/8/8/8/8/r3K2N w - - 0 1',
  kingVsRook: '4k3/8/8/8/8/8/3r4/4K3 w - - 0 1',
  blackToMove: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
} as const;

export const FOOLS_MATE = ['f3', 'e5', 'g4', 'Qh4#'];
export const KNIGHT_SHUFFLE = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
