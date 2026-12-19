import type { Square } from '@/lib/chess/types';

export type EngineState = 'idle' | 'initialising' | 'ready' | 'thinking' | 'failed' | 'fallback';

/** Engine score. `value` is centipawns for 'cp' and moves-to-mate for 'mate'. */
export type Score = { type: 'cp'; value: number } | { type: 'mate'; value: number };

export interface UciScore {
  type: 'cp' | 'mate';
  value: number;
  bound?: 'lower' | 'upper';
}

export interface UciInfo {
  depth?: number;
  seldepth?: number;
  multipv?: number;
  /** Side-to-move relative, exactly as the engine reported it. */
  score?: UciScore;
  nodes?: number;
  nps?: number;
  time?: number;
  pv?: string[];
}

export interface UciOption {
  name: string;
  type: 'spin' | 'check' | 'combo' | 'button' | 'string';
  default?: string;
  min?: number;
  max?: number;
  vars?: string[];
}

export interface SearchLimits {
  depth?: number;
  movetime?: number;
  nodes?: number;
}

/** How strong the engine plays. Converted to UCI options by difficultyConfig. */
export type StrengthSetting =
  { mode: 'skill'; skill: number } | { mode: 'elo'; elo: number } | { mode: 'full' };

export interface FallbackLimits {
  depth: number;
  timeMs: number;
}

export interface SearchRequest {
  /** Position to search. Also used to validate the engine's answer. */
  fen: string;
  /** Optional game history so the engine sees repetitions: start FEN + UCI moves to `fen`. */
  history?: { initialFen: string; moves: string[] };
  limits: SearchLimits;
  strength: StrengthSetting;
  multipv?: number;
  /** Limits for the fallback engine when Stockfish is unavailable. */
  fallback?: FallbackLimits;
  /** Streams principal variations while searching (analysis). */
  onInfo?: (lines: EngineLine[]) => void;
}

/** One principal variation. Scores are normalised to White's perspective. */
export interface EngineLine {
  multipv: number;
  depth: number;
  score: Score;
  pv: string[];
}

export interface SearchResult {
  requestId: number;
  /** UCI move, or null when the side to move has no legal moves. */
  bestmove: string | null;
  ponder?: string;
  lines: EngineLine[];
  source: 'stockfish' | 'fallback';
}

export interface EngineTransportHandlers {
  onLine: (line: string) => void;
  onError: (message: string) => void;
}

/** A way to talk UCI to a Stockfish process (WebView worker in the app, Node in tests). */
export interface EngineTransport {
  start(handlers: EngineTransportHandlers): void;
  send(line: string): void;
  /** Tears the engine down; the transport may be started again afterwards. */
  stop(): void;
}

export interface HintResult {
  from: Square;
  to: Square;
  uci: string;
  san: string;
  /** White-perspective score of the position after the best move is found. */
  score: Score | null;
}
