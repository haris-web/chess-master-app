import {
  describeForMover,
  formatScore,
  scoreToCentipawns,
  toWhitePerspective,
  whiteWinChance,
} from '@/features/engine/evaluation';

describe('evaluation', () => {
  it('converts side-to-move scores to White perspective', () => {
    expect(toWhitePerspective({ type: 'cp', value: 45 }, 'w')).toEqual({ type: 'cp', value: 45 });
    expect(toWhitePerspective({ type: 'cp', value: 45 }, 'b')).toEqual({ type: 'cp', value: -45 });
    expect(toWhitePerspective({ type: 'mate', value: 3 }, 'b')).toEqual({
      type: 'mate',
      value: -3,
    });
    expect(toWhitePerspective({ type: 'mate', value: -2 }, 'b')).toEqual({
      type: 'mate',
      value: 2,
    });
    expect(toWhitePerspective({ type: 'cp', value: 0 }, 'b')).toEqual({ type: 'cp', value: 0 });
  });

  it('formats scores', () => {
    expect(formatScore({ type: 'cp', value: 45 })).toBe('+0.45');
    expect(formatScore({ type: 'cp', value: -120 })).toBe('−1.20');
    expect(formatScore({ type: 'cp', value: 0 })).toBe('0.00');
    expect(formatScore({ type: 'mate', value: 3 })).toBe('M3');
    expect(formatScore({ type: 'mate', value: -2 })).toBe('−M2');
  });

  it('describes a hint from the mover point of view', () => {
    expect(describeForMover({ type: 'cp', value: 40 }, 'w')).toBe('(+0.4)');
    expect(describeForMover({ type: 'cp', value: 40 }, 'b')).toBe('(−0.4)');
    expect(describeForMover({ type: 'mate', value: -3 }, 'b')).toBe('Mate in 3');
    expect(describeForMover({ type: 'mate', value: 3 }, 'w')).toBe('Mate in 3');
  });

  it('orders mates beyond centipawns and maps to win chances', () => {
    expect(scoreToCentipawns({ type: 'mate', value: 1 })).toBeGreaterThan(
      scoreToCentipawns({ type: 'mate', value: 5 }),
    );
    expect(scoreToCentipawns({ type: 'mate', value: 5 })).toBeGreaterThan(5000);
    expect(whiteWinChance({ type: 'cp', value: 0 })).toBeCloseTo(0.5);
    expect(whiteWinChance({ type: 'cp', value: 500 })).toBeGreaterThan(0.8);
    expect(whiteWinChance({ type: 'mate', value: -2 })).toBe(0);
  });
});
