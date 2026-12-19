/**
 * Merges generate-puzzles.js outputs into src/features/puzzles/data/puzzles.json.
 * Re-validates every puzzle with chess.js, removes duplicates, assigns ids and
 * an estimated rating (documented in DECISIONS.md D-021).
 *
 * Usage: node scripts/merge-puzzles.js <out1.json> [out2.json ...]
 */
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');
const { Chess } = require('chess.js');

const files = process.argv.slice(2);
const all = [];
for (const f of files) all.push(...JSON.parse(fs.readFileSync(f, 'utf8')));

/**
 * Estimated difficulty: longer solutions, quiet first moves and moves a
 * 4-ply search does not find are harder. Mate in 1 with check is easiest.
 */
function estimateRating(p) {
  const solverMoves = Math.ceil(p.moves.length / 2);
  let r = 800 + 260 * (solverMoves - 1);
  if (!p.shallowFinds) r += 280;
  if (p.themes.includes('quietMove')) r += 180;
  if (!p.mate) r += 120;
  if (p.mate && solverMoves === 1 && p.themes.includes('check')) r -= 100;
  return Math.max(600, Math.min(2400, Math.round(r / 10) * 10));
}

function valid(p) {
  const c = new Chess(p.fen);
  if (p.moves.length % 2 !== 1) return false;
  for (const u of p.moves) {
    try {
      c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    } catch {
      return false;
    }
  }
  return true;
}

const seen = new Set();
const kept = [];
for (const p of all) {
  const key = p.fen.split(' ').slice(0, 4).join(' ');
  if (seen.has(key) || !valid(p)) continue;
  seen.add(key);
  kept.push(p);
}
kept.sort((a, b) => estimateRating(a) - estimateRating(b) || a.fen.localeCompare(b.fen));

const today = new Date().toISOString().slice(0, 10);
const out = kept.map((p, i) => ({
  id: `cm${String(i + 1).padStart(4, '0')}`,
  fen: p.fen,
  lastMove: p.lastMove,
  moves: p.moves,
  rating: estimateRating(p),
  themes: p.themes,
  nbMoves: Math.ceil(p.moves.length / 2),
  source: {
    origin: 'Chess Master generator (Stockfish self-play)',
    engine: 'Stockfish 19 lite (stockfish npm 19.0.2), depth 16 check',
    generated: today,
  },
}));

const target = path.join(__dirname, '..', 'src', 'features', 'puzzles', 'data', 'puzzles.json');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(out, null, 1) + '\n');
console.log(`wrote ${out.length} puzzles to ${target}`);
