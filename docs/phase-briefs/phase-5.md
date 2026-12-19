# CONTINUE: PHASE 5 — PERSISTENCE AND IMPORT/EXPORT

Follow the MASTER PROJECT PROMPT (especially Sections 13, 14 and 20) including Section 31.
Phase 4 should be complete.

## STEP 0 — Verify before coding
1. Read DEVELOPMENT_PROGRESS.md, DECISIONS.md, ARCHITECTURE.md, then inspect the real code.
2. Run tsc, lint, full tests. Fix Phase 4 failures first and report.
3. Read the Phase 4 report: it lists exactly what buildGameRecord() and the clock/store
   state must persist. Use it.

## SCOPE
Section 22, Phase 5: auto-save, resume, saved games, delete, PGN import/export, FEN
import/export, clipboard, share sheet, custom position editor. Verify after a REAL app restart.
Out of scope: analysis (Phase 6), settings UI, stats, puzzles (Phase 7), LAN (Phase 5B).

## 1. Files
/lib/storage/storage.ts            ← storage interface: get/set/delete/keys, typed JSON helpers
/lib/storage/mmkvStorage.ts        ← MMKV implementation
/lib/storage/memoryStorage.ts      ← in-memory implementation (tests only)
/lib/storage/schema.ts             ← schema version + migrations
/lib/storage/validators.ts         ← runtime validation of stored records
/features/game/gamePersistence.ts  ← save/load current game, saved games index
/features/game/pgn.ts              ← export/import PGN
/features/game/fen.ts              ← export/import FEN
/features/editor/positionValidator.ts, fenBuilder.ts
/app/saved-games/index.tsx         ← list
/app/saved-games/[id].tsx          ← read-only game review
/app/game/custom-position.tsx      ← board editor
/components/game/ImportSheet.tsx, ExportSheet.tsx, ResumeGameCard.tsx
/tests/fixtures/pgn/*.pgn          ← real sample PGNs for tests

## 2. Storage layer
- MMKV behind the storage interface. If the installed MMKV version is incompatible with
  the project's architecture, use AsyncStorage behind the same interface and record why.
- Versioned schema: every record has `schemaVersion`. Write a migration runner that
  upgrades old records at startup. Include one real migration test (v1 → v2).
- Keys: `currentGame`, `savedGames:index` (lightweight list: id, date, mode, opponent,
  level, result, moveCount, timeControl, source), `savedGames:<id>` (full record),
  `prefs:lastSetup` (last mode, time control, level, colour, player names).
- Validate every record on read. A corrupt or unreadable record must never crash the app:
  skip it, log it, keep it under `corrupt:<id>`, and show a short notice.
- Store settingsStore data through the same layer now (Phase 7 builds the settings UI).

## 3. Auto-save and resume
- Save the current game after every move, undo, redo, pause, draw offer, and game end
  (debounced ~300 ms), and immediately (no debounce) when the app goes to background and
  when the user confirms "Leave game".
- Saved state: everything from buildGameRecord() plus live state: FEN, full move list with
  clock snapshots, redo stack, mode, level, colours, names, time control, clock state
  (always stored as paused), claimable-draw state, draw-offer cooldown, takebacksUsed,
  hintsUsed, orientation, timestamps.
- On launch, if an unfinished game exists, Home shows ResumeGameCard (mode, opponent,
  moves, time left) with Continue and Discard (Discard asks for confirmation).
- Continue restores the game exactly, with the clock paused and the resume overlay. If it
  is the engine's turn, request the engine move after the user resumes.
- Starting a new game while one is unfinished asks: "Abandon current game?"
  (abandoned games are saved with result "*" and reason "abandoned").
- Update the Android Back dialog from Phase 2: the game is now saved before leaving.
- Completed games are saved to the saved games list automatically (Section 12).

## 4. Saved Games screen (Section 14)
- List from the index (do not load full records for the list). Shows date, mode, opponent,
  level, result, number of moves, time control. Newest first.
- Filter chips: All, vs Computer, vs Friend, Imported (and Wi-Fi from Phase 5B).
- Empty state with a button to start a game.
- Row actions: Open (review), Continue (only for unfinished games), Export, Delete.
  Delete asks for confirmation, then removes the record and the index entry together.
  Also "Delete all" in the overflow menu, with confirmation.
- Review screen (`[id].tsx`): read-only board + MoveHistory navigation, result banner,
  Export, and "Play from this position" (opens mode choice).
- Analyze button: still hidden until Phase 6. Note this in DEVELOPMENT_PROGRESS.md.
- Performance: works smoothly with 500 saved games (test with generated records).

## 5. PGN (Section 14)
Export:
- Seven Tag Roster: Event "Casual game", Site "Chess Master (Android)", Date YYYY.MM.DD,
  Round "-", White, Black (e.g. "Stockfish Level 5"), Result.
- Plus: TimeControl (e.g. "180+2" or "-"), Termination, PlyCount, and SetUp "1" + FEN when
  the game started from a custom position.
- Clock comments per move `{[%clk 0:02:57]}` for timed games.
- Wrap lines at 80 characters; standard escaping in tag values.
Import:
- From paste (clipboard button) or a .pgn file (expo-document-picker).
- Handle: headers, comments, NAGs ($1, !, ?), nested variations (keep main line only, and
  say so), SetUp/FEN, result tokens, Windows line endings, BOM, extra whitespace.
- Multi-game files: show a list of games found (White–Black, date, result) to pick one or
  import all.
- Validate every move with chess.js. On error show a useful message: game number, move
  number and the bad token. Never import a partly-broken game silently.
- Imported games are saved with source "imported" and open in review.
- Size limit (e.g. 2 MB per file) with a clear message.

## 6. FEN
- Export current position: copy to clipboard and share.
- Import: validate with chess.js AND positionValidator (below). Clear errors, e.g.
  "Black king missing", "Pawn on 8th rank", "Side not to move is in check".
- After import: "Play vs Friend", "Play vs Computer", or "Open in editor".

## 7. Clipboard and share sheet
- expo-clipboard for copy/paste of PGN and FEN, with a short "Copied" toast.
- Share: write a .pgn file to the cache directory (expo-file-system), then share it with
  expo-sharing. Filename like `chess-master_2026-12-18_white-vs-stockfish-l5.pgn`
  (letters, digits, - and _ only). Also allow sharing PGN as plain text.
- Clean up old cache files.

## 8. Custom position editor (/app/game/custom-position.tsx)
- Board + piece palette (all 12 pieces) + eraser. Tap palette piece then tap squares to
  place; tap a placed piece with the eraser to remove; drag a piece off the board to remove.
- Buttons: Clear board, Starting position, Flip board, Paste FEN, Copy FEN.
- Controls: side to move; castling rights (each option disabled automatically when its king
  or rook is not on its home square); en passant square (only offer squares that are
  actually possible); halfmove clock and fullmove number.
- Live FEN preview under the board.
- positionValidator checks: exactly one king per side; kings not adjacent; no pawns on
  ranks 1/8; max 16 pieces and 8 pawns per side; extra pieces count consistent with missing
  pawns (promotions); side NOT to move is not in check; side to move is not in an
  impossible check (e.g. by more than two pieces); castling and en passant consistent.
  Show all errors at once; the Start buttons stay disabled until the position is valid.
- Start: Play vs Friend or Play vs Computer (with the normal setup sheet). Games from a
  custom position store and export the starting FEN.

## 9. Tests — all must pass
- Storage: save/load/delete roundtrip (memory adapter), migration v1 → v2, corrupt record
  handled without crash, index and record stay consistent after delete
- Auto-save triggers (move, undo, game end, background) and debounce
- Resume restores FEN, moves, redo stack, clocks (paused, exact ms), mode, level, counters
- PGN export: tags, result, clock comments, custom FEN start, line wrapping
- PGN roundtrip: export → import gives identical moves, result and start position
- PGN import fixtures: comments, NAGs, variations, multi-game file, custom FEN, CRLF + BOM,
  and invalid files (illegal move, bad header, truncated, empty) with correct error messages
- FEN validator: every rule above with valid and invalid examples
- Editor: castling/en passant options enable/disable correctly
- Saved games list with 500 records renders and filters correctly
- Components: ResumeGameCard, delete confirmation, ImportSheet errors

## 10. Real restart verification (required, Section 22)
On a real device or emulator with a dev build:
1. Start a 5+0 game vs Level 4, play 10 moves, force-stop the app
   (swipe away, or `adb shell am force-stop com.haris.chessmaster`), reopen → resume exact
   position and clocks.
2. Force-stop while the engine is thinking → on resume, engine moves after Continue.
3. Finish a game → appears in Saved Games after restart.
4. Import a multi-game PGN file, restart, games still there.
5. Delete a game, restart, it stays deleted.
Record results in TESTING.md.

## 11. Definition of done
- tsc 0 errors, lint 0, all tests pass (none skipped)
- All five restart checks pass on Android
- Docs updated: ARCHITECTURE.md (storage, schema, migrations), DECISIONS.md, TESTING.md,
  DEVELOPMENT_PROGRESS.md

## 12. Report
Section 28 format, honest statuses. Also include: storage size per saved game, schema
version, and under NEXT PHASE what Phase 5B (LAN) needs from persistence.

Show full file contents. No placeholders, no TODOs, no "..." in code.
