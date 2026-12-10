import { contextBridge, ipcRenderer } from 'electron';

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
}

const api: DesktopBridgeAPI = {
  getInfo: () => ipcRenderer.invoke('app:get-info') as ReturnType<DesktopBridgeAPI['getInfo']>,
  minimize: () => ipcRenderer.invoke('window:minimize') as Promise<void>,
  toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize') as Promise<boolean>,
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen') as Promise<boolean>,
  close: () => ipcRenderer.invoke('window:close') as Promise<void>,
  openExternal: (url: string) => ipcRenderer.invoke('app:open-external', url) as Promise<boolean>,
  notify: (title: string, body: string) =>
    ipcRenderer.invoke('app:notify', { title, body }) as Promise<boolean>,
  checkForUpdates: () =>
    ipcRenderer.invoke('updates:check') as ReturnType<DesktopBridgeAPI['checkForUpdates']>,
  getUpdateStatus: () =>
    ipcRenderer.invoke('updates:get-status') as Promise<DesktopUpdateStatusPayload>,
  setUpdateChannel: (channel: DesktopUpdateChannel) =>
    ipcRenderer.invoke('updates:set-channel', channel) as ReturnType<
      DesktopBridgeAPI['setUpdateChannel']
    >,
  downloadUpdate: () =>
    ipcRenderer.invoke('updates:download') as Promise<{ ok: boolean; message?: string }>,
  cancelUpdateDownload: () => ipcRenderer.invoke('updates:cancel-download') as Promise<boolean>,
  installUpdate: () =>
    ipcRenderer.invoke('updates:install') as Promise<{ ok: boolean; message?: string }>,
  signInWithGoogle: () =>
    ipcRenderer.invoke('auth:google-sign-in') as ReturnType<DesktopBridgeAPI['signInWithGoogle']>,
  cancelGoogleSignIn: () => ipcRenderer.invoke('auth:google-cancel') as Promise<boolean>,
  readOfflineProgressQueue: (uid: string) =>
    ipcRenderer.invoke('progress-queue:read', uid) as Promise<OfflineProgressQueueRecord[]>,
  enqueueOfflineProgress: (uid: string, item: OfflineProgressQueueRecord) =>
    ipcRenderer.invoke('progress-queue:enqueue', { uid, item }) as Promise<
      OfflineProgressQueueRecord[]
    >,
  migrateOfflineProgressQueue: (uid: string, items: OfflineProgressQueueRecord[]) =>
    ipcRenderer.invoke('progress-queue:migrate', { uid, items }) as Promise<
      OfflineProgressQueueRecord[]
    >,
  acknowledgeOfflineProgressSynced: (uid: string, snapshots: SyncedProgressSnapshotAck[]) =>
    ipcRenderer.invoke('progress-queue:ack-synced', { uid, snapshots }) as Promise<
      OfflineProgressQueueRecord[]
    >,
  onNavigate: (callback) => {
    const handler = (_event: unknown, route: unknown) => {
      if (typeof route === 'string') callback(route);
    };
    ipcRenderer.on('desktop:navigate', handler);
    return () => ipcRenderer.removeListener('desktop:navigate', handler);
  },
  onCommand: (callback) => {
    const handler = (_event: unknown, command: unknown) => {
      if (typeof command === 'string') callback(command);
    };
    ipcRenderer.on('desktop:command', handler);
    return () => ipcRenderer.removeListener('desktop:command', handler);
  },
  onUpdateStatus: (callback) => {
    const handler = (_event: unknown, status: unknown) => {
      if (status && typeof status === 'object') {
        callback(status as DesktopUpdateStatusPayload);
      }
    };
    ipcRenderer.on('desktop:update-status', handler);
    return () => ipcRenderer.removeListener('desktop:update-status', handler);
  },
};

contextBridge.exposeInMainWorld('skilliqDesktop', api);
