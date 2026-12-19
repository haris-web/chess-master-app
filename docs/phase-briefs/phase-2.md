# CONTINUE: PHASE 2 — CHESSBOARD AND RULES

Follow the MASTER PROJECT PROMPT. Phase 0 and Phase 1 should already be complete.

## STEP 0 — Verify before coding
1. Read DEVELOPMENT_PROGRESS.md, DECISIONS.md and ARCHITECTURE.md.
2. Inspect the actual codebase. Do not trust the docs alone.
3. Run `npx tsc --noEmit`, lint and tests. If Phase 1 is broken or incomplete, fix that first
   and report it. Do not start Phase 2 on a broken base.

## SCOPE OF THIS PHASE
Build exactly the Phase 2 items from Section 22: chessboard, pieces, tap interaction,
drag-and-drop, legal move indicators, move history, captured pieces, material advantage,
board flipping, coordinates, chess.js integration, pass-and-play.

Out of scope (later phases): engine/AI, hints, clocks, undo/redo, resign, draw offers,
GameOverDialog, persistence, settings screens, sounds, haptics.
Design the code so these plug in without rewrites (for example, keep `autoQueen`,
`showLegalMoves`, `showCoordinates`, `boardTheme` and `pieceSet` as props/config read from
settingsStore with defaults, even though the settings UI comes in Phase 7).

## 1. Dependencies
- Install with `npx expo install` where possible: chess.js, react-native-reanimated,
  react-native-gesture-handler, react-native-svg, expo-keep-awake.
- Verify the reanimated babel/plugin config and GestureHandlerRootView in app/_layout.tsx.
- Add the cburnett piece set (CC BY-SA 3.0, Lichess) as SVG components in /assets/pieces.
  Add attribution to README.md and a LICENSES.md file.
- Record any version or compatibility issue in DECISIONS.md.

## 2. Files for this phase (match Section 4)
/lib/chess/chessAdapter.ts      ← the ONLY file that imports chess.js; typed wrapper
/lib/chess/positionKey.ts       ← repetition key (see Section 4 below)
/lib/chess/material.ts          ← captured pieces + material score
/lib/chess/boardGeometry.ts     ← square ↔ x/y, orientation math
/features/game/gameTypes.ts
/features/game/gameService.ts   ← pure functions: applyMove, getStatus, getLegalMoves, etc.
/features/game/moveHistory.ts   ← history model, SAN list, review index
/features/game/gameSelectors.ts ← fine-grained selectors to avoid board-wide re-renders
/store/gameStore.ts             ← Zustand; UI calls store, store calls gameService
/components/board/ChessBoard.tsx, ChessSquare.tsx, ChessPiece.tsx,
  BoardCoordinates.tsx, MoveIndicators.tsx, LastMoveHighlight.tsx,
  CheckHighlight.tsx, BoardControls.tsx
/components/game/PlayerInfo.tsx, CapturedPieces.tsx, MaterialAdvantage.tsx,
  MoveHistory.tsx, PromotionDialog.tsx, GameHeader.tsx
/app/game/friend.tsx            ← pass-and-play screen, linked from Home "Play vs Friend"
/tests/unit/…, /tests/components/…, /tests/fixtures/positions.ts

UI components must contain no chess logic. All rule decisions go through gameService → chessAdapter.

## 3. Game state (gameStore.ts)
- Move list: SAN, from, to, piece, captured, promotion, flags, fenAfter, positionKey
- viewIndex (null = live) for reviewing past positions
- selectedSquare, legalTargets for the selection
- lastMove, inCheck, checkedKingSquare
- status: 'playing' | 'checkmate' | 'stalemate' | 'insufficient_material' |
  'fivefold_repetition' | 'seventy_five_move' | 'draw_claimed_repetition' |
  'draw_claimed_fifty'
- result: '1-0' | '0-1' | '1/2-1/2' | null, plus a human-readable reason
- orientation, autoFlip, pendingPromotion { from, to } | null
- Player names for pass-and-play (default "White" / "Black", editable on a small
  pre-game sheet in friend.tsx)

Actions: selectSquare, tryMove(from, to), completePromotion(piece), cancelPromotion,
claimDraw, goToMove(index), goBack, goForward, goToStart, goToLive, flipBoard,
setAutoFlip, newGame.

## 4. Rules and draw handling (Section 6, applied precisely)
- chess.js is authoritative for legality, check, checkmate, stalemate and
  insufficient material.
- Important: chess.js treats threefold repetition and the fifty-move rule as automatic
  game-over. Under FIDE rules they are CLAIMABLE, not automatic. Do not use
  chess.js `isGameOver()` / `isDraw()` directly to end the game. Instead:
  - Threefold repetition / 50-move (halfmove clock ≥ 100) → game continues; show a
    "Claim draw" button to the player whose turn it is. Claiming ends the game.
  - Fivefold repetition and the 75-move rule (halfmove clock ≥ 150, unless the last move
    was checkmate) → automatic draw.
- positionKey = piece placement + side to move + castling rights + en passant square
  ONLY when an en passant capture is actually legal. Never repeat-check on board
  arrangement alone. Count repetitions from your own history, not chess.js internals.
- Promotion: show PromotionDialog (Q, R, B, N in the mover's colour, placed over the
  promotion file). Cancel returns the pawn. If settingsStore.autoQueen is true, promote to
  queen without the dialog.
- When the game ends: board input stops, GameHeader shows the result and reason in text
  (not colour only), and a "New game" button appears. The full GameOverDialog is Phase 4.

## 5. Board and interaction (Section 7)
- Square size = floor(min(available width, available height) / 8). Recalculate on
  rotation. Portrait: player bars above/below board, move history below. Landscape:
  board left, panel right. Tablet layout must not stretch pieces.
- Tap: tap own piece → select; tap legal target → move; tap another own piece → switch;
  tap anywhere else → clear selection.
- Drag: Reanimated + Gesture Handler. Piece follows the finger, lifted and slightly
  enlarged, target square under the finger highlighted. Illegal drop → animate back.
  Drag and tap must call the same tryMove().
- Indicators: selected square, dots for quiet moves, rings for captures, last-move
  from/to, red highlight on a checked king. Respect showLegalMoves.
- Animations: only the moving piece animates (≈150–200 ms). Castling moves both king and
  rook. En passant removes the correct pawn. Captured pieces fade out. Flip animates.
- Coordinates on edge squares, correct for both orientations, toggled by showCoordinates.
- Board colours come from the theme system so Phase 7 can add 5+ board themes.
- Performance: memoize ChessSquare and ChessPiece; subscribe each square to its own
  slice through selectors. Making a move must not re-render all 64 squares.
- Accessibility: every square has an accessibilityLabel like "e4, white knight" or
  "e4, empty, legal move". Touch targets stay usable on small phones.

## 6. Move history (Section 13)
- Numbered SAN pairs: "1. e4 e5  2. Nf3 Nc6", with + and #.
- Current move highlighted, auto-scroll to the latest move.
- Tap a move → review that position (input disabled while reviewing).
- Controls: start, back, forward, end, and "Back to live".
- Export helpers (no UI yet): getPgn() and getFen() in gameService, tested.

## 7. Captured pieces and material
- Captured pieces grouped and sorted P, N, B, R, Q for each side.
- Material advantage shown

[The brief was truncated here when received.]
