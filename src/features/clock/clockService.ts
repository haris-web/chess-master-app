import { boardOf } from '@/lib/chess/chessAdapter';
import type { Color } from '@/lib/chess/types';

import type { ClockState, TimeControl } from './clockTypes';

/**
 * Pure clock logic. Every function takes `now` (a monotonic millisecond
 * timestamp) so tests can drive time directly. See D-015 for the rules.
 */

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

export function createClock(tc: TimeControl): ClockState {
  return {
    initialMs: tc.initialMs,
    incrementMs: tc.incrementMs,
    remaining: { w: tc.initialMs, b: tc.initialMs },
    active: 'w',
    turnStartedAt: null,
    status: 'notStarted',
    flagged: null,
  };
}

/** Time left for `color` at `now` (never negative). */
export function timeLeft(clock: ClockState, color: Color, now: number): number {
  const base = clock.remaining[color];
  if (clock.status !== 'running' || clock.active !== color || clock.turnStartedAt === null) {
    return Math.max(0, base);
  }
  return Math.max(0, base - (now - clock.turnStartedAt));
}

/** Milliseconds until the running side flags; null when no clock is running. */
export function msUntilFlag(clock: ClockState, now: number): number | null {
  if (clock.status !== 'running') return null;
  return timeLeft(clock, clock.active, now);
}

/** Marks the active side flagged if its time ran out. Returns the same object when nothing changed. */
export function checkFlag(clock: ClockState, now: number): ClockState {
  if (clock.status !== 'running') return clock;
  if (timeLeft(clock, clock.active, now) > 0) return clock;
  return {
    ...clock,
    remaining: { ...clock.remaining, [clock.active]: 0 },
    status: 'flagged',
    flagged: clock.active,
    turnStartedAt: null,
  };
}

/**
 * Applies a completed move by `mover`.
 * - No clock runs before White's first move; that move starts Black's clock
 *   without deducting time or adding an increment.
 * - Otherwise: subtract elapsed time, flag if it reached zero (the move then
 *   does not count), add the Fischer increment to the mover, switch sides.
 */
export function applyMoveToClock(clock: ClockState, mover: Color, now: number): ClockState {
  if (clock.status === 'flagged') return clock;
  if (clock.status === 'notStarted') {
    return { ...clock, active: other(mover), turnStartedAt: now, status: 'running' };
  }
  if (clock.status === 'paused') {
    // A move while paused cannot happen through the UI; keep the time unchanged.
    return {
      ...clock,
      remaining: { ...clock.remaining, [mover]: clock.remaining[mover] + clock.incrementMs },
      active: other(mover),
    };
  }
  const flagged = checkFlag(clock, now);
  if (flagged.status === 'flagged') return flagged;
  const left = timeLeft(clock, mover, now);
  return {
    ...clock,
    remaining: { ...clock.remaining, [mover]: left + clock.incrementMs },
    active: other(mover),
    turnStartedAt: now,
  };
}

export function pauseClock(clock: ClockState, now: number): ClockState {
  if (clock.status !== 'running') return clock;
  return {
    ...clock,
    remaining: { ...clock.remaining, [clock.active]: timeLeft(clock, clock.active, now) },
    turnStartedAt: null,
    status: 'paused',
  };
}

export function resumeClock(clock: ClockState, now: number): ClockState {
  if (clock.status !== 'paused') return clock;
  return { ...clock, turnStartedAt: now, status: 'running' };
}

/** Stops the clock for good (game over); keeps the times shown. */
export function stopClock(clock: ClockState, now: number): ClockState {
  if (clock.status !== 'running') return clock;
  return { ...pauseClock(clock, now), status: 'paused' };
}

/** Serialisable form: a running clock becomes paused with its remaining time. */
export function serializeClock(clock: ClockState, now: number): ClockState {
  return pauseClock(clock, now);
}

/**
 * True if `color` could still deliver checkmate with its remaining material
 * (FIDE 6.9, simplified and documented in D-015): a lone king, or king plus a
 * single bishop or a single knight, cannot; anything else can.
 */
export function hasMatingMaterial(fen: string, color: Color): boolean {
  let minors = 0;
  for (const code of Object.values(boardOf(fen))) {
    if (!code || code[0] !== color) continue;
    const type = code[1];
    if (type === 'K') continue;
    if (type === 'B' || type === 'N') minors++;
    else return true;
  }
  return minors >= 2;
}

/** Display text: h:mm:ss at 1 h+, m:ss at 20 s+, ss.t below 20 s. */
export function formatClock(ms: number): string {
  const t = Math.max(0, ms);
  if (t < 20_000) {
    const tenths = Math.floor(t / 100);
    return `${Math.floor(tenths / 10)}.${tenths % 10}`;
  }
  const totalSeconds = Math.floor(t / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Screen-reader text, e.g. "2 minutes 13 seconds". */
export function spokenClock(ms: number): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  const parts: string[] = [];
  if (h) parts.push(part(h, 'hour'));
  if (m) parts.push(part(m, 'minute'));
  if (s || parts.length === 0) parts.push(part(s, 'second'));
  return parts.join(' ');
}

/**
 * Low-time threshold: 10 s, or 10 % of the initial time for controls of
 * 3 minutes or more, whichever is larger, capped at 30 s.
 */
export function lowTimeThreshold(initialMs: number): number {
  const pct = initialMs >= 180_000 ? initialMs * 0.1 : 0;
  return Math.min(30_000, Math.max(10_000, pct));
}

/** Engine think time from its clock: remaining/30 + 0.8 × increment, at least 50 ms. */
export function engineTimeBudget(remainingMs: number, incrementMs: number): number {
  return Math.max(50, Math.floor(remainingMs / 30 + incrementMs * 0.8));
}
