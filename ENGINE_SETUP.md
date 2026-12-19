# Engine setup

> Status: **design verified on desktop Node; app integration is Phase 3.** This file is updated as Phase 3 lands.

## Engine

- Package: `stockfish@19.0.2` (stockfish.js by Nathan Rugg, GPL-3.0). It is pinned exactly in `package.json`.
- Flavour: `stockfish-19-lite-single.js` (28 KB) + `stockfish-19-lite-single.wasm` (1.8 MB). It is single-threaded and needs no `SharedArrayBuffer` or cross-origin isolation.
- UCI options available: `Threads` (fixed 1), `Hash`, `MultiPV`, `Skill Level` 0–20, `UCI_LimitStrength`, `UCI_Elo` 1320–3190, `Move Overhead`, `UCI_ShowWDL`.
- Verified in Node 22 on 2026-12-18: banner `Stockfish 19 Lite WASM`, `uci`/`isready` handshake, `go depth 8` → `bestmove` in ~250 ms.

## How the app will run it (no network, no RN JS thread)

1. Both engine files are copied into `assets/engines/` at build time and bundled with the APK as assets (`expo-asset`), so nothing is downloaded at runtime.
2. A hidden, zero-size `react-native-webview` loads a small local HTML host page.
3. The host page creates a Web Worker from a Blob. That bootstrap worker:
   - receives the engine script text and the WASM bytes as a transferred `ArrayBuffer`;
   - replaces `self.fetch` so the engine's `fetch("…wasm")` is answered from that buffer;
   - clears `onmessage` and evaluates the engine script, which then installs its own UCI `onmessage`.
4. UCI lines flow `RN → webview.postMessage → worker.postMessage` and back `engine postMessage → window.ReactNativeWebView.postMessage → RN`.
5. Search runs on the worker thread inside the WebView renderer, so the React Native JS thread never blocks.

Why not simpler routes:

- `fetch(file://…)` is not supported by Android WebView, and workers cannot be created from `file://` URLs.
- Putting a 2.5 MB base64 data URL in the worker's location hash exceeds Chromium's URL length limit.
- Multi-threaded builds need COOP/COEP headers, which a local WebView page cannot send.

## Layers

| Module                                | Role                                                                         | Tested with                                    |
| ------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------- |
| `features/engine/uciProtocol.ts`      | build commands, parse `info` / `bestmove` / `option` lines                   | unit tests                                     |
| `features/engine/engineManager.ts`    | lifecycle, handshake, queue, cancellation, stale-response guard, restart     | integration tests with the real engine in Node |
| `features/engine/difficultyConfig.ts` | 8 levels → Skill Level / UCI_Elo / depth / movetime                          | unit tests                                     |
| `features/engine/stockfishService.ts` | WebView transport for the app                                                | Android device                                 |
| `features/engine/fallbackEngine.ts`   | minimax/αβ used only if Stockfish fails to start; clearly labelled in the UI | unit tests                                     |

## Other engine users

- **Analysis** (Phase 6): game review runs one position at a time with preset limits (Quick 200 ms, Standard depth 14 / 500 ms, Deep depth 18 / 1.5 s); the analysis board streams MultiPV 3 at up to depth 24. Both refuse to start while a game holds the engine (`enginePriority.ts`).
- **Puzzle generation** (offline, developer machine only): `scripts/generate-puzzles.js` drives the same stockfish npm build in Node. The app never generates puzzles at run time.

## Licence obligations

Distributing the APK with Stockfish requires offering the complete corresponding source under GPL-3.0. See DECISIONS.md D-006.
