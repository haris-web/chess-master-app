import { uciToMove } from '@/lib/chess/chessAdapter';

/**
 * Move tree for the analysis board. Each node is a position; `children[0]`
 * continues the line it belongs to and later children are variations.
 * Trees are immutable: every change returns a new tree.
 */
export interface TreeNode {
  id: string;
  parent: string | null;
  /** Move that led here (null at the root). */
  uci: string | null;
  san: string | null;
  fen: string;
  children: string[];
  /** Optional engine evaluation in pawns from White's view, written to PGN as [%eval]. */
  evalText?: string;
}

export interface MoveTree {
  rootId: string;
  nodes: Record<string, TreeNode>;
  nextId: number;
}

export function createTree(fen: string): MoveTree {
  return {
    rootId: 'n0',
    nodes: { n0: { id: 'n0', parent: null, uci: null, san: null, fen, children: [] } },
    nextId: 1,
  };
}

/** Plays `uci` from `parentId`. Reuses an existing child with the same move. */
export function addMove(
  tree: MoveTree,
  parentId: string,
  uci: string,
): { tree: MoveTree; nodeId: string } | null {
  const parent = tree.nodes[parentId];
  if (!parent) return null;
  const existing = parent.children.find((c) => tree.nodes[c]!.uci === uci);
  if (existing) return { tree, nodeId: existing };
  const info = uciToMove(parent.fen, uci);
  if (!info) return null;
  const id = `n${tree.nextId}`;
  const node: TreeNode = {
    id,
    parent: parentId,
    uci,
    san: info.san,
    fen: info.fenAfter,
    children: [],
  };
  return {
    tree: {
      ...tree,
      nextId: tree.nextId + 1,
      nodes: {
        ...tree.nodes,
        [id]: node,
        [parentId]: { ...parent, children: [...parent.children, id] },
      },
    },
    nodeId: id,
  };
}

/** Node ids from the root to `nodeId`, inclusive. */
export function pathTo(tree: MoveTree, nodeId: string): string[] {
  const path: string[] = [];
  let cur: TreeNode | undefined = tree.nodes[nodeId];
  while (cur) {
    path.unshift(cur.id);
    cur = cur.parent ? tree.nodes[cur.parent] : undefined;
  }
  return path;
}

/** UCI moves from the root to `nodeId`. */
export function movesTo(tree: MoveTree, nodeId: string): string[] {
  return pathTo(tree, nodeId)
    .slice(1)
    .map((id) => tree.nodes[id]!.uci!);
}

/** The main line: first child at every step from the root. */
export function mainLine(tree: MoveTree): string[] {
  const ids: string[] = [];
  let cur = tree.nodes[tree.rootId]!;
  while (cur.children.length > 0) {
    cur = tree.nodes[cur.children[0]!]!;
    ids.push(cur.id);
  }
  return ids;
}

/** Last node following first children from `nodeId`. */
export function lineEnd(tree: MoveTree, nodeId: string): string {
  let cur = tree.nodes[nodeId]!;
  while (cur.children.length > 0) cur = tree.nodes[cur.children[0]!]!;
  return cur.id;
}

/** True when the node lies on the main line. */
export function isMainLine(tree: MoveTree, nodeId: string): boolean {
  const path = pathTo(tree, nodeId);
  for (let i = 1; i < path.length; i++) {
    const parent = tree.nodes[path[i - 1]!]!;
    if (parent.children[0] !== path[i]) return false;
  }
  return true;
}

/** Removes a node and everything after it. The root cannot be deleted. */
export function deleteNode(tree: MoveTree, nodeId: string): MoveTree {
  const node = tree.nodes[nodeId];
  if (!node || !node.parent) return tree;
  const nodes = { ...tree.nodes };
  const stack = [nodeId];
  while (stack.length) {
    const id = stack.pop()!;
    stack.push(...nodes[id]!.children);
    delete nodes[id];
  }
  const parent = nodes[node.parent]!;
  nodes[node.parent] = { ...parent, children: parent.children.filter((c) => c !== nodeId) };
  return { ...tree, nodes };
}

/** Makes the variation containing `nodeId` the main line at every branch point above it. */
export function promoteToMainLine(tree: MoveTree, nodeId: string): MoveTree {
  const path = pathTo(tree, nodeId);
  const nodes = { ...tree.nodes };
  for (let i = 1; i < path.length; i++) {
    const parent = nodes[path[i - 1]!]!;
    const child = path[i]!;
    if (parent.children[0] === child) continue;
    nodes[parent.id] = {
      ...parent,
      children: [child, ...parent.children.filter((c) => c !== child)],
    };
  }
  return { ...tree, nodes };
}

/** Sets the evaluation text written to PGN for a node. */
export function setEval(tree: MoveTree, nodeId: string, evalText: string): MoveTree {
  const node = tree.nodes[nodeId];
  if (!node || node.evalText === evalText) return tree;
  return { ...tree, nodes: { ...tree.nodes, [nodeId]: { ...node, evalText } } };
}

function moveNumber(fen: string): { number: number; white: boolean } {
  const parts = fen.split(' ');
  return { white: parts[1] === 'w', number: Number(parts[5] ?? 1) };
}

/** PGN movetext with variations in parentheses and {[%eval x]} comments. */
export function movetext(tree: MoveTree): string {
  const tokens: string[] = [];
  const emit = (nodeId: string, forceNumber: boolean) => {
    const node = tree.nodes[nodeId]!;
    const parent = tree.nodes[node.parent!]!;
    const { number, white } = moveNumber(parent.fen);
    if (white) tokens.push(`${number}.`);
    else if (forceNumber) tokens.push(`${number}...`);
    tokens.push(node.san!);
    if (node.evalText) tokens.push(`{[%eval ${node.evalText}]}`);
  };
  const line = (startId: string) => {
    // startId's first child continues; its siblings become variations.
    let cur = tree.nodes[startId]!;
    let forceNumber = true;
    while (cur.children.length > 0) {
      const [main, ...vars] = cur.children;
      emit(main!, forceNumber);
      forceNumber = false;
      for (const v of vars) {
        tokens.push('(');
        emit(v, true);
        line(v);
        tokens.push(')');
        forceNumber = true;
      }
      cur = tree.nodes[main!]!;
    }
  };
  line(tree.rootId);
  return tokens.join(' ').replace(/\( /g, '(').replace(/ \)/g, ')');
}

/** Builds a tree holding one line of moves (e.g. from a saved game). */
export function treeFromMoves(
  fen: string,
  uciMoves: readonly string[],
): { tree: MoveTree; lastId: string } {
  let tree = createTree(fen);
  let at = tree.rootId;
  for (const uci of uciMoves) {
    const res = addMove(tree, at, uci);
    if (!res) break;
    tree = res.tree;
    at = res.nodeId;
  }
  return { tree, lastId: at };
}
