# CONTINUE: PHASE 6 — ANALYSIS AND REVIEW

Follow the MASTER PROJECT PROMPT (especially Sections 8C, 9, 13 and 15) including Section 31.
Phases 5 and 5B should be complete.

## STEP 0 — Verify before coding
1. Read DEVELOPMENT_PROGRESS.md, DECISIONS.md, ARCHITECTURE.md, ENGINE_SETUP.md, then
   inspect the real code.
2. Run tsc, lint, full tests. Fix earlier failures first and report them.
3. Confirm engineManager.evaluate() (built in Phase 3) works on a dev build. Analysis is
   built on top of it; do not create a second engine instance.

## SCOPE
Section 22, Phase 6: analysis board, engine evaluation, evaluation bar, best move, move
classification, accuracy calculation, game review, position navigation. Verify against
actual engine results.
Also add the "Analyze" buttons that were hidden in Phases 4 and 5 (GameOverDialog, Saved
Games list, saved game review screen) and an "Analyze" action in the custom position editor.
Out of scope: puzzles, stats, settings UI, sounds (Phase 7).

## 1. Files
/features/analysis/analysisService.ts     ← analysis jobs (full game), progress, cancel, cache
/features/analysis/liveAnalysis.ts        ← infinite analysis for the analysis board, MultiPV
/features/analysis/winProbability.ts      ← cp/mate → win %
/features/analysis/moveClassification.ts
/features/analysis/accuracyCalculator.ts
/features/analysis/analysisTypes.ts
/features/analysis/analysisCache.ts       ← persisted results (via Phase 5 storage layer)
/features/game/moveTree.ts                ← move tree with variations
/app/game/analysis.tsx                    ← analysis board
/app/game/review/[id].tsx                 ← post-game review (or extend saved-games/[id].tsx,
                                            document which)
/components/analysis/EvalBar.tsx, EvalGraph.tsx, EngineLines.tsx, AnalysisSummary.tsx,
  ClassificationBadge.tsx, MoveExplanation.tsx, AnalysisProgress.tsx, VariationTree.tsx
/components/board/MoveArrows.tsx          ← generalise Phase 3 HintArrow: multiple arrows
/tests/fixtures/analysis/*                ← fixture games + expected classifications

## 2. Engine use for analysis (engineManager)
- Reuse the single engine instance. Add an analysis job API with a cancellation token,
  progress callback and priority. Analysis must never run during an active vs Computer or
  LAN game; the gameplay engine always has priority.
- Use full strength for analysis (no Skill Level / UCI_Elo limits). Reset options before
  and restore them after.
- Depth presets: Quick (movetime ~200 ms / position), Standard (~500 ms or depth 14),
  Deep (~1500 ms or depth 18). Calibrate on the test device and document the chosen values.
- Throttle `info` updates to the UI to at most ~10 per second.
- Stop all analysis when the screen is left or the app goes to background; resume or
  restart cleanly on return.
- If only the fallback engine is available, analysis still works but every screen shows
  "Basic engine — results are less accurate", and the cache key records the engine type.

## 3. Evaluation and win probability (winProbability.ts)
- All scores in White's perspective (reuse Phase 3 evaluation.ts).
- Win % from centipawns (Lichess's published formula):
  winPercent = 50 + 50 × (2 / (1 + exp(−0.00368208 × cp)) − 1), with cp clamped to ±1000.
- Mate scores: mate for White → 100 %, mate for Black → 0 %.
- Document the formula and source (Lichess open-source code) in DECISIONS.md. Do not claim
  the numbers match Chess.com; their method is proprietary.

## 4. Move classification (moveClassification.ts) — documented thresholds
For each move, compare win % (from the mover's perspective) before and after the move,
and compare the played move with the engine's best move from the position before.
- Best: played move = engine best move, or win % loss ≤ 0.5
- Excellent: loss < 2
- Good: loss < 5
- Inaccuracy: loss ≥ 5 and < 10
- Mistake: loss ≥ 10 and < 20
- Blunder: loss ≥ 20
Mate handling (overrides the bands above):
- Mover had a forced mate and the move loses it (no mate anymore) → at least Mistake,
  labelled "Missed mate"; Blunder if the position is no longer winning (win % < 70).
- Mover had a forced mate and still has one after the move (longer mate) → never worse
  than Good.
- Move allows a forced mate against the mover when they were not already lost
  (win % > 10 before) → Blunder, labelled "Allows mate".
- Already completely lost (win % < 2) or completely won (win % > 98) positions: cap
  classification at Inaccuracy unless the result flips (won → not won, or mate allowed).
- The last move that delivers checkmate is always Best.
- Record the final rules and every threshold in DECISIONS.md and in a short in-app
  "How classification works" info sheet. No random or arbitrary percentages.

## 5. Accuracy (accuracyCalculator.ts)
- Per-move accuracy (Lichess published formula):
  accuracy = 103.1668 × exp(−0.04354 × winPercentLoss) − 3.1669, clamped to 0–100.
- Game accuracy per player: average of the volatility-weighted mean and the harmonic mean
  of that player's move accuracies (Lichess method). Document it precisely. If you
  simplify, document exactly how.
- Games with fewer than 5 moves per player show "Not enough moves" instead of a number.

## 6. Full-game analysis (analysisService.ts)
- Evaluate every position of the game (start position + after every ply): best move,
  eval, principal variation.
- Progress UI: "Analysing move 23 / 61", progress bar, estimated time left, Cancel.
  Cancel keeps the results finished so far and shows them as partial.
- The board, move list and navigation stay usable while analysis runs.
- Cache results per game, keyed by gameId + engine type/version + depth preset. Reopening
  an analysed game is instant. "Re-analyse deeper" runs a stronger preset.
- Saved game records are never modified by analysis (Section 8C). Only the separate cache
  is written.
- Works for vs Computer, vs Friend, LAN (only after the game ended), imported and
  custom-position games.

## 7. Game review screen
- AnalysisSummary: White and Black accuracy, counts per classification for each player,
  "Missed opportunities" list (moves where the opponent had just made a Mistake/Blunder and
  the player failed to punish it: loss ≥ 10 from a winning chance created by the opponent).
- EvalGraph (react-native-svg, no new chart library): eval/win % across the game, markers
  for mistakes and blunders, tap or drag to jump to a move.
- Move list shows a ClassificationBadge next to each move (icon + text, not colour only).
- MoveExplanation for the selected move, e.g. "Nf3 is a Mistake (−1.3). Best was
  Bxf7+ (+1.8)." or "Qh5 allows mate in 2." Show arrows: played move and best move in
  different styles.
- Navigation: start, back, forward, end, "next mistake" / "previous mistake" for each player.
- Button "Analyse this position" opens the analysis board at the selected position (a copy).

## 8. Analysis board (/app/game/analysis.tsx) — Section 8C
- Free board: move both colours, no clocks, no game end popups (status shown in a banner).
- Engine panel: toggle engine on/off, depth reached, EngineLines with top 3 lines (MultiPV 3),
  each with eval and SAN principal variation. Tap a line to play its first move.
- EvalBar beside the board (vertical in portrait, adjusted in landscape), animated with
  Reanimated, flips with board orientation, shows the number (e.g. +1.4, M3), uses win %
  for bar height, accessibilityLabel "White better by 1.4 pawns".
- Best-move arrow toggle.
- Variations (moveTree.ts): playing a different move from a past position creates a
  variation instead of overwriting the main line. Navigate into and out of variations,
  delete a variation, promote a variation to main line. Show variations in the move list
  in brackets with indentation.
- Reset to start, Flip, Import FEN / PGN (reuse Phase 5), Export FEN, Export PGN including
  variations and eval comments ({[%eval 0.45]}).
- "Save as new game" stores it as a new saved game with source "analysis". It never
  overwrites an existing saved game.
- Entry points: Home "Analysis" (start position), GameOverDialog "Analyze", Saved Games
  "Analyze", saved game review, custom position editor "Analyze", FEN import "Analyze".

## 9. Performance and lifecycle
- No board or UI freeze during analysis. Only the eval bar, engine lines and progress
  components re-render on engine updates.
- Analysing a 60-move game at Standard preset must complete without the app being killed
  in the foreground; report the measured time.
- Leaving the screen cancels the job and keeps partial results in the cache.

## 10. Tests — all must pass
Unit:
- winProbability: cp 0 → 50 %, symmetry, clamping, mate values
- accuracy per move formula and game accuracy, including the "not enough moves" case
- classification: each band boundary (0.5, 2, 5, 10, 20), Best by move match, every mate
  rule, lost/won-position caps, mating move always Best
- missed-opportunity detection
- moveTree: add variation, navigate, delete, promote, PGN export with variations,
  roundtrip with the Phase 5 importer (main line preserved)
- analysis job: progress events, cancel keeps partial results, cache hit, cache key by
  engine type and preset, saved game record untouched
- engine priority: analysis refused/paused while a vs Computer game is active
Integration ("verify against actual engine results", Section 22):
- Run the REAL Stockfish build used by the app (the same JS/WASM build can run in Node for
  tests) on fixture games:
  - a short game where one side leaves its queen hanging → that move is Blunder
  - Scholar's mate (1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6 4.Qxf7#) → 3...Nf6 is Blunder
    ("Allows mate"), 4.Qxf7# is Best
  - a quiet master-level opening line → no Mistakes or Blunders
  Mark these as slow tests and document how to run them in TESTING.md. They must pass.
Component:
- EvalBar label and flip, ClassificationBadge text, AnalysisProgress cancel, EngineLines tap
Manual on Android (record in TESTING.md):
- Analyse a full game from GameOverDialog → summary, graph, badges, explanations correct
- Cancel halfway → partial results; reopen → continues from cache
- Analysis board: explore variations, export PGN, re-import, variations main line intact
- Background during analysis → stops; return → resumes
- Fallback mode forced → analysis works with the warning label

## 11. Definition of done
- tsc 0 errors, lint 0, all tests pass including the real-engine integration tests
- All Analyze buttons visible and working; nothing hidden for "later" remains from earlier
  phases except what DEVELOPMENT_PROGRESS.md lists for Phase 7
- Docs updated: ARCHITECTURE.md (analysis pipeline), DECISIONS.md (formulas, thresholds),
  ENGINE_SETUP.md, TESTING.md, DEVELOPMENT_PROGRESS.md

## 12. Report
Section 28 format, honest statuses. Also include:
- Final classification thresholds and accuracy method as implemented
- Measured analysis time for a 40-move game at Quick / Standard / Deep on the test device
- Real-engine integration test results
- Under NEXT PHASE, what Phase 7 needs (e.g. stats using accuracy, puzzle hints reusing
  the engine, settings for default analysis depth)

Show full file contents. No placeholders, no TODOs, no "..." in code.
