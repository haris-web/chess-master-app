import { FILES, RANKS, SQUARES, type Color, type Square } from './types';

/**
 * Screen geometry for an 8×8 board. `orientation` is the colour shown at the
 * bottom. col/row are 0..7 from the top-left of the screen.
 * Functions marked 'worklet' also run on the UI thread during drags.
 */
export interface GridPos {
  col: number;
  row: number;
}

export function squareToGrid(square: Square, orientation: Color): GridPos {
  'worklet';
  const file = square.charCodeAt(0) - 97;
  const rank = square.charCodeAt(1) - 49;
  return orientation === 'w' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank };
}

export function gridToSquare(col: number, row: number, orientation: Color): Square | null {
  'worklet';
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const file = orientation === 'w' ? col : 7 - col;
  const rank = orientation === 'w' ? 7 - row : row;
  return `${String.fromCharCode(97 + file)}${rank + 1}` as Square;
}

/** Square under a point measured from the board's top-left corner, or null off-board. */
export function pointToSquare(
  x: number,
  y: number,
  squareSize: number,
  orientation: Color,
): Square | null {
  'worklet';
  if (squareSize <= 0) return null;
  return gridToSquare(Math.floor(x / squareSize), Math.floor(y / squareSize), orientation);
}

export function squareOrigin(square: Square, squareSize: number, orientation: Color) {
  'worklet';
  const { col, row } = squareToGrid(square, orientation);
  return { x: col * squareSize, y: row * squareSize };
}

/** a1 is dark, h1 is light. */
export function isLightSquare(square: Square): boolean {
  const file = square.charCodeAt(0) - 97;
  const rank = square.charCodeAt(1) - 49;
  return (file + rank) % 2 === 1;
}

/** Squares in on-screen order (top-left → bottom-right) for an orientation. */
export function displaySquares(orientation: Color): Square[] {
  return orientation === 'w' ? [...SQUARES] : [...SQUARES].reverse();
}

/** Square size that fits 8 squares in the available box, in whole pixels. */
export function fitSquareSize(availableWidth: number, availableHeight: number): number {
  return Math.max(0, Math.floor(Math.min(availableWidth, availableHeight) / 8));
}

/** File letters along the bottom edge and rank numbers along the left edge. */
export function edgeLabels(orientation: Color) {
  return {
    files: orientation === 'w' ? [...FILES] : [...FILES].reverse(),
    ranks: orientation === 'w' ? [...RANKS].reverse() : [...RANKS],
  };
}
