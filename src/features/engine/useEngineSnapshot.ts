import { useSyncExternalStore } from 'react';

import { engine } from './engine';
import type { EngineSnapshot } from './engineManager';

/** Live engine state (ready / thinking / fallback…) for the UI. */
export function useEngineSnapshot(): EngineSnapshot {
  return useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
}
