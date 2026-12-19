# Client demo script (about 10 minutes)

Install the latest APK from BUILD.md / DEVELOPMENT_PROGRESS.md (Phase 9) before the meeting, open it once, and finish onboarding. Turn the phone's media volume up for the sounds.

## 1. Home and settings (1 min)

- Home: local rating, results, eight features — all enabled.
- Settings → switch Light/Dark, pick another board (6) and piece set (Classic, Ivory, Minimal). Go back: the board uses them everywhere.
- Point out: no login, no ads, works in airplane mode (turn airplane mode on now and keep it on for steps 2–6).

## 2. Play vs Computer (2 min)

- Level 3, White, 5+3 clock. Play a few moves: drag or tap, move sounds and vibration, legal-move dots.
- Show Hint (arrow), Take back, then Resign (or play on to a result).
- Game-over dialog → **Analyze**.

## 3. Game review (2 min)

- Tap **Analyse (Standard)**: progress bar with "Analysing move X / Y", ETA, Cancel.
- When done: accuracy per side, counts of Best/Excellent/…/Blunder, the evaluation graph (tap it to jump), badges in the move list, the explanation line ("Nf6 allows mate in 1."), next/previous mistake buttons.
- **Analyse this position** opens the analysis board at that move.

## 4. Analysis board (1 min)

- Eval bar, three engine lines (tap a line to play it), best-move arrow.
- Make your own move to create a variation; Promote line / Delete from here; Export → Copy PGN (includes variations and evals).

## 5. Puzzles (2 min)

- Puzzles → puzzle rating and streak → **Daily puzzle** or **Solve puzzles**.
- Make a wrong move first ("Not the move — try again"), then the right one; for longer puzzles the opponent replies automatically. Show Hint and Next puzzle. History lists attempts with rating changes.

## 6. Saved games and statistics (1 min)

- Saved Games: the games just played, filters, Export PGN, Analyze, Delete.
- Import → paste a PGN; Position editor → set up a position → Analyze or Play.
- Statistics: results per mode and per computer level, puzzle stats, local rating (clearly labelled "not FIDE/online").

## 7. Play on Wi-Fi (only with two phones)

- Turn airplane mode off; both phones on the same Wi-Fi (or one phone's hotspot).
- Play on Wi-Fi → names → the other phone appears → challenge → accept → play a few moves; offer a draw.
- **This has not yet been tested on two real phones.** Try it once before the meeting; if discovery fails, use "Connect by IP address". If it does not work, skip this part and say it is in device testing.

## Honest status to mention if asked

- All features are implemented and covered by automated tests (37 suites, 345+ tests, incl. real Stockfish).
- Not yet verified on devices: Wi-Fi play between two phones, sound/haptic feel on many devices.
- Puzzles are generated in-house and verified by Stockfish (no third-party data). Lichess's CC0 puzzle set can replace them on request.
- Licence decision (GPL-3.0 because of Stockfish) is open before public release.
