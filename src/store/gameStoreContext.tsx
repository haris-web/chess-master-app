import { createContext, useContext, type ReactNode } from 'react';
import { useStore } from 'zustand';

import { useGameStore, type GameStore, type GameStoreApi } from './gameStore';

/**
 * Which game store the board components read. Defaults to the app's game
 * store; the analysis board and game review provide their own instance so
 * they never touch a game in progress or the resume slot.
 */
const GameStoreContext = createContext<GameStoreApi>(useGameStore);

export function GameStoreProvider({
  store,
  children,
}: {
  store: GameStoreApi;
  children: ReactNode;
}) {
  return <GameStoreContext.Provider value={store}>{children}</GameStoreContext.Provider>;
}

export function useBoardStoreApi(): GameStoreApi {
  return useContext(GameStoreContext);
}

export function useBoardStore<T>(selector: (s: GameStore) => T): T {
  return useStore(useContext(GameStoreContext), selector);
}
