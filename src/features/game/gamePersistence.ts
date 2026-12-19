import type { ClockState } from '@/features/clock/clockTypes';
import { deleteAnalysesFor } from '@/features/analysis/analysisCache';
import type { Color } from '@/lib/chess/types';
import { GAME_SCHEMA_VERSION, migrateGameDocument, type GameSource } from '@/lib/storage/schema';
import {
  listKeys,
  readRaw,
  removeKey,
  StorageKeys,
  writeJSON,
  writeRaw,
} from '@/lib/storage/storage';
import {
  isBoolean,
  isClockState,
  isColor,
  isNumber,
  isObject,
  isString,
  isStringArray,
  isTimeControl,
  isUciList,
} from '@/lib/storage/validators';

import type { GameMode } from './gameControls';
import type { GameRecord } from './gameRecord';
import { replayGame } from './gameService';

/** Live state needed to continue a game exactly (beyond the record). */
export interface LiveState {
  orientation: Color;
  autoFlip: boolean;
  controllable: Color[];
  clockHistory: ClockState[];
  /** Redo stack as UCI, next-to-replay last. */
  redoUci: string[];
  redoClocks: ClockState[];
  lastDrawOfferPly: Record<Color, number | null>;
  lowTimeWarned: Record<Color, boolean>;
  /** vs Computer colour choice, for rematch rules. */
  colorChoice: 'w' | 'b' | 'random' | null;
}

export interface GameDocument {
  schemaVersion: number;
  source: GameSource;
  record: GameRecord;
  /** Present for games that can be continued. */
  live: LiveState | null;
  /** Saved when the user abandoned it for a new game. */
  abandoned?: boolean;
}

/** Lightweight list entry (the list never loads full records). */
export interface SavedGameSummary {
  id: string;
  startedAt: number;
  endedAt: number | null;
  mode: GameMode;
  source: GameSource;
  white: string;
  black: string;
  level: number | null;
  result: string;
  reason: string | null;
  moveCount: number;
  timeControlLabel: string;
  finished: boolean;
}

export interface StorageNotice {
  key: string;
  message: string;
}

const notices: StorageNotice[] = [];

/** Notices about records that could not be read (shown once, then cleared). */
export function consumeStorageNotices(): StorageNotice[] {
  return notices.splice(0);
}

function quarantine(key: string, raw: string, reason: string) {
  const id = key.startsWith(StorageKeys.gamePrefix)
    ? key.slice(StorageKeys.gamePrefix.length)
    : key;
  console.warn(`[storage] Unreadable record at "${key}": ${reason}`);
  writeRaw(`${StorageKeys.corruptPrefix}${id}`, raw);
  removeKey(key);
  notices.push({ key, message: 'A saved game could not be read and was set aside.' });
}

function isRecord(v: unknown): v is GameRecord {
  if (!isObject(v)) return false;
  const players = v.players;
  return (
    isString(v.id) &&
    (v.mode === 'friend' || v.mode === 'computer' || v.mode === 'lan') &&
    isObject(players) &&
    isString(players.white) &&
    isString(players.black) &&
    isString(v.initialFen) &&
    isUciList(v.uciMoves) &&
    isStringArray(v.sanMoves) &&
    isString(v.pgn) &&
    isString(v.finalFen) &&
    isString(v.status) &&
    isTimeControl(v.timeControl) &&
    (v.clock === null || isClockState(v.clock)) &&
    isNumber(v.takebacksUsed) &&
    isNumber(v.hintsUsed) &&
    isNumber(v.startedAt)
  );
}

function isLive(v: unknown): v is LiveState {
  if (!isObject(v)) return false;
  return (
    isColor(v.orientation) &&
    isBoolean(v.autoFlip) &&
    Array.isArray(v.controllable) &&
    v.controllable.every(isColor) &&
    Array.isArray(v.clockHistory) &&
    v.clockHistory.every(isClockState) &&
    isUciList(v.redoUci) &&
    Array.isArray(v.redoClocks) &&
    v.redoClocks.every(isClockState) &&
    isObject(v.lastDrawOfferPly) &&
    isObject(v.lowTimeWarned)
  );
}

/** Parses, migrates and validates a stored document (including a full move replay). */
export function parseGameDocument(raw: string): GameDocument {
  const json: unknown = JSON.parse(raw);
  if (!isObject(json)) throw new Error('Not an object');
  const doc = migrateGameDocument(json);
  if (!isRecord(doc.record)) throw new Error('Invalid game record');
  if (doc.live !== null && doc.live !== undefined && !isLive(doc.live)) {
    throw new Error('Invalid live state');
  }
  const source = doc.source;
  if (source !== 'played' && source !== 'imported' && source !== 'lan' && source !== 'analysis') {
    throw new Error('Invalid source');
  }
  const rec = doc.record;
  if (!replayGame(rec.initialFen, rec.uciMoves, { claimed: rec.claimed, ended: rec.ended })) {
    throw new Error('Moves do not replay');
  }
  return {
    schemaVersion: GAME_SCHEMA_VERSION,
    source,
    record: rec,
    live: (doc.live as LiveState | null | undefined) ?? null,
    abandoned: doc.abandoned === true,
  };
}

function readDocument(key: string): GameDocument | null {
  const raw = readRaw(key);
  if (raw === null) return null;
  try {
    return parseGameDocument(raw);
  } catch (e) {
    quarantine(key, raw, e instanceof Error ? e.message : String(e));
    return null;
  }
}

// ---- Current (unfinished) game -------------------------------------------

export function saveCurrentGame(doc: GameDocument): void {
  writeJSON(StorageKeys.currentGame, doc);
}

export function loadCurrentGame(): GameDocument | null {
  const doc = readDocument(StorageKeys.currentGame);
  if (doc && (doc.record.endedAt !== null || !doc.live)) {
    // A finished game left in the slot: move it to the list.
    saveGameToList(doc);
    removeKey(StorageKeys.currentGame);
    return null;
  }
  return doc;
}

export function clearCurrentGame(): void {
  removeKey(StorageKeys.currentGame);
}

// ---- Saved games list -----------------------------------------------------

export function summaryOf(doc: GameDocument): SavedGameSummary {
  const r = doc.record;
  return {
    id: r.id,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    mode: r.mode,
    source: doc.source,
    white: r.players.white,
    black: r.players.black,
    level: r.level,
    result: r.result ?? '*',
    reason: doc.abandoned ? 'Abandoned' : r.reason,
    moveCount: r.uciMoves.length,
    timeControlLabel: r.timeControl.label,
    finished: r.endedAt !== null,
  };
}

function isSummary(v: unknown): v is SavedGameSummary {
  return (
    isObject(v) &&
    isString(v.id) &&
    isNumber(v.startedAt) &&
    isString(v.white) &&
    isString(v.black) &&
    isString(v.result) &&
    isNumber(v.moveCount) &&
    isString(v.mode) &&
    isString(v.source)
  );
}

function readIndex(): SavedGameSummary[] {
  const raw = readRaw(StorageKeys.gamesIndex);
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Index is not a list');
    const valid = parsed.filter(isSummary);
    if (valid.length !== parsed.length) {
      notices.push({
        key: StorageKeys.gamesIndex,
        message: 'Some saved game entries were skipped.',
      });
    }
    return valid;
  } catch (e) {
    quarantine(StorageKeys.gamesIndex, raw, e instanceof Error ? e.message : String(e));
    return rebuildIndex();
  }
}

function writeIndex(list: SavedGameSummary[]) {
  writeJSON(StorageKeys.gamesIndex, list);
}

/** Rebuilds the index from the stored records (after index corruption). */
export function rebuildIndex(): SavedGameSummary[] {
  const list: SavedGameSummary[] = [];
  for (const key of listKeys()) {
    if (!key.startsWith(StorageKeys.gamePrefix) || key === StorageKeys.gamesIndex) continue;
    const doc = readDocument(key);
    if (doc) list.push(summaryOf(doc));
  }
  list.sort((a, b) => b.startedAt - a.startedAt);
  writeIndex(list);
  return list;
}

/** Newest first. */
export function listSavedGames(): SavedGameSummary[] {
  return [...readIndex()].sort((a, b) => b.startedAt - a.startedAt);
}

export function saveGameToList(doc: GameDocument): void {
  writeJSON(`${StorageKeys.gamePrefix}${doc.record.id}`, doc);
  const list = readIndex().filter((s) => s.id !== doc.record.id);
  list.push(summaryOf(doc));
  writeIndex(list);
}

export function saveGamesToList(docs: GameDocument[]): void {
  const ids = new Set(docs.map((d) => d.record.id));
  const list = readIndex().filter((s) => !ids.has(s.id));
  for (const doc of docs) {
    writeJSON(`${StorageKeys.gamePrefix}${doc.record.id}`, doc);
    list.push(summaryOf(doc));
  }
  writeIndex(list);
}

export function loadSavedGame(id: string): GameDocument | null {
  const doc = readDocument(`${StorageKeys.gamePrefix}${id}`);
  if (!doc) {
    // Keep the index consistent with what can actually be opened.
    const list = readIndex();
    if (list.some((s) => s.id === id)) writeIndex(list.filter((s) => s.id !== id));
  }
  return doc;
}

/** Removes the record and its index entry together. */
export function deleteSavedGame(id: string): void {
  removeKey(`${StorageKeys.gamePrefix}${id}`);
  writeIndex(readIndex().filter((s) => s.id !== id));
  deleteAnalysesFor(id);
}

export function deleteAllSavedGames(): void {
  for (const s of readIndex()) {
    removeKey(`${StorageKeys.gamePrefix}${s.id}`);
    deleteAnalysesFor(s.id);
  }
  writeIndex([]);
}

/** Storage size of one document in bytes (UTF-16 length is a close upper bound for ASCII). */
export function documentSize(doc: GameDocument): number {
  return JSON.stringify(doc).length;
}

/** True when an unfinished game is stored (cheap check, no parsing). */
export function hasCurrentGame(): boolean {
  return readRaw(StorageKeys.currentGame) !== null;
}
