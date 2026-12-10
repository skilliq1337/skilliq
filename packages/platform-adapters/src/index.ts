export type PlatformRuntimeKind = 'web' | 'desktop-electron' | 'mobile-android' | 'mobile-ios';

export interface PlatformStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface PlatformAuthSessionAdapter {
  readonly runtimeKind: PlatformRuntimeKind;
  readonly persistenceMechanism:
    | 'browser-indexeddb'
    | 'loopback-indexeddb'
    | 'native-secure-storage';
  supportsInteractiveGoogleOAuth(): boolean;
  signInWithGoogleNative?(): Promise<{ idToken: string; accessToken?: string }>;
  cancelGoogleSignIn?(): Promise<boolean>;
}

export interface PlatformNotifications {
  isSupported(): boolean;
  notify(title: string, body: string): Promise<boolean>;
}

export interface PlatformDownloads {
  readonly supportsInstallerDelivery: boolean;
  readonly supportsOfflineYouTubeAudiovisualCache: false;
  getDefaultDownloadFormat(): string;
}

export interface PlatformFileAccess {
  savePdfDocument(filename: string, bytes: Uint8Array): Promise<boolean>;
}

export interface PlatformExternalLinks {
  isAllowedExternalUrl(rawUrl: string): boolean;
  openExternal(rawUrl: string): Promise<boolean>;
}

export interface PlatformUpdaterStatus {
  status: string;
  channel?: 'latest' | 'beta' | 'alpha';
  currentVersion: string;
  version?: string;
  percent?: number;
  message?: string;
}

export interface PlatformUpdater {
  readonly isSupported: boolean;
  checkForUpdates(): Promise<PlatformUpdaterStatus>;
  downloadUpdate?(): Promise<{ ok: boolean; message?: string }>;
  cancelDownload?(): Promise<boolean>;
  installUpdate?(): Promise<{ ok: boolean; message?: string }>;
}

export interface PlatformNetworkStatus {
  isOnline(): boolean;
  subscribe(listener: (online: boolean) => void): () => void;
}

export interface PlatformAdapterBundle {
  readonly runtimeKind: PlatformRuntimeKind;
  readonly storage: PlatformStorage;
  readonly auth: PlatformAuthSessionAdapter;
  readonly notifications: PlatformNotifications;
  readonly downloads: PlatformDownloads;
  readonly files: PlatformFileAccess;
  readonly externalLinks: PlatformExternalLinks;
  readonly updater: PlatformUpdater;
  readonly network: PlatformNetworkStatus;
}

const PRIVATE_URL_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[::1\]$/,
  /^::1$/,
];

export function isSafePublicExternalHttpsUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl || rawUrl.length > 2048) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || PRIVATE_URL_PATTERNS.some((re) => re.test(host))) return false;
    return true;
  } catch {
    return false;
  }
}

export function assertPlatformAdapterBoundary(
  adapter: PlatformAdapterBundle,
  globals: { hasElectronBridge?: boolean; hasNodeProcessVersions?: boolean } = {}
): void {
  if (adapter.downloads.supportsOfflineYouTubeAudiovisualCache !== false) {
    throw new Error('Policy violation: offline YouTube audiovisual caching must remain disabled.');
  }
  if (adapter.runtimeKind !== 'desktop-electron' && globals.hasElectronBridge) {
    throw new Error(
      `Platform boundary violation: Electron IPC bridge exposed inside "${adapter.runtimeKind}" runtime.`
    );
  }
}
