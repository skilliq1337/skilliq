import type { AppRoute } from './types.ts';

export type PlatformId = 'windows' | 'macos' | 'linux' | 'web' | 'android' | 'ios';
export type PlatformCategory = 'desktop' | 'web' | 'mobile';
export type PlatformAvailabilityStatus = 'available' | 'coming_soon';
export type CapabilitySupportState = 'supported' | 'coming_soon' | 'not_applicable';

export interface PlatformAvailabilityEntry {
  platformId: PlatformId;
  category: PlatformCategory;
  status: PlatformAvailabilityStatus;
  /**
   * Verified download URL for packaged binaries, or null when not yet released.
   * Update this centralized registry when installers are published.
   */
  downloadUrl: string | null;
  /**
   * Verified in-app destination route for live Web access.
   */
  routeTarget: AppRoute | null;
  packageFormat: string;
  minimumRequirements: string;
}

/**
 * Centralized single source of truth for SKILLIQ cross-platform availability.
 * Native desktop & mobile installers are marked coming_soon with downloadUrl: null
 * until verified release artifacts are published.
 */
export const PLATFORM_AVAILABILITY: readonly PlatformAvailabilityEntry[] = [
  {
    platformId: 'web',
    category: 'web',
    status: 'available',
    downloadUrl: '/courses',
    routeTarget: 'explore',
    packageFormat: 'Web App',
    minimumRequirements: 'Modern Chromium, Firefox, or Safari',
  },
  {
    platformId: 'windows',
    category: 'desktop',
    status: 'coming_soon',
    downloadUrl: null,
    routeTarget: null,
    packageFormat: 'Windows 10 / 11 (x64)',
    minimumRequirements: 'Windows 10+ · 64-bit',
  },
  {
    platformId: 'macos',
    category: 'desktop',
    status: 'coming_soon',
    downloadUrl: null,
    routeTarget: null,
    packageFormat: 'Apple Silicon & Intel',
    minimumRequirements: 'macOS 12 Monterey+',
  },
  {
    platformId: 'linux',
    category: 'desktop',
    status: 'coming_soon',
    downloadUrl: null,
    routeTarget: null,
    packageFormat: 'AppImage / .deb',
    minimumRequirements: 'Ubuntu 22.04+, Fedora, Arch',
  },
  {
    platformId: 'android',
    category: 'mobile',
    status: 'coming_soon',
    downloadUrl: null,
    routeTarget: null,
    packageFormat: 'Android App',
    minimumRequirements: 'Android 9.0+',
  },
  {
    platformId: 'ios',
    category: 'mobile',
    status: 'coming_soon',
    downloadUrl: null,
    routeTarget: null,
    packageFormat: 'iPhone & iPad',
    minimumRequirements: 'iOS / iPadOS 15+',
  },
] as const;

import {
  buildPermanentDownloadPath,
  buildPermanentDownloadUrl,
  buildPermanentManifestPath,
  DOWNLOAD_TARGET_SPECS,
  RELEASE_ALIAS_CHANNELS,
  type DownloadPlatformTarget,
  type ReleaseAliasChannel,
} from '../../packages/release-contracts/src/index.ts';

export {
  buildPermanentDownloadPath,
  buildPermanentDownloadUrl,
  buildPermanentManifestPath,
  DOWNLOAD_TARGET_SPECS,
  RELEASE_ALIAS_CHANNELS,
  type DownloadPlatformTarget,
  type ReleaseAliasChannel,
};

export const DESKTOP_RELEASE_REPOSITORY = 'skilliq/skilliq-desktop';

export const PERMANENT_DESKTOP_DOWNLOAD_ENDPOINTS: Record<
  ReleaseAliasChannel,
  Record<DownloadPlatformTarget, string>
> = {
  latest: {
    'windows-x64': buildPermanentDownloadPath('latest', 'windows-x64'),
    'windows-arm64': buildPermanentDownloadPath('latest', 'windows-arm64'),
    'macos-x64': buildPermanentDownloadPath('latest', 'macos-x64'),
    'macos-arm64': buildPermanentDownloadPath('latest', 'macos-arm64'),
    'linux-x64': buildPermanentDownloadPath('latest', 'linux-x64'),
    'linux-arm64': buildPermanentDownloadPath('latest', 'linux-arm64'),
  },
  beta: {
    'windows-x64': buildPermanentDownloadPath('beta', 'windows-x64'),
    'windows-arm64': buildPermanentDownloadPath('beta', 'windows-arm64'),
    'macos-x64': buildPermanentDownloadPath('beta', 'macos-x64'),
    'macos-arm64': buildPermanentDownloadPath('beta', 'macos-arm64'),
    'linux-x64': buildPermanentDownloadPath('beta', 'linux-x64'),
    'linux-arm64': buildPermanentDownloadPath('beta', 'linux-arm64'),
  },
  alpha: {
    'windows-x64': buildPermanentDownloadPath('alpha', 'windows-x64'),
    'windows-arm64': buildPermanentDownloadPath('alpha', 'windows-arm64'),
    'macos-x64': buildPermanentDownloadPath('alpha', 'macos-x64'),
    'macos-arm64': buildPermanentDownloadPath('alpha', 'macos-arm64'),
    'linux-x64': buildPermanentDownloadPath('alpha', 'linux-x64'),
    'linux-arm64': buildPermanentDownloadPath('alpha', 'linux-arm64'),
  },
};

export const DESKTOP_RELEASE_ASSET_PATTERNS = {
  windows: {
    nsisUniversal: (version: string) => `SKILLIQ-Desktop-Setup-${version}.exe`,
  },
  macos: {
    dmgX64: (version: string) => `SKILLIQ-Desktop-${version}-x64.dmg`,
    dmgArm64: (version: string) => `SKILLIQ-Desktop-${version}-arm64.dmg`,
    zipX64: (version: string) => `SKILLIQ-Desktop-${version}-x64-mac.zip`,
    zipArm64: (version: string) => `SKILLIQ-Desktop-${version}-arm64-mac.zip`,
  },
  linux: {
    appImageX64: (version: string) => `SKILLIQ-Desktop-${version}-x64.AppImage`,
    appImageArm64: (version: string) => `SKILLIQ-Desktop-${version}-arm64.AppImage`,
    debX64: (version: string) => `skilliq-desktop_${version}_amd64.deb`,
    debArm64: (version: string) => `skilliq-desktop_${version}_arm64.deb`,
  },
} as const;

export function buildGitHubReleaseAssetUrl(
  version: string,
  filename: string,
  repository: string = DESKTOP_RELEASE_REPOSITORY
): string {
  const cleanVersion = version.replace(/^v/i, '');
  return `https://github.com/${repository}/releases/download/v${cleanVersion}/${encodeURIComponent(filename)}`;
}

export function getPlatformAvailabilityById(
  platformId: PlatformId
): PlatformAvailabilityEntry | undefined {
  return PLATFORM_AVAILABILITY.find((entry) => entry.platformId === platformId);
}

export type CapabilityRowId =
  | 'courses'
  | 'progressSync'
  | 'userAccount'
  | 'certificates'
  | 'xpAchievements'
  | 'creatorProfiles'
  | 'adminConsole'
  | 'onlineAccess'
  | 'mobileExperience'
  | 'desktopExperience';

export interface PlatformCapabilityRow {
  id: CapabilityRowId;
  supportByPlatform: Record<PlatformId, CapabilitySupportState>;
}

/**
 * Verified capability support matrix.
 * Only Web exposes verified live features today; unreleased native builds stay honestly marked coming_soon.
 */
export const PLATFORM_CAPABILITY_ROWS: readonly PlatformCapabilityRow[] = [
  {
    id: 'courses',
    supportByPlatform: {
      web: 'supported',
      windows: 'coming_soon',
      macos: 'coming_soon',
      linux: 'coming_soon',
      android: 'coming_soon',
      ios: 'coming_soon',
    },
  },
  {
    id: 'progressSync',
    supportByPlatform: {
      web: 'supported',
      windows: 'coming_soon',
      macos: 'coming_soon',
      linux: 'coming_soon',
      android: 'coming_soon',
      ios: 'coming_soon',
    },
  },
  {
    id: 'userAccount',
    supportByPlatform: {
      web: 'supported',
      windows: 'coming_soon',
      macos: 'coming_soon',
      linux: 'coming_soon',
      android: 'coming_soon',
      ios: 'coming_soon',
    },
  },
  {
    id: 'certificates',
    supportByPlatform: {
      web: 'supported',
      windows: 'coming_soon',
      macos: 'coming_soon',
      linux: 'coming_soon',
      android: 'coming_soon',
      ios: 'coming_soon',
    },
  },
  {
    id: 'xpAchievements',
    supportByPlatform: {
      web: 'supported',
      windows: 'coming_soon',
      macos: 'coming_soon',
      linux: 'coming_soon',
      android: 'coming_soon',
      ios: 'coming_soon',
    },
  },
  {
    id: 'creatorProfiles',
    supportByPlatform: {
      web: 'supported',
      windows: 'coming_soon',
      macos: 'coming_soon',
      linux: 'coming_soon',
      android: 'coming_soon',
      ios: 'coming_soon',
    },
  },
  {
    id: 'adminConsole',
    supportByPlatform: {
      web: 'supported',
      windows: 'coming_soon',
      macos: 'coming_soon',
      linux: 'coming_soon',
      android: 'not_applicable',
      ios: 'not_applicable',
    },
  },
  {
    id: 'onlineAccess',
    supportByPlatform: {
      web: 'supported',
      windows: 'coming_soon',
      macos: 'coming_soon',
      linux: 'coming_soon',
      android: 'coming_soon',
      ios: 'coming_soon',
    },
  },
  {
    id: 'mobileExperience',
    supportByPlatform: {
      web: 'supported',
      windows: 'not_applicable',
      macos: 'not_applicable',
      linux: 'not_applicable',
      android: 'coming_soon',
      ios: 'coming_soon',
    },
  },
  {
    id: 'desktopExperience',
    supportByPlatform: {
      web: 'supported',
      windows: 'coming_soon',
      macos: 'coming_soon',
      linux: 'coming_soon',
      android: 'not_applicable',
      ios: 'not_applicable',
    },
  },
] as const;

export type EcosystemHighlightId =
  | 'multiDevice'
  | 'continueJourney'
  | 'trackProgress'
  | 'realSkills'
  | 'earnCertificates'
  | 'exploreFields'
  | 'growingEcosystem';

export const ECOSYSTEM_HIGHLIGHT_IDS: readonly EcosystemHighlightId[] = [
  'multiDevice',
  'continueJourney',
  'trackProgress',
  'realSkills',
  'earnCertificates',
  'exploreFields',
  'growingEcosystem',
] as const;
