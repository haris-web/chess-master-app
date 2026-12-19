import { START_FEN } from '@/lib/chess/types';

import type { SearchLimits, UciInfo, UciOption } from './engineTypes';

/** Pure UCI helpers: build commands and parse engine output. No I/O here. */

export const UCI_MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export function isUciMove(value: string): boolean {
  return UCI_MOVE.test(value);
}

export const uciCommand = {
  uci: () => 'uci',
  isready: () => 'isready',
  ucinewgame: () => 'ucinewgame',
  stop: () => 'stop',
  quit: () => 'quit',
};

/** `setoption name <name> [value <value>]`. Buttons take no value. */
export function buildSetOption(name: string, value?: string | number | boolean): string {
  const clean = name.replace(/[\r\n]/g, ' ').trim();
  if (value === undefined) return `setoption name ${clean}`;
  return `setoption name ${clean} value ${String(value).replace(/[\r\n]/g, ' ')}`;
}

export function buildPosition(fen: string, moves: readonly string[] = []): string {
  for (const m of moves) {
    if (!isUciMove(m)) throw new Error(`Invalid UCI move in position command: ${m}`);
  }
  const base = fen.trim() === START_FEN ? 'position startpos' : `position fen ${fen.trim()}`;
  return moves.length ? `${base} moves ${moves.join(' ')}` : base;
}

export function buildGo(limits: SearchLimits): string {
  const parts = ['go'];
  if (limits.depth !== undefined)
    parts.push('depth', String(Math.max(1, Math.round(limits.depth))));
  if (limits.movetime !== undefined) {
    parts.push('movetime', String(Math.max(1, Math.round(limits.movetime))));
  }
  if (limits.nodes !== undefined)
    parts.push('nodes', String(Math.max(1, Math.round(limits.nodes))));
  if (parts.length === 1) throw new Error('A search needs a depth, movetime or node limit');
  return parts.join(' ');
}

export type ParsedLine =
  | { type: 'uciok' }
  | { type: 'readyok' }
  | { type: 'id'; key: 'name' | 'author'; value: string }
  | { type: 'option'; option: UciOption }
  | { type: 'info'; info: UciInfo }
  | { type: 'bestmove'; move: string | null; ponder?: string }
  | { type: 'other'; line: string };

const INT = /^-?\d+$/;

export function parseInfo(rest: string): UciInfo {
  const t = rest.trim().split(/\s+/);
  const info: UciInfo = {};
  for (let i = 0; i < t.length; i++) {
    const key = t[i];
    const num = () => {
      const v = t[i + 1];
      if (v === undefined || !INT.test(v)) return undefined;
      i++;
      return Number(v);
    };
    switch (key) {
      case 'depth':
        info.depth = num();
        break;
      case 'seldepth':
        info.seldepth = num();
        break;
      case 'multipv':
        info.multipv = num();
        break;
      case 'nodes':
        info.nodes = num();
        break;
      case 'nps':
        info.nps = num();
        break;
      case 'time':
        info.time = num();
        break;
      case 'score': {
        const kind = t[i + 1];
        const value = t[i + 2];
        if ((kind === 'cp' || kind === 'mate') && value !== undefined && INT.test(value)) {
          info.score = { type: kind, value: Number(value) };
          i += 2;
          const bound = t[i + 1];
          if (bound === 'lowerbound' || bound === 'upperbound') {
            info.score.bound = bound === 'lowerbound' ? 'lower' : 'upper';
            i++;
          }
        }
        break;
      }
      case 'pv': {
        const pv: string[] = [];
        while (i + 1 < t.length && isUciMove(t[i + 1]!)) pv.push(t[++i]!);
        info.pv = pv;
        break;
      }
      case 'string':
        // Free text runs to the end of the line.
        i = t.length;
        break;
      default:
        break;
    }
  }
  return info;
}

export function parseOption(rest: string): UciOption | null {
  const m = /^name\s+(.+?)\s+type\s+(spin|check|combo|button|string)\b(.*)$/.exec(rest.trim());
  if (!m) return null;
  const option: UciOption = { name: m[1]!, type: m[2] as UciOption['type'] };
  const tail = m[3]!.trim();
  const def = /(?:^|\s)default(?:\s+(.*?))?(?=\s+(?:min|max|var)\s|$)/.exec(tail);
  if (def) option.default = def[1] ?? '';
  const min = /(?:^|\s)min\s+(-?\d+)/.exec(tail);
  if (min) option.min = Number(min[1]);
  const max = /(?:^|\s)max\s+(-?\d+)/.exec(tail);
  if (max) option.max = Number(max[1]);
  const vars = [...tail.matchAll(/(?:^|\s)var\s+(.+?)(?=\s+var\s|$)/g)].map((v) => v[1]!);
  if (vars.length) option.vars = vars;
  return option;
}

export function parseLine(raw: string): ParsedLine {
  const line = raw.trim();
  if (line === 'uciok') return { type: 'uciok' };
  if (line === 'readyok') return { type: 'readyok' };
  const space = line.indexOf(' ');
  const head = space === -1 ? line : line.slice(0, space);
  const rest = space === -1 ? '' : line.slice(space + 1);
  switch (head) {
    case 'id': {
      const m = /^(name|author)\s+(.*)$/.exec(rest);
      return m
        ? { type: 'id', key: m[1] as 'name' | 'author', value: m[2]! }
        : { type: 'other', line };
    }
    case 'option': {
      const option = parseOption(rest);
      return option ? { type: 'option', option } : { type: 'other', line };
    }
    case 'info':
      return { type: 'info', info: parseInfo(rest) };
    case 'bestmove': {
      const t = rest.trim().split(/\s+/);
      const move = t[0];
      if (move === '(none)' || move === '0000') return { type: 'bestmove', move: null };
      if (!move || !isUciMove(move)) return { type: 'other', line };
      const ponder = t[1] === 'ponder' && t[2] && isUciMove(t[2]) ? t[2] : undefined;
      return ponder ? { type: 'bestmove', move, ponder } : { type: 'bestmove', move };
    }
    default:
      return { type: 'other', line };
  }
}

/** Clamps a numeric option value to the range the engine advertised (if any). */
export function clampToOption(value: number, option: UciOption | undefined): number {
  if (!option) return value;
  let v = value;
  if (option.min !== undefined) v = Math.max(option.min, v);
  if (option.max !== undefined) v = Math.min(option.max, v);
  return v;
}
