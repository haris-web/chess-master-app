import type { FallbackLimits, SearchLimits, StrengthSetting, UciOption } from './engineTypes';
import { clampToOption } from './uciProtocol';

export interface DifficultyLevel {
  level: number;
  name: string;
  description: string;
  strength: StrengthSetting;
  limits: SearchLimits;
  fallback: FallbackLimits;
}

/**
 * Eight levels that change real engine parameters. Levels 1–3 use Stockfish's
 * Skill Level with shallow depth caps; 4–7 use UCI_LimitStrength + UCI_Elo;
 * level 8 is full strength. Values are clamped to the options the engine advertises.
 */
export const DIFFICULTY_LEVELS: readonly DifficultyLevel[] = [
  {
    level: 1,
    name: 'Beginner',
    description: 'Just learning the moves. Blunders often.',
    strength: { mode: 'skill', skill: 0 },
    limits: { depth: 1, movetime: 50 },
    fallback: { depth: 1, timeMs: 200 },
  },
  {
    level: 2,
    name: 'Easy',
    description: 'Knows the basics, misses simple tactics.',
    strength: { mode: 'skill', skill: 3 },
    limits: { depth: 2, movetime: 100 },
    fallback: { depth: 1, timeMs: 300 },
  },
  {
    level: 3,
    name: 'Casual',
    description: 'A relaxed club-night opponent.',
    strength: { mode: 'skill', skill: 6 },
    limits: { depth: 4, movetime: 200 },
    fallback: { depth: 2, timeMs: 500 },
  },
  {
    level: 4,
    name: 'Intermediate',
    description: 'Around 1400. Punishes loose pieces.',
    strength: { mode: 'elo', elo: 1400 },
    limits: { movetime: 300 },
    fallback: { depth: 3, timeMs: 800 },
  },
  {
    level: 5,
    name: 'Advanced',
    description: 'Around 1700. Solid and tactical.',
    strength: { mode: 'elo', elo: 1700 },
    limits: { movetime: 500 },
    fallback: { depth: 3, timeMs: 1200 },
  },
  {
    level: 6,
    name: 'Strong',
    description: 'Around 2000. A strong club player.',
    strength: { mode: 'elo', elo: 2000 },
    limits: { movetime: 800 },
    fallback: { depth: 4, timeMs: 1600 },
  },
  {
    level: 7,
    name: 'Expert',
    description: 'Around 2400. Master-level play.',
    strength: { mode: 'elo', elo: 2400 },
    limits: { movetime: 1200 },
    fallback: { depth: 5, timeMs: 2200 },
  },
  {
    level: 8,
    name: 'Master',
    description: 'Full-strength Stockfish.',
    strength: { mode: 'full' },
    limits: { movetime: 2000 },
    fallback: { depth: 6, timeMs: 3000 },
  },
];

export const MIN_LEVEL = 1;
export const MAX_LEVEL = DIFFICULTY_LEVELS.length;

export function getLevel(level: number): DifficultyLevel {
  const clamped = Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.round(level)));
  return DIFFICULTY_LEVELS[clamped - 1]!;
}

/** Strong fixed setting for hints, independent of the opponent's level. */
export const HINT_SEARCH = {
  strength: { mode: 'full' } as StrengthSetting,
  limits: { movetime: 1000 } as SearchLimits,
  fallback: { depth: 5, timeMs: 1500 } as FallbackLimits,
};

/** Minimum time the "thinking" indicator stays visible (UI timing only). */
export const MIN_THINKING_DISPLAY_MS = 400;

export type OptionMap = ReadonlyMap<string, UciOption>;

/**
 * UCI options for a strength setting, in the order they must be sent. Every
 * mode sets both Skill Level and UCI_LimitStrength so switching modes never
 * leaves a stale limit behind.
 */
export function strengthOptions(
  strength: StrengthSetting,
  advertised: OptionMap,
): [string, string][] {
  const skillOpt = advertised.get('Skill Level');
  const eloOpt = advertised.get('UCI_Elo');
  const maxSkill = skillOpt?.max ?? 20;
  switch (strength.mode) {
    case 'skill':
      return [
        ['UCI_LimitStrength', 'false'],
        ['Skill Level', String(clampToOption(Math.round(strength.skill), skillOpt))],
      ];
    case 'elo':
      return [
        ['Skill Level', String(maxSkill)],
        ['UCI_LimitStrength', 'true'],
        ['UCI_Elo', String(clampToOption(Math.round(strength.elo), eloOpt))],
      ];
    case 'full':
      return [
        ['UCI_LimitStrength', 'false'],
        ['Skill Level', String(maxSkill)],
      ];
  }
}
