# CONTINUE: PHASE 4 — CLOCKS AND GAME CONTROLS

Follow the MASTER PROJECT PROMPT (especially Sections 10, 11, 12 and 13). Phase 3 should be complete.

## STEP 0 — Verify before coding
1. Read DEVELOPMENT_PROGRESS.md, DECISIONS.md, ARCHITECTURE.md, ENGINE_SETUP.md, then
   inspect the real code.
2. Run tsc, lint and the full test suite. Fix any Phase 3 failures first and report them.
3. Confirm vs Computer works on a development build before adding clocks on top of it.

## SCOPE
Section 22, Phase 4: all time controls, custom clocks, increment, timeout, background pause,
undo, redo, resignation, draw offers, new game, rematch, result modal. Applies to BOTH
Play vs Friend and Play vs Computer.

Out of scope: saving/resuming games and the saved games list (Phase 5), analysis (Phase 6),
sounds, haptics, statistics and rating (Phase 7).
Build hook points for them now: a `buildGameRecord()` function that returns a complete,
serialisable game record (Phase 5 will save it), and a `gameEvents` emitter for
'move' | 'capture' | 'check' | 'lowTime' | 'gameEnd' (Phase 7 will attach sound/haptics).

## 1. Files
/features/clock/clockService.ts     ← pure clock logic, time source injected
/features/clock/timeControls.ts     ← presets + custom validation
/features/clock/clockTypes.ts
/features/game/gameControls.ts      ← pure: undo, redo, resign, draw, rematch rules
/features/game/drawPolicy.ts        ← AI draw-acceptance policy (engine-based)
/features/game/gameRecord.ts        ← buildGameRecord()
/features/game/gameEvents.ts
/components/game/ChessClock.tsx
/components/game/TimeControlPicker.tsx
/components/game/GameOverDialog.tsx
/components/game/DrawOfferDialog.tsx
/components/game/ConfirmDialog.tsx  (or reuse /components/common/AppModal.tsx)
/components/board/BoardControls.tsx ← extend with Undo, Redo, Resign, Draw, Pause
/store/gameStore.ts                  ← extend
Tests in /tests/unit/clock, /tests/unit/controls, /tests/components

## 2. Time controls (timeControls.ts)
Presets exactly as Section 10: Unlimited, Bullet 1+0 and 2+1, Blitz 3+0, 3+2, 5+0,
Rapid 10+0 and 15+10, Classical 30+0, and Custom.
- Custom: initial time 30 seconds to 180 minutes, increment 0 to 60 seconds. Validate input
  and show clear errors.
- TimeControlPicker added to the pre-game setup of BOTH friend.tsx and computer.tsx,
  grouped by category, with the last choice preselected (in-memory for now; Phase 5 persists).

## 3. Clock logic (clockService.ts) — accuracy rules
- Never count interval ticks. State per side: remainingMs. Plus activeColor,
  turnStartedAt (monotonic timestamp), status 'notStarted' | 'running' | 'paused' | 'flagged'.
  Displayed time = remainingMs − (now − turnStartedAt) for the active side.
- Time source: use a monotonic clock (performance.now() if available in the RN runtime,
  verify it). Inject `now()` so tests can use fake time.
- Start rule: no clock runs before White's first move. After White's first move, Black's
  clock starts. Document this choice in DECISIONS.md.
- On each legal move: subtract elapsed time from the mover, check for flag, add the
  increment to the mover (Fischer increment), switch the active side, set new turnStartedAt.
- Flag detection must not depend on a re-render: run a timer (setTimeout) set to fire at the
  exact moment the active side reaches zero, recalculated after every switch, pause or resume.
- The UI ticks only for display: refresh about every 100 ms when under 20 s and every
  250–500 ms otherwise. Only ChessClock re-renders, never the board.
- Timeout result (FIDE 6.9): the side that flags loses, UNLESS the opponent cannot possibly
  checkmate. Then it is a draw. Implement a documented `hasMatingMaterial(color)` check:
  the opponent having only a king means draw; only K+B or only K+N against a bare king means
  draw. All other cases are a win for the opponent. Record the exact rule in DECISIONS.md.
- Clock state must be fully serialisable. When serialised, a running clock is converted to
  paused with its remaining time (Phase 5 will rely on this).

## 4. ChessClock UI
- One clock in each PlayerInfo bar. The active clock is visually emphasised, using more than
  colour alone (Section 21).
- Format: h:mm:ss when 1 hour or more, m:ss when 20 seconds or more, ss.t (tenths) below 20 s.
- Low-time warning: below 10 seconds, or below 10% of the initial time for controls of
  3 minutes or more, whichever is larger but capped at 30 s. Show the red state and emit
  'lowTime' once per player per game.
- Unlimited: no clocks shown and no clock logic running.
- accessibilityLabel such as "White, 2 minutes 13 seconds remaining".

## 5. Pause and background
- AppState: when the app goes to background or inactive, pause the clock and stop any engine
  search (Phase 3 already stops search; make sure both happen). When it returns, do NOT
  auto-resume. Show a "Game paused — tap to resume" overlay.
- Pause button in BoardControls for timed games in both modes. While paused: clocks stopped,
  board input disabled, board pieces hidden behind the pause overlay (stops pass-and-play
  players from thinking on paused time).
- Clocks must lose zero time while paused or backgrounded. Test this.

## 6. Engine with clocks (vs Computer)
- The engine's clock runs too. Engine search time = min(level movetime, a safe fraction of
  its remaining time, e.g. remaining / 30 + increment × 0.8), never below 50 ms.
- The engine must never lose on time in normal play. Add a test with a 1+0 clock.
- The time spent waiting for the minimum "thinking" display time (Phase 3) counts against
  the engine's clock, so keep that delay small and consistent.

## 7. Undo / Redo (Section 11)
- Store a clock snapshot with every ply so undo restores the clocks exactly.
- Play vs Friend: undo one ply at a time.
- Play vs Computer:
  - Engine already replied → undo the engine move AND the human move, back to the human's turn.
  - Engine is thinking → stop the search, discard its result (staleness rules), undo the
    human move only.
  - Human playing Black, only the engine's first move made → undo is disabled.
- Redo replays stored moves (pairs in vs Computer) and their clock snapshots. Any new move
  clears the redo stack.
- If the user is in review mode, Undo first returns to the live position.
- Undo after checkmate or stalemate reopens the game. Undo after resignation, timeout or
  agreed draw is NOT allowed (those are final decisions).
- Mark the game record with `takebacksUsed: number` and `hintsUsed: number`
  (Phase 7 will exclude such games from rating). Show a small "takebacks used" tag in the header.

## 8. Resignation
- Resign button opens a confirm dialog.
- vs Computer: the human resigns.
- Play vs Friend: the side to move resigns by default. The dialog lets the user choose
  "White resigns" or "Black resigns", so the waiting player can also resign.
- Result: "White wins by resignation" / "Black wins by resignation".

## 9. Draw offers (Section 11)
Play vs Friend:
- The side to move can offer a draw. The device shows DrawOfferDialog to the other player
  ("Black offers a draw — hand the device to White") with Accept / Decline.
- The offer is also valid if the opponent makes a move instead of answering (making a move
  declines it). Max one offer per player until the opponent has moved.

Play vs Computer (drawPolicy.ts — documented in DECISIONS.md):
- On offer, get the engine evaluation from the ENGINE's point of view with a fixed search
  (e.g. 800 ms, full strength, independent of the opponent level), with the "Thinking…" indicator.
- Policy:
  - engine eval ≤ −1.00 → accept (the engine is worse)
  - −1.00 < eval ≤ +0.30 → accept only if move number ≥ 30 OR total non-pawn material
    ≤ 13 points each; otherwise decline
  - eval > +0.30 → decline
  - forced mate for the engine → decline; forced mate against the engine → accept
- Cooldown: after a declined offer, the human cannot offer again for 10 moves.
  Show a toast with the decision ("Stockfish declined the draw").
- Works with the fallback engine too, using its evaluation.
- Claimable draws from Phase 2 (threefold, 50-move) still work in both modes.

## 10. Game over (Section 12) — GameOverDialog
Results to support, with text titles and the reason:
White/Black wins by checkmate, by resignation, on time · Draw by stalemate, by agreement, by
threefold repetition (claimed), fifty-move rule (claimed), fivefold repetition, 75-move rule,
insufficient material, timeout vs insufficient material.
- Show the final score (1-0 / 0-1 / ½-½), number of moves, time control, opponent
  (level for vs Computer).
- Actions: Rematch, Review Game (closes the dialog, enters move-history review), Home.
- Analyze: Section 27 rule 19 says no unimplemented buttons. Do NOT show it yet. Add it in
  Phase 6 and note this in DEVELOPMENT_PROGRESS.md.
- On game end: stop clocks, stop engine search, emit 'gameEnd', call buildGameRecord()
  (keep the record in the store for Phase 5).
- The dialog can be dismissed and reopened from a "Result" chip in the header.

## 11. New game and rematch
- New game: if a game is in progress, confirm first ("Abandon current game?"). Returns to
  the pre-game setup sheet with previous settings preselected.
- Rematch: same mode, time control and level.
  - Play vs Friend: colours/names swap.
  - vs Computer: if the user picked White or Black, swap colours; if Random, roll again.
  Document this in DECISIONS.md.
- Both reset clocks, history, takeback/hint counters, and call engine ucinewgame.

## 12. Android
- Android Back during an active timed game: pause the clock first, then show the Phase 2
  confirm dialog. "Continue game" leaves it paused with the resume overlay.
- Keep-awake stays active while a game is running and released when paused for over
  5 minutes or when the game ends.

## 13. Tests — all must pass (use fake time, no real waiting)
Clock:
- Correct elapsed subtraction; increment added to the mover only; side switch
- No clock before White's first move
- Flag exactly at zero; timeout → loss; timeout vs bare king / K+B / K+N → draw;
  timeout vs K+R → loss
- Pause/resume and background/foreground lose no time
- Serialise running clock → paused state with correct remaining time
- Display formatting at boundaries (1:00:00, 20.0 s, 19.9 s, 0.0 s)
- Low-time event fires once per player
Controls:
- Undo/redo in Play vs Friend, including clock restoration
- vs Computer undo after engine reply (2 plies), during engine thinking (1 ply, stale result
  discarded), disabled at the "engine's first move only" case
- New move clears redo; undo blocked after resign/timeout/agreement; allowed after checkmate
- Resign both colours; draw offer accept/decline/auto-decline on move
- drawPolicy for each eval band, mate cases, cooldown
- Rematch colour rules for Friend, fixed colour and Random
- buildGameRecord contains moves, PGN, FEN, result, reason, clocks, mode, level, counters
Engine timing:
- With a 1+0 clock the engine never flags over a full simulated game
Component:
- GameOverDialog renders every result type with the right text
- DrawOfferDialog accept/decline
- ChessClock low-time state and accessibility label

## 14. Definition of done
- tsc 0 errors, lint 0 errors, all tests pass (none skipped)
- On a real Android device or emulator (dev build): play a 1+0 bullet game vs Level 8 and
  lose on time; play 3+2 vs Friend with increments; background the app mid-game and confirm
  no time is lost; undo/redo in both modes; resign; draw offer accepted and declined
- DEVELOPMENT_PROGRESS.md, ARCHITECTURE.md, DECISIONS.md, TESTING.md updated

## 15. Report
Use the exact Section 28 format with honest statuses. Also include:
- The draw policy and timeout rule as implemented
- Measured clock drift over a 5-minute game on the device (target: under 100 ms)
- Under NEXT PHASE, list exactly what Phase 5 must persist from buildGameRecord() and the
  clock/store state to resume a game after the app is killed

Show full file contents. No placeholders, no TODOs, no "..." in code.
