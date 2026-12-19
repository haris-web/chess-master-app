# Decisions

Each entry: context → decision → consequences. Newest at the bottom.

## D-001 Expo SDK 58 (already in the repo)

- The workspace was initialised with Expo SDK 58.1 (React Native 0.88.2, React 19.3.0, TypeScript 6.0).
- SDK 58 is the latest stable SDK at the time of writing (`npm view expo version` → 58.1.4).
- New Architecture is always on in SDK 55+ (cannot be disabled). Every native dependency below supports it.
- Android: minSdk 24 (Android 7), compileSdk 37, targetSdk 36.

## D-002 Routes live in `src/app/`, not `/app`

- The master prompt lists `/app`; the repository's `AGENTS.md` requires `src/app/` with all non-route code outside it.
- Expo Router supports both. We use `src/` so routes, components, features and stores share one root.
- The rest of the requested structure is kept, just under `src/`: `src/components`, `src/features`, `src/store`, `src/lib`.

## D-003 Persistence: react-native-mmkv v4 (Nitro)

- MMKV is mandated. v4.3.2 is built on `react-native-nitro-modules` (0.37) and supports the New Architecture.
- It is **not** in Expo Go. The app is run through a development build (`npx expo run:android` or `eas build --profile development`). This is needed anyway for a real device test of the engine and audio.
- MMKV auto-mocks itself under Jest (`JEST_WORKER_ID`), so store logic is testable without native code.
- All access goes through `src/lib/storage` (a typed key/value wrapper + a Zustand `StateStorage` adapter). If MMKV ever becomes a blocker, AsyncStorage can replace it behind the same interface.

## D-004 Stockfish build: `stockfish@19.0.2`, _lite single-threaded_ flavour

| Flavour         | Size                       | Needs SharedArrayBuffer / COOP+COEP |
| --------------- | -------------------------- | ----------------------------------- |
| full            | ~99 MB wasm                | yes                                 |
| full single     | ~99 MB wasm                | no                                  |
| lite            | 1.7 MB                     | yes                                 |
| **lite single** | **28 KB js + 1.8 MB wasm** | **no**                              |
| asm.js          | 3.2 MB, slow and weak      | no                                  |

- Android WebView pages cannot be cross-origin isolated from a local source, so multi-threaded builds cannot run.
- The full NNUE builds would add ~99 MB to the APK. The lite network is far stronger than any human; strength is then _reduced_ per difficulty level.
- Verified on this machine (Node 22): the engine prints `Stockfish 19 Lite WASM`, answers `uci`, and returns `bestmove` at depth 8 in ~250 ms.
- Supported strength options: `Skill Level` 0–20, `UCI_LimitStrength`, `UCI_Elo` 1320–3190, `MultiPV`, `Hash`.

## D-005 Engine host: hidden `react-native-webview` + a bootstrap Web Worker

- React Native has no Web Worker API. The WebView has its own renderer process/thread, so search work never blocks the RN JS thread.
- The engine script, when run as a worker, loads its `.wasm` with `fetch()` from a URL in `self.location.hash`. `file://` fetches and multi-MB data-URL fragments are unreliable in Android WebView.
- Decision: the WebView page creates a worker from a Blob that (1) receives the engine JS text and the WASM `ArrayBuffer` (transferred, not copied), (2) overrides `self.fetch` to answer the wasm request from that buffer, (3) evaluates the engine script. No network access happens.
- The UCI layer is transport-agnostic (`EngineTransport` interface). The app uses the WebView transport; Jest uses a Node transport that drives the **same real engine**, so protocol tests are not mocked.
- Status: designed in Phase 0, to be implemented and verified in Phase 3 — including on Android.

## D-006 Licensing — needs owner confirmation

- Stockfish and stockfish.js are **GPL-3.0**. Distributing an APK that bundles them makes the app a GPL-3.0 combined work: the complete corresponding source must be offered to everyone who receives the APK.
- The current `LICENSE` file is the Expo template's MIT notice (copyright 650 Industries), not a licence chosen for this app.
- Proposed: license Chess Master under GPL-3.0-or-later and keep the source publicly available. This is compatible with the planned assets (Lichess puzzle DB is CC0; the common open piece sets are GPL/CC-BY-SA).
- Until the owner confirms, no licence file is changed. **Phase 9 (public APK distribution) is blocked on this decision.**

## D-007 Audio: `expo-audio` (not `expo-av`)

- `expo-av` is deprecated; SDK 58 documents `expo-audio` (`createAudioPlayer`, `preload`, `release`).

## D-008 Fallback engine thread (open, decided in Phase 3)

- The prompt requires the fallback search to run off the UI thread with a genuinely supported mechanism.
- Candidates: (a) a `react-native-worklets` background runtime (`createWorkletRuntime`), (b) the same WebView host when the failure was Stockfish-specific (e.g. WASM compile error) rather than WebView-wide.
- Will be chosen with evidence in Phase 3 and recorded here.

## D-009 Package-install note (Windows)

- `npx expo install … -- --dev` did not forward `--dev` from Git Bash; dev packages were moved to `devDependencies` by hand.
- `react-dom` was pinned to `19.3.0` via `npx expo install react-dom`; the auto-resolved 19.3.1 required React 19.3.1 and broke installs.

## D-010 Scope addition: LAN multiplayer (Section 31) and phase order

- Approved by the owner: "Play on Wi-Fi" as Phase 5B. Phase order is now 0, 1, 2, 3, 4, 5, 5B, 6, 7, 8, 9.
- Approved packages: react-native-tcp-socket, react-native-zeroconf, expo-network, expo-document-picker, expo-file-system. Approved Android permissions: INTERNET, ACCESS_NETWORK_STATE, ACCESS_WIFI_STATE, CHANGE_WIFI_MULTICAST_STATE. Nothing else without approval.
- Home shows "Play on Wi-Fi" as unavailable until Phase 5B. `HomeFeature.availableInPhase` became a string so it can hold "5B".
- Briefs for every phase received so far are saved verbatim in `docs/phase-briefs/`.

## D-011 cburnett piece licence

- The brief says CC BY-SA 3.0; Lichess's COPYING.md lists the set as GPLv2+. Both permit use in a GPL-3.0 app with attribution. Recorded in LICENSES.md and README. Confirmation is folded into D-006 (blocks Phase 9 only).

## D-012 Board input: Gesture Handler v3 hook API, Reanimated shared values

- RNGH 3.3 ships the v3 hooks (`usePanGesture`, `useTapGesture`, `useExclusiveGestures`, `GestureDetector`), which this project uses. One pan and one tap gesture sit on the whole board (not one per square). The pan has priority, and the tap fires only when the finger did not move.
- Drag runs on the UI thread. The board pushes a map of draggable squares with their legal, non-promotion destinations into a shared value, so a legal drop settles on its square immediately. Illegal drops and promotions slide back home. Both paths then call the same store action as tap (`tryMove`), so chess.js stays the only rules authority.
- The React Compiler ESLint rules forbid `sharedValue.value = x` in components, so code uses `.get()` / `.set()`.
- Jest: `react-native-reanimated/jest/resolver` selects the JS implementations, `react-native-worklets/src/mock` replaces the native Worklets runtime, and `react-native-gesture-handler/jestSetup` mocks the native module. Gesture callbacks themselves are not exercised in Jest; tests drive the board through each square's accessibility "activate" action, which calls the same `selectSquare`/`tryMove` path as a tap.

## D-013 Windows local native builds exceed MAX_PATH

- `gradlew assembleRelease` fails in `:app:buildCMakeRelWithDebInfo[arm64-v8a]`. Ninja (from SDK CMake 3.22.1) cannot stat a Gesture Handler codegen object, because the path is over 260 characters: `E:\project\Chess\android\app\.cxx\RelWithDebInfo\<hash>\arm64-v8a\rngesturehandler_codegen_autolinked_build\…\E_\project\Chess\node_modules\react-native-gesture-handler\shared\shadowNodes\…\RNGestureHandlerDetectorShadowNode.cpp.o`.
- A `subst` drive does not help: autolinking resolves node_modules back to the real `E:\project\Chess` path.
- Options, all needing an owner decision: (a) enable Windows long paths (`LongPathsEnabled=1`, admin) and install a newer SDK CMake/ninja that supports them; (b) move the project to a very short path such as `E:\c`; (c) build in the cloud with EAS (`eas build -p android --profile preview`, needs an Expo login). The `android/` folder stays generated; nothing is hand-edited.

**Resolution (2026-12-18):** the owner chose (c), EAS cloud builds. The project is linked as `@harisjamali_dev/chess-master` (ID 9ef79e7a-2783-4394-a9aa-c358897a9e68); EAS generated and stores the Android keystore. The first `preview` build (d2711d03-11c1-4ee8-bf75-f9d23f88b558) **finished successfully** in about 25 minutes and produced an APK for all four ABIs. Local Windows builds are still blocked by MAX_PATH.

## D-014 Fallback engine (resolves D-008)

- When Stockfish cannot start, a basic engine (`fallbackEngine.ts`: negamax, alpha-beta, iterative deepening, Zobrist table, quiescence, piece-square evaluation) plays instead and the UI says "Basic engine".
- It runs on the React Native JS thread, **time-sliced**: the top plies are async and yield every ~12 ms. That is cooperative scheduling, not a separate thread. It keeps the UI responsive in tests and on the emulator-free checks here; it has not been measured on a low-end phone.

## D-015 Clocks

- Monotonic time (`performance.now`) drives every clock; wall-clock time is used only for timestamps in records.
- A running clock is saved in paused form and comes back paused after a restart.

## D-016 Draw offers vs the computer

- The computer judges an offer with a fixed 800 ms search, independent of its level (`drawPolicy.ts`): a forced mate for it → decline; a forced mate against it → accept; eval ≤ −1.00 for it → accept; −1.00 < eval ≤ +0.30 → accept only from move 30 or when both sides have ≤ 13 points of non-pawn material; eval > +0.30 → decline.
- After a declined offer the player waits 20 plies (10 moves) before offering again vs the computer; in pass and play 2 plies; on Wi-Fi 4 plies (`LAN_DRAW_COOLDOWN_PLIES`).

## D-017 Persistence

- Each saved game is its own MMKV key (`savedGames:<id>`) plus a light index; the list never loads full records. There is no cap on the number of saved games; the list is tested with 500 games.
- An unreadable record is moved to a `corrupt:` key and reported, never silently dropped.
- The single resume slot (`currentGame`) holds the unfinished computer or pass-and-play game. Wi-Fi games never use it (they cannot be continued alone).

## D-018 Review screen is separate from the saved-game viewer

- `saved-games/[id]` stays a plain read-only viewer. Engine review lives on its own screen, `game/review/[id]`, with its own store (`createGameStore` + `GameStoreProvider`), so the global game store (the game in progress) is never touched by a review or the analysis board.

## D-019 Wi-Fi play: protocol and clock rules

- TCP on port 47653 with newline-framed JSON, discovered with mDNS/DNS-SD (`_chessmaster._tcp`). Every message is validated against a strict schema; anything over 16 KB is dropped; nothing received is ever executed.
- The host (the player who accepted the challenge) is the source of truth. Every game message carries the game id and a random token.
- Clocks: each side runs its own clock and reports its remaining time with every move. The opponent's flag falls only after a 3 s grace (`LAN_FLAG_GRACE_MS`), to absorb network delay.
- Leaving a game = an abandoned loss. A disconnected opponent has 60 s to come back; then the player can wait, claim the win or abort (no result).
- Out of sync (a move that does not replay): the host sends its full state; a guest that still cannot replay aborts the game and says so.
- `react-native-tcp-socket` declares `CHANGE_NETWORK_STATE`. It is not needed and is **removed** from the merged manifest via `android.blockedPermissions`. The merged manifest was checked (`npx expo config --type introspect`).

## D-020 Move classification and accuracy

- Win %: Lichess formula `50 + 50·(2/(1+e^(−0.00368208·cp)) − 1)`, cp clamped to ±1000. Mate scores map to 0/100.
- Classification by win-% loss for the mover: Best ≤ 0.5 (or the engine's own move), Excellent < 2, Good < 5, Inaccuracy < 10, Mistake < 20, Blunder ≥ 20. Losing a forced mate is at least a Mistake ("Missed mate"); allowing a forced mate from a position that was not lost is a Blunder ("Allows mate").
- Because cp is clamped, a centipawn score never exceeds 97.5 % win; the "already decided (≥ 98 %)" leniency therefore only applies when mate scores are involved.
- Accuracy: Lichess method (per-move accuracy from win-% loss; game accuracy = mean of a volatility-weighted mean and a harmonic mean). It needs at least 5 moves per side. These are not Chess.com numbers and are labelled as such.
- Presets: Quick (200 ms per position), Standard (depth 14, ≤ 500 ms), Deep (depth 18, ≤ 1.5 s). Results are cached per game, engine and preset; a cancelled run resumes where it stopped.
- Analysis never runs while a game against the computer or on Wi-Fi is in progress (`enginePriority`).

## D-021 Puzzles: generated in-house, not downloaded

- The brief suggests the Lichess puzzle database (CC0). Downloading it needs the owner's permission, which was not available overnight, so puzzles are **generated in-house** (`scripts/generate-puzzles.js`) with the bundled Stockfish build:
  1. Stockfish plays itself from varied openings; sometimes a side plays one of its weaker choices or a random legal move (how real games produce tactics).
  2. A position becomes a puzzle when the side to move has a decisive win (mate, or ≥ +2.5 pawns), was not already winning before the opponent's move (mate mode: forced mates in ≤ 4 also from winning positions), and **only one move wins**: the second-best move is not winning (≤ +2 pawns; for mates, not a mate and ≤ +5).
  3. The solution continues with the opponent's best defence while the winning move stays unique, and always ends on the solver's move. Each puzzle is re-checked at depth 16.
- `scripts/merge-puzzles.js` re-validates every solution with chess.js, removes duplicates and assigns ids (`cm0001`…). Jest validates every bundled puzzle again (legal moves, side to move, odd length, mates end in checkmate).
- Difficulty ratings are **estimates** (solution length, quiet first move, whether a 4-ply search finds it); they are not Lichess ratings. Each puzzle records its origin and the engine used.
- On the last move any other checkmate is also accepted (mate cannot be improved on).
- If the owner prefers real Lichess puzzles, the data file can be replaced with a CC0 extract in the same format without code changes.

## D-022 Local rating and statistics

- Elo-style: expected score `1/(1+10^((opp−you)/400))`, K = 40 for the first 20 rated games, then 20; floor 100; start 1200.
- Opponent strength: computer levels 4–7 use their configured UCI_Elo (1400/1700/2000/2400); levels 1–3 and 8 are estimates (400/700/1000, 2800). A Wi-Fi opponent's strength is unknown, so they count as an equal opponent. Pass and play is not rated and is tallied as White won / Black won / draws.
- A finished game is counted once (ids remembered). Aborted, unfinished, imported and analysis games are not counted; a Wi-Fi game the opponent left counts as a win.
- Puzzle rating is separate: Elo against the puzzle's estimated rating, K = 48 for the first 20 attempts then 32. Only the first attempt counts; a hint or the shown solution makes the attempt unsuccessful.
- The app always labels it "local rating … not a FIDE or online rating".

## D-023 Sounds, haptics and piece sets

- Sounds are synthesised by `scripts/generate-sounds.js` (original work, 16-bit mono WAV, ~140 KB total): move, capture, check, castling, promotion, game end, low time, error. Played with `expo-audio` players created once and reused.
- Haptics via `expo-haptics`: selection, own move (light), capture (medium), promotion and result (success), low time (warning), invalid move (error).
- Every board emits the same events (`gameEvents`), so games, puzzles and analysis share one feedback path that reads the Sound/Haptics/per-sound/low-time settings at play time.
- Three piece sets: Classic (cburnett), Ivory (cburnett recoloured — the GPL permits modification) and Minimal (original geometric artwork drawn for this app). No other artwork was added.
- "Confirm moves" holds a move until Confirm/Cancel in games (computer, pass and play, Wi-Fi); it never applies to puzzles or the analysis board.
