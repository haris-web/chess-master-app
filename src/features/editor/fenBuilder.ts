import {
  FILES,
  RANKS,
  type BoardMap,
  type Color,
  type PieceCode,
  type Square,
} from '@/lib/chess/types';

export interface CastlingRights {
  K: boolean;
  Q: boolean;
  k: boolean;
  q: boolean;
}

export interface EditorPosition {
  board: BoardMap;
  turn: Color;
  castling: CastlingRights;
  enPassant: Square | null;
  halfmove: number;
  fullmove: number;
}

const FEN_LETTER: Record<PieceCode, string> = {
  wP: 'P',
  wN: 'N',
  wB: 'B',
  wR: 'R',
  wQ: 'Q',
  wK: 'K',
  bP: 'p',
  bN: 'n',
  bB: 'b',
  bR: 'r',
  bQ: 'q',
  bK: 'k',
};

const LETTER_CODE: Record<string, PieceCode> = Object.fromEntries(
  Object.entries(FEN_LETTER).map(([code, letter]) => [letter, code as PieceCode]),
);

export function placementOf(board: BoardMap): string {
  const rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const code = board[`${FILES[f]}${RANKS[r]}` as Square];
      if (!code) {
        empty++;
        continue;
      }
      if (empty) row += String(empty);
      empty = 0;
      row += FEN_LETTER[code];
    }
    if (empty) row += String(empty);
    rows.push(row);
  }
  return rows.join('/');
}

export function castlingString(c: CastlingRights): string {
  const s = `${c.K ? 'K' : ''}${c.Q ? 'Q' : ''}${c.k ? 'k' : ''}${c.q ? 'q' : ''}`;
  return s || '-';
}

export function buildFen(p: EditorPosition): string {
  return [
    placementOf(p.board),
    p.turn,
    castlingString(p.castling),
    p.enPassant ?? '-',
    String(Math.max(0, Math.floor(p.halfmove))),
    String(Math.max(1, Math.floor(p.fullmove))),
  ].join(' ');
}

export type ParseFenResult = { ok: true; position: EditorPosition } | { ok: false; error: string };

/** Parses the syntax of a FEN into an editor position (legality is checked separately). */
export function parseFen(fen: string): ParseFenResult {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4 || parts.length > 6) {
    return { ok: false, error: 'A FEN has 4 to 6 fields separated by spaces.' };
  }
  const [placement, turn, castling, ep, half = '0', full = '1'] = parts as [
    string,
    string,
    string,
    string,
    string?,
    string?,
  ];
  const rows = placement.split('/');
  if (rows.length !== 8) return { ok: false, error: 'The board must have 8 ranks.' };
  const board: BoardMap = {};
  for (let i = 0; i < 8; i++) {
    const rank = 7 - i;
    let file = 0;
    for (const ch of rows[i]!) {
      if (/[1-8]/.test(ch)) {
        file += Number(ch);
      } else if (LETTER_CODE[ch]) {
        if (file > 7) return { ok: false, error: `Rank ${rank + 1} has more than 8 squares.` };
        board[`${FILES[file]}${RANKS[rank]}` as Square] = LETTER_CODE[ch];
        file++;
      } else {
        return { ok: false, error: `Unknown piece letter "${ch}".` };
      }
    }
    if (file !== 8) return { ok: false, error: `Rank ${rank + 1} does not have 8 squares.` };
  }
  if (turn !== 'w' && turn !== 'b') return { ok: false, error: 'Side to move must be w or b.' };
  if (!/^(-|K?Q?k?q?)$/.test(castling) || castling === '') {
    return { ok: false, error: 'Castling field must be "-" or a combination of KQkq.' };
  }
  if (ep !== '-' && !/^[a-h][36]$/.test(ep)) {
    return { ok: false, error: 'En passant square must be "-" or a square on rank 3 or 6.' };
  }
  if (!/^\d+$/.test(half) || !/^\d+$/.test(full) || Number(full) < 1) {
    return { ok: false, error: 'Halfmove and fullmove counters must be whole numbers.' };
  }
  return {
    ok: true,
    position: {
      board,
      turn,
      castling: {
        K: castling.includes('K'),
        Q: castling.includes('Q'),
        k: castling.includes('k'),
        q: castling.includes('q'),
      },
      enPassant: ep === '-' ? null : (ep as Square),
      halfmove: Number(half),
      fullmove: Number(full),
    },
  };
}
