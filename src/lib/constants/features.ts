import type { Href } from 'expo-router';

import type { IconName } from '@/components/common/Icon';

export type FeatureId =
  'computer' | 'friend' | 'wifi' | 'puzzles' | 'analysis' | 'saved' | 'stats' | 'settings';

export interface HomeFeature {
  id: FeatureId;
  title: string;
  subtitle: string;
  icon: IconName;
  href: Href;
  /**
   * The app is built in phases (see DEVELOPMENT_PROGRESS.md). A feature is
   * only enabled once its screen is fully implemented; until then the home
   * screen shows it as unavailable instead of linking to an incomplete page.
   */
  available: boolean;
  /** Phase label, e.g. "3" or "5B" (see docs/phase-briefs). */
  availableInPhase: string;
}

export const homeFeatures: HomeFeature[] = [
  {
    id: 'computer',
    title: 'Play vs Computer',
    subtitle: 'Eight levels, Stockfish powered',
    icon: 'computer',
    href: '/game/computer',
    available: true,
    availableInPhase: '3',
  },
  {
    id: 'friend',
    title: 'Play vs Friend',
    subtitle: 'Pass and play on one device',
    icon: 'friends',
    href: '/game/friend',
    available: true,
    availableInPhase: '2',
  },
  {
    id: 'wifi',
    title: 'Play on Wi-Fi',
    subtitle: 'Two phones, same network',
    icon: 'wifi',
    href: '/lan',
    available: true,
    availableInPhase: '5B',
  },
  {
    id: 'puzzles',
    title: 'Puzzles',
    subtitle: 'Real positions, rated',
    icon: 'puzzle',
    href: '/puzzles',
    available: true,
    availableInPhase: '7',
  },
  {
    id: 'analysis',
    title: 'Analysis',
    subtitle: 'Explore any position',
    icon: 'analysis',
    href: '/game/analysis',
    available: true,
    availableInPhase: '6',
  },
  {
    id: 'saved',
    title: 'Saved Games',
    subtitle: 'Review, resume and export',
    icon: 'saved',
    href: '/saved-games',
    available: true,
    availableInPhase: '5',
  },
  {
    id: 'stats',
    title: 'Statistics',
    subtitle: 'Results and local rating',
    icon: 'stats',
    href: '/stats',
    available: true,
    availableInPhase: '1',
  },
  {
    id: 'settings',
    title: 'Settings',
    subtitle: 'Theme, board and data',
    icon: 'settings',
    href: '/settings',
    available: true,
    availableInPhase: '1',
  },
];
