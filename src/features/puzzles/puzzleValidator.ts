import { positionInfo, uciToMove, validateFen } from '@/lib/chess/chessAdapter';

import type { Puzzle } from './puzzleTypes';

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

/**
 * Checks a puzzle with chess.js: valid FEN, every solution move legal in
 * turn (so the solver is the side to move), odd length (ends on the solver's
 * move). Returns the problems found (empty when valid).
 */
export function validatePuzzle(p: Puzzle): string[] {
  const errors: string[] = [];
  if (!/^[a-z0-9]+$/i.test(p.id)) errors.push('bad id');
  const fenCheck = validateFen(p.fen);
  if (!fenCheck.ok) return [...errors, `invalid FEN: ${fenCheck.error}`];
  if (p.moves.length === 0 || p.moves.length % 2 !== 1) {
    errors.push('solution must end on the solver move');
  }
  if (p.nbMoves !== Math.ceil(p.moves.length / 2)) errors.push('nbMoves mismatch');
  if (!Number.isFinite(p.rating) || p.rating < 100 || p.rating > 3500) errors.push('bad rating');
  if (p.lastMove !== null && !UCI.test(p.lastMove)) errors.push('bad lastMove');
  const solver = positionInfo(p.fen).turn;
  let fen = p.fen;
  for (let i = 0; i < p.moves.length; i++) {
    const uci = p.moves[i]!;
    if (!UCI.test(uci)) {
      errors.push(`move ${i + 1} is not UCI`);
      break;
    }
    const expected = i % 2 === 0 ? solver : solver === 'w' ? 'b' : 'w';
    const move = uciToMove(fen, uci);
    if (!move) {
      errors.push(`move ${i + 1} (${uci}) is illegal`);
      break;
    }
    if (move.color !== expected) {
      errors.push(`move ${i + 1} wrong side`);
      break;
    }
    fen = move.fenAfter;
  }
  return errors;
}

/** FEN after the first `plies` solution moves. */
export function fenAfter(p: Puzzle, plies: number): string {
  let fen = p.fen;
  for (const uci of p.moves.slice(0, plies)) {
    const m = uciToMove(fen, uci);
    if (!m) break;
    fen = m.fenAfter;
  }
  return fen;
}
