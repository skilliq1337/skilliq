import {
  assertPlatformAdapterBoundary,
  isSafePublicExternalHttpsUrl,
  type PlatformAdapterBundle,
  type PlatformStorage,
} from '../../../../packages/platform-adapters/src/index.ts';

export interface MobileSecureBridge {
  storage: PlatformStorage;
  openExternalUrl: (httpsUrl: string) => Promise<boolean>;
  notify?: (title: string, body: string) => Promise<boolean>;
  isOnline?: () => boolean;
  appVersion?: string;
}

/**
 * Creates a clean PlatformAdapterBundle for Android/iOS without touching Electron IPC or browser DOM.
 */
export function createMobilePlatformAdapter(
  platformOs: 'android' | 'ios',
  bridge: MobileSecureBridge
): PlatformAdapterBundle {
  const adapter: PlatformAdapterBundle = {
    runtimeKind: platformOs === 'ios' ? 'mobile-ios' : 'mobile-android',
    storage: bridge.storage,
    auth: {
      runtimeKind: platformOs === 'ios' ? 'mobile-ios' : 'mobile-android',
      persistenceMechanism: 'native-secure-storage',
      supportsInteractiveGoogleOAuth: () => false, // Native Google Sign-In SDK to be wired in mobile phase
    },
    notifications: {
      isSupported: () => Boolean(bridge.notify),
      notify: (title: string, body: string) =>
        bridge.notify ? bridge.notify(title, body) : Promise.resolve(false),
    },
    downloads: {
      supportsInstallerDelivery: false,
      supportsOfflineYouTubeAudiovisualCache: false,
      getDefaultDownloadFormat: () => (platformOs === 'ios' ? 'app-store' : 'google-play'),
    },
    files: {
      async savePdfDocument(): Promise<boolean> {
        // Pending expo-sharing / native file sheet implementation
        return false;
      },
    },
    externalLinks: {
      isAllowedExternalUrl: isSafePublicExternalHttpsUrl,
      openExternal: async (rawUrl: string) => {
        if (!isSafePublicExternalHttpsUrl(rawUrl)) return false;
        return bridge.openExternalUrl(rawUrl);
      },
    },
    updater: {
      isSupported: false,
      async checkForUpdates() {
        return {
          status: 'store-managed',
          currentVersion: bridge.appVersion || 'unknown',
          message: 'Mobile updates are managed through Google Play / Apple App Store.',
        };
      },
    },
    network: {
      isOnline: () => (bridge.isOnline ? bridge.isOnline() : true),
      subscribe: () => () => {},
    },
  };

  assertPlatformAdapterBoundary(adapter, { hasElectronBridge: false });
  return adapter;
}
