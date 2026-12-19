import type { EngineManager } from '@/features/engine/engineManager';
import type { FallbackLimits, SearchLimits } from '@/features/engine/engineTypes';
import { GameplayActiveError, isGameplayActive } from '@/features/engine/enginePriority';
import { replayGame } from '@/features/game/gameService';
import { positionInfo, uciToMove } from '@/lib/chess/chessAdapter';
import type { Color } from '@/lib/chess/types';

import { gameAccuracy, moveAccuracy } from './accuracyCalculator';
import { analysisKey, loadAnalysis, saveAnalysis } from './analysisCache';
import type {
  Classification,
  DepthPreset,
  EngineKind,
  GameAnalysis,
  MoveAnalysis,
  PositionEval,
} from './analysisTypes';
import { classifyMove } from './moveClassification';
import { positionWinPercent } from './winProbability';

/**
 * Depth presets (Phase 6 brief §2). Stockfish stops at whichever limit comes
 * first; the fallback engine uses its own budget.
 */
export const PRESETS: Record<
  DepthPreset,
  { label: string; limits: SearchLimits; fallback: FallbackLimits }
> = {
  quick: { label: 'Quick', limits: { movetime: 200 }, fallback: { depth: 3, timeMs: 250 } },
  standard: {
    label: 'Standard',
    limits: { depth: 14, movetime: 500 },
    fallback: { depth: 4, timeMs: 600 },
  },
  deep: {
    label: 'Deep',
    limits: { depth: 18, movetime: 1500 },
    fallback: { depth: 5, timeMs: 1500 },
  },
};

export type AnalysisEngine = Pick<EngineManager, 'search' | 'cancel'>;

export interface AnalyseInput {
  gameId: string;
  initialFen: string;
  uciMoves: readonly string[];
}

export interface AnalysisProgress {
  done: number;
  total: number;
  analysis: GameAnalysis;
}

export interface AnalysisJob {
  /** Resolves with the analysis (partial if cancelled). Rejects if gameplay has the engine. */
  promise: Promise<GameAnalysis>;
  cancel: () => void;
}

/** FENs of every position: start + after every ply. Null if the moves do not replay. */
export function positionsOf(initialFen: string, uciMoves: readonly string[]): string[] | null {
  const core = replayGame(initialFen, uciMoves);
  if (!core) return null;
  return [core.initialFen, ...core.moves.map((m) => m.fenAfter)];
}

function terminalOf(fen: string): PositionEval['terminal'] {
  const info = positionInfo(fen);
  if (info.isCheckmate) return 'checkmate';
  if (info.isStalemate || info.isInsufficientMaterial) return 'draw';
  return null;
}

/**
 * Evaluates every position of a game with the shared engine at full strength.
 * Results are cached (and resumed) per game id + engine + preset; the saved
 * game record itself is never touched.
 */
export function analyseGame(
  input: AnalyseInput,
  preset: DepthPreset,
  options: {
    engine: AnalysisEngine;
    engineKind: EngineKind;
    onProgress?: (p: AnalysisProgress) => void;
    now?: () => number;
  },
): AnalysisJob {
  let cancelled = false;
  let currentSearch: number | null = null;
  const cancel = () => {
    cancelled = true;
    if (currentSearch !== null) options.engine.cancel(currentSearch);
  };

  const run = async (): Promise<GameAnalysis> => {
    if (isGameplayActive()) throw new GameplayActiveError();
    const fens = positionsOf(input.initialFen, input.uciMoves);
    if (!fens) throw new Error('The moves of this game do not replay');
    const key = analysisKey(input.gameId, options.engineKind, preset);
    const cached = loadAnalysis(key);
    const sameGame =
      cached &&
      cached.initialFen === input.initialFen &&
      cached.uciMoves.join(' ') === input.uciMoves.join(' ');
    let analysis: GameAnalysis =
      sameGame && cached
        ? cached
        : {
            key,
            gameId: input.gameId,
            engine: options.engineKind,
            preset,
            initialFen: input.initialFen,
            uciMoves: [...input.uciMoves],
            positions: fens.map(() => null),
            complete: false,
            createdAt: (options.now ?? Date.now)(),
          };
    const total = fens.length;
    const doneCount = () => analysis.positions.filter((p) => p !== null).length;
    options.onProgress?.({ done: doneCount(), total, analysis });
    if (analysis.complete) return analysis;

    const { limits, fallback } = PRESETS[preset];
    for (let i = 0; i < total; i++) {
      if (cancelled) break;
      if (analysis.positions[i]) continue;
      if (isGameplayActive()) break;
      const fen = fens[i]!;
      const terminal = terminalOf(fen);
      let evaluation: PositionEval;
      if (terminal) {
        evaluation = { fen, score: null, terminal, bestmove: null, pv: [], depth: 0 };
      } else {
        const { id, promise } = options.engine.search({
          fen,
          limits,
          strength: { mode: 'full' },
          multipv: 1,
          fallback,
        });
        currentSearch = id;
        try {
          const res = await promise;
          const line = res.lines[0];
          evaluation = {
            fen,
            score: line?.score ?? { type: 'cp', value: 0 },
            terminal: null,
            bestmove: res.bestmove,
            pv: line?.pv ?? (res.bestmove ? [res.bestmove] : []),
            depth: line?.depth ?? 0,
          };
        } catch (e) {
          if (cancelled) break;
          throw e;
        } finally {
          currentSearch = null;
        }
      }
      const positions = [...analysis.positions];
      positions[i] = evaluation;
      analysis = { ...analysis, positions };
      saveAnalysis(analysis);
      options.onProgress?.({ done: doneCount(), total, analysis });
    }
    analysis = { ...analysis, complete: analysis.positions.every((p) => p !== null) };
    saveAnalysis(analysis);
    return analysis;
  };

  return { promise: run(), cancel };
}

// ---- Summary ----------------------------------------------------------------

export interface MissedOpportunity {
  ply: number;
  color: Color;
  san: string;
  bestSan: string | null;
}

export interface AnalysisSummary {
  moves: (MoveAnalysis | null)[];
  accuracy: Record<Color, number | null>;
  counts: Record<Color, Record<Classification, number>>;
  missed: MissedOpportunity[];
  /** White win % per position (null where not analysed). */
  winSeries: (number | null)[];
}

const emptyCounts = (): Record<Classification, number> => ({
  best: 0,
  excellent: 0,
  good: 0,
  inaccuracy: 0,
  mistake: 0,
  blunder: 0,
});

/** SAN of a UCI move in a position, or null. */
export function sanOf(fen: string, uci: string | null): string | null {
  if (!uci) return null;
  return uciToMove(fen, uci)?.san ?? null;
}

/**
 * A missed opportunity: the opponent's previous move was a Mistake or Blunder
 * and this move gave back at least 10 % of the chance it created.
 */
export const MISSED_MIN_LOSS = 10;

export function summarise(analysis: GameAnalysis): AnalysisSummary {
  const fens = positionsOf(analysis.initialFen, analysis.uciMoves) ?? [];
  const moves: (MoveAnalysis | null)[] = analysis.uciMoves.map((uci, i) => {
    const before = analysis.positions[i];
    const after = analysis.positions[i + 1];
    const fen = fens[i]!;
    const color: Color = fen.split(' ')[1] === 'w' ? 'w' : 'b';
    const san = sanOf(fen, uci) ?? uci;
    if (!before || !after) return null;
    const c = classifyMove({ before, after, mover: color, played: uci });
    return {
      ply: i + 1,
      uci,
      san,
      color,
      classification: c.classification,
      label: c.label,
      loss: c.loss,
      winBefore: c.winBefore,
      winAfter: c.winAfter,
      accuracy: moveAccuracy(c.loss),
      bestUci: before.bestmove,
      bestSan: sanOf(fen, before.bestmove),
    };
  });
  const winSeries = analysis.positions.map((p) => (p ? positionWinPercent(p) : null));
  const counts = { w: emptyCounts(), b: emptyCounts() };
  for (const m of moves) if (m) counts[m.color][m.classification]++;
  const complete = moves.every((m) => m !== null);
  const accuracy = complete
    ? gameAccuracy(
        moves.map((m) => ({ color: m!.color, accuracy: m!.accuracy })),
        winSeries.map((w) => w ?? 50),
      )
    : { w: null, b: null };
  const missed: MissedOpportunity[] = [];
  for (let i = 1; i < moves.length; i++) {
    const prev = moves[i - 1];
    const m = moves[i];
    if (!prev || !m) continue;
    const punished = prev.classification === 'mistake' || prev.classification === 'blunder';
    if (punished && m.loss >= MISSED_MIN_LOSS) {
      missed.push({ ply: m.ply, color: m.color, san: m.san, bestSan: m.bestSan });
    }
  }
  return { moves, accuracy, counts, missed, winSeries };
}
