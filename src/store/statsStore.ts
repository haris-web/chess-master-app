import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { StorageKeys, zustandStorage } from '@/lib/storage/storage';

export interface ResultTally {
  wins: number;
  losses: number;
  draws: number;
}

export interface StatsState {
  /** Local rating; not a FIDE or online rating (see DECISIONS D-022). */
  rating: number;
  /** Games that changed the rating (K factor is higher for the first 20). */
  ratedGames: number;
  bestRating: number;
  /** Your results: games vs the computer and on Wi-Fi (games with a "you"). */
  totals: ResultTally;
  vsComputer: ResultTally;
  lan: ResultTally;
  /** Pass and play: wins = White won, losses = Black won. */
  passAndPlay: ResultTally;
  /** Results against each computer level ("1"…"8"). */
  byLevel: Record<string, ResultTally>;
  /** Every counted game (including pass and play). */
  gamesCounted: number;
  /** Full moves over all counted games. */
  totalMoves: number;
  puzzlesSolved: number;
  puzzlesFailed: number;
  puzzleStreak: number;
  bestPuzzleStreak: number;
  /** Ids of games already counted, newest last (so a game is never counted twice). */
  recordedIds: string[];
}

export type Outcome = 'win' | 'loss' | 'draw';

export interface RecordGameInput {
  id: string;
  kind: 'computer' | 'lan' | 'friend';
  /** For pass and play: White's outcome. */
  outcome: Outcome;
  fullMoves: number;
  level: number | null;
  /** Opponent rating for the rating update; null = not rated (pass and play). */
  opponentRating: number | null;
}

export interface StatsActions {
  resetStats: () => void;
  recordGame: (input: RecordGameInput) => boolean;
  recordPuzzle: (solved: boolean) => void;
}

export const INITIAL_RATING = 1200;
export const RATING_FLOOR = 100;
export const RECORDED_IDS_KEPT = 1000;

const emptyTally = (): ResultTally => ({ wins: 0, losses: 0, draws: 0 });

export const defaultStats = (): StatsState => ({
  rating: INITIAL_RATING,
  ratedGames: 0,
  bestRating: INITIAL_RATING,
  totals: emptyTally(),
  vsComputer: emptyTally(),
  lan: emptyTally(),
  passAndPlay: emptyTally(),
  byLevel: {},
  gamesCounted: 0,
  totalMoves: 0,
  puzzlesSolved: 0,
  puzzlesFailed: 0,
  puzzleStreak: 0,
  bestPuzzleStreak: 0,
  recordedIds: [],
});

export function gamesPlayed(t: ResultTally): number {
  return t.wins + t.losses + t.draws;
}

/** Win percentage rounded to an integer, or null when no games were played. */
export function winRate(t: ResultTally): number | null {
  const n = gamesPlayed(t);
  return n === 0 ? null : Math.round((t.wins / n) * 100);
}

/** Elo expected score. */
export function expectedScore(rating: number, opponent: number): number {
  return 1 / (1 + 10 ** ((opponent - rating) / 400));
}

/** Elo update: K = 40 for the first 20 rated games, then 20. Floor 100. */
export function ratingAfter(
  rating: number,
  opponent: number,
  outcome: Outcome,
  ratedGames: number,
): number {
  const score = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
  const k = ratedGames < 20 ? 40 : 20;
  return Math.max(RATING_FLOOR, Math.round(rating + k * (score - expectedScore(rating, opponent))));
}

const add = (t: ResultTally, o: Outcome): ResultTally => ({
  wins: t.wins + (o === 'win' ? 1 : 0),
  losses: t.losses + (o === 'loss' ? 1 : 0),
  draws: t.draws + (o === 'draw' ? 1 : 0),
});

export const useStatsStore = create<StatsState & StatsActions>()(
  persist(
    (set, get) => ({
      ...defaultStats(),
      resetStats: () => set(defaultStats()),
      recordGame: (input) => {
        const s = get();
        if (s.recordedIds.includes(input.id)) return false;
        const patch: Partial<StatsState> = {
          recordedIds: [...s.recordedIds, input.id].slice(-RECORDED_IDS_KEPT),
          gamesCounted: s.gamesCounted + 1,
          totalMoves: s.totalMoves + input.fullMoves,
        };
        if (input.kind === 'friend') {
          patch.passAndPlay = add(s.passAndPlay, input.outcome);
        } else {
          patch.totals = add(s.totals, input.outcome);
          if (input.kind === 'computer') {
            patch.vsComputer = add(s.vsComputer, input.outcome);
            if (input.level !== null) {
              const key = String(input.level);
              patch.byLevel = {
                ...s.byLevel,
                [key]: add(s.byLevel[key] ?? emptyTally(), input.outcome),
              };
            }
          } else {
            patch.lan = add(s.lan, input.outcome);
          }
          if (input.opponentRating !== null) {
            const rating = ratingAfter(s.rating, input.opponentRating, input.outcome, s.ratedGames);
            patch.rating = rating;
            patch.ratedGames = s.ratedGames + 1;
            patch.bestRating = Math.max(s.bestRating, rating);
          }
        }
        set(patch);
        return true;
      },
      recordPuzzle: (solved) => {
        const s = get();
        if (solved) {
          const streak = s.puzzleStreak + 1;
          set({
            puzzlesSolved: s.puzzlesSolved + 1,
            puzzleStreak: streak,
            bestPuzzleStreak: Math.max(s.bestPuzzleStreak, streak),
          });
        } else {
          set({ puzzlesFailed: s.puzzlesFailed + 1, puzzleStreak: 0 });
        }
      },
    }),
    {
      name: StorageKeys.stats,
      version: 2,
      storage: createJSONStorage(() => zustandStorage),
      partialize: ({ resetStats: _r, recordGame: _g, recordPuzzle: _p, ...state }): StatsState =>
        state,
      migrate: (persisted) => ({ ...defaultStats(), ...(persisted as Partial<StatsState>) }),
    },
  ),
);
