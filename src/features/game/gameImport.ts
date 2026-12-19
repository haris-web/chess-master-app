import { UNLIMITED } from '@/features/clock/timeControls';
import { GAME_SCHEMA_VERSION } from '@/lib/storage/schema';

import type { GameDocument } from './gamePersistence';
import { buildGameRecord, newGameId } from './gameRecord';
import { getStatus, replayGame } from './gameService';
import type { ParsedGame } from './pgn';

function parsePgnDate(value: string | undefined, fallback: number): number {
  const m = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(value ?? '');
  if (!m) return fallback;
  const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Number.isFinite(t) ? t : fallback;
}

/** Converts a parsed PGN game into a saved-game document (source "imported"). */
export function importedDocument(game: ParsedGame, now: number = Date.now()): GameDocument {
  const core = replayGame(game.initialFen, game.uciMoves);
  if (!core) throw new Error(`Game ${game.index} could not be replayed.`);
  const startedAt = parsePgnDate(game.headers.Date, now);
  const players = {
    white: game.headers.White?.trim() || 'White',
    black: game.headers.Black?.trim() || 'Black',
  };
  const base = buildGameRecord({
    id: newGameId(now + game.index),
    mode: 'friend',
    core,
    players,
    timeControl: UNLIMITED,
    clock: null,
    level: null,
    humanColor: null,
    takebacksUsed: 0,
    hintsUsed: 0,
    startedAt,
    now,
  });
  const boardStatus = getStatus(core);
  // A result that the board itself does not show (resignation, time…) comes from the PGN.
  const result = boardStatus.isOver ? boardStatus.result : game.result === '*' ? null : game.result;
  const reason = boardStatus.isOver
    ? boardStatus.reason
    : result
      ? (game.headers.Termination ?? 'Result from imported PGN')
      : null;
  return {
    schemaVersion: GAME_SCHEMA_VERSION,
    source: 'imported',
    record: { ...base, result, reason, endedAt: result ? now : null },
    live: null,
  };
}
