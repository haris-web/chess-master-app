/**
 * Generates tactical puzzles offline with the bundled Stockfish build.
 *
 * How it works (see DECISIONS.md D-021):
 *  1. Stockfish plays games against itself from varied openings. Now and then
 *     one side deliberately plays a weaker move (from its 3rd–6th choices),
 *     which is how real games produce tactics.
 *  2. After each move the side to move is checked: a puzzle exists when that
 *     side now has a decisive win (mate, or ≥ +2.5 pawns), was not already
 *     winning before the opponent's move, and only one move keeps the win
 *     (the second-best move is at least 1.5 pawns worse).
 *  3. The solution is extended while the winning move stays unique, with the
 *     opponent's best defence in between, and always ends on the solver's move.
 *
 * Usage: node scripts/generate-puzzles.js <seed> <games> <out.json> [mates]
 * "mates" mode keeps only forced mates in 1–4 with a unique first move, also
 * from positions that were already winning (as Lichess's mate themes do).
 * Merge with: node scripts/merge-puzzles.js <out1.json> ... (writes the app data file)
 */
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const { Chess } = require('chess.js');

const [, , seedArg = '1', gamesArg = '10', outArg = 'puzzles-out.json', modeArg = ''] =
  process.argv;
const MATES = modeArg === 'mates';
let seed = Number(seedArg) >>> 0 || 1;
const rand = () => {
  // mulberry32
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function createEngine() {
  const init = require('stockfish');
  let waiter = null;
  let lines = [];
  const engine = init('lite-single', (raw) => {
    const line = String(raw);
    lines.push(line);
    if (waiter && waiter.test(line)) {
      const w = waiter;
      waiter = null;
      const out = lines;
      lines = [];
      w.resolve(out);
    }
  });
  const send = (c) => setTimeout(() => engine.processCommand(c), 0);
  const until = (test) =>
    new Promise((resolve) => {
      waiter = { test, resolve };
    });
  return {
    async ready() {
      send('uci');
      await until((l) => l === 'uciok');
      send('setoption name Threads value 1');
      send('setoption name Hash value 32');
      send('isready');
      await until((l) => l === 'readyok');
    },
    /** MultiPV search; returns lines sorted by multipv with scores from the side to move. */
    async search(fen, multipv, limit) {
      lines = [];
      send(`setoption name MultiPV value ${multipv}`);
      send(`position fen ${fen}`);
      send(`go ${limit}`);
      const out = await until((l) => l.startsWith('bestmove'));
      const best = new Map();
      for (const l of out) {
        if (!l.startsWith('info') || !l.includes(' pv ')) continue;
        const mp = Number((/ multipv (\d+)/.exec(l) || [, '1'])[1]);
        const depth = Number((/ depth (\d+)/.exec(l) || [, '0'])[1]);
        const sc = / score (cp|mate) (-?\d+)/.exec(l);
        if (!sc || / (lowerbound|upperbound)/.test(l)) continue;
        const pv = l.split(' pv ')[1].trim().split(/\s+/);
        best.set(mp, { multipv: mp, depth, type: sc[1], value: Number(sc[2]), pv });
      }
      return [...best.values()].sort((a, b) => a.multipv - b.multipv);
    },
    quit() {
      engine.terminate && engine.terminate();
    },
  };
}

/** Comparable value for the side to move: mate scores dominate. */
const val = (l) =>
  !l
    ? -100000
    : l.type === 'mate'
      ? l.value > 0
        ? 100000 - l.value * 100
        : -100000 - l.value * 100
      : l.value;
const isMateFor = (l) => l && l.type === 'mate' && l.value > 0;
/**
 * Only one move wins: the second best is not winning (Lichess-style
 * uniqueness). A mate in 1 always qualifies: the app accepts any mating move
 * on a puzzle's last move.
 */
const unique = (lines) =>
  lines.length < 2 ||
  (isMateFor(lines[0]) && lines[0].value === 1) ||
  val(lines[1]) <= 200 ||
  (isMateFor(lines[0]) && !isMateFor(lines[1]) && val(lines[1]) <= 500);
const decisive = (l) => isMateFor(l) || (l && l.type === 'cp' && l.value >= 250);

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function material(chess) {
  let n = 0;
  for (const row of chess.board())
    for (const sq of row) if (sq && sq.type !== 'k' && sq.type !== 'p') n += PIECE_VALUE[sq.type];
  return n;
}

async function buildSolution(sf, fen, first) {
  const chess = new Chess(fen);
  const solver = chess.turn();
  const moves = [];
  let line = first;
  for (let step = 0; step < 4; step++) {
    const uci = line.pv[0];
    const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    if (!m) return null;
    moves.push(uci);
    if (chess.isCheckmate()) return { moves, mate: true };
    if (chess.isGameOver()) return null;
    // Opponent's best defence.
    const reply = (await sf.search(chess.fen(), 1, 'depth 14'))[0];
    if (!reply) return null;
    // Stop when the win is already clear and continuing would not be forced.
    const nextFen = (() => {
      const c = new Chess(chess.fen());
      c.move({
        from: reply.pv[0].slice(0, 2),
        to: reply.pv[0].slice(2, 4),
        promotion: reply.pv[0][4],
      });
      return c;
    })();
    const ours = await sf.search(nextFen.fen(), 2, 'depth 14');
    const forced = ours[0] && unique(ours);
    if (!forced || !decisive(ours[0])) {
      // Not forced any more: end on our move (already played).
      return { moves, mate: false };
    }
    chess.move({
      from: reply.pv[0].slice(0, 2),
      to: reply.pv[0].slice(2, 4),
      promotion: reply.pv[0][4],
    });
    moves.push(reply.pv[0]);
    line = ours[0];
    if (chess.turn() !== solver) return null;
  }
  // Ran past 4 solver moves without mate: trim to end on a solver move.
  if (moves.length % 2 === 0) moves.pop();
  return { moves, mate: false };
}

function themesFor(fen, sol, plyInGame) {
  const chess = new Chess(fen);
  const themes = new Set();
  const playerMoves = Math.ceil(sol.moves.length / 2);
  if (sol.mate) themes.add(`mateIn${playerMoves}`);
  else themes.add('advantage');
  themes.add(playerMoves === 1 ? 'oneMove' : playerMoves === 2 ? 'short' : 'long');
  const mat = material(chess);
  themes.add(plyInGame < 24 && mat >= 50 ? 'opening' : mat <= 14 ? 'endgame' : 'middlegame');
  const u = sol.moves[0];
  const m = chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  if (m.promotion) themes.add('promotion');
  if (m.san.includes('+') || m.san.includes('#')) themes.add('check');
  if (!m.captured && !m.san.includes('+') && !m.san.includes('#')) themes.add('quietMove');
  if (m.captured) themes.add('capture');
  if (m.flags.includes('k') || m.flags.includes('q')) themes.add('castling');
  return [...themes];
}

async function main() {
  const sf = createEngine();
  await sf.ready();
  const games = Number(gamesArg);
  const out = [];
  const seen = new Set();
  for (let g = 0; g < games; g++) {
    const chess = new Chess();
    // Varied openings: 2–6 random plausible moves.
    const openPlies = 2 + Math.floor(rand() * 5);
    for (let i = 0; i < openPlies; i++) {
      const lines = await sf.search(chess.fen(), 4, 'depth 6');
      const pick = lines[Math.floor(rand() * lines.length)];
      if (!pick) break;
      const u = pick.pv[0];
      chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    }
    let prevEval = null; // from the side to move's point of view
    let lastMove = null;
    for (let ply = 0; ply < 160 && !chess.isGameOver(); ply++) {
      const fen = chess.fen();
      const lines = await sf.search(fen, 2, 'depth 12');
      const best = lines[0];
      if (!best) break;
      if (process.env.DEBUG)
        process.stdout.write(
          `ply ${ply} best ${best.type}${best.value} 2nd ${lines[1] ? lines[1].type + lines[1].value : '-'} prev ${prevEval}\n`,
        );
      // Puzzle check for the side to move.
      const wasLevel = prevEval !== null && prevEval <= 150;
      const mateHunt = MATES && isMateFor(best) && best.value <= 4;
      if (
        lastMove &&
        (MATES ? mateHunt : wasLevel) &&
        decisive(best) &&
        unique(lines) &&
        !seen.has(fen.split(' ').slice(0, 4).join(' '))
      ) {
        const deep = await sf.search(fen, 2, 'depth 16');
        const okDeep = decisive(deep[0]) && deep[0].pv[0] === best.pv[0] && unique(deep);
        if (okDeep) {
          const sol = await buildSolution(sf, fen, deep[0]);
          if (sol && sol.moves.length >= 1 && (!MATES || sol.mate)) {
            seen.add(fen.split(' ').slice(0, 4).join(' '));
            // Difficulty hints: does a shallow search find the move?
            const shallow = (await sf.search(fen, 1, 'depth 4'))[0];
            const themes = themesFor(fen, sol, ply + openPlies);
            out.push({
              fen,
              lastMove,
              moves: sol.moves,
              mate: sol.mate,
              shallowFinds: shallow ? shallow.pv[0] === sol.moves[0] : false,
              themes,
              eval: deep[0].type === 'mate' ? `#${deep[0].value}` : deep[0].value,
            });
            process.stdout.write(`puzzle ${out.length} (game ${g + 1}) ${sol.moves.join(' ')}\n`);
            fs.writeFileSync(outArg, JSON.stringify(out, null, 1));
          }
        }
      }
      // Choose the move to play: mostly best, sometimes a weaker one.
      let uci = best.pv[0];
      const r = rand();
      if (r < 0.07) {
        // An outright random legal move (how real blunders often look).
        const legal = chess.moves({ verbose: true });
        const m = legal[Math.floor(rand() * legal.length)];
        uci = m.from + m.to + (m.promotion || '');
      } else if (r < 0.25) {
        const wide = await sf.search(fen, 6, 'depth 8');
        const weaker = wide.slice(2);
        if (weaker.length > 0) uci = weaker[Math.floor(rand() * weaker.length)].pv[0];
      }
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      // The opponent's eval before this move (their view); they "were not already winning" if <= +1.
      prevEval = -val(best);
      lastMove = uci;
      // A decided game rarely yields fair puzzles; stop when someone is far ahead.
      if (!MATES && Math.abs(val(best)) > 1500 && !isMateFor(best)) break;
    }
    process.stdout.write(`game ${g + 1}/${games} done, ${out.length} puzzles\n`);
  }
  fs.writeFileSync(outArg, JSON.stringify(out, null, 1));
  sf.quit();
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
