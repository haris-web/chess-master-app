import type { ClockState, TimeControl } from '@/features/clock/clockTypes';
import type { Color } from '@/lib/chess/types';

import type { GameMode } from './gameControls';
import { currentFen, getPgn, getStatus } from './gameService';
import type { GameCore, GameResult, GameStatus, Players, Termination } from './gameTypes';

export const GAME_RECORD_VERSION = 1;

/** Everything needed to show, export or resume a game. JSON-serialisable. */
export interface GameRecord {
  version: number;
  id: string;
  mode: GameMode;
  players: Players;
  initialFen: string;
  /** UCI moves from initialFen (the source of truth for replay). */
  uciMoves: string[];
  sanMoves: string[];
  claimed: GameCore['claimed'];
  ended: Termination | null;
  pgn: string;
  finalFen: string;
  status: GameStatus;
  result: GameResult;
  reason: string | null;
  timeControl: TimeControl;
  /** Paused-form clock (running clocks are frozen at serialisation time). */
  clock: ClockState | null;
  level: number | null;
  humanColor: Color | null;
  takebacksUsed: number;
  hintsUsed: number;
  /** Wall-clock ms since epoch. */
  startedAt: number;
  endedAt: number | null;
  updatedAt: number;
}

export interface GameRecordInput {
  id: string;
  mode: GameMode;
  core: GameCore;
  players: Players;
  timeControl: TimeControl;
  clock: ClockState | null;
  level: number | null;
  humanColor: Color | null;
  takebacksUsed: number;
  hintsUsed: number;
  startedAt: number;
  /** Wall-clock now. */
  now: number;
}

export function newGameId(now: number = Date.now()): string {
  return `g${now.toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

export function buildGameRecord(input: GameRecordInput): GameRecord {
  const status = getStatus(input.core);
  return {
    version: GAME_RECORD_VERSION,
    id: input.id,
    mode: input.mode,
    players: input.players,
    initialFen: input.core.initialFen,
    uciMoves: input.core.moves.map((m) => m.uci),
    sanMoves: input.core.moves.map((m) => m.san),
    claimed: input.core.claimed,
    ended: input.core.ended ?? null,
    pgn: getPgn(input.core, {
      white: input.players.white,
      black: input.players.black,
      date: new Date(input.startedAt),
      event: input.mode === 'computer' ? 'Game vs computer' : 'Casual game',
    }),
    finalFen: currentFen(input.core),
    status: status.status,
    result: status.result,
    reason: status.reason,
    timeControl: input.timeControl,
    clock: input.clock,
    level: input.level,
    humanColor: input.humanColor,
    takebacksUsed: input.takebacksUsed,
    hintsUsed: input.hintsUsed,
    startedAt: input.startedAt,
    endedAt: status.isOver ? input.now : null,
    updatedAt: input.now,
  };
}
