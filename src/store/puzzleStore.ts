import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { puzzleRatingAfter } from '@/features/puzzles/puzzleService';
import type { Puzzle, PuzzleAttempt } from '@/features/puzzles/puzzleTypes';
import { StorageKeys, zustandStorage } from '@/lib/storage/storage';

import { useStatsStore } from './statsStore';

export const PUZZLE_START_RATING = 1200;
export const HISTORY_KEPT = 300;

export interface PuzzleState {
  rating: number;
  /** Newest last. */
  history: PuzzleAttempt[];
  /** Day key of the last solved daily puzzle. */
  dailySolvedOn: string | null;
}

export interface PuzzleActions {
  /** Records the first finished attempt at a puzzle; retries are not re-rated. */
  recordAttempt: (p: Puzzle, solved: boolean, assisted: boolean, now?: number) => PuzzleAttempt;
  markDailySolved: (key: string) => void;
  resetPuzzles: () => void;
}

const defaults = (): PuzzleState => ({
  rating: PUZZLE_START_RATING,
  history: [],
  dailySolvedOn: null,
});

export const usePuzzleStore = create<PuzzleState & PuzzleActions>()(
  persist(
    (set, get) => ({
      ...defaults(),
      recordAttempt: (p, solved, assisted, now = Date.now()) => {
        const s = get();
        const success = solved && !assisted;
        const ratingAfter = puzzleRatingAfter(s.rating, p.rating, success, s.history.length);
        const attempt: PuzzleAttempt = {
          id: p.id,
          solved,
          assisted,
          ratingBefore: s.rating,
          ratingAfter,
          at: now,
        };
        set({ rating: ratingAfter, history: [...s.history, attempt].slice(-HISTORY_KEPT) });
        useStatsStore.getState().recordPuzzle(success);
        return attempt;
      },
      markDailySolved: (key) => set({ dailySolvedOn: key }),
      resetPuzzles: () => set(defaults()),
    }),
    {
      name: StorageKeys.puzzles,
      version: 1,
      storage: createJSONStorage(() => zustandStorage),
      partialize: ({ rating, history, dailySolvedOn }): PuzzleState => ({
        rating,
        history,
        dailySolvedOn,
      }),
      migrate: (persisted) => ({ ...defaults(), ...(persisted as Partial<PuzzleState>) }),
    },
  ),
);
