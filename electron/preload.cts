import { contextBridge, ipcRenderer } from 'electron';
import type {
  DesktopBridgeAPI,
  DesktopUpdateChannel,
  DesktopUpdateStatusPayload,
  OfflineProgressQueueRecord,
  SyncedProgressSnapshotAck,
} from './preload.js';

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
  onFullscreenChange: (callback) => {
    const handler = (_event: unknown, isFullScreen: unknown) => {
      if (typeof isFullScreen === 'boolean') {
        callback(isFullScreen);
      }
    };
    ipcRenderer.on('desktop:fullscreen-changed', handler);
    return () => ipcRenderer.removeListener('desktop:fullscreen-changed', handler);
  },
  getWelcomeStatus: () =>
    ipcRenderer.invoke('app:get-welcome-status') as Promise<{ seen: boolean; seenAt?: string }>,
  markWelcomeSeen: () => ipcRenderer.invoke('app:mark-welcome-seen') as Promise<boolean>,
};

contextBridge.exposeInMainWorld('skilliqDesktop', api);
