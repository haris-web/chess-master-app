import { useColorScheme } from 'react-native';

import { useSettingsStore, type ThemeMode } from '@/store/settingsStore';

import { boardThemes, type BoardTheme } from './boardThemes';
import { darkColors, lightColors, type ColorPalette } from './palette';

export type ColorScheme = 'light' | 'dark';

export interface AppTheme {
  scheme: ColorScheme;
  colors: ColorPalette;
  board: BoardTheme;
}

export function resolveScheme(
  mode: ThemeMode,
  system: ColorScheme | null | undefined,
): ColorScheme {
  if (mode === 'system') return system === 'dark' ? 'dark' : 'light';
  return mode;
}

export function useTheme(): AppTheme {
  const system = useColorScheme();
  const mode = useSettingsStore((s) => s.themeMode);
  const boardId = useSettingsStore((s) => s.boardTheme);
  const scheme = resolveScheme(mode, system);
  return {
    scheme,
    colors: scheme === 'dark' ? darkColors : lightColors,
    board: boardThemes[boardId] ?? boardThemes.jade,
  };
}
