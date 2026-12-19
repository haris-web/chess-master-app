import type { EngineTransport, EngineTransportHandlers } from './engineTypes';

/**
 * WebView transport for Stockfish. The hidden <EngineHost> (mounted once in the
 * root layout) renders the WebView and attaches itself here; the engine
 * manager talks to it through the EngineTransport interface.
 *
 * Lines sent before the page reports `booted` are buffered and flushed in order.
 */

export interface EngineHostHandle {
  /** Runs JavaScript in the engine page. */
  inject: (code: string) => void;
}

type Listener = () => void;

class StockfishBridge {
  private generation = 0;
  private listeners = new Set<Listener>();
  private host: EngineHostHandle | null = null;
  private handlers: EngineTransportHandlers | null = null;
  private booted = false;
  private buffer: string[] = [];

  /** Bumped on every (re)start; the host remounts its WebView when it changes. */
  getGeneration = () => this.generation;

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  private emit() {
    for (const l of this.listeners) l();
  }

  start(handlers: EngineTransportHandlers) {
    this.handlers = handlers;
    this.booted = false;
    this.buffer = [];
    this.generation++;
    this.emit();
  }

  stop() {
    this.handlers = null;
    this.booted = false;
    this.buffer = [];
    if (this.generation !== 0) {
      // Generation 0 unmounts the WebView, which terminates the worker.
      this.generation = 0;
      this.emit();
    }
  }

  send(line: string) {
    if (!this.booted || !this.host) {
      this.buffer.push(line);
      return;
    }
    this.host.inject(`window.__engineSend(${JSON.stringify(line)});true;`);
  }

  attach(host: EngineHostHandle) {
    this.host = host;
  }

  detach(host: EngineHostHandle) {
    if (this.host === host) this.host = null;
  }

  /** Raw message from the WebView page. */
  onMessage(raw: string) {
    let msg: { t?: string; l?: string; m?: string };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.t === 'booted') {
      this.booted = true;
      const pending = this.buffer.splice(0);
      for (const line of pending) this.send(line);
    } else if (msg.t === 'line' && typeof msg.l === 'string') {
      this.handlers?.onLine(msg.l);
    } else if (msg.t === 'error' && typeof msg.m === 'string') {
      this.handlers?.onError(msg.m);
    }
  }

  onError(message: string) {
    this.handlers?.onError(message);
  }
}

export const stockfishBridge = new StockfishBridge();

export function createWebViewTransport(): EngineTransport {
  return {
    start: (handlers) => stockfishBridge.start(handlers),
    send: (line) => stockfishBridge.send(line),
    stop: () => stockfishBridge.stop(),
  };
}
