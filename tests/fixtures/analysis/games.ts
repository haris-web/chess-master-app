/** Fixture games for the real-engine analysis tests (Phase 6 brief §10). */
export const SCHOLARS_MATE = {
  name: "Scholar's mate",
  uci: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'],
  // 3...Nf6 (ply 6) allows mate; 4.Qxf7# (ply 7) is the mating move.
  expected: {
    6: { classification: 'blunder', label: 'Allows mate' },
    7: { classification: 'best' },
  },
} as const;

export const HANGING_QUEEN = {
  name: 'Queen left hanging',
  // 1.e4 e5 2.Nf3 Qh4?? (attacked by the knight, free) 3.Nxh4
  uci: ['e2e4', 'e7e5', 'g1f3', 'd8h4', 'f3h4'],
  expected: { 4: { classification: 'blunder' } },
} as const;

/** Ruy Lopez, Closed (a main line played at master level). */
export const QUIET_OPENING = {
  name: 'Ruy Lopez main line',
  uci: [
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
    'a4b3',
    'd7d6',
    'c2c3',
    'e8g8',
  ],
} as const;
