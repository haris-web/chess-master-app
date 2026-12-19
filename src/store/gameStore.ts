import { create } from 'zustand';

import {
  applyMoveToClock,
  checkFlag,
  createClock,
  hasMatingMaterial,
  pauseClock,
  resumeClock,
  serializeClock,
  stopClock,
} from '@/features/clock/clockService';
import type { ClockState, TimeControl } from '@/features/clock/clockTypes';
import { isUnlimited, UNLIMITED } from '@/features/clock/timeControls';
import { isFinalDecision, type GameMode } from '@/features/game/gameControls';
import { emitMoveEvents, gameEvents } from '@/features/game/gameEvents';
import type { GameDocument } from '@/features/game/gamePersistence';
import { buildGameRecord, newGameId, type GameRecord } from '@/features/game/gameRecord';
import {
  applyMove,
  claimDraw as claimDrawService,
  createGame,
  currentFen,
  endGame,
  getLegalTargets,
  getStatus,
  isPromotionMove,
  replayGame,
  takeBack,
} from '@/features/game/gameService';
import { computeSquareFlags, type SquareFlags } from '@/features/game/gameSelectors';
import type {
  DrawClaim,
  GameCore,
  GameStatusInfo,
  LegalTarget,
  MoveRecord,
  PieceLayout,
  Players,
  Termination,
} from '@/features/game/gameTypes';
import { jumpView, stepView } from '@/features/game/moveHistory';
import { buildLayouts, nextLayout } from '@/features/game/pieceTracking';
import { pieceAt, uciToMove } from '@/lib/chess/chessAdapter';
import {
  opposite,
  pieceColor,
  START_FEN,
  type Color,
  type PromotionPiece,
  type Square,
} from '@/lib/chess/types';
import { GAME_SCHEMA_VERSION, type GameSource } from '@/lib/storage/schema';
import { flagCheckTime } from '@/features/lan/lanClock';
import { monotonicNow } from '@/lib/time/monotonic';
import { useSettingsStore } from '@/store/settingsStore';

export type TryMoveResult = 'moved' | 'promotion' | 'confirm' | 'illegal';

export interface NewGameOptions {
  initialFen?: string;
  players?: Players;
  autoFlip?: boolean;
  /** Colours the local user may move. Pass-and-play: both. */
  controllable?: Color[];
  orientation?: Color;
  mode?: GameMode;
  timeControl?: TimeControl;
  /** vs Computer. */
  level?: number | null;
  humanColor?: Color | null;
  colorChoice?: 'w' | 'b' | 'random' | null;
  source?: GameSource;
  /** Wi-Fi games: the colour played on the other device (its flag gets a grace period). */
  remoteColor?: Color | null;
  /** False for analysis and puzzles: the "Confirm moves" setting never applies there. */
  allowConfirm?: boolean;
}

export interface HintState {
  from: Square;
  to: Square;
  /** e.g. "Best move: Nf3 (+0.4)" or "Best move: Qh5 — Mate in 3". */
  text: string;
}

export interface DrawOffer {
  by: Color;
}

export interface GameStoreState {
  core: GameCore;
  layouts: PieceLayout[];
  status: GameStatusInfo;
  viewPly: number | null;
  selected: Square | null;
  targets: LegalTarget[];
  pendingPromotion: { from: Square; to: Square } | null;
  /** "Confirm moves" setting: the move waiting for Confirm or Cancel. */
  pendingConfirm: { from: Square; to: Square; promotion?: PromotionPiece } | null;
  allowConfirm: boolean;
  orientation: Color;
  autoFlip: boolean;
  players: Players;
  controllable: Color[];
  /** Blocks board input (e.g. while a dialog decides something). */
  inputLocked: boolean;
  squareFlags: SquareFlags;
  lastMove: MoveRecord | null;
  /** Engine hint shown on the board; cleared by any move. */
  hint: HintState | null;
  hintsUsed: number;

  gameId: string;
  mode: GameMode;
  level: number | null;
  humanColor: Color | null;
  timeControl: TimeControl;
  /** Null for unlimited games. */
  clock: ClockState | null;
  /** clockHistory[i] = paused-form clock after i plies; restores clocks on undo. */
  clockHistory: ClockState[];
  /** Moves removed by undo, oldest-removed first; the last element is replayed next. */
  redoMoves: MoveRecord[];
  redoClocks: ClockState[];
  takebacksUsed: number;
  /** Game paused (timed games): clocks stopped, board hidden. */
  paused: boolean;
  drawOffer: DrawOffer | null;
  /** Ply count at each colour's last offer (friend) or at the last declined offer (computer). */
  lastDrawOfferPly: Record<Color, number | null>;
  lowTimeWarned: Record<Color, boolean>;
  /** Wall-clock start time. */
  startedAt: number;
  /** Built when the game ends. */
  record: GameRecord | null;
  colorChoice: 'w' | 'b' | 'random' | null;
  source: GameSource;
  /** Wi-Fi games: the colour played on the other device. */
  remoteColor: Color | null;
  /** Bumped by every change worth auto-saving. */
  revision: number;
}

export interface GameStoreActions {
  newGame: (options?: NewGameOptions) => void;
  selectSquare: (square: Square) => void;
  /** Selects the piece being dragged; unlike selectSquare it never toggles the selection off. */
  beginDrag: (square: Square) => void;
  clearSelection: () => void;
  tryMove: (from: Square, to: Square) => TryMoveResult;
  completePromotion: (piece: PromotionPiece) => boolean;
  cancelPromotion: () => void;
  /** Plays the move waiting for confirmation. */
  confirmMove: () => boolean;
  cancelMove: () => void;
  claimDraw: () => boolean;
  goToMove: (ply: number) => void;
  goBack: () => void;
  goForward: () => void;
  goToStart: () => void;
  goToLive: () => void;
  flipBoard: () => void;
  setAutoFlip: (on: boolean) => void;
  setPlayers: (players: Players) => void;
  setInputLocked: (locked: boolean) => void;
  /**
   * Plays an engine (or remote) move in UCI. Ignored unless the live position
   * still equals `expectedFen`, so a late answer never lands on a newer position.
   */
  applyEngineMove: (uci: string, expectedFen: string) => boolean;
  setHint: (hint: HintState | null) => void;
  /** Removes `plies` moves and restores the clocks. In review mode it only returns to live. */
  undo: (plies: number) => boolean;
  redo: (plies: number) => boolean;
  resign: (color: Color) => boolean;
  offerDraw: (by: Color) => boolean;
  acceptDraw: () => boolean;
  /** Declines the pending offer. vs Computer this starts the offer cooldown. */
  declineDraw: () => void;
  /** Records a declined offer without a pending dialog (vs Computer decisions). */
  noteDrawDeclined: (by: Color) => void;
  /** Checks the running clock; ends the game on a flag. Returns true if a flag fell. */
  checkTime: () => boolean;
  pause: () => void;
  resume: () => void;
  markLowTime: (color: Color) => void;
  /** Current record (also for unfinished games), with the clock frozen at now. */
  getRecord: () => GameRecord;
  /** Everything needed to save and later continue this game. */
  snapshot: () => GameDocument;
  /** Restores a saved game exactly; a running clock comes back paused. */
  restore: (doc: GameDocument) => boolean;
  /** Wi-Fi: plays the opponent's move and sets their clock to the time they reported. */
  applyRemoteMove: (uci: string, expectedFen: string, moverRemainingMs: number | null) => boolean;
  /** Wi-Fi: replaces the game with the authoritative state from the other device. */
  syncTo: (state: {
    initialFen: string;
    uciMoves: readonly string[];
    claimed: DrawClaim | null;
    ended: Termination | null;
    remaining: Record<Color, number> | null;
  }) => boolean;
  /** Ends the game with a result decided outside the board (Wi-Fi flag, abandon, abort). */
  endWith: (termination: Termination) => boolean;
}

export type GameStore = GameStoreState & GameStoreActions;

export const DEFAULT_PLAYERS: Players = { white: 'White', black: 'Black' };

function freshState(options: NewGameOptions = {}): GameStoreState {
  const core = createGame(options.initialFen ?? START_FEN);
  const status = getStatus(core);
  const timeControl = options.timeControl ?? UNLIMITED;
  const clock = isUnlimited(timeControl) ? null : createClock(timeControl);
  if (clock) clock.active = status.turn;
  return {
    core,
    layouts: buildLayouts(core.initialFen, core.moves),
    status,
    viewPly: null,
    selected: null,
    targets: [],
    pendingPromotion: null,
    pendingConfirm: null,
    allowConfirm: options.allowConfirm ?? true,
    orientation: options.orientation ?? 'w',
    autoFlip: options.autoFlip ?? false,
    players: options.players ?? DEFAULT_PLAYERS,
    controllable: options.controllable ?? ['w', 'b'],
    inputLocked: false,
    squareFlags: computeSquareFlags({ core, status, viewPly: null, selected: null, targets: [] }),
    lastMove: null,
    hint: null,
    hintsUsed: 0,
    gameId: newGameId(),
    mode: options.mode ?? 'friend',
    level: options.level ?? null,
    humanColor: options.humanColor ?? null,
    timeControl,
    clock,
    clockHistory: clock ? [clock] : [],
    redoMoves: [],
    redoClocks: [],
    takebacksUsed: 0,
    paused: false,
    drawOffer: null,
    lastDrawOfferPly: { w: null, b: null },
    lowTimeWarned: { w: false, b: false },
    startedAt: Date.now(),
    record: null,
    colorChoice: options.colorChoice ?? null,
    source: options.source ?? 'played',
    remoteColor: options.remoteColor ?? null,
    revision: 0,
  };
}

function canInteract(s: GameStoreState): boolean {
  return (
    !s.status.isOver &&
    s.viewPly === null &&
    s.pendingPromotion === null &&
    s.pendingConfirm === null &&
    !s.inputLocked &&
    !s.paused &&
    s.drawOffer === null
  );
}

/** Clock restored after undo/redo: the side to move runs from now (unless paused/not started). */
function clockAtPly(
  snapshot: ClockState | undefined,
  plies: number,
  turn: Color,
  paused: boolean,
  now: number,
): ClockState | null {
  if (!snapshot) return null;
  if (plies === 0) {
    return { ...snapshot, active: turn, status: 'notStarted', turnStartedAt: null, flagged: null };
  }
  const base: ClockState = { ...snapshot, active: turn, flagged: null };
  return paused
    ? { ...base, status: 'paused', turnStartedAt: null }
    : { ...base, status: 'running', turnStartedAt: now };
}

/** Creates an independent game store (the app uses one; Wi-Fi tests use two). */
export const createGameStore = () =>
  create<GameStore>()((set, get) => {
    /** Recomputes highlight flags after any change to selection, view or position. */
    const withFlags = (s: GameStoreState): GameStoreState => ({
      ...s,
      squareFlags: computeSquareFlags({
        core: s.core,
        status: s.status,
        viewPly: s.viewPly,
        selected: s.selected,
        targets: s.targets,
        hint: s.hint,
      }),
    });

    const SAVE_KEYS: (keyof GameStoreState)[] = [
      'core',
      'paused',
      'drawOffer',
      'redoMoves',
      'record',
      'hintsUsed',
      'orientation',
    ];
    const commit = (patch: Partial<GameStoreState>) =>
      set((s) => {
        const bump = SAVE_KEYS.some((k) => k in patch && patch[k] !== s[k]);
        return withFlags({ ...s, ...patch, revision: bump ? s.revision + 1 : s.revision });
      });

    const recordOf = (s: GameStoreState, now: number): GameRecord =>
      buildGameRecord({
        id: s.gameId,
        mode: s.mode,
        core: s.core,
        players: s.players,
        timeControl: s.timeControl,
        clock: s.clock ? serializeClock(s.clock, now) : null,
        level: s.level,
        humanColor: s.humanColor,
        takebacksUsed: s.takebacksUsed,
        hintsUsed: s.hintsUsed,
        startedAt: s.startedAt,
        now: Date.now(),
      });

    /** Stops clocks, builds the record and emits gameEnd once the game is over. */
    const finishIfOver = (now: number) => {
      const s = get();
      if (!s.status.isOver || s.record) return;
      const clock = s.clock ? stopClock(s.clock, now) : null;
      const next = { ...s, clock, drawOffer: null, paused: false };
      commit({ clock, drawOffer: null, paused: false, record: recordOf(next, now) });
      gameEvents.emit({ type: 'gameEnd', status: s.status });
    };

    const terminate = (termination: Termination, now: number): boolean => {
      const s = get();
      const core = endGame(s.core, termination);
      if (!core) return false;
      commit({
        core,
        status: getStatus(core),
        viewPly: null,
        selected: null,
        targets: [],
        pendingPromotion: null,
        pendingConfirm: null,
        hint: null,
      });
      finishIfOver(now);
      return true;
    };

    /** Ends the game on time if the running clock has flagged. */
    const flagIfNeeded = (now: number): boolean => {
      const s = get();
      if (!s.clock || s.status.isOver) return false;
      const checked = checkFlag(s.clock, flagCheckTime(s.clock, s.remoteColor, now));
      if (checked.status !== 'flagged' || !checked.flagged) return false;
      const loser = checked.flagged;
      const draw = !hasMatingMaterial(currentFen(s.core), opposite(loser));
      commit({ clock: checked });
      terminate({ type: 'timeout', loser, draw }, now);
      return true;
    };

    const needsConfirm = () => get().allowConfirm && useSettingsStore.getState().confirmMoves;
    /** Plays the move now, or holds it for confirmation when that setting is on. */
    const settle = (from: Square, to: Square, promotion?: PromotionPiece): TryMoveResult => {
      if (needsConfirm()) {
        commit({ pendingConfirm: { from, to, promotion }, selected: from, targets: [] });
        return 'confirm';
      }
      return finishMove(from, to, promotion) ? 'moved' : 'illegal';
    };
    const finishMove = (from: Square, to: Square, promotion?: PromotionPiece): boolean => {
      const now = monotonicNow();
      if (flagIfNeeded(now)) return false;
      const s = get();
      const res = applyMove(s.core, { from, to, promotion });
      if (!res) return false;
      const status = getStatus(res.core);
      const clock = s.clock ? applyMoveToClock(s.clock, res.move.color, now) : null;
      commit({
        core: res.core,
        layouts: [...s.layouts, nextLayout(s.layouts.at(-1)!, res.move)],
        status,
        selected: null,
        targets: [],
        pendingPromotion: null,
        pendingConfirm: null,
        lastMove: res.move,
        hint: null,
        orientation: s.autoFlip && !status.isOver ? status.turn : s.orientation,
        clock,
        clockHistory: clock ? [...s.clockHistory, serializeClock(clock, now)] : s.clockHistory,
        redoMoves: [],
        redoClocks: [],
        // Making a move declines a pending draw offer.
        drawOffer: null,
      });
      // "Own" = a move made on this device's board (not the computer's or the Wi-Fi opponent's).
      emitMoveEvents(res.move, status.inCheck, s.controllable.includes(res.move.color));
      finishIfOver(now);
      return true;
    };

    return {
      ...freshState(),

      newGame: (options) => set(freshState(options)),

      selectSquare: (square) => {
        const s = get();
        if (!canInteract(s)) return;
        if (s.selected && s.targets.some((t) => t.to === square)) {
          get().tryMove(s.selected, square);
          return;
        }
        const piece = pieceAt(currentFen(s.core), square);
        const movable =
          piece !== null &&
          pieceColor(piece) === s.status.turn &&
          s.controllable.includes(s.status.turn);
        if (!movable || s.selected === square) {
          commit({ selected: null, targets: [] });
          return;
        }
        commit({ selected: square, targets: getLegalTargets(s.core, square) });
        gameEvents.emit({ type: 'select' });
      },

      beginDrag: (square) => {
        const s = get();
        if (!canInteract(s) || s.selected === square) return;
        const piece = pieceAt(currentFen(s.core), square);
        if (
          !piece ||
          pieceColor(piece) !== s.status.turn ||
          !s.controllable.includes(s.status.turn)
        ) {
          return;
        }
        commit({ selected: square, targets: getLegalTargets(s.core, square) });
      },

      clearSelection: () => commit({ selected: null, targets: [] }),

      tryMove: (from, to) => {
        const s = get();
        if (!canInteract(s) || !s.controllable.includes(s.status.turn)) return 'illegal';
        const legal = getLegalTargets(s.core, from).some((t) => t.to === to);
        if (!legal) {
          commit({ selected: null, targets: [] });
          gameEvents.emit({ type: 'illegal' });
          return 'illegal';
        }
        if (isPromotionMove(s.core, from, to)) {
          if (useSettingsStore.getState().autoQueen) return settle(from, to, 'q');
          commit({ pendingPromotion: { from, to }, selected: from, targets: [] });
          return 'promotion';
        }
        return settle(from, to);
      },

      confirmMove: () => {
        const pending = get().pendingConfirm;
        if (!pending) return false;
        set({ pendingConfirm: null });
        const ok = finishMove(pending.from, pending.to, pending.promotion);
        if (!ok) commit({ selected: null, targets: [] });
        return ok;
      },

      cancelMove: () => commit({ pendingConfirm: null, selected: null, targets: [] }),

      completePromotion: (piece) => {
        const pending = get().pendingPromotion;
        if (!pending) return false;
        // Clear the pending state first so canInteract() is true inside applyMove's caller.
        set({ pendingPromotion: null });
        if (needsConfirm()) {
          commit({
            pendingConfirm: { from: pending.from, to: pending.to, promotion: piece },
            selected: pending.from,
            targets: [],
          });
          return true;
        }
        const ok = finishMove(pending.from, pending.to, piece);
        if (!ok) commit({ selected: null, targets: [] });
        return ok;
      },

      cancelPromotion: () => commit({ pendingPromotion: null, selected: null, targets: [] }),

      claimDraw: () => {
        const s = get();
        if (s.viewPly !== null) return false;
        const core = claimDrawService(s.core);
        if (!core) return false;
        commit({ core, status: getStatus(core), selected: null, targets: [], hint: null });
        finishIfOver(monotonicNow());
        return true;
      },

      goToMove: (ply) => {
        const s = get();
        commit({
          viewPly: jumpView(ply, s.core.moves.length),
          selected: null,
          targets: [],
          pendingPromotion: null,
          pendingConfirm: null,
        });
      },
      goBack: () => {
        const s = get();
        commit({
          viewPly: stepView(s.viewPly, s.core.moves.length, -1),
          selected: null,
          targets: [],
          pendingPromotion: null,
          pendingConfirm: null,
        });
      },
      goForward: () => {
        const s = get();
        commit({ viewPly: stepView(s.viewPly, s.core.moves.length, 1) });
      },
      goToStart: () => {
        const s = get();
        commit({
          viewPly: jumpView(0, s.core.moves.length),
          selected: null,
          targets: [],
          pendingPromotion: null,
          pendingConfirm: null,
        });
      },
      goToLive: () => commit({ viewPly: null }),

      flipBoard: () => commit({ orientation: opposite(get().orientation) }),

      setAutoFlip: (on) => {
        const s = get();
        commit({
          autoFlip: on,
          orientation: on && !s.status.isOver ? s.status.turn : s.orientation,
        });
      },

      setPlayers: (players) => set({ players }),

      setInputLocked: (locked) => commit({ inputLocked: locked, selected: null, targets: [] }),

      applyEngineMove: (uci, expectedFen) => {
        const s = get();
        if (s.status.isOver || s.paused || currentFen(s.core) !== expectedFen) return false;
        const m = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
        if (!m) return false;
        return finishMove(m[1] as Square, m[2] as Square, m[3] as PromotionPiece | undefined);
      },

      setHint: (hint) => {
        const s = get();
        commit({ hint, hintsUsed: hint ? s.hintsUsed + 1 : s.hintsUsed });
      },

      undo: (plies) => {
        const s = get();
        if (s.viewPly !== null) {
          commit({ viewPly: null, selected: null, targets: [] });
          return false;
        }
        if (isFinalDecision(s.core)) return false;
        const core = takeBack(s.core, plies);
        if (!core) return false;
        const now = monotonicNow();
        const n = core.moves.length;
        const removed = s.core.moves.slice(n);
        const status = getStatus(core);
        const removedClocks = s.clock ? s.clockHistory.slice(n + 1) : [];
        const clock = s.clock ? clockAtPly(s.clockHistory[n], n, status.turn, s.paused, now) : null;
        commit({
          core,
          status,
          layouts: s.layouts.slice(0, n + 1),
          selected: null,
          targets: [],
          pendingPromotion: null,
          pendingConfirm: null,
          lastMove: core.moves.at(-1) ?? null,
          hint: null,
          drawOffer: null,
          orientation: s.autoFlip ? status.turn : s.orientation,
          clock,
          clockHistory: s.clock ? s.clockHistory.slice(0, n + 1) : s.clockHistory,
          // Push removed moves so the earliest removed is replayed first (stack top = last).
          redoMoves: [...s.redoMoves, ...removed.reverse()],
          redoClocks: [...s.redoClocks, ...removedClocks.reverse()],
          takebacksUsed: s.takebacksUsed + 1,
          // Undo after checkmate/stalemate reopens the game.
          record: null,
        });
        return true;
      },

      redo: (plies) => {
        const s = get();
        if (s.status.isOver || s.viewPly !== null || plies <= 0 || plies > s.redoMoves.length) {
          return false;
        }
        const now = monotonicNow();
        let core = s.core;
        const layouts = [...s.layouts];
        const redoMoves = [...s.redoMoves];
        const redoClocks = [...s.redoClocks];
        const clockHistory = [...s.clockHistory];
        let last: MoveRecord | null = s.lastMove;
        for (let i = 0; i < plies; i++) {
          const move = redoMoves.pop()!;
          const snap = redoClocks.pop();
          const res = applyMove(core, { from: move.from, to: move.to, promotion: move.promotion });
          if (!res) return false;
          core = res.core;
          layouts.push(nextLayout(layouts.at(-1)!, res.move));
          if (snap) clockHistory.push(snap);
          last = res.move;
        }
        const status = getStatus(core);
        const n = core.moves.length;
        const clock = s.clock ? clockAtPly(clockHistory[n], n, status.turn, s.paused, now) : null;
        commit({
          core,
          status,
          layouts,
          redoMoves,
          redoClocks,
          clockHistory,
          clock,
          lastMove: last,
          selected: null,
          targets: [],
          hint: null,
          orientation: s.autoFlip && !status.isOver ? status.turn : s.orientation,
        });
        finishIfOver(now);
        return true;
      },

      resign: (color) => terminate({ type: 'resignation', loser: color }, monotonicNow()),

      offerDraw: (by) => {
        const s = get();
        if (s.status.isOver || s.drawOffer) return false;
        commit({
          drawOffer: { by },
          lastDrawOfferPly: { ...s.lastDrawOfferPly, [by]: s.core.moves.length },
          selected: null,
          targets: [],
        });
        return true;
      },

      acceptDraw: () => {
        if (!get().drawOffer) return false;
        commit({ drawOffer: null });
        return terminate({ type: 'agreement' }, monotonicNow());
      },

      declineDraw: () => commit({ drawOffer: null }),

      noteDrawDeclined: (by) => {
        const s = get();
        commit({ lastDrawOfferPly: { ...s.lastDrawOfferPly, [by]: s.core.moves.length } });
      },

      checkTime: () => flagIfNeeded(monotonicNow()),

      pause: () => {
        const s = get();
        if (s.status.isOver || s.paused || !s.clock) return;
        commit({
          paused: true,
          clock: pauseClock(s.clock, monotonicNow()),
          selected: null,
          targets: [],
        });
      },

      resume: () => {
        const s = get();
        if (!s.paused) return;
        commit({ paused: false, clock: s.clock ? resumeClock(s.clock, monotonicNow()) : null });
      },

      markLowTime: (color) => {
        const s = get();
        if (s.lowTimeWarned[color]) return;
        commit({ lowTimeWarned: { ...s.lowTimeWarned, [color]: true } });
        gameEvents.emit({ type: 'lowTime', color, own: s.controllable.includes(color) });
      },

      getRecord: () => recordOf(get(), monotonicNow()),

      snapshot: () => {
        const s = get();
        const now = monotonicNow();
        return {
          schemaVersion: GAME_SCHEMA_VERSION,
          source: s.source,
          record: s.record ?? recordOf(s, now),
          live: {
            orientation: s.orientation,
            autoFlip: s.autoFlip,
            controllable: s.controllable,
            clockHistory: s.clockHistory,
            redoUci: s.redoMoves.map((m) => m.uci),
            redoClocks: s.redoClocks,
            lastDrawOfferPly: s.lastDrawOfferPly,
            lowTimeWarned: s.lowTimeWarned,
            colorChoice: s.colorChoice,
          },
        };
      },

      applyRemoteMove: (uci, expectedFen, moverRemainingMs) => {
        const s = get();
        if (s.status.isOver || currentFen(s.core) !== expectedFen) return false;
        const m = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
        if (!m) return false;
        const mover = s.status.turn;
        const now = monotonicNow();
        // The mover's own device decides their time: never flag them here.
        if (s.clock && s.clock.status === 'running' && s.clock.active === mover) {
          commit({ clock: { ...s.clock, turnStartedAt: now } });
        }
        const wasPaused = get().paused;
        if (wasPaused) set({ paused: false });
        const ok = finishMove(m[1] as Square, m[2] as Square, m[3] as PromotionPiece | undefined);
        const after = get();
        if (ok && after.clock && moverRemainingMs !== null) {
          const clock = {
            ...after.clock,
            remaining: { ...after.clock.remaining, [mover]: moverRemainingMs },
          };
          const history = after.clockHistory.slice(0, -1);
          commit({ clock, clockHistory: [...history, serializeClock(clock, now)] });
        }
        if (wasPaused && !get().status.isOver) {
          const c = get().clock;
          commit({ paused: true, clock: c ? pauseClock(c, now) : null });
        }
        return ok;
      },

      syncTo: ({ initialFen, uciMoves, claimed, ended, remaining }) => {
        const s = get();
        const core = replayGame(initialFen, uciMoves, { claimed, ended });
        if (!core) return false;
        const status = getStatus(core);
        const now = monotonicNow();
        let clock = s.clock;
        if (clock && remaining) {
          const started = core.moves.length > 0;
          clock = {
            ...clock,
            remaining: { ...remaining },
            active: status.turn,
            flagged: null,
            status: status.isOver
              ? 'paused'
              : s.paused
                ? 'paused'
                : started
                  ? 'running'
                  : 'notStarted',
            turnStartedAt: !status.isOver && !s.paused && started ? now : null,
          };
        }
        commit({
          core,
          layouts: buildLayouts(core.initialFen, core.moves),
          status,
          viewPly: null,
          selected: null,
          targets: [],
          pendingPromotion: null,
          pendingConfirm: null,
          lastMove: core.moves.at(-1) ?? null,
          clock,
          clockHistory: clock ? [...s.clockHistory, serializeClock(clock, now)] : s.clockHistory,
          redoMoves: [],
          redoClocks: [],
          drawOffer: null,
          record: null,
        });
        finishIfOver(now);
        return true;
      },

      endWith: (termination) => terminate(termination, monotonicNow()),

      restore: (doc) => {
        const r = doc.record;
        const core = replayGame(r.initialFen, r.uciMoves, { claimed: r.claimed, ended: r.ended });
        if (!core) return false;
        const live = doc.live;
        const status = getStatus(core);
        // Rebuild the redo stack by replaying it forward from the current position.
        const redoMoves: MoveRecord[] = [];
        if (live && live.redoUci.length > 0) {
          let fen = currentFen(core);
          const forward: MoveRecord[] = [];
          for (const uci of [...live.redoUci].reverse()) {
            const info = uciToMove(fen, uci);
            if (!info) break;
            const res = applyMove(
              { ...core, moves: [], initialFen: fen },
              {
                from: info.from as Square,
                to: info.to as Square,
                promotion: info.promotion as PromotionPiece | undefined,
              },
            );
            if (!res) break;
            forward.push(res.move);
            fen = res.move.fenAfter;
          }
          if (forward.length === live.redoUci.length) redoMoves.push(...forward.reverse());
        }
        const clock: ClockState | null = r.clock
          ? {
              ...r.clock,
              status: r.clock.status === 'running' ? 'paused' : r.clock.status,
              turnStartedAt: null,
            }
          : null;
        const paused = !!clock && !status.isOver && clock.status === 'paused';
        const base = freshState({
          initialFen: r.initialFen,
          players: r.players,
          autoFlip: live?.autoFlip ?? false,
          controllable: live?.controllable ?? ['w', 'b'],
          orientation: live?.orientation ?? 'w',
          mode: r.mode,
          timeControl: r.timeControl,
          level: r.level,
          humanColor: r.humanColor,
          colorChoice: live?.colorChoice ?? null,
          source: doc.source,
        });
        set(
          withFlags({
            ...base,
            core,
            status,
            layouts: buildLayouts(core.initialFen, core.moves),
            lastMove: core.moves.at(-1) ?? null,
            gameId: r.id,
            clock,
            clockHistory: live?.clockHistory ?? (clock ? [clock] : []),
            redoMoves,
            redoClocks: redoMoves.length > 0 ? (live?.redoClocks ?? []) : [],
            takebacksUsed: r.takebacksUsed,
            hintsUsed: r.hintsUsed,
            paused,
            lastDrawOfferPly: live?.lastDrawOfferPly ?? { w: null, b: null },
            lowTimeWarned: live?.lowTimeWarned ?? { w: false, b: false },
            startedAt: r.startedAt,
            record: status.isOver ? r : null,
            revision: 0,
          }),
        );
        return true;
      },
    };
  });

export const useGameStore = createGameStore();

/** A game store instance (the app singleton or a test instance). */
export type GameStoreApi = ReturnType<typeof createGameStore>;
