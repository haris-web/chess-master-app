import { DIFFICULTY_LEVELS, getLevel, strengthOptions } from '@/features/engine/difficultyConfig';
import type { UciOption } from '@/features/engine/engineTypes';

const advertised = new Map<string, UciOption>([
  ['Skill Level', { name: 'Skill Level', type: 'spin', default: '20', min: 0, max: 20 }],
  ['UCI_Elo', { name: 'UCI_Elo', type: 'spin', default: '1320', min: 1320, max: 3190 }],
  ['UCI_LimitStrength', { name: 'UCI_LimitStrength', type: 'check', default: 'false' }],
]);

describe('difficulty levels', () => {
  it('has eight levels with distinct engine parameters', () => {
    expect(DIFFICULTY_LEVELS).toHaveLength(8);
    const keys = DIFFICULTY_LEVELS.map((l) => JSON.stringify([l.strength, l.limits]));
    expect(new Set(keys).size).toBe(8);
    expect(getLevel(0).level).toBe(1);
    expect(getLevel(99).level).toBe(8);
  });

  it('clamps to advertised ranges', () => {
    expect(strengthOptions({ mode: 'elo', elo: 900 }, advertised)).toContainEqual([
      'UCI_Elo',
      '1320',
    ]);
    expect(strengthOptions({ mode: 'skill', skill: 40 }, advertised)).toContainEqual([
      'Skill Level',
      '20',
    ]);
  });

  it('resets cleanly between Skill and Elo modes', () => {
    expect(strengthOptions({ mode: 'skill', skill: 3 }, advertised)).toEqual([
      ['UCI_LimitStrength', 'false'],
      ['Skill Level', '3'],
    ]);
    expect(strengthOptions({ mode: 'elo', elo: 1700 }, advertised)).toEqual([
      ['Skill Level', '20'],
      ['UCI_LimitStrength', 'true'],
      ['UCI_Elo', '1700'],
    ]);
    expect(strengthOptions({ mode: 'full' }, advertised)).toEqual([
      ['UCI_LimitStrength', 'false'],
      ['Skill Level', '20'],
    ]);
  });
});
