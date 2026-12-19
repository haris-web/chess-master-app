import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useGameStore } from '@/store/gameStore';

import {
  clearCurrentGame,
  loadCurrentGame,
  saveCurrentGame,
  saveGameToList,
  type GameDocument,
} from './gamePersistence';
import { recordFinishedGame } from './statsService';

export const AUTO_SAVE_DEBOUNCE_MS = 300;

/**
 * Writes the game in the store now. Unfinished games go to the current-game
 * slot; finished games go to the saved list and leave the slot.
 */
export function persistGameNow(): void {
  const s = useGameStore.getState();
  // Wi-Fi games cannot be continued alone, so they never use the resume slot.
  // They go straight to the list, marked abandoned until they finish (an app
  // kill mid-game leaves them abandoned, still reviewable and exportable).
  if (s.mode === 'lan') {
    if (s.core.moves.length > 0) {
      const doc = { ...s.snapshot(), abandoned: !s.status.isOver };
      saveGameToList(doc);
      if (s.status.isOver) recordFinishedGame(doc);
    }
    return;
  }
  if (s.status.isOver) {
    const doc = s.snapshot();
    saveGameToList(doc);
    clearCurrentGame();
    recordFinishedGame(doc);
    return;
  }
  if (s.core.moves.length === 0) {
    // Nothing worth keeping yet (e.g. undone back to the start).
    clearCurrentGame();
    return;
  }
  saveCurrentGame(s.snapshot());
}

/**
 * Saves the unfinished game in the slot as abandoned (result "*") and frees
 * the slot. Used when a new game replaces it.
 */
export function abandonCurrentGame(): void {
  const doc = loadCurrentGame();
  if (!doc) return;
  const abandoned: GameDocument = { ...doc, abandoned: true };
  saveGameToList(abandoned);
  clearCurrentGame();
}

/**
 * Auto-saves after every change that matters (moves, undo, redo, pause, draw
 * offers, game end), debounced; immediately when the app goes to the
 * background and when the game screen closes.
 */
export function startAutoSave(): () => void {
  {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let dirty = false;
    const flush = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (!dirty) return;
      dirty = false;
      persistGameNow();
    };
    const unsubscribe = useGameStore.subscribe((s, prev) => {
      if (s.revision === prev.revision && s.gameId === prev.gameId) return;
      if (s.gameId !== prev.gameId && s.core.moves.length === 0) return;
      dirty = true;
      if (timer) clearTimeout(timer);
      // Game end is saved without waiting.
      if (s.status.isOver && !prev.status.isOver) {
        flush();
        return;
      }
      timer = setTimeout(flush, AUTO_SAVE_DEBOUNCE_MS);
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        useGameStore.getState().pause();
        dirty = true;
        flush();
      }
    });
    return () => {
      unsubscribe();
      sub.remove();
      flush();
    };
  }
}

/** Hook form of startAutoSave for game screens. */
export function useAutoSave(): void {
  useEffect(() => startAutoSave(), []);
}
