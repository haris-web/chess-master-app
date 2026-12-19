import {
  applyMoveToClock,
  checkFlag,
  createClock,
  engineTimeBudget,
  formatClock,
  hasMatingMaterial,
  lowTimeThreshold,
  msUntilFlag,
  pauseClock,
  resumeClock,
  serializeClock,
  spokenClock,
  timeLeft,
} from '@/features/clock/clockService';
import {
  buildCustomControl,
  TIME_CONTROL_PRESETS,
  timeControlFromId,
} from '@/features/clock/timeControls';

const blitz32 = timeControlFromId('blitz-3+2');

describe('clock', () => {
  it('runs no clock before White moves; White’s first move starts Black’s clock', () => {
    let c = createClock(blitz32);
    expect(c.status).toBe('notStarted');
    expect(msUntilFlag(c, 999_999)).toBeNull();
    c = applyMoveToClock(c, 'w', 5_000);
    expect(c).toMatchObject({ status: 'running', active: 'b', turnStartedAt: 5_000 });
    expect(c.remaining.w).toBe(180_000);
  });

  it('subtracts elapsed time, adds the increment to the mover only, and switches sides', () => {
    let c = applyMoveToClock(createClock(blitz32), 'w', 0);
    c = applyMoveToClock(c, 'b', 7_500); // Black thought 7.5 s
    expect(c.remaining.b).toBe(180_000 - 7_500 + 2_000);
    expect(c.remaining.w).toBe(180_000);
    expect(c.active).toBe('w');
    c = applyMoveToClock(c, 'w', 10_500); // White thought 3 s
    expect(c.remaining.w).toBe(180_000 - 3_000 + 2_000);
    expect(timeLeft(c, 'b', 11_500)).toBe(174_500 - 1_000);
  });

  it('flags exactly at zero', () => {
    const bullet = timeControlFromId('bullet-1+0');
    let c = applyMoveToClock(createClock(bullet), 'w', 0);
    expect(msUntilFlag(c, 0)).toBe(60_000);
    expect(checkFlag(c, 59_999).status).toBe('running');
    c = checkFlag(c, 60_000);
    expect(c).toMatchObject({ status: 'flagged', flagged: 'b' });
    expect(c.remaining.b).toBe(0);
    // A move after the flag does not count.
    const late = applyMoveToClock(applyMoveToClock(createClock(bullet), 'w', 0), 'b', 60_001);
    expect(late).toMatchObject({ status: 'flagged', flagged: 'b' });
  });

  it('loses no time while paused or backgrounded', () => {
    let c = applyMoveToClock(createClock(blitz32), 'w', 0);
    c = pauseClock(c, 4_000);
    expect(c.status).toBe('paused');
    expect(timeLeft(c, 'b', 1_000_000)).toBe(176_000);
    c = resumeClock(c, 900_000);
    expect(timeLeft(c, 'b', 901_000)).toBe(175_000);
  });

  it('serialises a running clock as paused with the correct remaining time', () => {
    const c = applyMoveToClock(createClock(blitz32), 'w', 0);
    const s = serializeClock(c, 12_345);
    expect(s).toMatchObject({ status: 'paused', turnStartedAt: null, active: 'b' });
    expect(s.remaining.b).toBe(180_000 - 12_345);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('formats at the boundaries', () => {
    expect(formatClock(3_600_000)).toBe('1:00:00');
    expect(formatClock(3_599_999)).toBe('59:59');
    expect(formatClock(20_000)).toBe('0:20');
    expect(formatClock(19_999)).toBe('19.9');
    expect(formatClock(0)).toBe('0.0');
    expect(formatClock(-5)).toBe('0.0');
    expect(spokenClock(133_000)).toBe('2 minutes 13 seconds');
    expect(spokenClock(1_000)).toBe('1 second');
  });

  it('computes the low-time threshold', () => {
    expect(lowTimeThreshold(60_000)).toBe(10_000);
    expect(lowTimeThreshold(180_000)).toBe(18_000);
    expect(lowTimeThreshold(600_000)).toBe(30_000);
    expect(lowTimeThreshold(120_000)).toBe(10_000);
  });
});

describe('timeout material rule (FIDE 6.9)', () => {
  it.each([
    ['bare king', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', false],
    ['king and bishop', '4k3/8/8/8/8/8/8/2B1K3 w - - 0 1', false],
    ['king and knight', '4k3/8/8/8/8/8/8/1N2K3 w - - 0 1', false],
    ['king and rook', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', true],
    ['king and pawn', '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', true],
    ['two knights', '4k3/8/8/8/8/8/8/1N2K1N1 w - - 0 1', true],
  ])('White with %s → can mate: %s', (_n, fen, expected) => {
    expect(hasMatingMaterial(fen, 'w')).toBe(expected);
  });
});

describe('time controls', () => {
  it('has the Section 10 presets', () => {
    expect(TIME_CONTROL_PRESETS.map((t) => t.id)).toEqual([
      'unlimited',
      'bullet-1+0',
      'bullet-2+1',
      'blitz-3+0',
      'blitz-3+2',
      'blitz-5+0',
      'rapid-10+0',
      'rapid-15+10',
      'classical-30+0',
    ]);
  });

  it('validates custom clocks', () => {
    expect(buildCustomControl({ minutes: '0', seconds: '29', increment: '0' })).toEqual({
      ok: false,
      error: 'Initial time must be at least 30 seconds.',
    });
    expect(buildCustomControl({ minutes: '181', seconds: '0', increment: '0' }).ok).toBe(false);
    expect(buildCustomControl({ minutes: '5', seconds: '0', increment: '61' }).ok).toBe(false);
    expect(buildCustomControl({ minutes: 'x', seconds: '0', increment: '0' }).ok).toBe(false);
    expect(buildCustomControl({ minutes: '1', seconds: '60', increment: '0' }).ok).toBe(false);
    const ok = buildCustomControl({ minutes: '7', seconds: '30', increment: '5' });
    expect(ok).toMatchObject({
      ok: true,
      control: { initialMs: 450_000, incrementMs: 5_000, label: '7:30 + 5' },
    });
    if (ok.ok) expect(timeControlFromId(ok.control.id)).toEqual(ok.control);
  });
});

describe('engine timing', () => {
  it('never flags with a 1+0 clock over a long simulated game', () => {
    let remaining = 60_000;
    const overheadMs = 15; // bridge + scheduling per move
    // 120 engine moves = a 240-ply game, far longer than a normal game.
    for (let move = 0; move < 120; move++) {
      const budget = engineTimeBudget(remaining, 0);
      remaining -= budget + overheadMs;
      expect(remaining).toBeGreaterThan(0);
    }
    expect(engineTimeBudget(1_000, 0)).toBe(50);
    expect(engineTimeBudget(60_000, 2_000)).toBe(3_600);
  });
});
