import type { Score } from '@/features/engine/engineTypes';
import type { Color } from '@/lib/chess/types';

export type Classification = 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export const CLASSIFICATIONS: Classification[] = [
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'blunder',
];

export const CLASSIFICATION_LABELS: Record<Classification, string> = {
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

export type MateLabel = 'Missed mate' | 'Allows mate';

export type EngineKind = 'stockfish' | 'fallback';
export type DepthPreset = 'quick' | 'standard' | 'deep';

/** Engine verdict on one position. Scores are from White's perspective. */
export interface PositionEval {
  fen: string;
  /** Null for a finished position (checkmate, stalemate, insufficient material). */
  score: Score | null;
  /** Set for finished positions instead of a score. */
  terminal: 'checkmate' | 'draw' | null;
  bestmove: string | null;
  pv: string[];
  depth: number;
}

export interface MoveAnalysis {
  /** 1-based ply of this move. */
  ply: number;
  uci: string;
  san: string;
  color: Color;
  classification: Classification;
  label: MateLabel | null;
  /** Win % lost by the mover (their perspective), ≥ 0. */
  loss: number;
  winBefore: number;
  winAfter: number;
  accuracy: number;
  bestUci: string | null;
  bestSan: string | null;
}

export interface GameAnalysis {
  key: string;
  gameId: string;
  engine: EngineKind;
  preset: DepthPreset;
  initialFen: string;
  uciMoves: string[];
  /** One entry per position (start + after every ply); null where not analysed yet. */
  positions: (PositionEval | null)[];
  complete: boolean;
  createdAt: number;
}
