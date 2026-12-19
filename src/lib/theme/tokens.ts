import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radii = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  pill: 999,
} as const;

/** Minimum touch target (Android guidance is 48dp). */
export const touchTarget = 48;

const family = Platform.select({ android: 'sans-serif', default: undefined });
const familyMedium = Platform.select({ android: 'sans-serif-medium', default: undefined });

type TypeStyle = Pick<
  TextStyle,
  'fontSize' | 'lineHeight' | 'fontWeight' | 'letterSpacing' | 'fontFamily'
>;

export const typography = {
  display: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontFamily: familyMedium,
  },
  title: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '600',
    letterSpacing: -0.2,
    fontFamily: familyMedium,
  },
  heading: { fontSize: 16, lineHeight: 22, fontWeight: '600', fontFamily: familyMedium },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400', fontFamily: family },
  label: { fontSize: 14, lineHeight: 18, fontWeight: '500', fontFamily: familyMedium },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400', fontFamily: family },
  overline: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 0.8,
    fontFamily: familyMedium,
  },
  mono: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    fontFamily: Platform.select({ android: 'monospace', default: 'Menlo' }),
  },
} as const satisfies Record<string, TypeStyle>;

export type TypographyVariant = keyof typeof typography;

export function elevation(level: 0 | 1 | 2 | 3, shadowColor: string): ViewStyle {
  if (level === 0) return {};
  const map = {
    1: { elevation: 1, shadowOpacity: 0.06, shadowRadius: 3, height: 1 },
    2: { elevation: 3, shadowOpacity: 0.1, shadowRadius: 8, height: 3 },
    3: { elevation: 8, shadowOpacity: 0.16, shadowRadius: 18, height: 8 },
  }[level];
  return {
    elevation: map.elevation,
    shadowColor,
    shadowOpacity: map.shadowOpacity,
    shadowRadius: map.shadowRadius,
    shadowOffset: { width: 0, height: map.height },
  };
}
