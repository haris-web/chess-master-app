import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { engine } from '@/features/engine/engine';
import { EngineCancelledError } from '@/features/engine/engineManager';
import type { EngineLine } from '@/features/engine/engineTypes';
import { isGameplayActive } from '@/features/engine/enginePriority';
import { positionInfo, uciToMove } from '@/lib/chess/chessAdapter';

import type { EngineKind } from './analysisTypes';

/** Long search for the analysis board; restarted whenever the position changes. */
export const LIVE_LIMITS = { depth: 24, movetime: 30_000 };
export const LIVE_FALLBACK = { depth: 5, timeMs: 3_000 };
/** At most ~10 UI updates per second. */
export const INFO_THROTTLE_MS = 100;

export function currentEngineKind(): EngineKind {
  const s = engine.getSnapshot();
  return s.usingFallback || engine.isFallbackForced() ? 'fallback' : 'stockfish';
}

/** SAN of a principal variation, stopping at the first illegal move. */
export function pvToSan(fen: string, pv: readonly string[], max = 8): string[] {
  const out: string[] = [];
  let at = fen;
  for (const uci of pv.slice(0, max)) {
    const m = uciToMove(at, uci);
    if (!m) break;
    out.push(m.san);
    at = m.fenAfter;
  }
  return out;
}

export interface LiveAnalysisState {
  lines: EngineLine[];
  depth: number;
  running: boolean;
  engineKind: EngineKind;
  error: string | null;
}

const IDLE: Omit<LiveAnalysisState, 'engineKind'> = {
  lines: [],
  depth: 0,
  running: false,
  error: null,
};

/**
 * MultiPV analysis of `fen` while `enabled`. Stops when disabled, when the
 * screen unmounts and when the app goes to the background; restarts on return.
 */
export function useLiveAnalysis(fen: string, enabled: boolean, multipv = 3): LiveAnalysisState {
  const [state, setState] = useState<Omit<LiveAnalysisState, 'engineKind'> & { fen: string }>({
    ...IDLE,
    fen,
  });
  const [active, setActive] = useState(AppState.currentState !== 'background');
  const lastEmit = useRef(0);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);

  const finished = (() => {
    const info = positionInfo(fen);
    return info.isCheckmate || info.isStalemate || info.isInsufficientMaterial;
  })();
  const run = enabled && active && !finished;

  useEffect(() => {
    if (!run) return;
    if (isGameplayActive()) {
      const t = setTimeout(
        () => setState({ ...IDLE, fen, error: 'Paused while a game is in progress' }),
        0,
      );
      return () => clearTimeout(t);
    }
    let alive = true;
    let searchId: number | null = null;
    let pending: EngineLine[] | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      timer = null;
      if (!alive || !pending) return;
      const lines = pending;
      pending = null;
      lastEmit.current = Date.now();
      setState({
        lines,
        depth: Math.max(...lines.map((l) => l.depth)),
        running: true,
        error: null,
        fen,
      });
    };
    engine
      .init()
      .catch(() => undefined)
      .then(() => {
        if (!alive) return;
        const { id, promise } = engine.search({
          fen,
          limits: LIVE_LIMITS,
          strength: { mode: 'full' },
          multipv,
          fallback: LIVE_FALLBACK,
          onInfo: (lines) => {
            if (!alive || lines.length === 0) return;
            pending = [...lines].sort((a, b) => a.multipv - b.multipv);
            const wait = INFO_THROTTLE_MS - (Date.now() - lastEmit.current);
            if (wait <= 0) flush();
            else if (!timer) timer = setTimeout(flush, wait);
          },
        });
        searchId = id;
        setState((s) => ({
          ...s,
          fen,
          running: true,
          error: null,
          ...(s.fen !== fen ? { lines: [], depth: 0 } : {}),
        }));
        promise
          .then((res) => {
            if (!alive) return;
            const lines =
              res.lines.length > 0
                ? [...res.lines].sort((a, b) => a.multipv - b.multipv)
                : (pending ?? []);
            setState({
              lines,
              depth: Math.max(0, ...lines.map((l) => l.depth)),
              running: false,
              error: null,
              fen,
            });
          })
          .catch((e: unknown) => {
            if (!alive || e instanceof EngineCancelledError) return;
            setState({ ...IDLE, fen, error: e instanceof Error ? e.message : 'Engine error' });
          });
      });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      if (searchId !== null) engine.cancel(searchId);
    };
  }, [fen, run, multipv]);

  const visible = state.fen === fen && run ? state : { ...IDLE, fen };
  return {
    lines: visible.lines,
    depth: visible.depth,
    running: visible.running,
    error: visible.error,
    engineKind: currentEngineKind(),
  };
}
