/**
 * Restrained palette: warm paper / charcoal surfaces, deep jade primary,
 * brass accent. Contrast of text on background is >= 7:1 in both modes;
 * muted text is >= 4.5:1.
 */
export interface ColorPalette {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  textInverse: string;
  primary: string;
  primaryPressed: string;
  onPrimary: string;
  primarySoft: string;
  accent: string;
  danger: string;
  dangerSoft: string;
  success: string;
  warning: string;
  overlay: string;
  shadow: string;
}

export const lightColors: ColorPalette = {
  background: '#F5F3EE',
  surface: '#FFFFFF',
  surfaceAlt: '#ECE9E1',
  border: '#DEDAD0',
  text: '#1A1C1B',
  textMuted: '#5D625F',
  textInverse: '#F5F3EE',
  primary: '#245C49',
  primaryPressed: '#1B4738',
  onPrimary: '#FFFFFF',
  primarySoft: '#DCE9E3',
  accent: '#9C7434',
  danger: '#B3261E',
  dangerSoft: '#F7DEDC',
  success: '#2E7D4F',
  warning: '#A15C00',
  overlay: 'rgba(17, 20, 19, 0.5)',
  shadow: '#000000',
};

export const darkColors: ColorPalette = {
  background: '#111413',
  surface: '#1A1E1C',
  surfaceAlt: '#232826',
  border: '#2E3431',
  text: '#ECEAE4',
  textMuted: '#A3A9A5',
  textInverse: '#111413',
  primary: '#5DB592',
  primaryPressed: '#4A9D7C',
  onPrimary: '#0C1C16',
  primarySoft: '#1F3A30',
  accent: '#D4AE6B',
  danger: '#F2B8B5',
  dangerSoft: '#3C1F1E',
  success: '#7FCF9E',
  warning: '#F0B567',
  overlay: 'rgba(0, 0, 0, 0.6)',
  shadow: '#000000',
};
