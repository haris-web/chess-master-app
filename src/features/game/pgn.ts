import { formatClockForPgn } from '@/features/clock/pgnClock';
import type { ClockState } from '@/features/clock/clockTypes';
import { playSan, positionInfo, validateFen } from '@/lib/chess/chessAdapter';
import { START_FEN } from '@/lib/chess/types';

import type { GameRecord } from './gameRecord';

/** Maximum size of a PGN text or file accepted for import. */
export const PGN_MAX_BYTES = 2 * 1024 * 1024;

const LINE_WIDTH = 80;

function escapeTag(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]+/g, ' ');
}

function pgnDate(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

/** "Computer · Level 5" → "Stockfish Level 5" for the PGN player tags. */
function pgnPlayerName(name: string, record: GameRecord): string {
  if (record.mode === 'computer') {
    const m = /^Computer · Level (\d+)$/.exec(name);
    if (m) return `Stockfish Level ${m[1]}`;
  }
  return name;
}

function wrap(tokens: string[]): string {
  const lines: string[] = [];
  let line = '';
  for (const t of tokens) {
    if (line.length === 0) line = t;
    else if (line.length + 1 + t.length <= LINE_WIDTH) line += ` ${t}`;
    else {
      lines.push(line);
      line = t;
    }
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

export interface PgnExportOptions {
  /** clockHistory[i] = clock after i plies (paused form). Adds %clk comments. */
  clockHistory?: readonly ClockState[];
}

/**
 * PGN with the Seven Tag Roster plus TimeControl, Termination, PlyCount and
 * SetUp/FEN for custom starts. Lines wrap at 80 characters.
 */
export function exportPgn(record: GameRecord, options: PgnExportOptions = {}): string {
  const result = record.result ?? '*';
  const tc = record.timeControl;
  const tags: [string, string][] = [
    ['Event', 'Casual game'],
    ['Site', 'Chess Master (Android)'],
    ['Date', pgnDate(record.startedAt)],
    ['Round', '-'],
    ['White', pgnPlayerName(record.players.white, record)],
    ['Black', pgnPlayerName(record.players.black, record)],
    ['Result', result],
    [
      'TimeControl',
      tc.category === 'unlimited' ? '-' : `${tc.initialMs / 1000}+${tc.incrementMs / 1000}`,
    ],
  ];
  if (record.reason) tags.push(['Termination', record.reason]);
  tags.push(['PlyCount', String(record.sanMoves.length)]);
  if (record.initialFen !== START_FEN) {
    tags.push(['SetUp', '1'], ['FEN', record.initialFen]);
  }

  const start = positionInfo(record.initialFen);
  let moveNumber = start.fullmoveNumber;
  let turn = start.turn;
  const tokens: string[] = [];
  const clocks = options.clockHistory;
  record.sanMoves.forEach((san, i) => {
    if (turn === 'w') tokens.push(`${moveNumber}.`);
    else if (i === 0) tokens.push(`${moveNumber}...`);
    tokens.push(san);
    const snap = clocks?.[i + 1];
    if (snap && tc.category !== 'unlimited') {
      tokens.push(`{[%clk ${formatClockForPgn(snap.remaining[turn])}]}`);
    }
    if (turn === 'b') moveNumber++;
    turn = turn === 'w' ? 'b' : 'w';
  });
  tokens.push(result);

  const header = tags.map(([k, v]) => `[${k} "${escapeTag(v)}"]`).join('\n');
  return `${header}\n\n${wrap(tokens)}\n`;
}

// ---- Import ----------------------------------------------------------------

export interface ParsedGame {
  /** 1-based position in the file. */
  index: number;
  headers: Record<string, string>;
  initialFen: string;
  uciMoves: string[];
  sanMoves: string[];
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  /** Side variations were present and dropped (main line kept). */
  hadVariations: boolean;
}

export type PgnImportResult = { ok: true; games: ParsedGame[] } | { ok: false; error: string };

type Token =
  | { t: 'tag'; name: string; value: string; line: number }
  | { t: 'open' }
  | { t: 'close' }
  | { t: 'result'; value: ParsedGame['result'] }
  | { t: 'num' }
  | { t: 'san'; value: string; line: number };

class PgnError extends Error {}

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  const n = text.length;
  while (i < n) {
    const c = text[i]!;
    if (c === '\n') {
      line++;
      i++;
      // Escape lines start with %.
      if (text[i] === '%') {
        while (i < n && text[i] !== '\n') i++;
      }
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v') {
      i++;
      continue;
    }
    if (c === '[') {
      const end = text.indexOf(']', i);
      const nl = text.indexOf('\n', i);
      if (end === -1 || (nl !== -1 && nl < end)) {
        throw new PgnError(`Malformed header on line ${line}.`);
      }
      const body = text.slice(i + 1, end);
      const m = /^\s*([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*$/.exec(body);
      if (!m) throw new PgnError(`Malformed header on line ${line}.`);
      tokens.push({ t: 'tag', name: m[1]!, value: m[2]!.replace(/\\(.)/g, '$1'), line });
      i = end + 1;
      continue;
    }
    if (c === '{') {
      const end = text.indexOf('}', i);
      if (end === -1) throw new PgnError(`Unclosed comment starting on line ${line}.`);
      for (let k = i; k < end; k++) if (text[k] === '\n') line++;
      i = end + 1;
      continue;
    }
    if (c === ';') {
      while (i < n && text[i] !== '\n') i++;
      continue;
    }
    if (c === '(') {
      tokens.push({ t: 'open' });
      i++;
      continue;
    }
    if (c === ')') {
      tokens.push({ t: 'close' });
      i++;
      continue;
    }
    if (c === '$') {
      i++;
      while (i < n && /[0-9]/.test(text[i]!)) i++;
      continue;
    }
    // Symbol: read until a delimiter.
    let j = i;
    while (j < n && !/[\s{}();[\]$]/.test(text[j]!)) j++;
    let sym = text.slice(i, j);
    i = j;
    if (sym === '1-0' || sym === '0-1' || sym === '1/2-1/2' || sym === '*') {
      tokens.push({ t: 'result', value: sym });
      continue;
    }
    if (sym === '½-½') {
      tokens.push({ t: 'result', value: '1/2-1/2' });
      continue;
    }
    // Move numbers, possibly glued to the move ("12.e4", "12...Nf6").
    const num = /^(\d+)\.+(.*)$/.exec(sym);
    if (num) {
      tokens.push({ t: 'num' });
      sym = num[2]!;
      if (!sym) continue;
    } else if (/^\d+$/.test(sym)) {
      tokens.push({ t: 'num' });
      continue;
    }
    // Annotation glyphs (!, ?, !?, ?!, !!, ??) are dropped.
    sym = sym.replace(/[!?]+$/, '');
    if (!sym) continue;
    tokens.push({ t: 'san', value: sym, line });
  }
  return tokens;
}

function normaliseSan(san: string): string {
  let s = san.replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
  s = s.replace(/[+#]+$/, '');
  // Promotion without "=" (e8Q) → e8=Q.
  s = s.replace(/^([a-h](?:x[a-h])?[18])([QRBN])$/, '$1=$2');
  return s;
}

function finishGame(
  index: number,
  headers: Record<string, string>,
  sans: { value: string; line: number }[],
  result: ParsedGame['result'] | null,
  hadVariations: boolean,
): ParsedGame {
  const label = `Game ${index}`;
  let initialFen = START_FEN;
  if (headers.FEN) {
    const fen = headers.FEN.trim();
    const check = validateFen(fen);
    if (!check.ok) throw new PgnError(`${label}: invalid FEN header (${check.error}).`);
    initialFen = fen;
  }
  const start = positionInfo(initialFen);
  let fen = initialFen;
  let moveNumber = start.fullmoveNumber;
  let turn = start.turn;
  const uciMoves: string[] = [];
  const sanMoves: string[] = [];
  for (const tok of sans) {
    const info = playSan(fen, normaliseSan(tok.value));
    if (!info) {
      const where = `${moveNumber}${turn === 'w' ? '.' : '...'}`;
      throw new PgnError(`${label}: move ${where} "${tok.value}" is not legal (line ${tok.line}).`);
    }
    uciMoves.push(info.from + info.to + (info.promotion ?? ''));
    sanMoves.push(info.san);
    fen = info.fenAfter;
    if (turn === 'b') moveNumber++;
    turn = turn === 'w' ? 'b' : 'w';
  }
  const headerResult = headers.Result;
  const finalResult =
    result ??
    (headerResult === '1-0' ||
    headerResult === '0-1' ||
    headerResult === '1/2-1/2' ||
    headerResult === '*'
      ? headerResult
      : null);
  if (finalResult === null) {
    throw new PgnError(`${label}: the game text ended without a result (file may be truncated).`);
  }
  return { index, headers, initialFen, uciMoves, sanMoves, result: finalResult, hadVariations };
}

/**
 * Parses one or more games. Handles headers, comments, NAGs, annotation
 * glyphs, nested variations (main line kept), SetUp/FEN, result tokens, CRLF
 * line endings, a BOM and extra whitespace. Every move is validated; any error
 * rejects the import with the game number, move number and token.
 */
export function importPgn(input: string): PgnImportResult {
  if (input.length > PGN_MAX_BYTES) {
    return { ok: false, error: 'This PGN is larger than 2 MB and cannot be imported.' };
  }
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (text.trim() === '') return { ok: false, error: 'No games found: the text is empty.' };
  try {
    const tokens = tokenize(text);
    const games: ParsedGame[] = [];
    let headers: Record<string, string> = {};
    let sans: { value: string; line: number }[] = [];
    let depth = 0;
    let hadVariations = false;
    let inMoves = false;

    const flush = (result: ParsedGame['result'] | null) => {
      if (depth !== 0) {
        throw new PgnError(`Game ${games.length + 1}: a variation "(" is never closed.`);
      }
      games.push(finishGame(games.length + 1, headers, sans, result, hadVariations));
      headers = {};
      sans = [];
      hadVariations = false;
      inMoves = false;
    };

    for (const tok of tokens) {
      if (tok.t === 'tag') {
        if (inMoves) flush(null);
        headers[tok.name] = tok.value;
        continue;
      }
      if (tok.t === 'open') {
        depth++;
        hadVariations = true;
        continue;
      }
      if (tok.t === 'close') {
        if (depth === 0) throw new PgnError(`Game ${games.length + 1}: unexpected ")".`);
        depth--;
        continue;
      }
      if (depth > 0) continue;
      if (tok.t === 'result') {
        flush(tok.value);
        continue;
      }
      if (tok.t === 'num') {
        inMoves = true;
        continue;
      }
      inMoves = true;
      sans.push({ value: tok.value, line: tok.line });
    }
    if (inMoves || Object.keys(headers).length > 0) flush(null);
    if (games.length === 0) return { ok: false, error: 'No games found in this text.' };
    return { ok: true, games };
  } catch (e) {
    if (e instanceof PgnError) return { ok: false, error: e.message };
    throw e;
  }
}
