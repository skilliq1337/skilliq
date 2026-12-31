import type { AppRoute } from './types.ts';

export type PlatformId = 'windows' | 'macos' | 'linux' | 'web' | 'android' | 'ios';
export type PlatformCategory = 'desktop' | 'web' | 'mobile';
export type PlatformAvailabilityStatus = 'available' | 'coming_soon';
export type CapabilitySupportState = 'supported' | 'coming_soon' | 'not_applicable';

export interface PlatformDownloadOption {
  id: string;
  label: string;
  format: string;
  url: string;
  primary?: boolean;
}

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
   * Stable, version-free architecture/installer download options for released desktop platforms.
   */
  downloadOptions?: readonly PlatformDownloadOption[];
  /**
   * Verified in-app destination route for live Web access.
   */
  routeTarget: AppRoute | null;
  packageFormat: string;
  minimumRequirements: string;
}

export const DESKTOP_RELEASE_REPOSITORY = 'skilliq1337/skilliq';

export function buildStableLatestReleaseAssetUrl(
  filename: string,
  repository: string = DESKTOP_RELEASE_REPOSITORY
): string {
  return `https://github.com/${repository}/releases/latest/download/${encodeURIComponent(filename)}`;
}

export const STABLE_LATEST_RELEASES_PAGE_URL = `https://github.com/${DESKTOP_RELEASE_REPOSITORY}/releases/latest`;
export const STABLE_LATEST_SHA256_URL = buildStableLatestReleaseAssetUrl('SHA256SUMS.txt');

export const ANDROID_STABLE_ALIAS_TAG = 'android-latest';

export function buildStableAndroidReleaseAssetUrl(
  filename: string,
  repository: string = DESKTOP_RELEASE_REPOSITORY
): string {
  return `https://github.com/${repository}/releases/download/${ANDROID_STABLE_ALIAS_TAG}/${encodeURIComponent(filename)}`;
}

export const STABLE_ANDROID_APK_URL = buildStableAndroidReleaseAssetUrl('SKILLIQ-Android.apk');
export const STABLE_ANDROID_AAB_URL = buildStableAndroidReleaseAssetUrl('SKILLIQ-Android.aab');
export const STABLE_ANDROID_MANIFEST_URL = buildStableAndroidReleaseAssetUrl('android-manifest.json');
export const STABLE_ANDROID_SHA256_URL = buildStableAndroidReleaseAssetUrl('SHA256SUMS-android.txt');

/**
 * Centralized single source of truth for SKILLIQ cross-platform availability.
 * Desktop installers point to permanent version-free GitHub `/releases/latest/download/...`
 * assets so links remain valid across version updates.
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
    status: 'available',
    downloadUrl: buildStableLatestReleaseAssetUrl('SKILLIQ-Desktop-Windows-Setup.exe'),
    downloadOptions: [
      {
        id: 'windows-setup',
        label: 'Windows Installer (.exe)',
        format: 'x64 / ARM64',
        url: buildStableLatestReleaseAssetUrl('SKILLIQ-Desktop-Windows-Setup.exe'),
        primary: true,
      },
    ],
    routeTarget: null,
    packageFormat: 'Windows Setup (.exe)',
    minimumRequirements: 'Windows 10+ · 64-bit',
  },
  {
    platformId: 'macos',
    category: 'desktop',
    status: 'available',
    downloadUrl: buildStableLatestReleaseAssetUrl('SKILLIQ-Desktop-macOS-arm64.dmg'),
    downloadOptions: [
      {
        id: 'macos-arm64-dmg',
        label: 'macOS (Apple Silicon)',
        format: 'arm64 .dmg',
        url: buildStableLatestReleaseAssetUrl('SKILLIQ-Desktop-macOS-arm64.dmg'),
        primary: true,
      },
      {
        id: 'macos-x64-dmg',
        label: 'macOS (Intel)',
        format: 'x64 .dmg',
        url: buildStableLatestReleaseAssetUrl('SKILLIQ-Desktop-macOS-x64.dmg'),
      },
      {
        id: 'macos-download-page',
        label: 'Download Page (All Files)',
        format: 'Releases',
        url: STABLE_LATEST_RELEASES_PAGE_URL,
      },
    ],
    routeTarget: null,
    packageFormat: 'macOS (.dmg)',
    minimumRequirements: 'macOS 12 Monterey+',
  },
  {
    platformId: 'linux',
    category: 'desktop',
    status: 'available',
    downloadUrl: buildStableLatestReleaseAssetUrl('SKILLIQ-Desktop-Linux-x86_64.AppImage'),
    downloadOptions: [
      {
        id: 'linux-appimage-x64',
        label: 'AppImage (x86_64)',
        format: '.AppImage',
        url: buildStableLatestReleaseAssetUrl('SKILLIQ-Desktop-Linux-x86_64.AppImage'),
        primary: true,
      },
      {
        id: 'linux-appimage-arm64',
        label: 'AppImage (ARM64)',
        format: '.AppImage',
        url: buildStableLatestReleaseAssetUrl('SKILLIQ-Desktop-Linux-arm64.AppImage'),
      },
      {
        id: 'linux-deb-amd64',
        label: 'Debian / Ubuntu (amd64)',
        format: '.deb',
        url: buildStableLatestReleaseAssetUrl('SKILLIQ-Desktop-Linux-amd64.deb'),
      },
      {
        id: 'linux-deb-arm64',
        label: 'Debian / Ubuntu (arm64)',
        format: '.deb',
        url: buildStableLatestReleaseAssetUrl('SKILLIQ-Desktop-Linux-arm64.deb'),
      },
    ],
    routeTarget: null,
    packageFormat: 'AppImage / .deb',
    minimumRequirements: 'Ubuntu 22.04+, Fedora, Arch',
  },
  {
    platformId: 'android',
    category: 'mobile',
    status: 'available',
    downloadUrl: STABLE_ANDROID_APK_URL,
    downloadOptions: [
      {
        id: 'android-apk',
        label: 'Android APK (.apk)',
        format: 'Direct Install',
        url: STABLE_ANDROID_APK_URL,
        primary: true,
      },
      {
        id: 'android-aab',
        label: 'Play Store Bundle (.aab)',
        format: 'Google Play',
        url: STABLE_ANDROID_AAB_URL,
      },
      {
        id: 'android-sha256',
        label: 'Android Checksums',
        format: 'SHA-256',
        url: STABLE_ANDROID_SHA256_URL,
      },
    ],
    routeTarget: null,
    packageFormat: 'APK / AAB',
    minimumRequirements: 'Android 7.0+ · API 24',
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
    appImageX64: (version: string) => `SKILLIQ-Desktop-${version}-x86_64.AppImage`,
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
 * Web, Windows, macOS, Linux, and Android expose live features; iOS stays honestly marked coming_soon.
 */
export const PLATFORM_CAPABILITY_ROWS: readonly PlatformCapabilityRow[] = [
  {
    id: 'courses',
    supportByPlatform: {
      web: 'supported',
      windows: 'supported',
      macos: 'supported',
      linux: 'supported',
      android: 'supported',
      ios: 'coming_soon',
    },
  },
  {
    id: 'progressSync',
    supportByPlatform: {
      web: 'supported',
      windows: 'supported',
      macos: 'supported',
      linux: 'supported',
      android: 'supported',
      ios: 'coming_soon',
    },
  },
  {
    id: 'userAccount',
    supportByPlatform: {
      web: 'supported',
      windows: 'supported',
      macos: 'supported',
      linux: 'supported',
      android: 'supported',
      ios: 'coming_soon',
    },
  },
  {
    id: 'certificates',
    supportByPlatform: {
      web: 'supported',
      windows: 'supported',
      macos: 'supported',
      linux: 'supported',
      android: 'supported',
      ios: 'coming_soon',
    },
  },
  {
    id: 'xpAchievements',
    supportByPlatform: {
      web: 'supported',
      windows: 'supported',
      macos: 'supported',
      linux: 'supported',
      android: 'supported',
      ios: 'coming_soon',
    },
  },
  {
    id: 'creatorProfiles',
    supportByPlatform: {
      web: 'supported',
      windows: 'supported',
      macos: 'supported',
      linux: 'supported',
      android: 'supported',
      ios: 'coming_soon',
    },
  },
  {
    id: 'adminConsole',
    supportByPlatform: {
      web: 'supported',
      windows: 'supported',
      macos: 'supported',
      linux: 'supported',
      android: 'not_applicable',
      ios: 'not_applicable',
    },
  },
  {
    id: 'onlineAccess',
    supportByPlatform: {
      web: 'supported',
      windows: 'supported',
      macos: 'supported',
      linux: 'supported',
      android: 'supported',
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
      android: 'supported',
      ios: 'coming_soon',
    },
  },
  {
    id: 'desktopExperience',
    supportByPlatform: {
      web: 'supported',
      windows: 'supported',
      macos: 'supported',
      linux: 'supported',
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
