# CONTINUE: PHASE 3 — STOCKFISH AND COMPUTER OPPONENT

Follow the MASTER PROJECT PROMPT (especially Sections 8A, 9 and 21). Phase 2 should be complete.

## STEP 0 — Verify before coding
1. Read DEVELOPMENT_PROGRESS.md, DECISIONS.md and ARCHITECTURE.md, then inspect the real code.
2. Run tsc, lint and the full test suite. If Phase 2 has failures, fix them first and report.
3. Confirm the app runs as a DEVELOPMENT BUILD (expo-dev-client) on Android, not only in
   Expo Go. Local engine assets and WebView file access will not behave the same in Expo Go,
   so all engine verification must happen on a dev build or a release APK.

## SCOPE
Section 22, Phase 3: engine integration, UCI communication, difficulty levels, side selection,
random colour, engine lifecycle, thinking indicator, hints, fallback engine.

Out of scope: clocks, undo/redo, resign, draw offers vs AI, GameOverDialog (Phase 4),
persistence (Phase 5), evaluation bar, analysis and move classification (Phase 6).
But build the engine layer so Phase 6 can reuse it for evaluation and analysis without changes.

## 1. Engine choice — investigate, then decide (record in DECISIONS.md)
- Use the single-threaded "lite" WASM build of Stockfish (for example from the `stockfish`
  npm package by nmrugg). Do NOT use the multi-threaded build: it needs SharedArrayBuffer and
  COOP/COEP headers, which a local WebView page cannot reliably provide.
- Do NOT use the full NNUE build if it makes the APK unreasonably large. Report the final
  engine asset size.
- Licensing: Stockfish is GPLv3. Record this in LICENSES.md and DECISIONS.md, keep the
  Stockfish licence file in the bundle, and explain in BUILD.md what GPLv3 requires when the
  APK is distributed (making the corresponding source available).
- If you find the WebView approach cannot work, stop and explain. Propose an alternative
  (for example a native Android Stockfish binding via an Expo config plugin/module) and
  wait for my approval before switching (Section 3).

## 2. Architecture
                UI (computer.tsx, hint button)
                        │
                  gameStore (Zustand)
                        │
   /features/engine/engineManager.ts   ← singleton, lifecycle, request queue, staleness
            │                     │
   stockfishService.ts      fallbackEngine.ts
   (transport: WebView)     (minimax, used only if Stockfish fails)
            │
   uciProtocol.ts           ← pure: builds commands, parses engine output lines
   difficultyConfig.ts      ← level → real engine parameters
   evaluation.ts            ← score normalisation (cp/mate, white's perspective)

Files:
/features/engine/stockfishService.ts, uciProtocol.ts, engineManager.ts,
  difficultyConfig.ts, evaluation.ts, fallbackEngine.ts, engineTypes.ts
/components/engine/EngineHost.tsx   ← the hidden WebView, mounted ONCE in app/_layout.tsx
/assets/engines/…                  ← stockfish JS + WASM + licence, plus engine.html
/components/board/HintArrow.tsx     ← SVG arrow drawn over the board
/components/game/ThinkingIndicator.tsx
/app/game/computer.tsx              ← vs Computer screen with pre-game setup
ENGINE_SETUP.md                     ← how the engine is bundled, loaded and debugged

## 3. WebView transport (stockfishService.ts + EngineHost.tsx)
- The WebView is a real browser environment, so the engine must run inside a Web Worker
  INSIDE the WebView page. React Native's own JS runtime has no Worker API (Section 3 note).
- Load engine files from LOCAL bundled assets only. No network requests at any point.
  Verify in the release APK with airplane mode ON.
- Pick and document a loading method that works in a release APK (for example copying the
  files with expo-asset / expo-file-system and loading them with file access enabled, or
  placing them in Android native assets through a config plugin). Test it; don't assume.
- Keep the WebView mounted for the whole app life: tiny and invisible (opacity 0, 1×1),
  not `display: none` and not unmounted between screens.
- Messages RN → WebView: postMessage / injectJavaScript with a UCI line.
  WebView → RN: onMessage with each engine output line. Escape strings safely.
- Detect failure: WebView load error, Worker error, WASM instantiation error, no `uciok`
  within a timeout (e.g. 10 s), and renderer crash (onRenderProcessGone on Android).

## 4. UCI protocol (uciProtocol.ts) — pure, fully unit-tested
Support: uci, isready, ucinewgame, setoption, position (fen + moves), go
(depth / movetime / nodes), stop, quit; parse uciok, readyok, id, option, info, bestmove.
- Parse `info` lines: depth, seldepth, multipv, score cp / score mate, lowerbound/upperbound,
  nodes, nps, pv.
- Parse `bestmove e7e8q ponder …` including promotions and `bestmove (none)`.
- Convert UCI moves (e2e4, e7e8q) to chess.js moves through chessAdapter and validate them.
  An illegal engine move must never be applied: log it and treat it as an engine error.
- Read the engine's advertised options from `option name …` lines (for example the real
  min/max of UCI_Elo and Skill Level) and clamp settings to them.

## 5. Engine manager (engineManager.ts)
- Single instance, initialised once at app start: uci → wait uciok → setoptions → isready →
  wait readyok. Expose state: 'idle' | 'initialising' | 'ready' | 'thinking' | 'failed' |
  'fallback'.
- One search at a time. Every request gets an incrementing requestId and the FEN/move list
  it was asked for.
- Staleness (critical): if the position changes, the screen is left, or a new request arrives,
  send `stop`, then WAIT for the engine's resulting `bestmove` and discard it. Only apply a
  result whose requestId and position still match the current game. Never apply a move to a
  newer position.
- ucinewgame + isready at the start of every new game.
- AppState: on background, stop any search. On return to foreground, if it is still the
  engine's turn, restart the search for the current position.
- Crash recovery: on failure, recreate the WebView/Worker once, redo the handshake and retry
  the current request. If it fails again, switch to fallback mode and tell the user.
- Expose: init(), getBestMove(fen, moves, params), getHint(fen, moves), evaluate(fen, params)
  (for Phase 6), stop(), restart(), dispose().

## 6. Difficulty levels (difficultyConfig.ts)
At least eight levels that genuinely change strength (Section 8A). Starting point;
calibrate and clamp to the engine's advertised options:

| Level | Name         | Settings                                         |
|-------|--------------|--------------------------------------------------|
| 1     | Beginner     | Skill Level 0, depth 1, movetime 50 ms           |
| 2     | Easy         | Skill Level 3, depth 2, movetime 100 ms          |
| 3     | Casual       | Skill Level 6, depth 4, movetime 200 ms          |
| 4     | Intermediate | UCI_LimitStrength true, UCI_Elo ≈ 1400, 300 ms   |
| 5     | Advanced     | UCI_Elo ≈ 1700, 500 ms                           |
| 6     | Strong       | UCI_Elo ≈ 2000, 800 ms                           |
| 7     | Expert       | UCI_Elo ≈ 2400, 1200 ms                          |
| 8     | Master       | Full strength (Skill Level 20, no limit), 2000 ms|

- Reset options cleanly when switching between Skill Level mode and UCI_Elo mode.
- Add a short minimum "thinking" display time (e.g. 400 ms) so very fast replies at low
  levels don't feel jumpy. This is UI timing only, not engine timing.
- Verify strength really differs: in a test or script, play level 1 vs level 8 for several
  games and record results in TESTING.md. Do not just change labels.

## 7. Play vs Computer (app/game/computer.tsx)
- Pre-game setup sheet: colour (White / Black / Random), difficulty level with name and short
  description. Random resolves once, before the game starts, and the chosen colour is shown.
- Board orientation follows the human's colour.
- After the human moves, request the engine move. Show ThinkingIndicator next to the
  engine's PlayerInfo. Board input disabled during engine turn; review mode still allowed.
- If the human is Black, the engine makes the first move automatically.
- Engine move animates exactly like a human move, including promotions and castling.
- Reuse the Phase 2 board, move history, claim-draw and end-of-game handling. Against AI,
  the human can claim a claimable draw; document whether the engine claims draws.
- Android Back: same confirm dialog as Phase 2; leaving stops any running search.
- Header shows "Stockfish · Level N" or "Fallback engine · Level N" when fallback is active.

## 8. Hints
- Hint button in BoardControls, only on the human's turn and only in vs Computer mode.
- Use the engine at a fixed strong setting (NOT the opponent's level), e.g. movetime 1000 ms.
- Show HintArrow from → to, highlight both squares, and a short line from the evaluation,
  for example "Best move: Nf3 (+0.4)" or "Mate in 3". Clear the hint after any move.
- Hint requests must also obey staleness and cancellation rules.
- Count hints used per game in the store (Stats come in Phase 7).

## 9. Evaluation (evaluation.ts)
- Normalise every score to White's perspective (UCI scores are side-to-move relative).
- Represent as { type: 'cp', value } | { type: 'mate', value }. Format as "+0.45", "−1.20",
  "M3", "−M2". Unit-test sign handling for both colours.

## 10. Fallback engine (fallbackEngine.ts)
A real engine, used only when Stockfish fails (Section 9):
- Negamax with alpha-beta, iterative deepening, move ordering (MVV-LVA captures, killer
  moves), material + piece-square tables, quiescence search for captures, transposition
  table keyed by a Zobrist hash or FEN.
- Move generation through chess.js (same authoritative rules).
- Levels map to depth / time limits; the strongest fallback level must still return a move
  within a few seconds on a mid-range phone.
- Off the UI thread: preferred option is running it inside the same WebView Worker (if the
  WebView works but WASM fails). If the WebView itself is unavailable, run it time-sliced on
  the JS thread (yield every ~16 ms) so the UI and Reanimated animations stay smooth.
  Document honestly in DECISIONS.md which mechanism is used and that time-slicing is not a
  separate thread.
- Never present fallback as Stockfish. Show a small banner "Stockfish unavailable —
  using basic engine" once.
- Add a dev-only switch to force fallback mode so I can test it.

## 11. Tests — all must pass
Unit (with a fake transport in tests only; production code has no mocks):
- uciProtocol: command building; parsing info (cp, mate, negative mate, bounds, multipv),
  bestmove with/without ponder, promotions, `(none)`, malformed lines
- engineManager: handshake order; request queueing; stale bestmove discarded after stop;
  position change during search; background/foreground; restart after timeout; failure →
  fallback switch
- difficultyConfig: each level maps to distinct parameters; clamping to advertised ranges;
  clean reset between Skill and Elo modes
- evaluation: perspective conversion for both colours, formatting
- fallbackEngine: finds mate in 1 (e.g. "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1" → Ra8#);
  takes a hanging queen; never returns an illegal move over many random positions;
  respects time limit
Integration:
- Full game vs fallback engine runs to completion with only legal moves
Manual on Android (record results in TESTING.md):
- Engine loads with airplane mode ON in a release-style build
- Level 1 and Level 8 clearly play differently
- Playing as Black: engine opens
- Leaving the screen mid-think, backgrounding mid-think, rapid moves → no stale move applied
- Forced fallback mode works end to end
- UI stays at smooth frame rate while the engine thinks

## 12. Definition of done
- tsc 0 errors, lint 0 errors, all tests pass (none skipped)
- Stockfish verified working offline on a real Android device or emulator with a dev
  build AND with a locally built release APK (or preview APK if EAS access is available)
- Home → Play vs Computer → choose colour and level → full game to checkmate works
- ENGINE_SETUP.md, ARCHITECTURE.md, DECISIONS.md, LICENSES.md, TESTING.md,
  DEVELOPMENT_PROGRESS.md updated

## 13. Report
Use the exact Section 28 format with honest statuses. Also include:
- Engine build/version used, asset size, loading method
- Measured average move time per level on the test device
- Level-vs-level strength test results
- Under NEXT PHASE, list what Phase 4 (clocks, undo/redo vs AI, draw offers using engine
  evaluation) needs from the engine layer

Show full file contents. No placeholders, no TODOs, no "..." in code.
