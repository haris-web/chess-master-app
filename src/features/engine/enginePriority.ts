/**
 * Gameplay has priority over analysis: while a vs Computer or Wi-Fi game is in
 * progress on screen, analysis requests are refused (Phase 6 brief, §2).
 */
let gameplayHolders = 0;

export function holdGameplay(): () => void {
  gameplayHolders++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    gameplayHolders--;
  };
}

export function isGameplayActive(): boolean {
  return gameplayHolders > 0;
}

export class GameplayActiveError extends Error {
  constructor() {
    super('Analysis is paused while a game against the computer or on Wi-Fi is in progress.');
  }
}
