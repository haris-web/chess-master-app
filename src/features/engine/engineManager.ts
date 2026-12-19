import { uciToMove } from '@/lib/chess/chessAdapter';
import type { Color } from '@/lib/chess/types';

import { strengthOptions } from './difficultyConfig';
import type {
  EngineLine,
  EngineState,
  EngineTransport,
  FallbackLimits,
  SearchRequest,
  SearchResult,
  UciOption,
} from './engineTypes';
import { toWhitePerspective } from './evaluation';
import {
  buildGo,
  buildPosition,
  buildSetOption,
  parseLine,
  uciCommand,
  type ParsedLine,
} from './uciProtocol';

export class EngineCancelledError extends Error {
  constructor() {
    super('Engine request cancelled');
    this.name = 'EngineCancelledError';
  }
}

export class EngineFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineFailedError';
  }
}

export interface FallbackSearcher {
  search(
    fen: string,
    limits: FallbackLimits,
    isCancelled: () => boolean,
  ): Promise<{ bestmove: string | null; score: { type: 'cp' | 'mate'; value: number } | null }>;
}

export interface EngineSnapshot {
  state: EngineState;
  /** True once Stockfish failed and the fallback engine is used. */
  usingFallback: boolean;
  engineName: string | null;
  lastError: string | null;
}

export interface EngineManagerConfig {
  createTransport: () => EngineTransport;
  fallback: FallbackSearcher;
  handshakeTimeoutMs?: number;
  readyTimeoutMs?: number;
  /** Extra time allowed beyond a search's movetime before the engine is considered hung. */
  searchGraceMs?: number;
  /** Timeout for depth/node-limited searches without a movetime. */
  untimedSearchTimeoutMs?: number;
  log?: (message: string) => void;
}

interface Job {
  id: number;
  req: SearchRequest;
  resolve: (r: SearchResult) => void;
  reject: (e: Error) => void;
  settled: boolean;
  cancelled: boolean;
  attempts: number;
}

interface Waiter {
  match: (p: ParsedLine) => boolean;
  resolve: (p: ParsedLine) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout> | null;
}

const DEFAULT_FALLBACK: FallbackLimits = { depth: 4, timeMs: 1500 };

function sideToMove(fen: string): Color {
  return fen.trim().split(/\s+/)[1] === 'b' ? 'b' : 'w';
}

/**
 * Single owner of the chess engine. Serialises searches, discards stale
 * results, restarts a hung or crashed engine once and then switches to the
 * fallback engine. UI code never talks UCI directly.
 */
export class EngineManager {
  private readonly cfg: Required<Omit<EngineManagerConfig, 'log'>> & {
    log: (m: string) => void;
  };
  private transport: EngineTransport | null = null;
  private generation = 0;
  private snapshot: EngineSnapshot = {
    state: 'idle',
    usingFallback: false,
    engineName: null,
    lastError: null,
  };
  private listeners = new Set<(s: EngineSnapshot) => void>();
  private waiters: Waiter[] = [];
  private lineHandler: ((p: ParsedLine) => void) | null = null;
  private advertised = new Map<string, UciOption>();
  private sentOptions = new Map<string, string>();
  private initPromise: Promise<void> | null = null;
  private queue: Job[] = [];
  private active: Job | null = null;
  private nextId = 1;
  private needsNewGame = true;
  private forceFallback = false;

  constructor(config: EngineManagerConfig) {
    this.cfg = {
      handshakeTimeoutMs: 10000,
      readyTimeoutMs: 5000,
      searchGraceMs: 10000,
      untimedSearchTimeoutMs: 60000,
      log: () => {},
      ...config,
    };
  }

  // ---- state ---------------------------------------------------------

  getSnapshot = (): EngineSnapshot => this.snapshot;

  subscribe = (listener: (s: EngineSnapshot) => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private setSnapshot(patch: Partial<EngineSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const l of this.listeners) l(this.snapshot);
  }

  getAdvertisedOptions(): ReadonlyMap<string, UciOption> {
    return this.advertised;
  }

  // ---- lifecycle -----------------------------------------------------

  /** Starts Stockfish and completes the UCI handshake. Safe to call repeatedly. */
  init(): Promise<void> {
    if (this.snapshot.usingFallback) return Promise.resolve();
    if (!this.initPromise) {
      this.initPromise = this.startEngine().catch((err: Error) => {
        this.initPromise = null;
        throw err;
      });
    }
    return this.initPromise;
  }

  private async startEngine(): Promise<void> {
    if (this.forceFallback) throw new EngineFailedError('Fallback forced (developer switch)');
    this.teardown();
    this.setSnapshot({ state: 'initialising' });
    const gen = ++this.generation;
    const transport = this.cfg.createTransport();
    this.transport = transport;
    this.advertised = new Map();
    this.sentOptions = new Map();
    this.needsNewGame = true;
    transport.start({
      onLine: (line) => {
        if (gen === this.generation) this.handleLine(line);
      },
      onError: (message) => {
        if (gen === this.generation) this.handleTransportError(message);
      },
    });
    try {
      const collect = (p: ParsedLine) => {
        if (p.type === 'option') this.advertised.set(p.option.name, p.option);
        if (p.type === 'id' && p.key === 'name') this.setSnapshot({ engineName: p.value });
      };
      this.lineHandler = collect;
      this.send(uciCommand.uci());
      await this.waitFor((p) => p.type === 'uciok', this.cfg.handshakeTimeoutMs, 'uciok');
      this.lineHandler = null;
      this.setOptionIfAvailable('Hash', '16');
      this.setOptionIfAvailable('MultiPV', '1');
      this.send(uciCommand.isready());
      await this.waitFor((p) => p.type === 'readyok', this.cfg.readyTimeoutMs, 'readyok');
      this.setSnapshot({ state: 'ready', lastError: null });
    } catch (err) {
      this.lineHandler = null;
      this.teardown();
      this.setSnapshot({ state: 'failed', lastError: (err as Error).message });
      throw err;
    }
  }

  private teardown() {
    this.generation++;
    for (const w of this.waiters.splice(0)) {
      if (w.timer) clearTimeout(w.timer);
      w.reject(new EngineFailedError('Engine stopped'));
    }
    if (this.transport) {
      try {
        this.transport.stop();
      } catch {
        // Already gone.
      }
    }
    this.transport = null;
  }

  /** Recreates the engine (new WebView/worker) and repeats the handshake. */
  async restart(): Promise<void> {
    this.initPromise = null;
    this.setSnapshot({ usingFallback: false });
    await this.init();
  }

  /** Switches permanently (until restart) to the fallback engine. */
  private enterFallback(reason: string) {
    this.cfg.log(`Engine fallback: ${reason}`);
    this.teardown();
    this.initPromise = null;
    this.setSnapshot({ state: 'fallback', usingFallback: true, lastError: reason });
  }

  /** Developer switch: force the fallback engine to test it end to end. */
  setForceFallback(on: boolean) {
    this.forceFallback = on;
    if (on) {
      this.cancelAll();
      this.enterFallback('Fallback forced (developer switch)');
    } else if (this.snapshot.usingFallback) {
      this.setSnapshot({ usingFallback: false, state: 'idle' });
    }
  }

  isFallbackForced(): boolean {
    return this.forceFallback;
  }

  dispose() {
    this.cancelAll();
    this.teardown();
    this.initPromise = null;
    this.setSnapshot({ state: 'idle' });
  }

  /** The next search starts with `ucinewgame` + `isready`. */
  newGame() {
    this.needsNewGame = true;
  }

  /** App went to the background: stop thinking (callers re-request on resume). */
  handleAppState(state: 'active' | 'background' | 'inactive' | string) {
    if (state === 'background') this.cancelAll();
  }

  // ---- UCI I/O -------------------------------------------------------

  private send(line: string) {
    if (!this.transport) throw new EngineFailedError('Engine not running');
    this.transport.send(line);
  }

  private setOptionIfAvailable(name: string, value: string) {
    if (!this.advertised.has(name)) return false;
    if (this.sentOptions.get(name) === value) return false;
    this.send(buildSetOption(name, value));
    this.sentOptions.set(name, value);
    return true;
  }

  private handleLine(line: string) {
    const parsed = parseLine(line);
    this.lineHandler?.(parsed);
    for (let i = 0; i < this.waiters.length; i++) {
      const w = this.waiters[i]!;
      if (w.match(parsed)) {
        this.waiters.splice(i, 1);
        if (w.timer) clearTimeout(w.timer);
        w.resolve(parsed);
        break;
      }
    }
  }

  private handleTransportError(message: string) {
    this.cfg.log(`Engine transport error: ${message}`);
    this.setSnapshot({ lastError: message });
    for (const w of this.waiters.splice(0)) {
      if (w.timer) clearTimeout(w.timer);
      w.reject(new EngineFailedError(message));
    }
  }

  private waitFor(match: (p: ParsedLine) => boolean, timeoutMs: number, label: string) {
    return new Promise<ParsedLine>((resolve, reject) => {
      const waiter: Waiter = { match, resolve, reject, timer: null };
      waiter.timer = setTimeout(() => {
        const i = this.waiters.indexOf(waiter);
        if (i !== -1) this.waiters.splice(i, 1);
        reject(new EngineFailedError(`Timed out waiting for ${label}`));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  // ---- requests ------------------------------------------------------

  /** Queues a search. Use `cancel(id)` to drop it; the promise then rejects with EngineCancelledError. */
  search(req: SearchRequest): { id: number; promise: Promise<SearchResult> } {
    const id = this.nextId++;
    let resolve!: (r: SearchResult) => void;
    let reject!: (e: Error) => void;
    const promise = new Promise<SearchResult>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const job: Job = {
      id,
      req,
      settled: false,
      cancelled: false,
      attempts: 0,
      resolve: (r) => {
        if (job.settled) return;
        job.settled = true;
        resolve(r);
      },
      reject: (e) => {
        if (job.settled) return;
        job.settled = true;
        reject(e);
      },
    };
    this.queue.push(job);
    this.pump();
    return { id, promise };
  }

  /** Cancels one request. An active search gets `stop`; its bestmove is awaited and discarded. */
  cancel(id: number) {
    const queued = this.queue.findIndex((j) => j.id === id);
    if (queued !== -1) {
      const [job] = this.queue.splice(queued, 1);
      job!.cancelled = true;
      job!.reject(new EngineCancelledError());
      return;
    }
    const active = this.active;
    if (active && active.id === id && !active.cancelled) {
      active.cancelled = true;
      active.reject(new EngineCancelledError());
      if (this.transport && this.snapshot.state === 'thinking') {
        try {
          this.send(uciCommand.stop());
        } catch {
          // Engine already gone; the active job fails on its own.
        }
      }
    }
  }

  /** Cancels every queued and running request. */
  cancelAll() {
    for (const job of this.queue.splice(0)) {
      job.cancelled = true;
      job.reject(new EngineCancelledError());
    }
    if (this.active) this.cancel(this.active.id);
  }

  stop() {
    this.cancelAll();
  }

  isBusy(): boolean {
    return this.active !== null || this.queue.length > 0;
  }

  private pump() {
    if (this.active || this.queue.length === 0) return;
    const job = this.queue.shift()!;
    this.active = job;
    this.runJob(job)
      .then((result) => {
        if (job.cancelled) job.reject(new EngineCancelledError());
        else job.resolve(result);
      })
      .catch((err: Error) => job.reject(err))
      .finally(() => {
        this.active = null;
        if (this.snapshot.state === 'thinking') this.setSnapshot({ state: 'ready' });
        this.pump();
      });
  }

  private async runJob(job: Job): Promise<SearchResult> {
    if (job.cancelled) throw new EngineCancelledError();
    if (!this.snapshot.usingFallback) {
      try {
        await this.init();
      } catch (err) {
        // One retry with a fresh engine, then the fallback.
        try {
          await this.restart();
        } catch (err2) {
          this.enterFallback((err2 as Error).message || (err as Error).message);
        }
      }
    }
    if (this.snapshot.usingFallback) return this.runFallback(job);

    try {
      return await this.runStockfish(job);
    } catch (err) {
      if (err instanceof EngineCancelledError || job.cancelled) throw new EngineCancelledError();
      this.cfg.log(`Engine search failed: ${(err as Error).message}`);
      job.attempts++;
      if (job.attempts === 1) {
        try {
          await this.restart();
          return await this.runStockfish(job);
        } catch (err2) {
          if (job.cancelled) throw new EngineCancelledError();
          this.enterFallback((err2 as Error).message);
          return this.runFallback(job);
        }
      }
      this.enterFallback((err as Error).message);
      return this.runFallback(job);
    }
  }

  private async runStockfish(job: Job): Promise<SearchResult> {
    const { req } = job;
    if (this.needsNewGame) {
      this.send(uciCommand.ucinewgame());
      this.send(uciCommand.isready());
      await this.waitFor((p) => p.type === 'readyok', this.cfg.readyTimeoutMs, 'readyok');
      this.needsNewGame = false;
    }
    let changed = false;
    for (const [name, value] of strengthOptions(req.strength, this.advertised)) {
      changed = this.setOptionIfAvailable(name, value) || changed;
    }
    changed = this.setOptionIfAvailable('MultiPV', String(req.multipv ?? 1)) || changed;
    if (changed) {
      this.send(uciCommand.isready());
      await this.waitFor((p) => p.type === 'readyok', this.cfg.readyTimeoutMs, 'readyok');
    }
    if (job.cancelled) throw new EngineCancelledError();

    const mover = sideToMove(req.fen);
    const lines = new Map<number, EngineLine>();
    this.lineHandler = (p) => {
      if (p.type !== 'info') return;
      const { info } = p;
      if (!info.score || !info.pv || info.pv.length === 0 || info.score.bound) return;
      const multipv = info.multipv ?? 1;
      lines.set(multipv, {
        multipv,
        depth: info.depth ?? 0,
        score: toWhitePerspective(info.score, mover),
        pv: info.pv,
      });
      if (req.onInfo && !job.cancelled) {
        req.onInfo([...lines.values()].sort((a, b) => a.multipv - b.multipv));
      }
    };

    const position = req.history
      ? buildPosition(req.history.initialFen, req.history.moves)
      : buildPosition(req.fen);
    this.send(position);
    const timeout =
      req.limits.movetime !== undefined
        ? req.limits.movetime + this.cfg.searchGraceMs
        : this.cfg.untimedSearchTimeoutMs;
    const done = this.waitFor((p) => p.type === 'bestmove', timeout, 'bestmove');
    this.setSnapshot({ state: 'thinking' });
    this.send(buildGo(req.limits));
    // A cancel() between here and bestmove sends `stop`; we still wait for the
    // engine's bestmove so the next search never receives this one's answer.
    let best: ParsedLine;
    try {
      best = await done;
    } finally {
      this.lineHandler = null;
    }
    if (job.cancelled) throw new EngineCancelledError();
    if (best.type !== 'bestmove') throw new EngineFailedError('Unexpected engine reply');

    if (best.move !== null && !uciToMove(req.fen, best.move)) {
      throw new EngineFailedError(`Engine returned an illegal move ${best.move} for ${req.fen}`);
    }
    return {
      requestId: job.id,
      bestmove: best.move,
      ponder: best.ponder,
      lines: [...lines.values()].sort((a, b) => a.multipv - b.multipv),
      source: 'stockfish',
    };
  }

  private async runFallback(job: Job): Promise<SearchResult> {
    this.setSnapshot({ state: 'thinking' });
    try {
      const limits = job.req.fallback ?? DEFAULT_FALLBACK;
      const res = await this.cfg.fallback.search(job.req.fen, limits, () => job.cancelled);
      if (job.cancelled) throw new EngineCancelledError();
      if (res.bestmove !== null && !uciToMove(job.req.fen, res.bestmove)) {
        throw new EngineFailedError(`Fallback engine returned an illegal move ${res.bestmove}`);
      }
      const mover = sideToMove(job.req.fen);
      const lines: EngineLine[] =
        res.bestmove && res.score
          ? [
              {
                multipv: 1,
                depth: limits.depth,
                score: toWhitePerspective(res.score, mover),
                pv: [res.bestmove],
              },
            ]
          : [];
      if (job.req.onInfo && lines.length) job.req.onInfo(lines);
      return { requestId: job.id, bestmove: res.bestmove, lines, source: 'fallback' };
    } finally {
      this.setSnapshot({ state: 'fallback' });
    }
  }
}
