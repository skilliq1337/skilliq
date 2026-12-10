import {
  assertPlatformAdapterBoundary,
  isSafePublicExternalHttpsUrl,
  type PlatformAdapterBundle,
} from '../../packages/platform-adapters/src/index.ts';
import {
  APP_VERSION,
  cancelDesktopUpdateDownload,
  checkDesktopUpdates,
  downloadDesktopUpdate,
  installDesktopUpdate,
  isElectronEnvironment,
  openSafeExternalUrl,
  sendDesktopNotification,
} from './desktopBridge.ts';

function createBrowserStorageAdapter() {
  return {
    async getItem(key: string): Promise<string | null> {
      try {
        return typeof window !== 'undefined' && window.localStorage
          ? window.localStorage.getItem(key)
          : null;
      } catch {
        return null;
      }
    },
    async setItem(key: string, value: string): Promise<void> {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(key, value);
        }
      } catch {
        // Ignore storage quota errors safely
      }
    },
    async removeItem(key: string): Promise<void> {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.removeItem(key);
        }
      } catch {
        // Ignore storage errors safely
      }
    },
  };
}

function createBrowserNetworkAdapter() {
  return {
    isOnline(): boolean {
      return typeof navigator === 'undefined' ? true : navigator.onLine;
    },
    subscribe(listener: (online: boolean) => void): () => void {
      if (typeof window === 'undefined') return () => {};
      const onOnline = () => listener(true);
      const onOffline = () => listener(false);
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      return () => {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
      };
    },
  };
}

export function createWebPlatformAdapter(): PlatformAdapterBundle {
  const adapter: PlatformAdapterBundle = {
    runtimeKind: 'web',
    storage: createBrowserStorageAdapter(),
    auth: {
      runtimeKind: 'web',
      persistenceMechanism: 'browser-indexeddb',
      supportsInteractiveGoogleOAuth: () => true,
    },
    notifications: {
      isSupported: () => typeof Notification !== 'undefined',
      async notify(title: string, body: string): Promise<boolean> {
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
          return false;
        }
        await sendDesktopNotification(title, body);
        return true;
      },
    },
    downloads: {
      supportsInstallerDelivery: false,
      supportsOfflineYouTubeAudiovisualCache: false,
      getDefaultDownloadFormat: () => 'web-browser',
    },
    files: {
      async savePdfDocument(filename: string, bytes: Uint8Array): Promise<boolean> {
        if (typeof document === 'undefined') return false;
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const blob = new Blob([copy.buffer], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return true;
      },
    },
    externalLinks: {
      isAllowedExternalUrl: isSafePublicExternalHttpsUrl,
      openExternal: (rawUrl: string) => openSafeExternalUrl(rawUrl),
    },
    updater: {
      isSupported: false,
      async checkForUpdates() {
        return {
          status: 'up-to-date',
          currentVersion: APP_VERSION,
          version: APP_VERSION,
          message: 'Web builds update automatically on reload.',
        };
      },
    },
    network: createBrowserNetworkAdapter(),
  };

  assertPlatformAdapterBoundary(adapter, {
    hasElectronBridge: typeof window !== 'undefined' && Boolean(window.skilliqDesktop),
  });
  return adapter;
}

export function createElectronPlatformAdapter(): PlatformAdapterBundle {
  const bridge = typeof window !== 'undefined' ? window.skilliqDesktop : undefined;
  if (!bridge) {
    throw new Error('Electron preload bridge is unavailable.');
  }

  const adapter: PlatformAdapterBundle = {
    runtimeKind: 'desktop-electron',
    storage: createBrowserStorageAdapter(),
    auth: {
      runtimeKind: 'desktop-electron',
      persistenceMechanism: 'loopback-indexeddb',
      supportsInteractiveGoogleOAuth: () => true,
      signInWithGoogleNative: () => bridge.signInWithGoogle(),
      cancelGoogleSignIn: () => bridge.cancelGoogleSignIn(),
    },
    notifications: {
      isSupported: () => true,
      notify: (title: string, body: string) => bridge.notify(title, body),
    },
    downloads: {
      supportsInstallerDelivery: true,
      supportsOfflineYouTubeAudiovisualCache: false,
      getDefaultDownloadFormat: () => 'desktop-installer',
    },
    files: {
      async savePdfDocument(filename: string, bytes: Uint8Array): Promise<boolean> {
        if (typeof document === 'undefined') return false;
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const blob = new Blob([copy.buffer], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return true;
      },
    },
    externalLinks: {
      isAllowedExternalUrl: isSafePublicExternalHttpsUrl,
      openExternal: (rawUrl: string) => bridge.openExternal(rawUrl),
    },
    updater: {
      isSupported: true,
      async checkForUpdates() {
        const res = await checkDesktopUpdates();
        return {
          status: res.status,
          channel: res.channel,
          currentVersion: APP_VERSION,
          version: res.version,
          message: res.message,
        };
      },
      downloadUpdate: () => downloadDesktopUpdate(),
      cancelDownload: () => cancelDesktopUpdateDownload(),
      installUpdate: () => installDesktopUpdate(),
    },
    network: createBrowserNetworkAdapter(),
  };

  assertPlatformAdapterBoundary(adapter, { hasElectronBridge: true });
  return adapter;
}

export function getActivePlatformAdapter(): PlatformAdapterBundle {
  return isElectronEnvironment()
    ? createElectronPlatformAdapter()
    : createWebPlatformAdapter();
}
