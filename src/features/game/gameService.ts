/**
 * Pure game logic. All rule decisions go through chessAdapter (chess.js).
 * Draw handling follows FIDE: threefold repetition and the fifty-move rule are
 * claimable; fivefold repetition and the 75-move rule end the game automatically.
 */
import {
  buildPgn,
  kingSquare,
  legalMoves,
  playMove,
  positionInfo,
  validateFen,
  type MoveInfo,
  type MoveRequest,
} from '@/lib/chess/chessAdapter';
import { countOccurrences, positionKey } from '@/lib/chess/positionKey';
import { COLOR_NAMES, START_FEN, type PromotionPiece, type Square } from '@/lib/chess/types';

import type {
  DrawClaim,
  GameCore,
  GameResult,
  GameStatus,
  GameStatusInfo,
  LegalTarget,
  MoveRecord,
  Termination,
} from './gameTypes';

export const CLAIM_REPETITIONS = 3;
export const AUTO_REPETITIONS = 5;
export const CLAIM_HALFMOVES = 100;
export const AUTO_HALFMOVES = 150;

export function createGame(initialFen: string = START_FEN): GameCore {
  const fen = initialFen.trim();
  const check = validateFen(fen);
  if (!check.ok) throw new Error(`Invalid starting position: ${check.error}`);
  return { initialFen: fen, initialKey: positionKey(fen), moves: [], claimed: null };
}

export function currentFen(core: GameCore): string {
  return core.moves.at(-1)?.fenAfter ?? core.initialFen;
}

/** FEN after `ply` moves (0 = starting position). Clamped to the game's range. */
export function fenAt(core: GameCore, ply: number): string {
  const p = Math.max(0, Math.min(ply, core.moves.length));
  return p === 0 ? core.initialFen : core.moves[p - 1]!.fenAfter;
}

export function getFen(core: GameCore, ply?: number): string {
  return ply === undefined ? currentFen(core) : fenAt(core, ply);
}

function toRecord(m: MoveInfo): MoveRecord {
  return {
    san: m.san,
    uci: m.uci,
    from: m.from,
    to: m.to,
    color: m.color,
    piece: m.piece,
    captured: m.captured,
    promotion: m.promotion,
    flags: m.flags,
    fenBefore: m.fenBefore,
    fenAfter: m.fenAfter,
    positionKey: positionKey(m.fenAfter),
  };
}

/** Distinct destination squares for the piece on `from` (promotions collapse to one target). */
export function getLegalTargets(core: GameCore, from: Square): LegalTarget[] {
  if (getStatus(core).isOver) return [];
  const byTarget = new Map<Square, LegalTarget>();
  for (const m of legalMoves(currentFen(core), from)) {
    if (!byTarget.has(m.to)) {
      byTarget.set(m.to, { to: m.to, capture: m.flags.capture, promotion: m.flags.promotion });
    }
  }
  return [...byTarget.values()];
}

/** Legal destinations of every piece of the side to move, keyed by origin square. */
export function getLegalDestinations(core: GameCore): Partial<Record<Square, LegalTarget[]>> {
  const result: Partial<Record<Square, LegalTarget[]>> = {};
  for (const m of getLegalMoves(core)) {
    const list = (result[m.from] ??= []);
    if (!list.some((t) => t.to === m.to)) {
      list.push({ to: m.to, capture: m.flags.capture, promotion: m.flags.promotion });
    }
  }
  return result;
}

export function getLegalMoves(core: GameCore): MoveInfo[] {
  return getStatus(core).isOver ? [] : legalMoves(currentFen(core));
}

export function isPromotionMove(core: GameCore, from: Square, to: Square): boolean {
  return getLegalTargets(core, from).some((t) => t.to === to && t.promotion);
}

/**
 * Applies a legal move. Returns null when the move is illegal, when a
 * promotion piece is required but missing, or when the game is already over.
 */
export function applyMove(
  core: GameCore,
  req: MoveRequest,
): { core: GameCore; move: MoveRecord } | null {
  if (getStatus(core).isOver) return null;
  if (!req.promotion && isPromotionMove(core, req.from, req.to)) return null;
  const info = playMove(currentFen(core), req);
  if (!info) return null;
  const move = toRecord(info);
  return { core: { ...core, moves: [...core.moves, move] }, move };
}

/** Repetition count of the current position, counted from this game's own history. */
export function repetitionCount(core: GameCore): number {
  const keys = [core.initialKey, ...core.moves.map((m) => m.positionKey)];
  return countOccurrences(keys, keys.at(-1)!);
}

const reasons: Record<
  Exclude<
    GameStatus,
    | 'playing'
    | 'checkmate'
    | 'resignation'
    | 'timeout'
    | 'timeout_insufficient'
    | 'draw_agreed'
    | 'abandoned'
    | 'aborted'
  >,
  string
> = {
  stalemate: 'Draw by stalemate',
  insufficient_material: 'Draw by insufficient material',
  fivefold_repetition: 'Draw by fivefold repetition',
  seventy_five_move: 'Draw by the 75-move rule',
  draw_claimed_repetition: 'Draw by threefold repetition (claimed)',
  draw_claimed_fifty: 'Draw by the fifty-move rule (claimed)',
};

export function getStatus(core: GameCore): GameStatusInfo {
  const fen = currentFen(core);
  const pos = positionInfo(fen);
  const reps = repetitionCount(core);
  const base = {
    turn: pos.turn,
    inCheck: pos.inCheck,
    checkedKingSquare: pos.inCheck ? kingSquare(fen, pos.turn) : null,
    repetitionCount: reps,
    halfmoveClock: pos.halfmoveClock,
  };
  const end = (status: GameStatus, result: GameResult, reason: string): GameStatusInfo => ({
    ...base,
    status,
    result,
    reason,
    isOver: true,
    claimable: null,
  });

  // Order matters: checkmate wins over the 75-move rule (FIDE 9.6.2).
  if (pos.isCheckmate) {
    const winner = pos.turn === 'w' ? 'b' : 'w';
    return end(
      'checkmate',
      winner === 'w' ? '1-0' : '0-1',
      `${COLOR_NAMES[winner]} wins by checkmate`,
    );
  }
  if (pos.isStalemate) return end('stalemate', '1/2-1/2', reasons.stalemate);
  if (pos.isInsufficientMaterial) {
    return end('insufficient_material', '1/2-1/2', reasons.insufficient_material);
  }
  if (core.ended) {
    const t = core.ended;
    if (t.type === 'agreement') return end('draw_agreed', '1/2-1/2', 'Draw by agreement');
    if (t.type === 'aborted') return end('aborted', null, `Game aborted (${t.reason})`);
    const winner = t.loser === 'w' ? 'b' : 'w';
    if (t.type === 'abandoned') {
      return end(
        'abandoned',
        winner === 'w' ? '1-0' : '0-1',
        `${COLOR_NAMES[winner]} wins — opponent left the game`,
      );
    }
    if (t.type === 'resignation') {
      return end(
        'resignation',
        winner === 'w' ? '1-0' : '0-1',
        `${COLOR_NAMES[winner]} wins by resignation`,
      );
    }
    if (t.draw) {
      return end('timeout_insufficient', '1/2-1/2', 'Draw by timeout vs insufficient material');
    }
    return end('timeout', winner === 'w' ? '1-0' : '0-1', `${COLOR_NAMES[winner]} wins on time`);
  }
  if (core.claimed === 'repetition') {
    return end('draw_claimed_repetition', '1/2-1/2', reasons.draw_claimed_repetition);
  }
  if (core.claimed === 'fifty') {
    return end('draw_claimed_fifty', '1/2-1/2', reasons.draw_claimed_fifty);
  }
  if (reps >= AUTO_REPETITIONS) {
    return end('fivefold_repetition', '1/2-1/2', reasons.fivefold_repetition);
  }
  if (pos.halfmoveClock >= AUTO_HALFMOVES) {
    return end('seventy_five_move', '1/2-1/2', reasons.seventy_five_move);
  }

  let claimable: DrawClaim | null = null;
  if (reps >= CLAIM_REPETITIONS) claimable = 'repetition';
  else if (pos.halfmoveClock >= CLAIM_HALFMOVES) claimable = 'fifty';

  return { ...base, status: 'playing', result: null, reason: null, isOver: false, claimable };
}

/** Ends a running game by resignation, timeout or agreement. Null if already over. */
export function endGame(core: GameCore, termination: Termination): GameCore | null {
  if (getStatus(core).isOver) return null;
  return { ...core, ended: termination };
}

/** Removes the last `plies` moves (undo). Not allowed after a final decision. */
export function takeBack(core: GameCore, plies: number): GameCore | null {
  if (core.ended || core.claimed || plies <= 0 || plies > core.moves.length) return null;
  return { ...core, moves: core.moves.slice(0, core.moves.length - plies) };
}

/** Records a draw claim if one is available; otherwise returns null. */
export function claimDraw(core: GameCore): GameCore | null {
  const status = getStatus(core);
  if (status.isOver || !status.claimable) return null;
  return { ...core, claimed: status.claimable };
}

export interface PgnHeaders {
  white?: string;
  black?: string;
  event?: string;
  site?: string;
  date?: Date;
}

function pgnDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

export function getPgn(core: GameCore, headers: PgnHeaders = {}): string {
  const status = getStatus(core);
  const tags: Record<string, string> = {
    Event: headers.event ?? 'Casual game',
    Site: headers.site ?? 'Chess Master',
    Date: headers.date ? pgnDate(headers.date) : '????.??.??',
    White: headers.white ?? 'White',
    Black: headers.black ?? 'Black',
    Result: status.result ?? '*',
  };
  if (status.reason) tags.Termination = status.reason;
  return buildPgn({
    initialFen: core.initialFen,
    sanMoves: core.moves.map((m) => m.san),
    headers: tags,
  });
}

/**
 * Rebuilds a game from its starting FEN and UCI moves (saved games, imports).
 * Returns null if the start position or any move is invalid.
 */
export function replayGame(
  initialFen: string,
  uciMoves: readonly string[],
  extras: { claimed?: DrawClaim | null; ended?: Termination | null } = {},
): GameCore | null {
  let core: GameCore;
  try {
    core = createGame(initialFen);
  } catch {
    return null;
  }
  for (const uci of uciMoves) {
    const m = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
    if (!m) return null;
    const res = applyMove(core, {
      from: m[1] as Square,
      to: m[2] as Square,
      promotion: m[3] as PromotionPiece | undefined,
    });
    if (!res) return null;
    core = res.core;
  }
  return { ...core, claimed: extras.claimed ?? null, ended: extras.ended ?? null };
}
