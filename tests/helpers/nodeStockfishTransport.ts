import type { EngineTransport } from '@/features/engine/engineTypes';

/** Runs the same stockfish.js lite single-threaded build in Node (tests and scripts only). */
export function createNodeStockfishTransport(): EngineTransport {
  let engine: { processCommand: (c: string) => void; terminate?: () => void } | null = null;
  return {
    start(handlers) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const init = require('stockfish') as (
        flavour: string,
        onLine: (line: string) => void,
      ) => { processCommand: (c: string) => void; terminate?: () => void };
      engine = init('lite-single', (line) => handlers.onLine(String(line)));
    },
    send(line) {
      // Deliver asynchronously (like worker postMessage); re-entering the engine
      // from inside its own output callback drops commands.
      setTimeout(() => engine?.processCommand(line), 0);
    },
    stop() {
      engine?.terminate?.();
      engine = null;
    },
  };
}
