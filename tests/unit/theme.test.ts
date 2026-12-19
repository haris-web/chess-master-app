import { boardThemeList } from '@/lib/theme/boardThemes';
import { resolveScheme } from '@/lib/theme/theme';

describe('theme', () => {
  it('follows the system scheme only in system mode', () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', 'light')).toBe('light');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
  });

  it('ships at least five board themes with distinct square colours', () => {
    expect(boardThemeList.length).toBeGreaterThanOrEqual(5);
    for (const t of boardThemeList) expect(t.light).not.toBe(t.dark);
    expect(new Set(boardThemeList.map((t) => t.id)).size).toBe(boardThemeList.length);
  });
});
