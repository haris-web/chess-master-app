import type { Color } from '@/lib/chess/types';

import type { Players } from './gameTypes';

export type ColorChoice = 'w' | 'b' | 'random';

export interface ComputerGameConfig {
  humanColor: Color;
  /** What the user picked; Random is rolled again on rematch. */
  choice: ColorChoice;
  level: number;
}

export function computerPlayers(humanColor: Color, level: number): Players {
  const bot = `Computer · Level ${level}`;
  return humanColor === 'w' ? { white: 'You', black: bot } : { white: bot, black: 'You' };
}

export function resolveColor(choice: ColorChoice, random: () => number = Math.random): Color {
  if (choice === 'random') return random() < 0.5 ? 'w' : 'b';
  return choice;
}

/**
 * Rematch colours: a fixed choice swaps sides; Random rolls again (D-015).
 */
export function rematchConfig(
  prev: ComputerGameConfig,
  random: () => number = Math.random,
): ComputerGameConfig {
  if (prev.choice === 'random') return { ...prev, humanColor: resolveColor('random', random) };
  const humanColor: Color = prev.humanColor === 'w' ? 'b' : 'w';
  return { ...prev, choice: humanColor, humanColor };
}
