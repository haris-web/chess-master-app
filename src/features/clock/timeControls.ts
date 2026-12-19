import type { TimeControl, TimeControlCategory } from './clockTypes';

const MIN = 60_000;
const SEC = 1000;

function preset(category: TimeControlCategory, minutes: number, incSeconds: number): TimeControl {
  return {
    id: `${category}-${minutes}+${incSeconds}`,
    category,
    label: `${minutes} + ${incSeconds}`,
    initialMs: minutes * MIN,
    incrementMs: incSeconds * SEC,
  };
}

export const UNLIMITED: TimeControl = {
  id: 'unlimited',
  category: 'unlimited',
  label: 'Unlimited',
  initialMs: 0,
  incrementMs: 0,
};

/** Presets from Section 10 of the master prompt. */
export const TIME_CONTROL_PRESETS: readonly TimeControl[] = [
  UNLIMITED,
  preset('bullet', 1, 0),
  preset('bullet', 2, 1),
  preset('blitz', 3, 0),
  preset('blitz', 3, 2),
  preset('blitz', 5, 0),
  preset('rapid', 10, 0),
  preset('rapid', 15, 10),
  preset('classical', 30, 0),
];

export const CATEGORY_LABELS: Record<TimeControlCategory, string> = {
  unlimited: 'No clock',
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  custom: 'Custom',
};

export const CUSTOM_LIMITS = {
  minInitialSeconds: 30,
  maxInitialMinutes: 180,
  maxIncrementSeconds: 60,
} as const;

export function isUnlimited(tc: TimeControl): boolean {
  return tc.category === 'unlimited';
}

export interface CustomInput {
  minutes: string;
  seconds: string;
  increment: string;
}

export type CustomResult = { ok: true; control: TimeControl } | { ok: false; error: string };

function parseWhole(text: string): number | null {
  const t = text.trim();
  if (t === '') return 0;
  if (!/^\d{1,4}$/.test(t)) return null;
  return Number(t);
}

/** Validates the custom clock form: 30 s – 180 min initial, 0 – 60 s increment. */
export function buildCustomControl(input: CustomInput): CustomResult {
  const minutes = parseWhole(input.minutes);
  const seconds = parseWhole(input.seconds);
  const inc = parseWhole(input.increment);
  if (minutes === null || seconds === null || inc === null) {
    return { ok: false, error: 'Use whole numbers only.' };
  }
  if (seconds > 59) return { ok: false, error: 'Seconds must be between 0 and 59.' };
  const initialSeconds = minutes * 60 + seconds;
  if (initialSeconds < CUSTOM_LIMITS.minInitialSeconds) {
    return { ok: false, error: 'Initial time must be at least 30 seconds.' };
  }
  if (initialSeconds > CUSTOM_LIMITS.maxInitialMinutes * 60) {
    return { ok: false, error: 'Initial time can be at most 180 minutes.' };
  }
  if (inc > CUSTOM_LIMITS.maxIncrementSeconds) {
    return { ok: false, error: 'Increment can be at most 60 seconds.' };
  }
  const label =
    seconds === 0
      ? `${minutes} + ${inc}`
      : `${minutes}:${String(seconds).padStart(2, '0')} + ${inc}`;
  return {
    ok: true,
    control: {
      id: `custom-${initialSeconds}+${inc}`,
      category: 'custom',
      label,
      initialMs: initialSeconds * SEC,
      incrementMs: inc * SEC,
    },
  };
}

/** Restores a control from its id (presets and "custom-<seconds>+<inc>"). */
export function timeControlFromId(id: string): TimeControl {
  const found = TIME_CONTROL_PRESETS.find((p) => p.id === id);
  if (found) return found;
  const m = /^custom-(\d+)\+(\d+)$/.exec(id);
  if (m) {
    const total = Number(m[1]);
    const res = buildCustomControl({
      minutes: String(Math.floor(total / 60)),
      seconds: String(total % 60),
      increment: m[2]!,
    });
    if (res.ok) return res.control;
  }
  return UNLIMITED;
}
