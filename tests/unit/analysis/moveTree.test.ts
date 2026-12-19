import {
  addMove,
  createTree,
  deleteNode,
  isMainLine,
  lineEnd,
  mainLine,
  movesTo,
  movetext,
  promoteToMainLine,
  setEval,
  treeFromMoves,
} from '@/features/game/moveTree';
import { importPgn } from '@/features/game/pgn';
import { START_FEN } from '@/lib/chess/types';

function build() {
  const { tree, lastId } = treeFromMoves(START_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
  const e4 = mainLine(tree)[0]!;
  // 1... c5 2. Nf3 as a variation to 1... e5
  const v1 = addMove(tree, e4, 'c7c5')!;
  const v2 = addMove(v1.tree, v1.nodeId, 'g1f3')!;
  return { tree: v2.tree, lastId, e4, c5: v1.nodeId, nf3: v2.nodeId };
}

describe('move tree', () => {
  it('adds variations without overwriting the main line', () => {
    const { tree, nf3, lastId } = build();
    expect(mainLine(tree).map((id) => tree.nodes[id]!.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(movesTo(tree, nf3)).toEqual(['e2e4', 'c7c5', 'g1f3']);
    expect(isMainLine(tree, nf3)).toBe(false);
    expect(lineEnd(tree, tree.rootId)).toBe(lastId);
    // Playing an existing move reuses the node.
    expect(addMove(tree, tree.rootId, 'e2e4')!.tree).toBe(tree);
    expect(addMove(tree, tree.rootId, 'e2e5')).toBeNull();
  });

  it('exports PGN with variations and evals', () => {
    const { tree, e4 } = build();
    const withEval = setEval(tree, e4, '0.30');
    expect(movetext(withEval)).toBe('1. e4 {[%eval 0.30]} e5 (1... c5 2. Nf3) 2. Nf3 Nc6');
  });

  it('promotes a variation and deletes one', () => {
    const { tree, nf3, c5 } = build();
    const promoted = promoteToMainLine(tree, nf3);
    expect(mainLine(promoted).map((id) => promoted.nodes[id]!.san)).toEqual(['e4', 'c5', 'Nf3']);
    expect(movetext(promoted)).toBe('1. e4 c5 (1... e5 2. Nf3 Nc6) 2. Nf3');
    const deleted = deleteNode(tree, c5);
    expect(deleted.nodes[nf3]).toBeUndefined();
    expect(movetext(deleted)).toBe('1. e4 e5 2. Nf3 Nc6');
    expect(deleteNode(tree, tree.rootId)).toBe(tree);
  });

  it('round-trips through the PGN importer keeping the main line', () => {
    const { tree } = build();
    const pgn = `[Event "Analysis"]\n[Result "*"]\n\n${movetext(tree)} *\n`;
    const res = importPgn(pgn);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.games[0]!.uciMoves).toEqual(['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    expect(res.games[0]!.hadVariations).toBe(true);
  });

  it('numbers a Black-to-move start correctly', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 12';
    const { tree } = treeFromMoves(fen, ['e8d7', 'e2e4']);
    expect(movetext(tree)).toBe('12... Kd7 13. e4');
    expect(createTree(fen).nodes.n0!.fen).toBe(fen);
  });
});
