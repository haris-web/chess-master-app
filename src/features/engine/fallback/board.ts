/**
 * Compact 0x88 board for the fallback engine's search. It exists only for
 * speed (chess.js builds SAN/FEN for every move, about 2k nodes/s); its move
 * generation is verified against known perft counts in tests, and every move
 * the fallback engine returns is re-validated by chess.js before use.
 */

export const WHITE = 0;
export const BLACK = 8;
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

export const FLAG_CAPTURE = 1;
export const FLAG_EP = 2;
export const FLAG_CASTLE = 4;
export const FLAG_DOUBLE = 8;

export interface FMove {
  from: number;
  to: number;
  piece: number;
  captured: number;
  promo: number;
  flags: number;
}

interface Undo {
  move: FMove;
  castling: number;
  ep: number;
  halfmove: number;
  h1: number;
  h2: number;
}

const KNIGHT_D = [-33, -31, -18, -14, 14, 18, 31, 33];
const KING_D = [-17, -16, -15, -1, 1, 15, 16, 17];
const BISHOP_D = [-17, -15, 15, 17];
const ROOK_D = [-16, -1, 1, 16];
const PIECE_CHARS = ' pnbrqk';

export const onBoard = (sq: number) => (sq & 0x88) === 0;
export const sqName = (sq: number) => `${'abcdefgh'[sq & 7]}${8 - (sq >> 4)}`;
export const sqFromName = (name: string) => (8 - Number(name[1])) * 16 + (name.charCodeAt(0) - 97);
export const colorOf = (p: number) => p & 8;
export const typeOf = (p: number) => p & 7;

// Zobrist keys: two independent 32-bit tables to keep collisions negligible.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s;
  };
}
const r1 = rng(0x9e3779b9);
const r2 = rng(0x85ebca6b);
const Z1: number[] = [];
const Z2: number[] = [];
for (let i = 0; i < 16 * 128; i++) {
  Z1.push(r1());
  Z2.push(r2());
}
const ZC1 = Array.from({ length: 16 }, () => r1());
const ZC2 = Array.from({ length: 16 }, () => r2());
const ZE1 = Array.from({ length: 8 }, () => r1());
const ZE2 = Array.from({ length: 8 }, () => r2());
const ZT1 = r1();
const ZT2 = r2();

// Castling-right masks: moving from/to these squares clears rights.
const CASTLE_MASK = new Array<number>(128).fill(15);
CASTLE_MASK[0x74] = 15 & ~3; // e1
CASTLE_MASK[0x77] = 15 & ~1; // h1
CASTLE_MASK[0x70] = 15 & ~2; // a1
CASTLE_MASK[0x04] = 15 & ~12; // e8
CASTLE_MASK[0x07] = 15 & ~4; // h8
CASTLE_MASK[0x00] = 15 & ~8; // a8

export class FBoard {
  sq = new Array<number>(128).fill(0);
  turn = WHITE;
  castling = 0; // 1 K, 2 Q, 4 k, 8 q
  ep = -1;
  halfmove = 0;
  kings = [0, 0];
  h1 = 0;
  h2 = 0;
  private history: Undo[] = [];

  constructor(fen: string) {
    const [placement, side, castle, ep, half] = fen.trim().split(/\s+/);
    let r = 0;
    let f = 0;
    for (const ch of placement ?? '') {
      if (ch === '/') {
        r++;
        f = 0;
      } else if (/\d/.test(ch)) {
        f += Number(ch);
      } else {
        const lower = ch.toLowerCase();
        const type = PIECE_CHARS.indexOf(lower);
        const color = ch === lower ? BLACK : WHITE;
        const s = r * 16 + f;
        this.sq[s] = type | color;
        if (type === KING) this.kings[color ? 1 : 0] = s;
        f++;
      }
    }
    this.turn = side === 'b' ? BLACK : WHITE;
    this.castling =
      (castle?.includes('K') ? 1 : 0) |
      (castle?.includes('Q') ? 2 : 0) |
      (castle?.includes('k') ? 4 : 0) |
      (castle?.includes('q') ? 8 : 0);
    this.ep = ep && ep !== '-' ? sqFromName(ep) : -1;
    this.halfmove = Number(half ?? 0) || 0;
    this.rehash();
  }

  private rehash() {
    let a = 0;
    let b = 0;
    for (let s = 0; s < 128; s++) {
      const p = this.sq[s]!;
      if (onBoard(s) && p) {
        a ^= Z1[p * 128 + s]!;
        b ^= Z2[p * 128 + s]!;
      }
    }
    a ^= ZC1[this.castling]!;
    b ^= ZC2[this.castling]!;
    if (this.ep !== -1) {
      a ^= ZE1[this.ep & 7]!;
      b ^= ZE2[this.ep & 7]!;
    }
    if (this.turn === BLACK) {
      a ^= ZT1;
      b ^= ZT2;
    }
    this.h1 = a >>> 0;
    this.h2 = b >>> 0;
  }

  private toggle(p: number, s: number) {
    this.h1 = (this.h1 ^ Z1[p * 128 + s]!) >>> 0;
    this.h2 = (this.h2 ^ Z2[p * 128 + s]!) >>> 0;
  }

  /** True if `s` is attacked by pieces of colour `by`. */
  attacked(s: number, by: number): boolean {
    const sq = this.sq;
    // Pawns
    const pawn = PAWN | by;
    if (by === WHITE) {
      if (onBoard(s + 15) && sq[s + 15] === pawn) return true;
      if (onBoard(s + 17) && sq[s + 17] === pawn) return true;
    } else {
      if (onBoard(s - 15) && sq[s - 15] === pawn) return true;
      if (onBoard(s - 17) && sq[s - 17] === pawn) return true;
    }
    for (const d of KNIGHT_D) {
      const t = s + d;
      if (onBoard(t) && sq[t] === (KNIGHT | by)) return true;
    }
    for (const d of KING_D) {
      const t = s + d;
      if (onBoard(t) && sq[t] === (KING | by)) return true;
    }
    for (const d of BISHOP_D) {
      let t = s + d;
      while (onBoard(t)) {
        const p = sq[t]!;
        if (p) {
          if (colorOf(p) === by && (typeOf(p) === BISHOP || typeOf(p) === QUEEN)) return true;
          break;
        }
        t += d;
      }
    }
    for (const d of ROOK_D) {
      let t = s + d;
      while (onBoard(t)) {
        const p = sq[t]!;
        if (p) {
          if (colorOf(p) === by && (typeOf(p) === ROOK || typeOf(p) === QUEEN)) return true;
          break;
        }
        t += d;
      }
    }
    return false;
  }

  inCheck(color = this.turn): boolean {
    return this.attacked(this.kings[color ? 1 : 0]!, color ^ 8);
  }

  /** Pseudo-legal moves (may leave the own king in check). */
  pseudoMoves(capturesOnly = false): FMove[] {
    const moves: FMove[] = [];
    const us = this.turn;
    const them = us ^ 8;
    const sq = this.sq;
    const add = (from: number, to: number, piece: number, captured: number, flags: number) => {
      if (typeOf(piece) === PAWN && (to >> 4 === 0 || to >> 4 === 7)) {
        for (const promo of [QUEEN, KNIGHT, ROOK, BISHOP]) {
          moves.push({ from, to, piece, captured, promo: promo | us, flags });
        }
      } else {
        moves.push({ from, to, piece, captured, promo: 0, flags });
      }
    };
    for (let s = 0; s < 128; s++) {
      if (!onBoard(s)) {
        s += 7;
        continue;
      }
      const p = sq[s]!;
      if (!p || colorOf(p) !== us) continue;
      const type = typeOf(p);
      if (type === PAWN) {
        const dir = us === WHITE ? -16 : 16;
        const startRank = us === WHITE ? 6 : 1;
        const one = s + dir;
        if (onBoard(one) && !sq[one]) {
          const promoRank = one >> 4 === 0 || one >> 4 === 7;
          if (!capturesOnly || promoRank) add(s, one, p, 0, 0);
          const two = one + dir;
          if (!capturesOnly && s >> 4 === startRank && !sq[two]) add(s, two, p, 0, FLAG_DOUBLE);
        }
        for (const side of [-1, 1]) {
          const t = s + dir + side;
          if (!onBoard(t)) continue;
          const target = sq[t]!;
          if (target && colorOf(target) === them) add(s, t, p, target, FLAG_CAPTURE);
          else if (t === this.ep) add(s, t, p, PAWN | them, FLAG_CAPTURE | FLAG_EP);
        }
        continue;
      }
      const dirs =
        type === KNIGHT ? KNIGHT_D : type === BISHOP ? BISHOP_D : type === ROOK ? ROOK_D : KING_D;
      const slide = type === BISHOP || type === ROOK || type === QUEEN;
      for (const d of dirs) {
        let t = s + d;
        while (onBoard(t)) {
          const target = sq[t]!;
          if (target) {
            if (colorOf(target) === them) add(s, t, p, target, FLAG_CAPTURE);
            break;
          }
          if (!capturesOnly) add(s, t, p, 0, 0);
          if (!slide) break;
          t += d;
        }
      }
      if (type === KING && !capturesOnly) {
        const rank = us === WHITE ? 0x70 : 0x00;
        if (s === rank + 4 && !this.attacked(s, them)) {
          const kRight = us === WHITE ? 1 : 4;
          const qRight = us === WHITE ? 2 : 8;
          if (
            this.castling & kRight &&
            !sq[rank + 5] &&
            !sq[rank + 6] &&
            sq[rank + 7] === (ROOK | us) &&
            !this.attacked(rank + 5, them) &&
            !this.attacked(rank + 6, them)
          ) {
            moves.push({
              from: s,
              to: rank + 6,
              piece: p,
              captured: 0,
              promo: 0,
              flags: FLAG_CASTLE,
            });
          }
          if (
            this.castling & qRight &&
            !sq[rank + 3] &&
            !sq[rank + 2] &&
            !sq[rank + 1] &&
            sq[rank] === (ROOK | us) &&
            !this.attacked(rank + 3, them) &&
            !this.attacked(rank + 2, them)
          ) {
            moves.push({
              from: s,
              to: rank + 2,
              piece: p,
              captured: 0,
              promo: 0,
              flags: FLAG_CASTLE,
            });
          }
        }
      }
    }
    return moves;
  }

  /** Makes a move; returns false (and undoes it) if it leaves the mover in check. */
  make(m: FMove): boolean {
    const us = this.turn;
    const sq = this.sq;
    this.history.push({
      move: m,
      castling: this.castling,
      ep: this.ep,
      halfmove: this.halfmove,
      h1: this.h1,
      h2: this.h2,
    });
    // Remove old ep/castling hash
    if (this.ep !== -1) {
      this.h1 = (this.h1 ^ ZE1[this.ep & 7]!) >>> 0;
      this.h2 = (this.h2 ^ ZE2[this.ep & 7]!) >>> 0;
    }
    this.h1 = (this.h1 ^ ZC1[this.castling]!) >>> 0;
    this.h2 = (this.h2 ^ ZC2[this.castling]!) >>> 0;

    this.toggle(m.piece, m.from);
    sq[m.from] = 0;
    if (m.flags & FLAG_EP) {
      const victim = m.to + (us === WHITE ? 16 : -16);
      this.toggle(sq[victim]!, victim);
      sq[victim] = 0;
    } else if (m.captured) {
      this.toggle(m.captured, m.to);
    }
    const placed = m.promo || m.piece;
    sq[m.to] = placed;
    this.toggle(placed, m.to);
    if (typeOf(m.piece) === KING) this.kings[us ? 1 : 0] = m.to;
    if (m.flags & FLAG_CASTLE) {
      const rank = m.to & 0x70;
      const kingside = (m.to & 7) === 6;
      const rf = rank + (kingside ? 7 : 0);
      const rt = rank + (kingside ? 5 : 3);
      const rook = sq[rf]!;
      this.toggle(rook, rf);
      sq[rf] = 0;
      sq[rt] = rook;
      this.toggle(rook, rt);
    }
    this.castling &= CASTLE_MASK[m.from]! & CASTLE_MASK[m.to]!;
    this.ep = m.flags & FLAG_DOUBLE ? m.from + (us === WHITE ? -16 : 16) : -1;
    this.halfmove = typeOf(m.piece) === PAWN || m.captured ? 0 : this.halfmove + 1;
    if (this.ep !== -1) {
      this.h1 = (this.h1 ^ ZE1[this.ep & 7]!) >>> 0;
      this.h2 = (this.h2 ^ ZE2[this.ep & 7]!) >>> 0;
    }
    this.h1 = (this.h1 ^ ZC1[this.castling]! ^ ZT1) >>> 0;
    this.h2 = (this.h2 ^ ZC2[this.castling]! ^ ZT2) >>> 0;
    this.turn = us ^ 8;
    if (this.inCheck(us)) {
      this.undo();
      return false;
    }
    return true;
  }

  undo() {
    const u = this.history.pop();
    if (!u) return;
    const m = u.move;
    const sq = this.sq;
    this.turn ^= 8;
    const us = this.turn;
    sq[m.from] = m.piece;
    if (m.flags & FLAG_EP) {
      sq[m.to] = 0;
      sq[m.to + (us === WHITE ? 16 : -16)] = m.captured;
    } else {
      sq[m.to] = m.captured;
    }
    if (typeOf(m.piece) === KING) this.kings[us ? 1 : 0] = m.from;
    if (m.flags & FLAG_CASTLE) {
      const rank = m.to & 0x70;
      const kingside = (m.to & 7) === 6;
      const rf = rank + (kingside ? 7 : 0);
      const rt = rank + (kingside ? 5 : 3);
      sq[rf] = sq[rt]!;
      sq[rt] = 0;
    }
    this.castling = u.castling;
    this.ep = u.ep;
    this.halfmove = u.halfmove;
    this.h1 = u.h1;
    this.h2 = u.h2;
  }

  /** Null move for null-move pruning. */
  makeNull() {
    this.history.push({
      move: { from: 0, to: 0, piece: 0, captured: 0, promo: 0, flags: -1 },
      castling: this.castling,
      ep: this.ep,
      halfmove: this.halfmove,
      h1: this.h1,
      h2: this.h2,
    });
    if (this.ep !== -1) {
      this.h1 = (this.h1 ^ ZE1[this.ep & 7]!) >>> 0;
      this.h2 = (this.h2 ^ ZE2[this.ep & 7]!) >>> 0;
    }
    this.ep = -1;
    this.h1 = (this.h1 ^ ZT1) >>> 0;
    this.h2 = (this.h2 ^ ZT2) >>> 0;
    this.turn ^= 8;
  }

  undoNull() {
    const u = this.history.pop();
    if (!u) return;
    this.turn ^= 8;
    this.ep = u.ep;
    this.h1 = u.h1;
    this.h2 = u.h2;
  }

  legalMoves(): FMove[] {
    const out: FMove[] = [];
    for (const m of this.pseudoMoves()) {
      if (this.make(m)) {
        out.push(m);
        this.undo();
      }
    }
    return out;
  }

  /** Repetition of the current position within the reversible part of the history. */
  isRepetition(): boolean {
    const n = this.history.length;
    for (let i = n - 2; i >= 0 && i >= n - this.halfmove; i -= 2) {
      const u = this.history[i]!;
      if (u.h1 === this.h1 && u.h2 === this.h2) return true;
    }
    return false;
  }

  perft(depth: number): number {
    if (depth === 0) return 1;
    let n = 0;
    for (const m of this.pseudoMoves()) {
      if (this.make(m)) {
        n += depth === 1 ? 1 : this.perft(depth - 1);
        this.undo();
      }
    }
    return n;
  }
}

export function moveToUci(m: FMove): string {
  const promo = m.promo ? PIECE_CHARS[typeOf(m.promo)] : '';
  return `${sqName(m.from)}${sqName(m.to)}${promo}`;
}
