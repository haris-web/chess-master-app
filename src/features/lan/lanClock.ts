import type { ClockState } from '@/features/clock/clockTypes';
import { timeLeft } from '@/features/clock/clockService';
import type { Color } from '@/lib/chess/types';

/**
 * Clock rules for Wi-Fi games (DECISIONS D-019):
 * - Each device is the authority for its own time. A MOVE carries the mover's
 *   remaining milliseconds after the move (increment included); the receiver
 *   sets the opponent clock to exactly that value and only counts it down for
 *   display.
 * - A device whose own clock reaches zero ends the game and sends FLAG.
 * - The opponent's clock is only flagged locally once it has shown zero for
 *   LAN_FLAG_GRACE_MS without any message, which covers network latency.
 * - While the connection is lost or the opponent has left the app, both
 *   clocks are paused.
 */
export const LAN_FLAG_GRACE_MS = 3_000;
export const PING_INTERVAL_MS = 3_000;
export const PONG_TIMEOUT_MS = 10_000;
export const RECONNECT_WINDOW_MS = 60_000;
export const RECONNECT_RETRY_MS = 3_000;
export const CHALLENGE_TIMEOUT_MS = 30_000;
export const MOVE_RESEND_MS = 2_000;

/** Remaining time of `color` at `now`, never negative; null for untimed games. */
export function remainingFor(clock: ClockState | null, color: Color, now: number): number | null {
  if (!clock) return null;
  return Math.max(0, Math.round(timeLeft(clock, color, now)));
}

/** The time `now` shifted back by the grace period when the remote side's clock runs. */
export function flagCheckTime(clock: ClockState, remoteColor: Color | null, now: number): number {
  return remoteColor !== null && clock.active === remoteColor ? now - LAN_FLAG_GRACE_MS : now;
}
