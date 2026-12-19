/** Small runtime checks for stored data. Nothing read from storage is trusted. */

export type Validator<T> = (value: unknown) => value is T;

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export const isString = (v: unknown): v is string => typeof v === 'string';

export const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';

export const isColor = (v: unknown): v is 'w' | 'b' => v === 'w' || v === 'b';

export const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string');

export const isNullable =
  <T>(check: Validator<T>) =>
  (v: unknown): v is T | null =>
    v === null || v === undefined || check(v);

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
export const isUciList = (v: unknown): v is string[] =>
  isStringArray(v) && v.every((m) => UCI.test(m));

export function isClockState(v: unknown): boolean {
  if (!isObject(v)) return false;
  const r = v.remaining;
  return (
    isNumber(v.initialMs) &&
    isNumber(v.incrementMs) &&
    isObject(r) &&
    isNumber(r.w) &&
    isNumber(r.b) &&
    isColor(v.active) &&
    (v.status === 'notStarted' ||
      v.status === 'running' ||
      v.status === 'paused' ||
      v.status === 'flagged')
  );
}

export function isTimeControl(v: unknown): boolean {
  return (
    isObject(v) &&
    isString(v.id) &&
    isString(v.label) &&
    isString(v.category) &&
    isNumber(v.initialMs) &&
    isNumber(v.incrementMs)
  );
}
