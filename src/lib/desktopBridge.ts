import { isSafePublicExternalHttpsUrl } from '../../packages/platform-adapters/src/index.ts';
import type {
  DesktopBridgeAPI,
  DesktopUpdateChannel,
  DesktopUpdateStatusPayload,
} from '../../electron/preload.ts';

declare global {
  interface Window {
    skilliqDesktop?: DesktopBridgeAPI;
  }
}

export const APP_VERSION: string =
  typeof __SKILLIQ_APP_VERSION__ === 'string' && __SKILLIQ_APP_VERSION__.trim()
    ? __SKILLIQ_APP_VERSION__.trim()
    : '0.0.0-unknown';

export const DISPLAY_VERSION: string =
  typeof __SKILLIQ_DISPLAY_VERSION__ === 'string' && __SKILLIQ_DISPLAY_VERSION__.trim()
    ? __SKILLIQ_DISPLAY_VERSION__.trim()
    : '1.0.0';

export const RELEASE_STAGE: string =
  typeof __SKILLIQ_RELEASE_STAGE__ === 'string' && __SKILLIQ_RELEASE_STAGE__.trim()
    ? __SKILLIQ_RELEASE_STAGE__.trim()
    : 'GA';

export const RELEASE_LABEL: string =
  typeof __SKILLIQ_RELEASE_LABEL__ === 'string' && __SKILLIQ_RELEASE_LABEL__.trim()
    ? __SKILLIQ_RELEASE_LABEL__.trim()
    : 'SKILLIQ 1.0.0 GA';

export interface NativeRuntimeSignals {
  hasElectronBridge?: boolean;
  isCapacitorNative?: boolean;
  hasCordova?: boolean;
  hasReactNativeWebView?: boolean;
  hasAndroidBridge?: boolean;
  hasIosWebkitBridge?: boolean;
}

export function detectNativeAppFromSignals(signals: NativeRuntimeSignals): boolean {
  return Boolean(
    signals.hasElectronBridge ||
      signals.isCapacitorNative ||
      signals.hasCordova ||
      signals.hasReactNativeWebView ||
      signals.hasAndroidBridge ||
      signals.hasIosWebkitBridge
  );
}

export function isElectronEnvironment(): boolean {
  return typeof window !== 'undefined' && Boolean(window.skilliqDesktop);
}

export function isNativeMobileEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
    cordova?: unknown;
    ReactNativeWebView?: unknown;
    Android?: unknown;
    webkit?: { messageHandlers?: Record<string, unknown> };
  };
  const isCapacitorNative =
    typeof win.Capacitor?.isNativePlatform === 'function'
      ? Boolean(win.Capacitor.isNativePlatform())
      : false;
  const hasIosWebkitHandlers = Boolean(
    win.webkit?.messageHandlers && Object.keys(win.webkit.messageHandlers).length > 0
  );
  return detectNativeAppFromSignals({
    isCapacitorNative,
    hasCordova: Boolean(win.cordova),
    hasReactNativeWebView: Boolean(win.ReactNativeWebView),
    hasAndroidBridge: Boolean(win.Android),
    hasIosWebkitBridge: hasIosWebkitHandlers,
  });
}

export function isNativeAppEnvironment(): boolean {
  return isElectronEnvironment() || isNativeMobileEnvironment();
}

export function isWebBrowserEnvironment(): boolean {
  return !isNativeAppEnvironment();
}

export async function getDesktopInfo() {
  if (window.skilliqDesktop) {
    return window.skilliqDesktop.getInfo();
  }
  return {
    isElectron: false,
    version: APP_VERSION,
    platform: navigator.platform || 'web',
    isMaximized: false,
    isFullScreen: Boolean(document.fullscreenElement),
  };
}

export async function minimizeDesktopWindow(): Promise<void> {
  if (window.skilliqDesktop) {
    await window.skilliqDesktop.minimize();
  }
}

export async function toggleMaximizeDesktopWindow(): Promise<boolean> {
  if (window.skilliqDesktop) {
    return window.skilliqDesktop.toggleMaximize();
  }
  return false;
}

export async function toggleDesktopFullscreen(): Promise<boolean> {
  if (window.skilliqDesktop) {
    return window.skilliqDesktop.toggleFullscreen();
  }
  if (!document.fullscreenElement) {
    await document.documentElement.requestFullscreen?.();
    return true;
  }
  await document.exitFullscreen?.();
  return false;
}

export async function enterDesktopFullscreen(): Promise<boolean> {
  if (window.skilliqDesktop) {
    const info = await window.skilliqDesktop.getInfo();
    if (!info.isFullScreen) {
      return window.skilliqDesktop.toggleFullscreen();
    }
    return true;
  }
  if (!document.fullscreenElement) {
    try {
      await document.documentElement.requestFullscreen?.();
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

export async function exitDesktopFullscreen(): Promise<boolean> {
  if (window.skilliqDesktop) {
    const info = await window.skilliqDesktop.getInfo();
    if (info.isFullScreen) {
      await window.skilliqDesktop.toggleFullscreen();
    }
    return false;
  }
  if (document.fullscreenElement) {
    try {
      await document.exitFullscreen?.();
    } catch {
      // ignore fullscreen exit error
    }
  }
  return false;
}

export async function closeDesktopWindow(): Promise<void> {
  if (window.skilliqDesktop) {
    await window.skilliqDesktop.close();
  }
}

export function isSafeHttpsUrl(rawUrl: string): boolean {
  return isSafePublicExternalHttpsUrl(rawUrl);
}

export async function openSafeExternalUrl(rawUrl: string): Promise<boolean> {
  if (!isSafeHttpsUrl(rawUrl)) return false;
  if (window.skilliqDesktop) {
    return window.skilliqDesktop.openExternal(rawUrl);
  }
  const anchor = document.createElement('a');
  anchor.href = rawUrl;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.click();
  return true;
}

export async function sendDesktopNotification(title: string, body: string): Promise<void> {
  if (window.skilliqDesktop) {
    await window.skilliqDesktop.notify(title, body);
    return;
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    new Notification(title, { body });
  }
}

export async function checkDesktopUpdates(): Promise<{
  status: string;
  version?: string;
  notes?: string;
  channel?: DesktopUpdateChannel;
  message?: string;
}> {
  if (window.skilliqDesktop) {
    return window.skilliqDesktop.checkForUpdates();
  }
  return {
    status: 'up-to-date',
    version: APP_VERSION,
    notes: 'GitHub Releases auto-update runs inside the packaged Windows, macOS, and Linux desktop installers.',
  };
}

export async function getDesktopUpdateStatus(): Promise<DesktopUpdateStatusPayload | null> {
  if (window.skilliqDesktop?.getUpdateStatus) {
    return window.skilliqDesktop.getUpdateStatus();
  }
  return null;
}

export async function setDesktopUpdateChannel(
  channel: DesktopUpdateChannel
): Promise<{ channel: DesktopUpdateChannel; state: DesktopUpdateStatusPayload } | null> {
  if (window.skilliqDesktop?.setUpdateChannel) {
    return window.skilliqDesktop.setUpdateChannel(channel);
  }
  return null;
}

export async function downloadDesktopUpdate(): Promise<{ ok: boolean; message?: string }> {
  if (window.skilliqDesktop?.downloadUpdate) {
    return window.skilliqDesktop.downloadUpdate();
  }
  return { ok: false, message: 'Auto-update download is only available in packaged desktop builds.' };
}

export async function cancelDesktopUpdateDownload(): Promise<boolean> {
  if (window.skilliqDesktop?.cancelUpdateDownload) {
    return window.skilliqDesktop.cancelUpdateDownload();
  }
  return false;
}

export async function installDesktopUpdate(): Promise<{ ok: boolean; message?: string }> {
  if (window.skilliqDesktop?.installUpdate) {
    return window.skilliqDesktop.installUpdate();
  }
  return { ok: false, message: 'Update installation is only available in packaged desktop builds.' };
}

export function subscribeDesktopUpdateStatus(
  callback: (status: DesktopUpdateStatusPayload) => void
): () => void {
  if (window.skilliqDesktop?.onUpdateStatus) {
    return window.skilliqDesktop.onUpdateStatus(callback);
  }
  return () => {};
}

export function onDesktopFullscreenChange(
  callback: (isFullScreen: boolean) => void
): () => void {
  const unsubElectron = window.skilliqDesktop?.onFullscreenChange?.(callback);
  const handleBrowserFs = () => {
    if (!window.skilliqDesktop) {
      callback(Boolean(document.fullscreenElement));
    }
  };
  document.addEventListener('fullscreenchange', handleBrowserFs);
  return () => {
    unsubElectron?.();
    document.removeEventListener('fullscreenchange', handleBrowserFs);
  };
}

const DESKTOP_WELCOME_SEEN_KEY = 'skilliq_desktop_first_install_welcome_seen';

export async function getDesktopWelcomeStatus(): Promise<{ seen: boolean; seenAt?: string }> {
  if (!isElectronEnvironment()) {
    return { seen: true };
  }
  try {
    if (window.skilliqDesktop?.getWelcomeStatus) {
      const state = await window.skilliqDesktop.getWelcomeStatus();
      if (state.seen) {
        try {
          window.localStorage.setItem(DESKTOP_WELCOME_SEEN_KEY, 'true');
        } catch {
          // ignore storage errors
        }
        return state;
      }
      return state;
    }
  } catch {
    // fallback to localStorage below
  }
  try {
    return { seen: window.localStorage.getItem(DESKTOP_WELCOME_SEEN_KEY) === 'true' };
  } catch {
    return { seen: false };
  }
}

export async function markDesktopWelcomeSeen(): Promise<void> {
  try {
    window.localStorage.setItem(DESKTOP_WELCOME_SEEN_KEY, 'true');
  } catch {
    // ignore storage errors
  }
  if (isElectronEnvironment() && window.skilliqDesktop?.markWelcomeSeen) {
    try {
      await window.skilliqDesktop.markWelcomeSeen();
    } catch {
      // ignore IPC errors
    }
  }
}

