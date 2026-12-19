import { EngineManager } from './engineManager';
import { fallbackEngine } from './fallbackEngine';
import { createWebViewTransport } from './stockfishService';

/** The app-wide engine instance (Stockfish in the hidden WebView, fallback if it fails). */
export const engine = new EngineManager({
  createTransport: createWebViewTransport,
  fallback: fallbackEngine,
  log: (m) => console.warn(`[engine] ${m}`),
});
