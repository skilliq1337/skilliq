export interface OfflineProgressQueueRecord {
  id: string;
  userId: string;
  courseId: string;
  lessonId: string;
  lastPositionSeconds: number;
  watchedSeconds: number;
  watchedPercent: number;
  completed: false;
  updatedAt: string;
}

export interface SyncedProgressSnapshotAck {
  id: string;
  updatedAt: string;
}

export type DesktopUpdateChannel = 'latest' | 'beta' | 'alpha';

export interface DesktopUpdateStatusPayload {
  status:
    | 'idle'
    | 'dev-build'
    | 'checking'
    | 'available'
    | 'up-to-date'
    | 'downloading'
    | 'downloaded'
    | 'cancelled'
    | 'error';
  channel: DesktopUpdateChannel;
  currentVersion: string;
  version?: string;
  notes?: string;
  percent?: number;
  bytesPerSecond?: number;
  transferred?: number;
  total?: number;
  message?: string;
  category?: string;
  recoverable?: boolean;
  requiresManualReinstall?: boolean;
  installMode?: 'native' | 'installer-download';
  downloadUrl?: string;
  assetFilename?: string;
}

export interface DesktopBridgeAPI {
  getInfo: () => Promise<{
    isElectron: boolean;
    version: string;
    platform: string;
    isMaximized: boolean;
    isFullScreen: boolean;
  }>;
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  toggleFullscreen: () => Promise<boolean>;
  close: () => Promise<void>;
  openExternal: (url: string) => Promise<boolean>;
  notify: (title: string, body: string) => Promise<boolean>;
  checkForUpdates: () => Promise<{
    status: string;
    version?: string;
    notes?: string;
    channel?: DesktopUpdateChannel;
    message?: string;
  }>;
  getUpdateStatus: () => Promise<DesktopUpdateStatusPayload>;
  setUpdateChannel: (
    channel: DesktopUpdateChannel
  ) => Promise<{ channel: DesktopUpdateChannel; state: DesktopUpdateStatusPayload }>;
  downloadUpdate: () => Promise<{ ok: boolean; message?: string }>;
  cancelUpdateDownload: () => Promise<boolean>;
  installUpdate: () => Promise<{ ok: boolean; message?: string }>;
  signInWithGoogle: () => Promise<{ idToken: string; accessToken?: string }>;
  cancelGoogleSignIn: () => Promise<boolean>;
  readOfflineProgressQueue: (uid: string) => Promise<OfflineProgressQueueRecord[]>;
  enqueueOfflineProgress: (
    uid: string,
    item: OfflineProgressQueueRecord
  ) => Promise<OfflineProgressQueueRecord[]>;
  migrateOfflineProgressQueue: (
    uid: string,
    items: OfflineProgressQueueRecord[]
  ) => Promise<OfflineProgressQueueRecord[]>;
  acknowledgeOfflineProgressSynced: (
    uid: string,
    snapshots: SyncedProgressSnapshotAck[]
  ) => Promise<OfflineProgressQueueRecord[]>;
  onNavigate: (callback: (route: string) => void) => () => void;
  onCommand: (callback: (command: string) => void) => () => void;
  onUpdateStatus: (callback: (status: DesktopUpdateStatusPayload) => void) => () => void;
  onFullscreenChange?: (callback: (isFullScreen: boolean) => void) => () => void;
  getWelcomeStatus?: () => Promise<{ seen: boolean; seenAt?: string }>;
  markWelcomeSeen?: () => Promise<boolean>;
}
