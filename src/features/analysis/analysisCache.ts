import { readJSON, removeKey, writeJSON, listKeys } from '@/lib/storage/storage';

import type { DepthPreset, EngineKind, GameAnalysis } from './analysisTypes';

/**
 * Analysis results live apart from saved games (Section 8C: analysis never
 * modifies a saved game record). Key: game id + engine type + depth preset.
 */
export const ANALYSIS_PREFIX = 'analysis:';

export function analysisKey(gameId: string, engine: EngineKind, preset: DepthPreset): string {
  return `${gameId}|${engine}|${preset}`;
}

export function loadAnalysis(key: string): GameAnalysis | null {
  const a = readJSON<GameAnalysis>(ANALYSIS_PREFIX + key);
  if (!a || a.key !== key || !Array.isArray(a.positions) || !Array.isArray(a.uciMoves)) return null;
  return a;
}

export function saveAnalysis(a: GameAnalysis): void {
  writeJSON(ANALYSIS_PREFIX + a.key, a);
}

/** Drops every cached analysis of a game (used when the game is deleted). */
export function deleteAnalysesFor(gameId: string): void {
  for (const k of listKeys()) {
    if (k.startsWith(`${ANALYSIS_PREFIX}${gameId}|`)) removeKey(k);
  }
}

/** Best cached analysis for a game: complete before partial, deeper before quicker. */
export function findAnalysis(gameId: string, engine: EngineKind): GameAnalysis | null {
  const presets: DepthPreset[] = ['deep', 'standard', 'quick'];
  let partial: GameAnalysis | null = null;
  for (const p of presets) {
    const a = loadAnalysis(analysisKey(gameId, engine, p));
    if (a?.complete) return a;
    if (a && !partial) partial = a;
  }
  return partial;
}
