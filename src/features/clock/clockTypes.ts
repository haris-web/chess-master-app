import type { Color } from '@/lib/chess/types';

export type TimeControlCategory =
  'unlimited' | 'bullet' | 'blitz' | 'rapid' | 'classical' | 'custom';

export interface TimeControl {
  /** Stable id, e.g. "blitz-3+2" or "custom-420+5". "unlimited" has no clock. */
  id: string;
  category: TimeControlCategory;
  /** Display label, e.g. "3 + 2". */
  label: string;
  initialMs: number;
  incrementMs: number;
}

export type ClockStatus = 'notStarted' | 'running' | 'paused' | 'flagged';

/**
 * Fully serialisable clock. Time is never counted in ticks: the active side's
 * displayed time is `remaining[active] − (now − turnStartedAt)`.
 */
export interface ClockState {
  initialMs: number;
  incrementMs: number;
  remaining: Record<Color, number>;
  /** Side whose clock is (or will be, on resume) counting down. */
  active: Color;
  /** Monotonic timestamp when the active side's turn started; null unless running. */
  turnStartedAt: number | null;
  status: ClockStatus;
  flagged: Color | null;
}
