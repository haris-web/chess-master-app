# Chess Master

A premium, fully offline chess app for Android. Play Stockfish at eight levels, play a friend on the same device or on another phone over Wi-Fi, solve puzzles, and review games with engine analysis. No account, no ads, no backend, and no internet needed during play.

> **Status:** all features implemented (Phases 0–8); device verification and the licence decision are still open. See [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md).

## Features

- **Play vs Computer** — Stockfish 19 (offline WASM), eight levels, hints, takebacks, draw offers, clocks.
- **Play vs Friend** — pass and play on one device, optional auto-flip.
- **Play on Wi-Fi** — two phones on the same network (see below).
- **Puzzles** — bundled tactical puzzles with rating, streak, hints, daily puzzle and history.
- **Analysis** — analysis board with live engine lines and variations; full game review with accuracy, move classification and an evaluation graph.
- **Saved games** — auto-save and resume, PGN/FEN import and export, position editor.
- **Statistics** — results per mode and level, local rating (not FIDE/online).
- **Settings** — light/dark/system theme, 6 boards, 3 piece sets, gameplay options, sounds and haptics, data resets.

## Playing on Wi-Fi

1. Both phones join the **same Wi-Fi network** (a phone hotspot works too: one phone hosts, the other joins it).
2. On both phones open **Play on Wi-Fi** and enter a display name.
3. The other phone appears in the list within a few seconds. Tap it, choose colour and time control, and send the challenge; the other player accepts.
4. If nobody appears (some routers block discovery, "client isolation"), tap **Connect by IP address** on one phone and type the address shown on the other.

No internet is used: the phones talk directly over the local network. If the connection drops, the game pauses and reconnects automatically for 60 seconds.

|         |                                                                                                                                             |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Package | `com.haris.chessmaster`                                                                                                                     |
| Version | 1.0.0                                                                                                                                       |
| Stack   | Expo SDK 58 · React Native 0.88 (New Architecture) · TypeScript strict · Expo Router · Zustand · MMKV · chess.js · Stockfish 19 Lite (WASM) |

## Requirements

- Node.js ≥ 22.13
- For native builds: JDK 17 and the Android SDK (`ANDROID_HOME` set). See [BUILD.md](BUILD.md).
- The app uses native modules that are not in Expo Go (MMKV). Run it as a **development build**.

## Install

```bash
npm install
```

## Develop

```bash
npx expo run:android      # build and install a development build on a connected device
npx expo start            # start Metro for an installed development build
```

## Quality checks

```bash
npm test                  # Jest + React Native Testing Library
npm run typecheck         # tsc --noEmit
npm run lint              # expo lint (ESLint)
npm run format:check      # Prettier
npx expo-doctor           # dependency and config checks
```

## Android build

- Cloud (EAS): `eas build -p android --profile preview` produces an installable APK.
- Local: `npx expo prebuild --platform android` then `cd android && ./gradlew assembleRelease`.

Full instructions, including keystore handling, are in [BUILD.md](BUILD.md).

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — structure, state, engine, persistence, data flow
- [ENGINE_SETUP.md](ENGINE_SETUP.md) — how Stockfish is bundled and run offline
- [TESTING.md](TESTING.md) — test layout and how to run it
- [BUILD.md](BUILD.md) — EAS and local Gradle builds, signing
- [DECISIONS.md](DECISIONS.md) — technical decisions and their reasons
- [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) — phase status, test results, known issues

## Licensing

Chess Master bundles Stockfish (GPL-3.0). See DECISIONS.md D-006: the app's own licence must be confirmed as GPL-compatible before public distribution.

### Attribution

- Chess pieces: **cburnett** set by Colin M.L. Burnett, via Lichess (GPL-2.0-or-later per Lichess; see LICENSES.md for the licence note).
- Chess engine: **Stockfish** (GPL-3.0), via stockfish.js.

Full details: [LICENSES.md](LICENSES.md).
