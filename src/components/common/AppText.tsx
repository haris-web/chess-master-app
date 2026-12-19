import { Text, type TextProps } from 'react-native';

import { useTheme } from '@/lib/theme/theme';
import { typography, type TypographyVariant } from '@/lib/theme/tokens';

type Tone = 'default' | 'muted' | 'primary' | 'accent' | 'danger' | 'inverse' | 'onPrimary';

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  tone?: Tone;
  align?: 'left' | 'center' | 'right';
}

export function AppText({
  variant = 'body',
  tone = 'default',
  align,
  style,
  ...rest
}: AppTextProps) {
  const { colors } = useTheme();
  const color = {
    default: colors.text,
    muted: colors.textMuted,
    primary: colors.primary,
    accent: colors.accent,
    danger: colors.danger,
    inverse: colors.textInverse,
    onPrimary: colors.onPrimary,
  }[tone];
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[typography[variant], { color, textAlign: align }, style]}
    />
  );
}
