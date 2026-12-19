/**
 * Monotonic milliseconds for clocks. Hermes provides `performance.now()`
 * (it is not affected by changes to the device's wall clock); Date.now() is
 * only used where performance is missing. Tests may replace the source.
 */
type Source = () => number;

const defaultSource: Source =
  typeof globalThis.performance?.now === 'function'
    ? () => globalThis.performance.now()
    : () => Date.now();

let source: Source = defaultSource;

export function monotonicNow(): number {
  return source();
}

/** Test hook: drive the clock from fake time. Pass null to restore the default. */
export function setMonotonicSource(next: Source | null): void {
  source = next ?? defaultSource;
}
