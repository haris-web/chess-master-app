import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { uciToMove } from '@/lib/chess/chessAdapter';
import type { Color, Square } from '@/lib/chess/types';
import { currentFen } from '@/features/game/gameService';
import { useGameStore } from '@/store/gameStore';

import { getLevel, HINT_SEARCH, MIN_THINKING_DISPLAY_MS } from './difficultyConfig';
import { engine } from './engine';
import { EngineCancelledError } from './engineManager';
import type { SearchLimits } from './engineTypes';
import { describeForMover } from './evaluation';

export interface ComputerOpponentOptions {
  /** Colour the engine plays; null disables the opponent (setup sheet open). */
  engineColor: Color | null;
  level: number;
  /** While true the engine does not move (paused game). */
  paused?: boolean;
  /** Optional cap on think time, e.g. from the engine's clock (ms). */
  timeBudgetMs?: () => number | null;
}

export interface ComputerOpponent {
  thinking: boolean;
  /** True when no engine could produce a move for the current position. */
  failed: boolean;
  /** Clears a failure and tries again. */
  retry: () => void;
  hintLoading: boolean;
  /** Error text for the last failed hint, if any. */
  hintError: string | null;
  requestHint: () => void;
  /** Stops any running engine or hint search (undo, leave, new game). */
  cancel: () => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Drives the computer side of a game: whenever it is the engine's turn in the
 * live position, searches and plays the move. Every result is checked against
 * the FEN it was requested for, so an answer that arrives after an undo, a new
 * game or leaving the screen is dropped.
 */
export function useComputerOpponent({
  engineColor,
  level,
  paused = false,
  timeBudgetMs,
}: ComputerOpponentOptions): ComputerOpponent {
  const core = useGameStore((s) => s.core);
  const isOver = useGameStore((s) => s.status.isOver);
  const turn = useGameStore((s) => s.status.turn);
  /** Position whose engine search failed outright (both engines); not retried. */
  const [failedFen, setFailedFen] = useState<string | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [hintError, setHintError] = useState<string | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');
  const searchId = useRef<number | null>(null);
  const hintId = useRef<number | null>(null);
  const budgetRef = useRef(timeBudgetMs);
  useEffect(() => {
    budgetRef.current = timeBudgetMs;
  }, [timeBudgetMs]);

  // Background → stop all thinking; the effect below re-requests on resume.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      engine.handleAppState(state);
      setAppActive(state !== 'background');
    });
    return () => sub.remove();
  }, []);

  const fen = currentFen(core);
  const engineToMove = engineColor !== null && !isOver && turn === engineColor;
  // Derived: the engine is searching (or about to) whenever it is its turn and it may move.
  const thinking = engineToMove && !paused && appActive && failedFen !== fen;

  useEffect(() => {
    if (!engineToMove || paused || !appActive || failedFen === fen) return;
    const cfg = getLevel(level);
    const limits: SearchLimits = { ...cfg.limits };
    const budget = budgetRef.current?.() ?? null;
    let fallback = cfg.fallback;
    if (budget !== null) {
      const cap = Math.max(50, Math.floor(budget));
      limits.movetime = Math.min(limits.movetime ?? cap, cap);
      fallback = { depth: cfg.fallback.depth, timeMs: Math.min(cfg.fallback.timeMs, cap) };
    }
    const started = Date.now();
    const job = engine.search({
      fen,
      history: { initialFen: core.initialFen, moves: core.moves.map((m) => m.uci) },
      limits,
      strength: cfg.strength,
      fallback,
    });
    searchId.current = job.id;
    let alive = true;
    job.promise
      .then(async (res) => {
        // With a clock, the display delay never exceeds the engine's time budget.
        const minDisplay =
          budget === null ? MIN_THINKING_DISPLAY_MS : Math.min(MIN_THINKING_DISPLAY_MS, budget);
        const wait = minDisplay - (Date.now() - started);
        if (wait > 0) await sleep(wait);
        if (!alive || searchId.current !== job.id) return;
        if (res.bestmove) useGameStore.getState().applyEngineMove(res.bestmove, fen);
      })
      .catch((e: unknown) => {
        if (e instanceof EngineCancelledError) return;
        console.warn('[engine] move failed', e);
        if (alive) setFailedFen(fen);
      })
      .finally(() => {
        if (searchId.current === job.id) searchId.current = null;
      });
    return () => {
      alive = false;
      engine.cancel(job.id);
      if (searchId.current === job.id) searchId.current = null;
    };
  }, [engineToMove, paused, appActive, failedFen, fen, level, core]);

  // A hint belongs to one position; drop a running one when the position changes.
  useEffect(() => {
    return () => {
      if (hintId.current !== null) engine.cancel(hintId.current);
      hintId.current = null;
      setHintLoading(false);
    };
  }, [fen]);

  const requestHint = useCallback(() => {
    const s = useGameStore.getState();
    if (s.status.isOver || hintId.current !== null) return;
    const hintFen = currentFen(s.core);
    const mover = s.status.turn;
    setHintError(null);
    setHintLoading(true);
    const job = engine.search({
      fen: hintFen,
      history: { initialFen: s.core.initialFen, moves: s.core.moves.map((m) => m.uci) },
      ...HINT_SEARCH,
    });
    hintId.current = job.id;
    job.promise
      .then((res) => {
        const now = useGameStore.getState();
        if (hintId.current !== job.id || currentFen(now.core) !== hintFen || !res.bestmove) return;
        const move = uciToMove(hintFen, res.bestmove);
        if (!move) return;
        const score = res.lines[0]?.score;
        const evalText = score ? describeForMover(score, mover) : '';
        const sep = score?.type === 'mate' ? ' — ' : ' ';
        now.setHint({
          from: move.from as Square,
          to: move.to as Square,
          text: `Best move: ${move.san}${evalText ? sep + evalText : ''}`,
        });
      })
      .catch((e: unknown) => {
        if (!(e instanceof EngineCancelledError)) setHintError('Hint unavailable right now.');
      })
      .finally(() => {
        if (hintId.current === job.id) {
          hintId.current = null;
          setHintLoading(false);
        }
      });
  }, []);

  const cancel = useCallback(() => {
    engine.cancelAll();
    searchId.current = null;
    hintId.current = null;
    setHintLoading(false);
  }, []);

  const retry = useCallback(() => setFailedFen(null), []);

  return {
    thinking,
    failed: engineToMove && failedFen === fen,
    retry,
    hintLoading,
    hintError,
    requestHint,
    cancel,
  };
}
