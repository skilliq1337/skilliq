import { extractYouTubeVideoId } from '../../../../packages/shared-core/src/index.ts';
import {
  MOBILE_THEME_PALETTES,
  resolveMobileLayoutDirection,
  type MobileLanguageCode,
  type MobileThemeMode,
} from '../config/theme.ts';

export type MobileTabRoute =
  | 'explore'
  | 'my-learning'
  | 'player'
  | 'community'
  | 'profile'
  | 'settings';

export interface MobileNavigationState {
  activeTab: MobileTabRoute;
  language: MobileLanguageCode;
  theme: MobileThemeMode;
  activeCourseId?: string;
  activeVideoId?: string;
}

export interface MobilePlayerEmbedPolicy {
  mode: 'official-youtube-embed-only';
  embedOrigin: 'https://www.youtube.com';
  allowsOfflineMediaDownload: false;
}

export const MOBILE_YOUTUBE_EMBED_POLICY: MobilePlayerEmbedPolicy = {
  mode: 'official-youtube-embed-only',
  embedOrigin: 'https://www.youtube.com',
  allowsOfflineMediaDownload: false,
};

/**
 * Pure React Native / Expo architectural descriptor for the Android & iOS screens.
 * Keeps theme, RTL direction, navigation state, and YouTube official-embed policy isolated
 * from DOM/Electron APIs and directly unit-testable in Node/Vitest.
 */
export function buildMobileShellDescriptor(state: MobileNavigationState) {
  const safeVideoId = state.activeVideoId
    ? extractYouTubeVideoId(state.activeVideoId) || state.activeVideoId.trim()
    : null;
  return {
    direction: resolveMobileLayoutDirection(state.language),
    palette: MOBILE_THEME_PALETTES[state.theme],
    activeTab: state.activeTab,
    availableTabs: [
      'explore',
      'my-learning',
      'player',
      'community',
      'profile',
      'settings',
    ] as readonly MobileTabRoute[],
    playerPolicy: MOBILE_YOUTUBE_EMBED_POLICY,
    embedUrl: safeVideoId
      ? `https://www.youtube.com/embed/${encodeURIComponent(safeVideoId)}?rel=0&playsinline=1`
      : null,
  };
}
