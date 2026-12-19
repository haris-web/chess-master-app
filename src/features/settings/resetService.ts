import { clearAll } from '@/lib/storage/storage';
import { usePuzzleStore } from '@/store/puzzleStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useStatsStore } from '@/store/statsStore';

/** Clears statistics, the local rating and puzzle progress (rating, history). */
export function resetStatistics(): void {
  useStatsStore.getState().resetStats();
  usePuzzleStore.getState().resetPuzzles();
}

/** Restores default settings; onboarding stays completed. */
export function resetSettings(): void {
  useSettingsStore.getState().resetSettings();
}

/**
 * Wipes every persisted key (settings, stats, games, puzzles) and returns the
 * in-memory stores to first-launch state, so onboarding shows again.
 */
export function resetAllData(): void {
  clearAll();
  useStatsStore.getState().resetStats();
  usePuzzleStore.getState().resetPuzzles();
  useSettingsStore.getState().resetToFirstLaunch();
}
