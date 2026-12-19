import { uciToMove } from '@/lib/chess/chessAdapter';

import type { FallbackSearcher } from './engineManager';
import type { FallbackLimits } from './engineTypes';
import {
  colorOf,
  FBoard,
  FLAG_CAPTURE,
  KING,
  moveToUci,
  onBoard,
  PAWN,
  typeOf,
  WHITE,
  type FMove,
} from './fallback/board';

/**
 * Basic engine used only when Stockfish cannot run. Negamax with alpha-beta,
 * iterative deepening, transposition table (Zobrist), MVV-LVA + killer move
 * ordering, quiescence search and material + piece-square evaluation.
 *
 * It runs on the React Native JS thread but is time-sliced: the top plies are
 * async and yield to the event loop every ~12 ms so the UI stays responsive.
 * This is cooperative scheduling, not a separate thread.
 */

const MATE = 100000;
const INF = 1000000;
const VALUE = [0, 100, 320, 330, 500, 900, 0];

// Piece-square tables from White's point of view, a8 = index 0 (Simplified Evaluation Function).
const PST_PAWN = [
  0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10,
  25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10,
  10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
];
const PST_KNIGHT = [
  -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0,
  -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5,
  -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50,
];
const PST_BISHOP = [
  -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20,
];
const PST_ROOK = [
  0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0,
  0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5,
  5, 0, 0, 0,
];
const PST_QUEEN = [
  -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5,
  0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0,
  -10, -20, -10, -10, -5, -5, -10, -10, -20,
];
const PST_KING_MID = [
  -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40,
  -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30,
  -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0,
  10, 30, 20,
];
const PST_KING_END = [
  -50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30,
  20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10,
  20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50,
];
const PST: (number[] | null)[] = [
  null,
  PST_PAWN,
  PST_KNIGHT,
  PST_BISHOP,
  PST_ROOK,
  PST_QUEEN,
  null,
];

/** Static evaluation from the side to move's point of view. */
export function evaluate(b: FBoard): number {
  let score = 0;
  let nonPawnMaterial = 0;
  let wk = 0;
  let bk = 0;
  for (let s = 0; s < 128; s++) {
    if (!onBoard(s)) {
      s += 7;
      continue;
    }
    const p = b.sq[s]!;
    if (!p) continue;
    const type = typeOf(p);
    const white = colorOf(p) === WHITE;
    const idx = (s >> 4) * 8 + (s & 7);
    const mirrored = white ? idx : (7 - (s >> 4)) * 8 + (s & 7);
    if (type === KING) {
      if (white) wk = mirrored;
      else bk = mirrored;
      continue;
    }
    if (type !== PAWN) nonPawnMaterial += VALUE[type]!;
    const v = VALUE[type]! + PST[type]![mirrored]!;
    score += white ? v : -v;
  }
  const endgame = nonPawnMaterial <= 1300;
  const kt = endgame ? PST_KING_END : PST_KING_MID;
  score += kt[wk]! - kt[bk]!;
  return b.turn === WHITE ? score : -score;
}

interface TTEntry {
  h2: number;
  depth: number;
  score: number;
  flag: 0 | 1 | 2; // exact, lower, upper
  best: string | null;
}

const SYNC_DEPTH = 3;
const YIELD_MS = 12;

const yieldToEventLoop = () => new Promise<void>((r) => setTimeout(r, 0));

export interface FallbackResult {
  bestmove: string | null;
  score: { type: 'cp' | 'mate'; value: number } | null;
  depth: number;
  nodes: number;
}

class Search {
  nodes = 0;
  stopped = false;
  private lastYield = Date.now();
  private tt = new Map<number, TTEntry>();
  private killers: (string | null)[][] = [];

  constructor(
    private b: FBoard,
    private deadline: number,
    private isCancelled: () => boolean,
  ) {}

  private timeUp(): boolean {
    if (this.stopped) return true;
    if ((this.nodes & 1023) === 0 && (Date.now() > this.deadline || this.isCancelled())) {
      this.stopped = true;
    }
    return this.stopped;
  }

  private order(moves: FMove[], ttBest: string | null, ply: number): FMove[] {
    const k = this.killers[ply] ?? [];
    const scored = moves.map((m) => {
      const uci = moveToUci(m);
      let s = 0;
      if (uci === ttBest) s = 1_000_000;
      else if (m.flags & FLAG_CAPTURE)
        s = 100_000 + VALUE[typeOf(m.captured)]! * 10 - VALUE[typeOf(m.piece)]! / 10;
      else if (m.promo) s = 90_000 + VALUE[typeOf(m.promo)]!;
      else if (uci === k[0] || uci === k[1]) s = 50_000;
      return { m, s, uci };
    });
    scored.sort((a, c) => c.s - a.s);
    return scored.map((x) => x.m);
  }

  quiesce(alpha: number, beta: number, ply: number): number {
    this.nodes++;
    if (this.timeUp()) return 0;
    const stand = evaluate(this.b);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    const caps = this.order(this.b.pseudoMoves(true), null, ply);
    for (const m of caps) {
      if (!this.b.make(m)) continue;
      const score = -this.quiesce(-beta, -alpha, ply + 1);
      this.b.undo();
      if (this.stopped) return 0;
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  private probe(depth: number, alpha: number, beta: number) {
    const e = this.tt.get(this.b.h1);
    if (!e || e.h2 !== this.b.h2) return { hit: false as const, best: null };
    if (e.depth >= depth) {
      if (e.flag === 0) return { hit: true as const, score: e.score, best: e.best };
      if (e.flag === 1 && e.score >= beta)
        return { hit: true as const, score: e.score, best: e.best };
      if (e.flag === 2 && e.score <= alpha)
        return { hit: true as const, score: e.score, best: e.best };
    }
    return { hit: false as const, best: e.best };
  }

  private store(depth: number, score: number, flag: 0 | 1 | 2, best: string | null) {
    if (this.tt.size > 200_000) this.tt.clear();
    this.tt.set(this.b.h1, { h2: this.b.h2, depth, score, flag, best });
  }

  private addKiller(ply: number, uci: string) {
    const k = (this.killers[ply] ??= [null, null]);
    if (k[0] !== uci) {
      k[1] = k[0]!;
      k[0] = uci;
    }
  }

  /** Synchronous negamax for the lower part of the tree. */
  negamax(depth: number, alpha: number, beta: number, ply: number): number {
    this.nodes++;
    if (this.timeUp()) return 0;
    if (ply > 0 && (this.b.halfmove >= 100 || this.b.isRepetition())) return 0;
    const inCheck = this.b.inCheck();
    if (inCheck) depth++;
    if (depth <= 0) return this.quiesce(alpha, beta, ply);
    const origAlpha = alpha;
    const tt = this.probe(depth, alpha, beta);
    if (tt.hit && ply > 0) return tt.score;
    let best = -INF;
    let bestUci: string | null = null;
    let legal = 0;
    for (const m of this.order(this.b.pseudoMoves(), tt.best, ply)) {
      if (!this.b.make(m)) continue;
      legal++;
      const score = -this.negamax(depth - 1, -beta, -alpha, ply + 1);
      this.b.undo();
      if (this.stopped) return 0;
      if (score > best) {
        best = score;
        bestUci = moveToUci(m);
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        if (!(m.flags & FLAG_CAPTURE)) this.addKiller(ply, moveToUci(m));
        break;
      }
    }
    if (legal === 0) return inCheck ? -MATE + ply : 0;
    this.store(depth, best, best <= origAlpha ? 2 : best >= beta ? 1 : 0, bestUci);
    return best;
  }

  /** Async negamax for the top plies: yields to the event loop to keep the UI smooth. */
  async negamaxAsync(depth: number, alpha: number, beta: number, ply: number): Promise<number> {
    if (depth <= SYNC_DEPTH) return this.negamax(depth, alpha, beta, ply);
    if (Date.now() - this.lastYield > YIELD_MS) {
      await yieldToEventLoop();
      this.lastYield = Date.now();
    }
    this.nodes++;
    if (this.timeUp()) return 0;
    if (ply > 0 && (this.b.halfmove >= 100 || this.b.isRepetition())) return 0;
    const inCheck = this.b.inCheck();
    const origAlpha = alpha;
    const tt = this.probe(depth, alpha, beta);
    if (tt.hit && ply > 0) return tt.score;
    let best = -INF;
    let bestUci: string | null = null;
    let legal = 0;
    for (const m of this.order(this.b.pseudoMoves(), tt.best, ply)) {
      if (!this.b.make(m)) continue;
      legal++;
      const score = -(await this.negamaxAsync(depth - 1, -beta, -alpha, ply + 1));
      this.b.undo();
      if (this.stopped) return 0;
      if (score > best) {
        best = score;
        bestUci = moveToUci(m);
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        if (!(m.flags & FLAG_CAPTURE)) this.addKiller(ply, moveToUci(m));
        break;
      }
    }
    if (legal === 0) return inCheck ? -MATE + ply : 0;
    this.store(depth, best, best <= origAlpha ? 2 : best >= beta ? 1 : 0, bestUci);
    return best;
  }

  async root(maxDepth: number): Promise<FallbackResult> {
    const legal = this.b.legalMoves();
    if (legal.length === 0) return { bestmove: null, score: null, depth: 0, nodes: 0 };
    let bestMove = moveToUci(this.order(legal, null, 0)[0]!);
    let bestScore = 0;
    let completed = 0;
    for (let depth = 1; depth <= maxDepth; depth++) {
      let alpha = -INF;
      const beta = INF;
      let iterBest: string | null = null;
      let iterScore = -INF;
      const tt = this.tt.get(this.b.h1);
      const ordered = this.order(
        legal,
        iterBest ?? (tt && tt.h2 === this.b.h2 ? tt.best : bestMove),
        0,
      );
      for (const m of ordered) {
        if (!this.b.make(m)) continue;
        const score = -(await this.negamaxAsync(depth - 1, -beta, -alpha, 1));
        this.b.undo();
        if (this.stopped) break;
        if (score > iterScore) {
          iterScore = score;
          iterBest = moveToUci(m);
        }
        if (score > alpha) alpha = score;
      }
      if (this.stopped) break;
      if (iterBest) {
        bestMove = iterBest;
        bestScore = iterScore;
        completed = depth;
        this.store(depth, iterScore, 0, iterBest);
      }
      if (Math.abs(bestScore) > MATE - 1000) break;
      await yieldToEventLoop();
      this.lastYield = Date.now();
    }
    const mateIn =
      Math.abs(bestScore) > MATE - 1000 ? Math.ceil((MATE - Math.abs(bestScore)) / 2) : 0;
    return {
      bestmove: bestMove,
      score: mateIn
        ? { type: 'mate', value: bestScore > 0 ? mateIn : -mateIn }
        : { type: 'cp', value: bestScore },
      depth: completed,
      nodes: this.nodes,
    };
  }
}

/** Searches `fen` within the limits. Always returns a legal move when one exists. */
export async function fallbackSearch(
  fen: string,
  limits: FallbackLimits,
  isCancelled: () => boolean = () => false,
): Promise<FallbackResult> {
  const board = new FBoard(fen);
  const search = new Search(board, Date.now() + limits.timeMs, isCancelled);
  const result = await search.root(Math.max(1, limits.depth));
  if (result.bestmove && !uciToMove(fen, result.bestmove)) {
    // Should be impossible (perft-verified generator); never hand back an illegal move.
    throw new Error(`Fallback engine produced an illegal move ${result.bestmove}`);
  }
  return result;
}

export const fallbackEngine: FallbackSearcher = {
  search: (fen, limits, isCancelled) => fallbackSearch(fen, limits, isCancelled),
};
