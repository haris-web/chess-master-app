import type { Color } from '@/lib/chess/types';

import type { GameStatusInfo, MoveRecord } from './gameTypes';

/** Hook points for sound and haptics (see features/feedback). */
export type GameEvent =
  | { type: 'move'; move: MoveRecord; own: boolean }
  | { type: 'select' }
  | { type: 'illegal' }
  | { type: 'capture'; move: MoveRecord }
  | { type: 'check'; move: MoveRecord }
  | { type: 'lowTime'; color: Color; own: boolean }
  | { type: 'gameEnd'; status: GameStatusInfo };

type Listener = (e: GameEvent) => void;

const listeners = new Set<Listener>();

export const gameEvents = {
  on(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  emit(event: GameEvent): void {
    for (const l of [...listeners]) {
      try {
        l(event);
      } catch (e) {
        console.warn('[gameEvents] listener failed', e);
      }
    }
  },
};

/** Emits move, plus capture/check where they apply. */
export function emitMoveEvents(move: MoveRecord, givesCheck: boolean, own = true): void {
  gameEvents.emit({ type: 'move', move, own });
  if (move.captured) gameEvents.emit({ type: 'capture', move });
  if (givesCheck) gameEvents.emit({ type: 'check', move });
}
