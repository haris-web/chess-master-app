export interface PuzzleSource {
  origin: string;
  engine: string;
  generated: string;
}

export interface Puzzle {
  id: string;
  /** Position with the solver to move. */
  fen: string;
  /** The opponent's move that led to the position (highlighted), UCI. */
  lastMove: string | null;
  /** Solution in UCI: solver, opponent, solver, … always ending on a solver move. */
  moves: string[];
  /** Estimated difficulty (see D-021). */
  rating: number;
  themes: string[];
  /** Number of solver moves. */
  nbMoves: number;
  source: PuzzleSource;
}

export interface PuzzleAttempt {
  id: string;
  solved: boolean;
  /** Hint or solution shown: not counted as solved for rating. */
  assisted: boolean;
  ratingBefore: number;
  ratingAfter: number;
  at: number;
}

export type MoveVerdict =
  { kind: 'correct'; reply: string | null } | { kind: 'solved' } | { kind: 'wrong' };

export const THEME_LABELS: Record<string, string> = {
  mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2',
  mateIn3: 'Mate in 3',
  mateIn4: 'Mate in 4',
  advantage: 'Win material',
  oneMove: 'One move',
  short: 'Short',
  long: 'Long',
  opening: 'Opening',
  middlegame: 'Middlegame',
  endgame: 'Endgame',
  promotion: 'Promotion',
  check: 'Check',
  quietMove: 'Quiet move',
  capture: 'Capture',
  castling: 'Castling',
};
