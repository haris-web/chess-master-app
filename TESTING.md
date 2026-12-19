# Testing

## Run

```bash
npm test                       # all suites
npx jest tests/unit            # one folder
npx jest -t "castling"         # by test name
```

## Layout

| Folder              | Contents                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------- |
| `tests/unit`        | Pure logic: storage, stores, theme, rules, clocks, UCI parsing, rating                       |
| `tests/integration` | Multi-module flows: engine manager against the real Stockfish build, persistence round trips |
| `tests/components`  | Screens and components with React Native Testing Library and `expo-router/testing-library`   |
| `tests/fixtures`    | PGN/FEN/puzzle fixtures (ignored as test files)                                              |
| `tests/mocks`       | Module stubs used by Jest only                                                               |

## Environment notes

- Preset: `jest-expo` (Jest 30). Config in `jest.config.js`.
- **MMKV:** `react-native-mmkv` returns an in-memory mock when `JEST_WORKER_ID` is set. Its dependency `react-native-nitro-modules` needs native code at import time, so Jest maps it to `tests/mocks/react-native-nitro-modules.ts`. That stub throws if anything actually calls into Nitro, so it cannot hide real usage.
- `tests/setup.ts` clears storage and resets stores before every test, so each test starts like a fresh install.
- "App restart" in tests means writing persisted JSON and calling `store.persist.rehydrate()`; a real restart on a device is also checked manually (see checklist below).
- RNTL v14: `render`, `renderRouter` and `fireEvent` are async; always `await` them.
- TypeScript 6 does not load `@types/*` implicitly; `tests/jest-globals.d.ts` opts in to Jest's globals.
- Engine tests (Phase 3) drive the real `stockfish-19-lite-single` build through Node. They are not mocked. Phase 6 adds slow tests that analyse whole games with it (`tests/unit/analysis/analysisService.test.ts`).
- Wi-Fi play is tested over an in-memory network (`src/features/lan/memoryTransport.ts`) that can drop, delay, split and corrupt messages; LAN tests use `jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] })`.
- `renderRouter` switches Jest to fake timers; screens with real delays (puzzles) advance them with `jest.advanceTimersByTime` inside `act`.
- `expo-audio`, `expo-haptics`, `react-native-tcp-socket`, `react-native-zeroconf` and `expo-network` are mocked in `tests/setup-native.ts`.
- Every bundled puzzle is re-validated with chess.js on each run (`tests/unit/puzzles`).

## Current results

See the latest numbers in [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md).

## Manual device checklist (per phase)

- [ ] Cold start shows the splash, then onboarding on first launch
- [ ] Skip/Get started leads home; killing and reopening the app does not show onboarding again
- [ ] Theme Light/Dark/System applies immediately and survives an app restart
- [ ] Board theme selection survives an app restart
- [ ] Reset all data asks for confirmation and returns to onboarding
- [ ] Portrait and landscape layouts on phone and tablet
- [ ] Android Back from a sub-screen returns home; from home exits the app
- [ ] TalkBack reads every control with a meaningful label

## Manual checks still to do on real phones

- [ ] Wi-Fi: two phones discover each other, play a full game, draw/takeback/rematch, one phone goes to background and back, Wi-Fi off and on within 60 s, leave mid-game
- [ ] Wi-Fi: manual connect by IP on a router with client isolation
- [ ] Sounds and haptics feel right; switching them off in Settings silences them
- [ ] Game review of a 60-move game on a mid-range phone (time per preset)
- [ ] Puzzles: drag and tap input, hint arrow, daily puzzle after midnight
- [ ] Confirm-moves bar in all three game modes
