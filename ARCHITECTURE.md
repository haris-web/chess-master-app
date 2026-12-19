# Chess Master — Architecture

Offline Android chess app. Expo SDK 58 · React Native 0.88 (New Architecture) · TypeScript strict · Expo Router · Zustand · MMKV · chess.js · Stockfish 19 Lite (WASM).

## Folder structure

```
src/
  app/                    Expo Router routes only (every file is a screen)
    _layout.tsx           root providers, theme, splash, onboarding gate
    index.tsx             home
    onboarding.tsx
    game/                 index (new-game setup), computer, friend, analysis, custom-position
    puzzles/              index, [id]
    saved-games/index.tsx
    stats/index.tsx
    settings/index.tsx
  components/
    board/                ChessBoard, ChessSquare, ChessPiece, coordinates, highlights, indicators
    game/                 header, players, clock, captured, history, dialogs
    common/               AppButton, AppHeader, AppModal, EmptyState, LoadingState, Screen
  features/               pure TypeScript domain logic, no React
    game/ engine/ puzzles/ analysis/ stats/ editor/ clock/
  store/                  Zustand stores (game, settings, stats, puzzle, navigation)
  lib/
    chess/ storage/ audio/ haptics/ theme/ utils/ constants/ types/
assets/
  engines/ pieces/ sounds/ puzzles/ icons/ images/ fonts/
tests/
  unit/ integration/ components/ fixtures/
```

Rule: `src/features` and `src/lib` never import React or `react-native` UI. Components never import chess.js directly; they read derived state from stores/selectors.

## State management

- One Zustand store per concern. Components subscribe with narrow selectors so a move re-renders only the squares that change.
- Persistent stores use `zustand/middleware/persist` with the MMKV `StateStorage` adapter from `src/lib/storage`. Each store has a `version` and a `migrate` function.
- `settingsStore`: theme mode, board theme, piece set, gameplay and feedback toggles, onboarding completion.
- `statsStore`: totals, per-mode and per-level results, local rating, puzzle streaks.
- `gameStore` (Phase 2): the live game as `GameCore` (start FEN + `MoveRecord[]` + draw claim), derived status, per-ply piece layouts, review index (`viewPly`, null = live), selection and targets, pending promotion, orientation/auto-flip, player names, the colours the local user controls, an input lock for later phases, and per-square highlight bits (`squareFlags`). Not persisted until Phase 5.
- `puzzleStore` (Phase 7), `navigationStore` (transient UI flags such as leave-game confirmation).

## Game logic

- `lib/chess/chessAdapter.ts` is the only importer of chess.js: legal moves, apply a move (null when illegal), position info, PGN building. Everything else uses its typed results.
- `features/game/gameService.ts` holds pure functions over `GameCore`: `createGame`, `applyMove`, `getStatus`, `getLegalTargets`, `getLegalDestinations`, `claimDraw`, `getPgn`, `getFen`.
- A game is its starting FEN plus the move list, so any position can be rebuilt and replayed.
- Repetition uses `positionKey` (placement + side + castling + en passant only when an en-passant capture is actually legal), counted from our own history.
- FIDE draws: checkmate, stalemate, insufficient material, fivefold repetition and the 75-move rule (unless the last move mates) end the game automatically. Threefold and fifty-move are _claimable_ through "Claim draw". chess.js `isGameOver()`/`isDraw()` are never used.
- `moveHistory.ts` builds numbered SAN rows and review stepping. `pieceTracking.ts` gives each piece a stable id across moves (castling rook, en-passant victim, promotion), so the UI animates only what moved. `material.ts` handles captured pieces and the material balance.

## Board UI

- `ChessBoard` measures its box and uses `floor(min(w, h) / 8)` as the square size. Layers: 64 `ChessSquare`s (flex-wrap), coordinates, the drag-hover ring, the pieces (absolute, keyed by piece id), and the promotion picker.
- `ChessSquare` is memoised. It subscribes to its own flag bits and occupant (both primitives), so a move re-renders only the squares that change (a test checks this). It carries the accessibility label and an "activate" action.
- `ChessPiece` is memoised and subscribes to its own piece by id. Moves animate translateX/Y with `withTiming` (duration from `settings.animationSpeed`); captured pieces fade out; flipping slides every piece to its mirrored square.
- Components contain no chess logic. They read selectors and call store actions.

## Engine architecture

```
UI ─ store ─ engineManager ─ uciProtocol ─ EngineTransport
                                              ├─ WebViewTransport (app): hidden WebView → bootstrap Worker → stockfish-19-lite-single
                                              └─ NodeTransport (tests): same engine file via Node
                       └─ fallbackEngine (minimax/αβ, used only if Stockfish fails to start)
```

- `uciProtocol`: command builders + `info`/`bestmove` parser (pure).
- `engineManager`: single instance, `uci`→`uciok`, `isready`→`readyok` handshake, a request queue, request ids. A newer request for a different position sends `stop` and drops the stale `bestmove`. Restarts the transport on crash/timeout; marks fallback mode when restart fails.
- `difficultyConfig`: 8 levels mapped to Skill Level / UCI_Elo / depth / movetime.
- See `ENGINE_SETUP.md` (Phase 3) for asset bundling and the WASM loading strategy.

## Persistence

- MMKV instance `chess-master`. Keys are namespaced (`settings`, `stats`, `game.current`, `games.index`, `games.<id>`, `puzzles`).
- Current game is saved after every move and on app background; saved games are kept as individual records with a small index for list screens.

## Navigation

- Expo Router stack. Home (`index.tsx`) redirects to `/onboarding` until `settings.onboardingDone`.
- A game in progress blocks leaving with `usePreventRemove` (covers Android Back, gestures and the header back button) and asks for confirmation. From Phase 5 the game is also saved before leaving.

## Data flow (one move)

1. User taps/drag-drops → board component calls `gameStore.tryMove(from, to)`.
2. Store asks `gameService` (chess.js) to validate; illegal → haptic "invalid", no state change.
3. Legal → new move list, derived FEN, result check, clock switch, sound + haptic, auto-save.
4. vs Computer → store requests `engineManager.bestMove(fen, level)`; stale replies are ignored by request id + FEN check.

## Board stores and context (Phase 6)

- `createGameStore()` makes independent game stores. The app's game in progress uses the global `useGameStore`; the analysis board, the game review and the puzzle solver each create their own store, so they never disturb a game in progress.
- Board components read their store from `GameStoreProvider` (`useBoardStore`, `useBoardStoreApi`); without a provider they use the global store.

## Wi-Fi play (Phase 5B)

```
LAN screen ──► LanSession (singleton, lanRuntime.ts)
                 ├─ discovery.ts   mDNS publish/scan (react-native-zeroconf)
                 ├─ transport.ts   TCP server/client (react-native-tcp-socket), newline-framed JSON
                 ├─ protocol.ts    encode, strict per-type validation, 16 KB limit, frame decoder
                 └─ useGameStore   local moves are mirrored out; remote moves applied via applyRemoteMove
```

The host is the source of truth; every game message carries game id + token; moves are ACKed and resent every 2 s; out-of-sync triggers a full state sync (D-019).

## Analysis pipeline (Phase 6)

```
saved game ─► positionsOf() ─► analyseGame() ─► Stockfish (one position at a time, preset limits)
                                   │                └─ cache (analysis:<game>:<engine>:<preset>), resumable
                                   └─► summarise(): win % → classification → accuracy → graph series
```

Live analysis (`useLiveAnalysis`) streams MultiPV info lines for the analysis board, throttled to 10 updates/s. Analysis refuses to start while a game against the computer or on Wi-Fi holds the engine (`enginePriority`).

## Puzzles, statistics, feedback (Phases 7–8)

- Puzzles: `puzzles.json` (generated, D-021) → `puzzleService` (judging, daily, next by rating, rating maths) → `puzzleStore` (rating, history) → `statsStore` (solved, streaks).
- Statistics: `persistGameNow()` → `recordFinishedGame()` counts each finished game once and updates the local rating (D-022).
- Feedback: every store emits `gameEvents` (move with "own" flag, select, illegal, low time, game end); `installFeedback()` in the root layout maps them to `expo-audio` players and `expo-haptics`, reading settings at play time (D-023).
