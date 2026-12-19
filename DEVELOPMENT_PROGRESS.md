# Development Progress

**Current phase:** Phase 1 — Project setup and home screen

## Phase 0 — Environment and architecture: Complete

### Environment (inspected 2026-12-18)

| Item           | Found                                                                                                            | Status                                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| OS             | Windows 10 Pro 19045                                                                                             | OK                                                                                                                                    |
| Node / npm     | 22.18.0 / 11.7.0 (SDK 58 needs ≥ 22.13)                                                                          | OK                                                                                                                                    |
| JDK            | OpenJDK 17.0.20 (Microsoft) on PATH. **`JAVA_HOME` points to a missing folder** (`C:\Program Files\Java\jdk-17`) | Builds here set `JAVA_HOME` to `C:\Program Files\Microsoft\jdk-17.0.20.101-hotspot` per command; owner should fix the system variable |
| Android SDK    | `%LOCALAPPDATA%\Android\Sdk`; platforms 27/29/33/35; build-tools 30.0.3/33.0.0; licences accepted                | SDK 37 platform + NDK missing (Gradle can fetch them on first build)                                                                  |
| `ANDROID_HOME` | not set                                                                                                          | must be set for local Gradle builds                                                                                                   |
| Devices        | `adb devices` → none; no emulator system images or AVDs                                                          | **Device testing blocked until a phone is connected**                                                                                 |
| RAM            | 7.9 GB total, ~1.4 GB free                                                                                       | emulator not practical; local release builds will be slow                                                                             |
| Disk           | E: 264 GB free; C: 22 GB free                                                                                    | Gradle/NDK caches live on C: — watch space                                                                                            |
| Expo / EAS CLI | `npx expo` (local); `eas-cli` not installed                                                                      | EAS needs the owner's Expo account login                                                                                              |

### Package compatibility (resolved with `npx expo install`)

expo 58.1.4 · expo-router 58.1.1 · react-native-reanimated 4.7.1 + worklets 0.13.3 · gesture-handler 3.3 · react-native-svg 15.16.0 · react-native-webview 14.0.1 · expo-audio · expo-haptics · expo-keep-awake · expo-clipboard · expo-sharing · expo-document-picker · expo-file-system · react-native-mmkv 4.3.2 + nitro-modules 0.37.2 · zustand 5.1 · chess.js 1.4 · stockfish 19.0.2 · jest 30 + jest-expo 58 + @testing-library/react-native 14.

### Stockfish compatibility

Lite single-threaded build verified locally (UCI handshake, options, `bestmove`). WebView loading strategy recorded in DECISIONS D-004/D-005.

### Risk register

| #   | Risk                                                     | Impact                                 | Mitigation                                                                                    |
| --- | -------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------- |
| R1  | Worker/WASM inside Android WebView fails on some devices | No Stockfish                           | Bootstrap worker with transferred buffer; fallback engine; verify on a real device in Phase 3 |
| R2  | No Android device/emulator available                     | Cannot meet "verify on Android" gates  | Owner connects a phone with USB debugging; until then statuses stay "Not tested"              |
| R3  | GPL-3.0 Stockfish bundled in APK                         | Licence non-compliance on distribution | DECISIONS D-006: owner to confirm GPL-3.0 licensing before Phase 9                            |
| R4  | Low RAM for local Gradle (New Arch C++ builds)           | Slow or OOM local builds               | Prefer EAS cloud build; tune `org.gradle.jvmargs` if building locally                         |
| R5  | MMKV needs a development build                           | Expo Go cannot run the app             | Use `expo run:android` / EAS development profile                                              |
| R6  | Fallback engine off-thread mechanism                     | Spec compliance                        | Decide in Phase 3 with evidence (D-008)                                                       |
| R7  | Asset licences (pieces, sounds, puzzles)                 | Legal                                  | Only CC0/CC-BY/GPL-compatible assets with attribution in `assets/LICENSES.md`                 |

### Roadmap

Phase 1 setup + home → 2 board & rules → 3 Stockfish → 4 clocks & controls → 5 persistence & import/export → 5B Wi-Fi play → 6 analysis → 7 puzzles, stats, settings → 8 QA → 9 APK.

## Summary (2026-12-18, 07:00 PST)

| Phase                                | Status                                                                                |
| ------------------------------------ | ------------------------------------------------------------------------------------- |
| 0 Environment                        | Complete                                                                              |
| 1 Setup and home                     | Complete (every home feature is now available)                                        |
| 2 Board and rules                    | Implemented and tested in Jest; owner has run it on a phone                           |
| 3 vs Computer (Stockfish)            | Implemented; Stockfish tested in Node; owner ran an APK build on a phone              |
| 4 Clocks and controls                | Implemented and tested in Jest                                                        |
| 5 Saved games, import/export, editor | Implemented and tested in Jest                                                        |
| 5B Wi-Fi play                        | Implemented and tested in Jest with an in-memory network; **two-phone test not done** |
| 6 Analysis and review                | Implemented and tested in Jest, incl. real-Stockfish analysis                         |
| 7 Puzzles, statistics, settings      | Implemented and tested in Jest                                                        |
| 8 Audio, haptics, polish             | Implemented; sound/haptic feel **not checked on a device**                            |
| 9 APK                                | EAS cloud build — see Phase 9 below                                                   |

Nothing here has been run on a device by the developer (no phone or emulator on this machine). "Tested" means automated tests unless stated.

## Phase 1 — Project setup and home screen: Complete

### Completed

- Expo Router entry (`expo-router/entry`), routes in `src/app/`; template `App.tsx`/`index.ts` removed
- `app.json`: Chess Master, `chess-master`, `com.haris.chessmaster`, 1.0.0 / versionCode 1, portrait + landscape, automatic light/dark, adaptive icon (foreground + monochrome), splash (light/dark), blocked unneeded permissions
- `eas.json`: development / preview (APK) / production (AAB)
- TypeScript strict + `noUncheckedIndexedAccess`; `@/*` path alias
- ESLint (`eslint-config-expo` flat + Prettier compat), Prettier, Jest (`jest-expo`) + RNTL 14
- Persistence layer over MMKV (`src/lib/storage`) with a zustand adapter
- Stores: `settingsStore` (onboarding, theme mode, board theme; versioned + migration), `statsStore` (local rating, tallies, puzzle streaks)
- Design system: palette (light/dark), typography, spacing, radii, elevation, 6 board themes, custom SVG icon set, brand mark
- Shared components: AppText, AppButton, AppHeader, AppModal, EmptyState, LoadingState, Screen, SettingsSection/SegmentedControl, Icon, BrandMark
- Screens: onboarding (3 slides, Skip, persisted), home (profile summary, primary action, feature list; landscape two-column), Settings (theme, board theme, three confirmed resets), Statistics (rating, tallies, empty state)
- Root error boundary; splash held until first render
- Icon/splash generator (`npm run generate:icons`)

### Home features

All eight features are available as of Phase 7 (they were shown as "Soon" until their phase was done).

### Verification (2026-12-18)

| Check                                               | Result                                                            |
| --------------------------------------------------- | ----------------------------------------------------------------- |
| Jest                                                | 5 suites, **25 passed**, 0 failed                                 |
| `tsc --noEmit`                                      | pass                                                              |
| `expo lint`                                         | pass (0 problems)                                                 |
| `prettier --check .`                                | pass                                                              |
| `expo-doctor`                                       | 20/20 checks passed                                               |
| `expo export --platform android` (Metro, Hermes)    | pass — 1,814 modules, 4.1 MB bytecode                             |
| `expo prebuild` + `gradlew assembleRelease` (arm64) | **FAILED** locally — Windows 260-char path limit (D-013)          |
| EAS cloud build, `preview` profile (APK)            | **pass** — build d2711d03, 2026-12-18 (includes the Phase 2 code) |
| Launch on a device                                  | **Not tested** — no device/emulator available                     |

### Known issues

- No Android device connected, so startup, splash, theme and onboarding persistence after a real restart are verified only by tests and bundling.
- `SplashScreen.setOptions` logs a harmless Expo Go warning under Jest.
- Licence decision pending (DECISIONS D-006).
- **Local release build fails** (two attempts, 48 min and 9 min). `:app:buildCMakeRelWithDebInfo[arm64-v8a]`: ninja cannot stat a react-native-gesture-handler codegen object, because its path is over 260 characters. A `subst` short drive did not help. No APK has been produced. Fix options (long paths, shorter project path, or EAS cloud build) need an owner decision; see D-013. Phase 1 stays _Partially complete_ until a build succeeds and the app launches on a device.

## Phase 2 — Chessboard and rules: Partially complete (device verification blocked)

Brief: `docs/phase-briefs/phase-2.md` (received truncated at item 7, "Material advantage shown").

### Completed

- Chess core: `chessAdapter` (only chess.js importer), `positionKey` (en passant only when legal), `material`, `boardGeometry` (worklet-safe)
- Game model: `gameTypes`, `gameService` (apply/validate, FIDE draw handling: claimable threefold/50-move, automatic fivefold/75-move, `getPgn`/`getFen`), `moveHistory`, `pieceTracking` (stable piece ids), `gameSelectors` (per-square flag bits)
- `gameStore`: every action listed in the brief, plus `beginDrag`, `setPlayers` and `setInputLocked` (for later phases)
- Board: `ChessBoard` (tap + drag on one gesture pair, UI-thread drag, hover ring, legal drop settles, illegal drop animates back), `ChessSquare`, `ChessPiece` (animated moves, castling moves both pieces, en-passant victim removed, captures fade, flip slides), `BoardCoordinates`, `MoveIndicators` (dots and rings), `LastMoveHighlight`, `CheckHighlight` (red glow), `BoardControls` (flip, start/back/forward/end, Back to live)
- Game UI: `PlayerInfo`, `CapturedPieces` (grouped P N B R Q), `MaterialAdvantage` (+N), `MoveHistory` (numbered pairs, highlight, auto-scroll, tap to review; strip in portrait, table in landscape), `PromotionDialog` (Q R B N on the promotion file, cancel), `GameHeader` (status and result in words, Claim draw, New game)
- `/game/friend`: pre-game sheet (names, auto-flip), portrait and landscape layouts, keep-awake, leave-game confirmation
- Settings read by the board with defaults: `showLegalMoves`, `showCoordinates`, `autoQueen`, `autoFlip`, `animationSpeed`, `boardTheme`, `pieceSet` (settings store v2 with migration)
- cburnett pieces (`assets/pieces`), LICENSES.md, README attribution
- Home: Play vs Friend enabled; "Play on Wi-Fi" added as unavailable (5B)

### Verification (2026-12-18)

| Check                                                        | Result                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Jest                                                         | 11 suites, **109 passed**, 0 failed                                                                                                                                                                                                                                          |
| Rules tests (`chessRules.test.ts`)                           | 39 passed: movement, king safety, castling (rights, blocked, in/through/into check), en passant (incl. pinned), promotion ×4 + capture, checkmate, stalemate, insufficient material, threefold claim, fivefold, 50/75-move, position key, FEN validation                     |
| Model/store/component tests                                  | PGN/FEN export, history pairs, piece tracking, material, tap/drag/promotion/review/claim/flip store flows, board labels and indicators, promotion picker, review mode, render-count (a move re-renders 3 squares, not 64), friend screen end-to-end incl. leave confirmation |
| `tsc --noEmit`                                               | pass                                                                                                                                                                                                                                                                         |
| `expo lint`                                                  | pass (0 problems)                                                                                                                                                                                                                                                            |
| `prettier --check .`                                         | pass                                                                                                                                                                                                                                                                         |
| `expo export --platform android`                             | pass — 4.3 MB Hermes bytecode                                                                                                                                                                                                                                                |
| Native APK build                                             | **FAILED** (D-013, same cause as Phase 1)                                                                                                                                                                                                                                    |
| Drag, animation, haptic feel, TalkBack, rotation on a device | **Not tested** — no device or emulator                                                                                                                                                                                                                                       |

### Known issues / not verified

- Gesture callbacks (pan/tap) are not run in Jest, only on device. The same store path is covered via accessibility actions. Drag smoothness, the hover ring and the settle/snap-back animations are unverified until a device run.
- The Phase 2 brief was truncated after item 7; the rest was covered by later phase briefs.

## Phase 3 — Play vs Computer: Implemented

- Stockfish 19 lite (single-threaded WASM) runs in a hidden WebView via a Blob worker; embedded as base64 (`npm run generate:engine`), fully offline (D-004, D-005).
- Eight levels (Skill Level + depth caps for 1–3, UCI_Elo 1400/1700/2000/2400 for 4–7, full strength 8); hints; takebacks; draw offers judged by a fixed search (D-016); basic fallback engine if Stockfish fails (D-014).
- Verified: real-engine tests in Node (UCI handshake, bestmove, levels, mate detection). Owner installed EAS builds b11586d0 and f25224fd on a phone.

## Phase 4 — Clocks and game controls: Implemented

- Time controls (bullet to classical, increment), monotonic clocks, flag on time, low-time state, pause/resume, background handling; FIDE draw rules (threefold/fifty claim, fivefold/75 automatic, insufficient material, timeout vs insufficient material).
- Verified in Jest (clock maths, flag, increment, pause, restart restore).

## Phase 5 — Saved games, import/export, position editor: Implemented

- Auto-save (debounced, immediate on background/game end), resume card, saved list with filters, read-only viewer, delete, PGN/FEN export (copy/share file), PGN import (multi-game, CRLF/BOM, comments, errors listed), FEN import, custom position editor with validation, play from any position.
- Verified in Jest (fixtures for every PGN edge case, 500-game list, corruption quarantine, migration).

## Phase 5B — Play on Wi-Fi: Implemented, two-device test pending

- Discovery (mDNS), manual connect by IP, challenges with colour/time choice, moves with ACK/resend, clocks with 3 s grace, draw/takeback/rematch, pause on background, reconnect within 60 s, abandon/abort, version check (D-019).
- Native libraries compile: EAS build 556df0fb (includes react-native-tcp-socket and react-native-zeroconf) **finished**. expo-doctor notes react-native-tcp-socket is untested on the New Architecture.
- Permissions in the merged manifest: INTERNET, ACCESS_NETWORK_STATE, ACCESS_WIFI_STATE, CHANGE_WIFI_MULTICAST_STATE, VIBRATE (added by expo-haptics, see below). CHANGE_NETWORK_STATE (requested by react-native-tcp-socket) is removed.
- Verified in Jest: 23 session tests over an in-memory network (challenges, sync, out-of-sync recovery, clocks, disconnect/reconnect, 60 s give-up, background), protocol fuzzing of every message type.
- **Not verified:** two real phones on one Wi-Fi network; routers with client isolation.

## Phase 6 — Analysis and game review: Implemented

- Analysis board (`/game/analysis`): live Stockfish lines (MultiPV 3), eval bar, best-move arrow, variations (promote, delete), import FEN/PGN, export FEN/PGN with variations and evals, save as a new game.
- Game review (`/game/review/[id]`): Quick/Standard/Deep analysis with progress, ETA and cancel; resumable cache; accuracy per side; classification badges (symbol + text); eval graph (tap to jump); explanations; next/previous mistake; re-analyse deeper (D-018, D-020).
- Entry points: Home, game-over dialog, saved-games list and viewer, position editor, puzzles.
- Verified in Jest, including 3 tests that analyse real games with the real Stockfish build.

## Phase 7 — Puzzles, statistics, settings: Implemented

- 255 bundled puzzles (93 mate in 1, 162 win material; 230 one-move, 25 longer) generated in-house and verified by Stockfish and chess.js (D-021): rating, streak, hint, retry, show solution, success/failure feedback, next puzzle, daily puzzle, history.
- Statistics: per mode (computer, Wi-Fi, pass and play), per computer level, average moves, puzzle stats, local Elo rating (D-022). Counted automatically once per finished game.
- Settings: theme, 6 board themes, 3 piece sets, legal moves, coordinates, auto queen, confirm moves, auto-flip, animation speed, sound, haptics, low-time warning, per-event sounds, three confirmed resets.
- **Deviation:** puzzles are not from the Lichess database (download needed approval). See D-021.

## Phase 8 — Audio, haptics, polish: Implemented, device feel unverified

- Synthesised sound set and haptics for all required events (D-023), respecting settings; preloaded once.
- Android Back confirmation in active games, keep-awake during games, landscape layouts for the new screens, accessibility labels on every new control.
- `VIBRATE` permission: added to the manifest by expo-haptics (needed for haptics; normal permission, no user prompt). It is outside the four approved permissions — **reported for owner approval**; remove expo-haptics' permission via `blockedPermissions` if not approved (haptics then do nothing).

## Phase 9 — APK

- EAS build **c7bd46da-ee9b-49c4-a2c9-351dcb8341b5** (preview, APK, all phases) **finished** on 2026-12-18 at about 06:55 PST: https://expo.dev/artifacts/eas/fOXmD7ZggV0fTxeE-of1lpB9l3qsRK0MZUvDaSvcG8s.apk
- The earlier build cb3b5324 (same features, without the last two fixes) also finished.
- At build time: Jest 37 suites / 346 tests passed; tsc, ESLint and Prettier clean; expo-doctor 19/20 (react-native-tcp-socket untested on the New Architecture).
- Not done: release (production AAB) signing review, installing this APK on a device (the owner's phone ran earlier builds), and the licence decision (D-006) before public release.
