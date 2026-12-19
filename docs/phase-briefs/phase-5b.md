# 31. APPROVED SCOPE ADDITION — LAN MULTIPLAYER (Wi-Fi)

Add a "Play on Wi-Fi" mode: two players on the same local network discover each other,
send a challenge, and play a full game. This needs NO internet, NO backend and NO login.
Devices talk directly over the local network.

Approved additions (verify compatibility with the Expo SDK and New Architecture first):
- react-native-tcp-socket (game connection)
- react-native-zeroconf (device discovery via mDNS / Android NSD)
- expo-network (Wi-Fi state and local IP)
- expo-document-picker and expo-file-system (PGN file import/export, Phase 5)

Android permissions now allowed: INTERNET (required for local sockets),
ACCESS_NETWORK_STATE, ACCESS_WIFI_STATE, CHANGE_WIFI_MULTICAST_STATE.
Nothing else without approval.

New phase order: 0, 1, 2, 3, 4, 5, 5B (LAN Multiplayer), 6, 7, 8, 9.
Home screen gets a "Play on Wi-Fi" entry. Final acceptance criteria add:
"LAN game works between two real Android devices on the same Wi-Fi."

---

# CONTINUE: PHASE 5B — LAN MULTIPLAYER (PLAY ON WI-FI)

Follow the MASTER PROJECT PROMPT including Section 31. Phase 5 should be complete.

## GOAL
Two people on the same Wi-Fi (or one phone's hotspot) open "Play on Wi-Fi", see each other
in a nearby players list, one sends a challenge, the other accepts, and they play a full,
synchronised game with clocks, resign, draw offers and rematch. No internet, no server.

## STEP 0 — Verify and investigate
1. Read the docs, inspect code, run tsc/lint/tests, fix Phase 5 failures first.
2. Verify react-native-tcp-socket and react-native-zeroconf work with the current Expo SDK,
   New Architecture and a development build. If one does not, explain and propose an
   alternative (e.g. UDP broadcast discovery with react-native-udp) and wait for approval.
3. Record findings in DECISIONS.md.

## 1. Files
/features/lan/lanTypes.ts           ← message types, protocol version
/features/lan/protocol.ts           ← encode/decode, schema validation, size limits
/features/lan/discovery.ts          ← advertise + browse (zeroconf)
/features/lan/transport.ts          ← TCP server/client, newline-delimited JSON framing
/features/lan/memoryTransport.ts    ← paired in-memory transport (tests only)
/features/lan/lanSession.ts         ← challenge flow, game sync, heartbeat, reconnect
/features/lan/lanClock.ts           ← clock sync rules
/store/lanStore.ts
/app/lan/index.tsx                  ← nearby players + incoming challenges
/app/lan/game.tsx                   ← LAN game screen (reuses board, clocks, history)
/components/lan/PlayerList.tsx, ChallengeSheet.tsx, IncomingChallengeDialog.tsx,
  ConnectionBanner.tsx, ManualConnectSheet.tsx

## 2. Identity
- On first use, ask for a display name (2–20 chars), stored locally. Editable later.
- Generate a random deviceId once and store it. No other personal data is shared.

## 3. Discovery
- While the user is on /app/lan, advertise service `_chessmaster._tcp` with TXT:
  name, deviceId, appVersion, protocolVersion, status (available | busy).
- Browse the same service and show a live list: name, status, and a "different app version"
  warning when protocolVersion differs (those players cannot be challenged).
- Hide the own device. Remove players that disappear. Pull to refresh restarts discovery.
- Stop advertising and browsing when leaving the screen or when the app goes to background.
- Check Wi-Fi with expo-network. If not on Wi-Fi/hotspot, show "Connect both phones to the
  same Wi-Fi or hotspot" instead of an empty list.
- Fallback: ManualConnectSheet shows this device's local IP and port; the other player can
  type it to connect directly. Add a troubleshooting note: guest networks and some routers
  block devices from seeing each other ("client isolation"); a phone hotspot usually works.

## 4. Challenge flow
- Tap an available player → ChallengeSheet: time control (Phase 4 presets + custom, no
  Unlimited... allow Unlimited too), colour (White / Black / Random). Send.
- Sender sees "Waiting for <name>…" with Cancel. Challenge expires after 30 s.
- Receiver sees IncomingChallengeDialog: "<name> challenges you — 5+0, you play Black"
  with Accept / Decline. Works anywhere on the LAN screen.
- A busy player (in a game or with an open challenge) auto-declines with reason "busy".
- Both players challenge each other at the same moment: keep the challenge from the lower
  deviceId, cancel the other, and tell both users.
- Accept → the challenger resolves Random, generates gameId + a random sessionToken, sends
  GAME_START, both open /app/lan/game.tsx.

## 5. Protocol (protocol.ts)
- Newline-delimited JSON over TCP. Every message: { v, type, gameId?, token?, seq, payload }.
- Types: HELLO, CHALLENGE, CHALLENGE_CANCEL, CHALLENGE_ACCEPT, CHALLENGE_DECLINE,
  GAME_START, MOVE, ACK, RESIGN, DRAW_OFFER, DRAW_RESPONSE, TAKEBACK_REQUEST,
  TAKEBACK_RESPONSE, FLAG, CLAIM_DRAW, REMATCH_OFFER, REMATCH_RESPONSE, SYNC_REQUEST,
  SYNC_STATE, PING, PONG, BYE.
- Validate every incoming message against its schema. Reject messages over 16 KB, unknown
  types, wrong protocol version, wrong gameId or token. Never eval or execute anything
  received. Only accept connections while the LAN screen or a LAN game is open.
- seq numbers per sender; ignore duplicates; ACK every MOVE.

## 6. Game sync
- MOVE payload: uci move, ply number, FEN after the move, mover's remaining clock ms.
- The receiver validates the move with chess.js on its own board. It must be legal, ply
  must equal current ply + 1, and the resulting FEN must match. If anything mismatches,
  send SYNC_REQUEST; the challenger's state is the source of truth and is sent with
  SYNC_STATE (full move list). If sync still fails, end the game as "aborted (out of sync)".
- Moves are applied locally immediately for the mover, and re-sent until ACKed.
- Board orientation follows each player's own colour. Input only on own turn.
- Disabled in LAN games: hints and engine of any kind (fair play). Show no evaluation.
- Undo: TAKEBACK_REQUEST that the opponent must accept (dialog). Max one pending request.
- Resign, draw offer/response, claimable draws (threefold/50-move via CLAIM_DRAW) all work
  using the existing Phase 4 rules, plus a message to the opponent.
- Game over: both devices show GameOverDialog with the same result. Rematch sends
  REMATCH_OFFER; colours swap on accept.

## 7. Clocks over LAN (lanClock.ts)
- Each device is the authority for its OWN time. The mover includes its remaining ms in
  MOVE; the receiver sets the opponent clock to that value and runs it down locally only
  for display.
- A device whose own clock hits zero sends FLAG immediately and shows the result
  (Phase 4 timeout + insufficient-material rule applies).
- If the opponent's displayed clock is below zero for more than 3 s with no message,
  send FLAG on their behalf; the result is confirmed when they reply or when the
  disconnect rules below end the game.
- Document clock rules and the grace period in DECISIONS.md.

## 8. Connection loss and app lifecycle
- PING every 3 s. No PONG for 10 s → ConnectionBanner "Opponent disconnected — waiting…",
  both clocks paused, board input disabled.
- Reconnect automatically for up to 60 s: rediscover by deviceId, reconnect TCP, exchange
  SYNC_STATE, continue.
- After 60 s: options "Keep waiting", "Claim win (opponent left)", "Abort game".
- If a player sends the app to background, send BYE-pause; the other side shows
  "Opponent left the app" and pauses clocks. Resume when they return.
- LAN games are auto-saved through Phase 5 with mode "lan" and the opponent's name.
  After an app kill, a LAN game cannot resume unless the opponent is found again on the
  network; if not found, it is saved as "abandoned" and can still be reviewed/exported.

## 9. Android
- Permissions exactly as Section 31. Verify nothing else gets added by the libraries;
  if it does, report it.
- Keep-awake during LAN games. Android Back asks "Leave game? Your opponent will be
  notified" and sends BYE.

## 10. Tests — all must pass
Unit / integration using the paired memoryTransport (tests only):
- Protocol: encode/decode, schema rejections (oversized, wrong version, wrong token,
  unknown type, malformed JSON, split and merged TCP frames)
- Challenge: send/accept, decline, cancel, expiry, busy auto-decline, simultaneous
  challenges tie-break
- Full game between two sessions ending in checkmate, both with identical PGN
- Illegal move received → rejected, no state change; FEN mismatch → SYNC restores state
- Duplicate MOVE ignored; unACKed MOVE resent
- Takeback request accept/decline; resign; draw offer; claim draw; rematch colour swap
- Clocks: remaining time sync, own flag, opponent flag after grace, pause on disconnect
- Disconnect → reconnect → SYNC continues the game; 60 s timeout options
Manual on TWO REAL Android devices (emulators usually cannot discover each other):
- Same home Wi-Fi: discover, challenge, full 3+2 game, rematch
- One phone hotspot + other connected: same flow
- Manual IP connect works when discovery is blocked
- Turn Wi-Fi off on one phone mid-game → disconnect banner → turn back on → game continues
- Background one app mid-game → opponent sees pause → resume
- Airplane mode with only Wi-Fi on: everything still works (no internet needed)
Record results in TESTING.md.

## 11. Definition of done
- tsc 0 errors, lint 0, all tests pass (none skipped)
- All two-device manual checks pass
- Home has "Play on Wi-Fi"; Saved Games filter "Wi-Fi" works
- ARCHITECTURE.md (LAN section with message flow), DECISIONS.md, TESTING.md,
  DEVELOPMENT_PROGRESS.md, README.md (how to play on Wi-Fi) updated

## 12. Report
Section 28 format, honest statuses. Also include measured move latency between the two
devices and any routers/networks where discovery failed.

Show full file contents. No placeholders, no TODOs, no "..." in code.
