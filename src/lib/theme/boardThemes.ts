export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  /** Overlay used for last-move and selection highlights. */
  highlight: string;
  /** Legal-move dot / capture ring colour. */
  moveHint: string;
  /** Coordinates drawn on light squares use `dark`, and vice versa. */
}

export type BoardThemeId = 'jade' | 'walnut' | 'slate' | 'sand' | 'coral' | 'midnight';

export const boardThemes: Record<BoardThemeId, BoardTheme> = {
  jade: {
    id: 'jade',
    name: 'Jade',
    light: '#EEEED2',
    dark: '#6F9A7A',
    highlight: 'rgba(232, 197, 71, 0.55)',
    moveHint: 'rgba(20, 40, 30, 0.28)',
  },
  walnut: {
    id: 'walnut',
    name: 'Walnut',
    light: '#F0D9B5',
    dark: '#B58863',
    highlight: 'rgba(205, 210, 106, 0.6)',
    moveHint: 'rgba(60, 35, 15, 0.3)',
  },
  slate: {
    id: 'slate',
    name: 'Slate',
    light: '#DEE3E6',
    dark: '#8CA2AD',
    highlight: 'rgba(155, 199, 0, 0.45)',
    moveHint: 'rgba(20, 30, 40, 0.3)',
  },
  sand: {
    id: 'sand',
    name: 'Sand',
    light: '#F4EBDC',
    dark: '#C9AE87',
    highlight: 'rgba(120, 170, 220, 0.45)',
    moveHint: 'rgba(70, 50, 20, 0.28)',
  },
  coral: {
    id: 'coral',
    name: 'Coral',
    light: '#F3E3DA',
    dark: '#C78B7A',
    highlight: 'rgba(250, 215, 110, 0.55)',
    moveHint: 'rgba(70, 25, 20, 0.28)',
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    light: '#9AA4B1',
    dark: '#4B5766',
    highlight: 'rgba(110, 200, 170, 0.5)',
    moveHint: 'rgba(10, 15, 25, 0.35)',
  },
};

export const boardThemeList: BoardTheme[] = Object.values(boardThemes);
