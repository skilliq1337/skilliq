import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  screen,
  session,
  shell,
  Tray,
  type IpcMainInvokeEvent,
} from 'electron';
import type { CancellationToken as CancellationTokenType } from 'electron-updater';

const require = createRequire(import.meta.url);
const { autoUpdater, CancellationToken } = require('electron-updater') as typeof import('electron-updater');
import {
  classifyUpdaterError,
  compareUpdaterSemver,
  extractReleaseNotesText,
  inspectDesktopUpdaterRuntime,
  normalizeUpdateChannel,
  resolveChannelFromVersion,
  validateUpdateMetadata,
  type UpdateCandidateMetadata,
  type UpdateChannel,
} from './updater.js';
import {
  buildDesktopApplicationMenuTemplate,
  resolveDesktopWindowCloseAction,
} from './desktopLifecycle.js';
import {
  buildDesktopCsp,
  clampWindowBounds,
  isAllowedExternalUrl,
  isAllowedNavigationOrigin,
  resolveScopedSecurityHeaders,
  resolveTrustedConnectOrigin,
  validateIpcSender,
  type WindowBounds,
} from './security.js';
import {
  buildGoogleAuthorizeUrl,
  buildLoopbackRedirectUri,
  generateOAuthRandomToken,
  generatePkcePair,
  isValidGoogleClientId,
  OAUTH_STATE_TTL_MS,
  validateGoogleIdTokenClaims,
  validateOAuthCallbackRequest,
  verifyPkceChallenge,
} from './oauth.js';
import {
  PACKAGED_LOOPBACK_PORT,
  startLoopbackAssetServer,
  type LoopbackAssetServerInstance,
} from './loopbackServer.js';
import {
  ElectronOfflineQueueStore,
  OFFLINE_QUEUE_FILENAME,
  writeAtomicFileWithRetrySync,
} from './offlineQueueStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEV_SERVER_URL = process.env.SKILLIQ_DEV_URL || 'http://localhost:3000';
const ALLOWED_DEV_ORIGINS = [new URL(DEV_SERVER_URL).origin];
const WINDOW_STATE_FILE = 'window-state.json';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let loopbackServer: LoopbackAssetServerInstance | null = null;
let activeAllowedOrigins: string[] = [...ALLOWED_DEV_ORIGINS];
let isCleaningUpLoopback = false;
let offlineQueueStore: ElectronOfflineQueueStore | null = null;

function getWindowStatePath(): string {
  return path.join(app.getPath('userData'), WINDOW_STATE_FILE);
}

function getOfflineQueueStore(): ElectronOfflineQueueStore {
  if (!offlineQueueStore) {
    offlineQueueStore = new ElectronOfflineQueueStore(
      path.join(app.getPath('userData'), OFFLINE_QUEUE_FILENAME)
    );
  }
  return offlineQueueStore;
}

function loadSavedBounds(): WindowBounds {
  const workArea = screen.getPrimaryDisplay().workArea;
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<WindowBounds>;
    return clampWindowBounds(parsed, workArea);
  } catch {
    return clampWindowBounds(null, workArea);
  }
}

let saveBoundsTimer: ReturnType<typeof setTimeout> | null = null;

function flushWindowBounds(win: BrowserWindow): void {
  if (saveBoundsTimer) {
    clearTimeout(saveBoundsTimer);
    saveBoundsTimer = null;
  }
  if (win.isDestroyed()) return;
  try {
    const bounds =
      typeof win.getNormalBounds === 'function' ? win.getNormalBounds() : win.getBounds();
    const state: WindowBounds = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      isMaximized: win.isMaximized(),
    };
    writeAtomicFileWithRetrySync(getWindowStatePath(), JSON.stringify(state, null, 2));
  } catch {
    // Non-fatal persistence error
  }
}

function scheduleSaveWindowBounds(win: BrowserWindow): void {
  if (saveBoundsTimer) {
    clearTimeout(saveBoundsTimer);
  }
  saveBoundsTimer = setTimeout(() => {
    saveBoundsTimer = null;
    flushWindowBounds(win);
  }, 250);
}

function focusMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function assertValidSender(event: IpcMainInvokeEvent): void {
  if (
    event.senderFrame &&
    event.sender.mainFrame &&
    event.senderFrame !== event.sender.mainFrame
  ) {
    throw new Error('Unauthorized IPC subframe blocked');
  }
  const senderUrl = event.senderFrame?.url || event.sender.getURL();
  if (!validateIpcSender(senderUrl, activeAllowedOrigins, app.isPackaged)) {
    throw new Error('Unauthorized IPC sender blocked');
  }
}

function sendToRenderer(channel: string, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

interface DesktopRuntimeConfig {
  apiBaseUrl: string;
  googleOAuthClientId: string;
}

function readDesktopRuntimeConfig(): DesktopRuntimeConfig {
  let fileConfig: Partial<DesktopRuntimeConfig> = {};
  try {
    const configPath = path.join(__dirname, '../dist/desktop-runtime.json');
    if (fs.existsSync(configPath)) {
      fileConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Partial<DesktopRuntimeConfig>;
    }
  } catch {
    fileConfig = {};
  }

  const rawApiBase =
    process.env.SKILLIQ_API_BASE_URL ||
    process.env.VITE_API_BASE_URL ||
    (typeof fileConfig.apiBaseUrl === 'string' ? fileConfig.apiBaseUrl : '');

  const rawClientId =
    process.env.DESKTOP_GOOGLE_OAUTH_CLIENT_ID ||
    process.env.VITE_GOOGLE_OAUTH_CLIENT_ID ||
    (typeof fileConfig.googleOAuthClientId === 'string' ? fileConfig.googleOAuthClientId : '');

  return {
    apiBaseUrl: rawApiBase.trim(),
    googleOAuthClientId: rawClientId.trim(),
  };
}

function resolvePackagedApiBaseUrl(): string {
  return readDesktopRuntimeConfig().apiBaseUrl;
}

let activeOAuthCancel: ((reason?: string) => void) | null = null;

function renderOAuthCallbackHtml(success: boolean, detail: string): string {
  const safeTitle = success ? 'Sign-in Complete' : 'Sign-in Not Completed';
  const safeDetail = detail
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>SKILLIQ Desktop — ${safeTitle}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; background: #0b1120; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
  .card { max-width: 420px; padding: 28px; border-radius: 16px; background: #111827; border: 1px solid #1f2937; text-align: center; }
  h1 { font-size: 18px; margin: 0 0 8px; }
  p { font-size: 14px; color: #94a3b8; margin: 0; line-height: 1.5; }
</style>
</head>
<body>
  <div class="card">
    <h1>${safeTitle}</h1>
    <p>${safeDetail}</p>
  </div>
</body>
</html>`;
}

async function performDesktopGoogleOAuth(): Promise<{ idToken: string; accessToken?: string }> {
  if (activeOAuthCancel) {
    activeOAuthCancel('Replaced by a newer Google sign-in attempt.');
    activeOAuthCancel = null;
  }

  const runtimeConfig = readDesktopRuntimeConfig();
  if (!isValidGoogleClientId(runtimeConfig.googleOAuthClientId)) {
    throw new Error(
      'GOOGLE_OAUTH_NOT_CONFIGURED: Configure VITE_GOOGLE_OAUTH_CLIENT_ID (or DESKTOP_GOOGLE_OAUTH_CLIENT_ID) and register the Desktop OAuth Client ID in Firebase Console.'
    );
  }

  const rawApiBase = app.isPackaged
    ? runtimeConfig.apiBaseUrl
    : runtimeConfig.apiBaseUrl || DEV_SERVER_URL;
  const trustedApiOrigin = resolveTrustedConnectOrigin(rawApiBase, !app.isPackaged);
  if (!trustedApiOrigin) {
    throw new Error(
      'API_BASE_URL_MISSING: Configure a valid HTTPS VITE_API_BASE_URL before using Desktop Google Sign-In.'
    );
  }

  const { codeVerifier, codeChallenge } = generatePkcePair();
  const state = generateOAuthRandomToken(32);
  const nonce = generateOAuthRandomToken(32);

  return new Promise<{ idToken: string; accessToken?: string }>((resolve, reject) => {
    let settled = false;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    let redirectUri = '';

    const server = http.createServer();

    const cleanup = () => {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      if (activeOAuthCancel === cancelFlow) {
        activeOAuthCancel = null;
      }
      try {
        server.close();
      } catch {
        // ignore close errors
      }
    };

    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };

    const cancelFlow = (reason?: string) => {
      fail(reason || 'Google sign-in was cancelled.');
    };

    activeOAuthCancel = cancelFlow;

    server.on('error', (err) => {
      fail(`Unable to start local OAuth callback listener: ${err.message}`);
    });

    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        fail('Failed to bind local OAuth callback port.');
        return;
      }

      const port = address.port;
      const stateExpiresAtMs = Date.now() + OAUTH_STATE_TTL_MS;
      try {
        redirectUri = buildLoopbackRedirectUri(port);
      } catch (err) {
        fail(err instanceof Error ? err.message : 'Invalid loopback OAuth port.');
        return;
      }

      server.on('request', async (req, res) => {
        const validation = validateOAuthCallbackRequest({
          method: req.method,
          requestUrl: req.url,
          hostHeader: typeof req.headers.host === 'string' ? req.headers.host : undefined,
          expectedPort: port,
          expectedState: state,
          expiresAtMs: stateExpiresAtMs,
        });

        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'none'; style-src 'unsafe-inline'"
        );

        if (!validation.ok) {
          res.statusCode = validation.cancelled ? 200 : 400;
          res.end(renderOAuthCallbackHtml(false, validation.message));
          if (validation.errorCode !== 'INVALID_CALLBACK_PATH') {
            fail(validation.message);
          }
          return;
        }

        res.statusCode = 200;
        res.end(
          renderOAuthCallbackHtml(
            true,
            'You are signed in to SKILLIQ Desktop. You may close this browser tab and return to the app.'
          )
        );

        try {
          if (!verifyPkceChallenge(codeVerifier, codeChallenge)) {
            throw new Error('PKCE verification invariant failed.');
          }
          const exchangeUrl = `${trustedApiOrigin}/api/auth/google/desktop-exchange`;
          const exchangeRes = await fetch(exchangeUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'X-SKILLIQ-Client': 'skilliq-desktop',
            },
            body: JSON.stringify({
              code: validation.code,
              codeVerifier,
              redirectUri,
            }),
          });

          const payload = (await exchangeRes.json().catch(() => ({}))) as {
            idToken?: string;
            accessToken?: string;
            error?: string;
          };

          if (!exchangeRes.ok || !payload.idToken) {
            throw new Error(payload.error || 'Failed to exchange Google OAuth code.');
          }

          validateGoogleIdTokenClaims(
            payload.idToken,
            nonce,
            runtimeConfig.googleOAuthClientId
          );

          if (!settled) {
            settled = true;
            cleanup();
            focusMainWindow();
            resolve({
              idToken: payload.idToken,
              accessToken: payload.accessToken,
            });
          }
        } catch (err) {
          fail(err instanceof Error ? err.message : 'Google OAuth exchange failed.');
        }
      });

      timeoutHandle = setTimeout(() => {
        fail('Google sign-in timed out. Please try again.');
      }, 180_000);

      try {
        const authorizeUrl = buildGoogleAuthorizeUrl({
          clientId: runtimeConfig.googleOAuthClientId,
          redirectUri,
          state,
          nonce,
          codeChallenge,
        });
        if (!isAllowedExternalUrl(authorizeUrl)) {
          throw new Error('Blocked invalid OAuth authorization URL.');
        }
        void shell.openExternal(authorizeUrl).catch((err: unknown) => {
          fail(
            err instanceof Error
              ? `Unable to open system browser: ${err.message}`
              : 'Unable to open system browser.'
          );
        });
      } catch (err) {
        fail(err instanceof Error ? err.message : 'Unable to construct Google OAuth URL.');
      }
    });
  });
}

function setupSecurityHeaders(csp: string, allowedAppOrigins: string[]): void {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const scopedHeaders = resolveScopedSecurityHeaders(
      details,
      csp,
      allowedAppOrigins,
      app.isPackaged
    );
    if (!scopedHeaders) {
      callback({ cancel: false });
      return;
    }
    callback({ responseHeaders: scopedHeaders });
  });
}

function createApplicationMenu(): void {
  const template = buildDesktopApplicationMenuTemplate(process.platform, {
    onNavigateDashboard: () => sendToRenderer('desktop:navigate', 'dashboard'),
    onNavigateExplore: () => sendToRenderer('desktop:navigate', 'explore'),
    onOpenSearch: () => sendToRenderer('desktop:command', 'open-search'),
    onNavigateSettings: () => sendToRenderer('desktop:navigate', 'settings'),
    onCheckForUpdates: () => {
      void checkForDesktopUpdates();
    },
    onQuit: () => {
      isQuitting = true;
      app.quit();
    },
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(template as Electron.MenuItemConstructorOptions[])
  );
}

function loadAppIcon(): Electron.NativeImage {
  const candidates = [
    path.join(__dirname, '../build-resources/icon.png'),
    path.join(__dirname, '../dist/img/favicon.png'),
    path.join(__dirname, '../public/img/favicon.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const image = nativeImage.createFromPath(candidate);
      if (!image.isEmpty()) {
        return image;
      }
    }
  }
  return nativeImage.createEmpty();
}

function createSystemTray(): void {
  try {
    const baseIcon = loadAppIcon();
    if (baseIcon.isEmpty()) {
      return;
    }
    const traySize = process.platform === 'linux' ? 22 : 16;
    const trayIcon = baseIcon.resize({ width: traySize, height: traySize });
    tray = new Tray(trayIcon);
    tray.setToolTip('SKILLIQ Desktop');
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Open SKILLIQ',
        click: () => {
          focusMainWindow();
        },
      },
      {
        label: 'Resume Learning',
        click: () => {
          focusMainWindow();
          sendToRenderer('desktop:navigate', 'my-learning');
        },
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => {
      focusMainWindow();
    });
  } catch {
    // Tray optional on headless Linux environments
  }
}

const UPDATER_PREFS_FILE = 'updater-preferences.json';

interface DesktopUpdaterState {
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
  channel: UpdateChannel;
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

let subscribedUpdateChannel: UpdateChannel = 'latest';
let validatedAvailableVersion: string | null = null;
let downloadedUpdateVersion: string | null = null;
let activeDownloadCancellation: CancellationTokenType | null = null;
let updaterState: DesktopUpdaterState = {
  status: 'idle',
  channel: 'latest',
  currentVersion: '1.0.1',
};

function getUpdaterPrefsPath(): string {
  return path.join(app.getPath('userData'), UPDATER_PREFS_FILE);
}

function loadSavedUpdateChannel(): UpdateChannel {
  const defaultChannel = resolveChannelFromVersion(app.getVersion());
  try {
    const raw = fs.readFileSync(getUpdaterPrefsPath(), 'utf8');
    const parsed = JSON.parse(raw) as { channel?: unknown };
    return normalizeUpdateChannel(parsed.channel) ?? defaultChannel;
  } catch {
    return defaultChannel;
  }
}

function saveUpdateChannelPreference(channel: UpdateChannel): void {
  try {
    writeAtomicFileWithRetrySync(
      getUpdaterPrefsPath(),
      JSON.stringify({ channel, updatedAt: new Date().toISOString() }, null, 2)
    );
  } catch {
    // Non-fatal persistence error; user learning data untouched
  }
}

function applyAutoUpdaterChannelConfig(channel: UpdateChannel): void {
  subscribedUpdateChannel = channel;
  autoUpdater.channel = channel;
  autoUpdater.allowPrerelease = channel !== 'latest';
  // CRITICAL: electron-updater's channel setter implicitly flips allowDowngrade = true.
  // Explicitly enforce false so silent or accidental downgrades are blocked.
  autoUpdater.allowDowngrade = false;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.fullChangelog = false;
}

function publishUpdaterState(next: Partial<DesktopUpdaterState>): DesktopUpdaterState {
  updaterState = {
    ...updaterState,
    ...next,
    channel: subscribedUpdateChannel,
    currentVersion: app.getVersion(),
  };
  sendToRenderer('desktop:update-status', updaterState);
  return updaterState;
}

function setDesktopUpdateChannel(rawChannel: unknown): {
  channel: UpdateChannel;
  state: DesktopUpdaterState;
} {
  const nextChannel = normalizeUpdateChannel(rawChannel);
  if (!nextChannel) {
    throw new Error('Unsupported update channel. Allowed values: latest, beta, alpha.');
  }
  saveUpdateChannelPreference(nextChannel);
  applyAutoUpdaterChannelConfig(nextChannel);
  validatedAvailableVersion = null;
  downloadedUpdateVersion = null;
  const state = publishUpdaterState({
    status: 'idle',
    version: undefined,
    notes: undefined,
    percent: undefined,
    message: undefined,
    category: undefined,
  });
  return { channel: nextChannel, state };
}

function verifyDesktopUpdaterRuntimeConfig():
  | { ok: true }
  | { ok: false; message: string; category: string } {
  if (!app.isPackaged) {
    return { ok: true };
  }
  try {
    const appUpdatePath = path.join(process.resourcesPath, 'app-update.yml');
    const rawYaml = fs.existsSync(appUpdatePath) ? fs.readFileSync(appUpdatePath, 'utf8') : '';
    const pkgTypePath = path.join(process.resourcesPath, 'package-type');
    const linuxPackageType = fs.existsSync(pkgTypePath)
      ? fs.readFileSync(pkgTypePath, 'utf8').trim()
      : '';
    const isInApplicationsFolder =
      process.platform === 'darwin' && typeof app.isInApplicationsFolder === 'function'
        ? app.isInApplicationsFolder()
        : true;

    const inspection = inspectDesktopUpdaterRuntime({
      platform: process.platform,
      isPackaged: app.isPackaged,
      rawAppUpdateYml: rawYaml,
      linuxPackageType,
      appImagePath: process.env.APPIMAGE ?? null,
      snapEnv: process.env.SNAP ?? null,
      isInApplicationsFolder,
    });
    if (!inspection.supported) {
      return {
        ok: false,
        category: inspection.category || 'restart-failed',
        message:
          inspection.reason ||
          'Automatic updates are unavailable for this installation package.',
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      category: process.platform === 'win32' ? 'signature' : 'invalid-metadata',
      message: 'Unable to read desktop updater configuration (app-update.yml).',
    };
  }
}

async function checkForDesktopUpdates(): Promise<{
  status: string;
  version?: string;
  notes?: string;
  channel: UpdateChannel;
  message?: string;
}> {
  if (!app.isPackaged) {
    const state = publishUpdaterState({
      status: 'up-to-date',
      version: app.getVersion(),
      notes: undefined,
      message: 'Running development build',
    });
    return {
      status: 'dev-build',
      version: state.currentVersion,
      channel: state.channel,
      message: state.message,
    };
  }

  const runtimeTrust = verifyDesktopUpdaterRuntimeConfig();
  if (!runtimeTrust.ok) {
    const classified = classifyUpdaterError(
      new Error(
        runtimeTrust.category === 'signature'
          ? `Invalid publisher signature trust: ${runtimeTrust.message}`
          : runtimeTrust.message
      )
    );
    publishUpdaterState({
      status: 'error',
      version: undefined,
      message: runtimeTrust.message,
      category: runtimeTrust.category,
      recoverable: false,
      requiresManualReinstall: true,
    });
    return {
      status: 'error',
      version: app.getVersion(),
      channel: subscribedUpdateChannel,
      message: classified.userMessage,
    };
  }

  publishUpdaterState({
    status: 'checking',
    message: undefined,
    category: undefined,
  });

  try {
    applyAutoUpdaterChannelConfig(subscribedUpdateChannel);
    const result = await autoUpdater.checkForUpdates();
    if (!result) {
      const msg =
        'Automatic updates are not active for this installation package. Download releases directly from GitHub Releases.';
      publishUpdaterState({
        status: 'error',
        version: undefined,
        message: msg,
        category: 'restart-failed',
        recoverable: false,
        requiresManualReinstall: true,
      });
      return {
        status: 'error',
        version: app.getVersion(),
        channel: subscribedUpdateChannel,
        message: msg,
      };
    }
    const info = result.updateInfo as UpdateCandidateMetadata | undefined;

    if (!info || !info.version || info.version === app.getVersion()) {
      validatedAvailableVersion = null;
      const state = publishUpdaterState({
        status: 'up-to-date',
        version: app.getVersion(),
        notes: undefined,
      });
      return {
        status: 'up-to-date',
        version: state.currentVersion,
        channel: state.channel,
      };
    }

    const validation = validateUpdateMetadata(
      app.getVersion(),
      info,
      subscribedUpdateChannel,
      process.arch
    );

    if (!validation.ok) {
      validatedAvailableVersion = null;
      downloadedUpdateVersion = null;
      const classified = classifyUpdaterError(new Error(validation.reason));
      publishUpdaterState({
        status: 'error',
        version: undefined,
        message: classified.userMessage,
        category: validation.category,
        recoverable: classified.recoverable,
        requiresManualReinstall: classified.requiresManualReinstall,
      });
      return {
        status: 'error',
        version: app.getVersion(),
        channel: subscribedUpdateChannel,
        message: classified.userMessage,
      };
    }

    validatedAvailableVersion = validation.version;
    const notes = extractReleaseNotesText(info.releaseNotes);
    publishUpdaterState({
      status: 'available',
      version: validation.version,
      notes,
      percent: 0,
      message: undefined,
      category: undefined,
    });
    return {
      status: 'available',
      version: validation.version,
      notes,
      channel: subscribedUpdateChannel,
    };
  } catch (err) {
    validatedAvailableVersion = null;
    const classified = classifyUpdaterError(err);
    publishUpdaterState({
      status: 'error',
      message: classified.userMessage,
      category: classified.category,
      recoverable: classified.recoverable,
      requiresManualReinstall: classified.requiresManualReinstall,
    });
    return {
      status: 'error',
      version: app.getVersion(),
      channel: subscribedUpdateChannel,
      message: classified.userMessage,
    };
  }
}

async function downloadDesktopUpdate(): Promise<{ ok: boolean; message?: string }> {
  if (!app.isPackaged) {
    return { ok: false, message: 'Updates are only downloaded in packaged desktop builds.' };
  }
  const runtimeTrust = verifyDesktopUpdaterRuntimeConfig();
  if (!runtimeTrust.ok) {
    publishUpdaterState({
      status: 'error',
      message: runtimeTrust.message,
      category: runtimeTrust.category,
      recoverable: false,
      requiresManualReinstall: true,
    });
    return { ok: false, message: runtimeTrust.message };
  }
  if (!validatedAvailableVersion) {
    return { ok: false, message: 'No verified update is currently ready to download.' };
  }
  if (activeDownloadCancellation) {
    return { ok: false, message: 'An update download is already in progress.' };
  }

  const cancellationToken = new CancellationToken();
  activeDownloadCancellation = cancellationToken;
  downloadedUpdateVersion = null;

  publishUpdaterState({
    status: 'downloading',
    version: validatedAvailableVersion,
    percent: 0,
    message: undefined,
    category: undefined,
  });

  try {
    await autoUpdater.downloadUpdate(cancellationToken);
    activeDownloadCancellation = null;
    return { ok: true };
  } catch (err) {
    activeDownloadCancellation = null;
    downloadedUpdateVersion = null;
    const classified = classifyUpdaterError(err);
    if (classified.category === 'cancelled' || cancellationToken.cancelled) {
      publishUpdaterState({
        status: 'cancelled',
        percent: undefined,
        message: classified.userMessage,
        category: 'cancelled',
        recoverable: true,
      });
      return { ok: false, message: classified.userMessage };
    }
    publishUpdaterState({
      status: 'error',
      message: classified.userMessage,
      category: classified.category,
      recoverable: classified.recoverable,
      requiresManualReinstall: classified.requiresManualReinstall,
    });
    return { ok: false, message: classified.userMessage };
  }
}

function cancelDesktopUpdateDownload(): boolean {
  if (!activeDownloadCancellation) {
    return false;
  }
  activeDownloadCancellation.cancel();
  activeDownloadCancellation = null;
  downloadedUpdateVersion = null;
  publishUpdaterState({
    status: 'cancelled',
    percent: undefined,
    message: 'Update download was cancelled. Your current version and learning data remain unchanged.',
    category: 'cancelled',
    recoverable: true,
  });
  return true;
}

function installConfirmedDesktopUpdate(): { ok: boolean; message?: string } {
  if (!app.isPackaged) {
    return { ok: false, message: 'Updates cannot be installed in development mode.' };
  }
  const runtimeTrust = verifyDesktopUpdaterRuntimeConfig();
  if (!runtimeTrust.ok) {
    return { ok: false, message: runtimeTrust.message };
  }
  if (!downloadedUpdateVersion) {
    return { ok: false, message: 'Download and verify the update before installing.' };
  }
  try {
    if (compareUpdaterSemver(downloadedUpdateVersion, app.getVersion()) <= 0) {
      return { ok: false, message: 'Refusing to install an older or equal version.' };
    }
  } catch {
    return { ok: false, message: 'Downloaded update version metadata is invalid.' };
  }

  try {
    isQuitting = true;
    autoUpdater.quitAndInstall(false, true);
    return { ok: true };
  } catch (err) {
    isQuitting = false;
    const classified = classifyUpdaterError(err);
    publishUpdaterState({
      status: 'error',
      message: classified.userMessage,
      category: 'restart-failed',
      recoverable: false,
      requiresManualReinstall: true,
    });
    return { ok: false, message: classified.userMessage };
  }
}

function setupAutoUpdater(): void {
  const initialChannel = loadSavedUpdateChannel();
  applyAutoUpdaterChannelConfig(initialChannel);
  updaterState = {
    status: 'idle',
    channel: initialChannel,
    currentVersion: app.getVersion(),
  };

  autoUpdater.on('checking-for-update', () => {
    publishUpdaterState({ status: 'checking', message: undefined, category: undefined });
  });

  autoUpdater.on('update-available', (rawInfo: unknown) => {
    const info = rawInfo as UpdateCandidateMetadata | undefined;
    const validation = validateUpdateMetadata(
      app.getVersion(),
      info,
      subscribedUpdateChannel,
      process.arch
    );
    if (!validation.ok) {
      validatedAvailableVersion = null;
      downloadedUpdateVersion = null;
      const classified = classifyUpdaterError(new Error(validation.reason));
      publishUpdaterState({
        status: 'error',
        version: undefined,
        message: classified.userMessage,
        category: validation.category,
        recoverable: classified.recoverable,
        requiresManualReinstall: classified.requiresManualReinstall,
      });
      return;
    }
    validatedAvailableVersion = validation.version;
    publishUpdaterState({
      status: 'available',
      version: validation.version,
      notes: extractReleaseNotesText(info?.releaseNotes),
      percent: 0,
      message: undefined,
      category: undefined,
    });
  });

  autoUpdater.on('update-not-available', () => {
    validatedAvailableVersion = null;
    publishUpdaterState({
      status: 'up-to-date',
      version: app.getVersion(),
      notes: undefined,
    });
  });

  autoUpdater.on('download-progress', (rawProgress: unknown) => {
    const progress = (rawProgress || {}) as {
      percent?: number;
      bytesPerSecond?: number;
      transferred?: number;
      total?: number;
    };
    publishUpdaterState({
      status: 'downloading',
      version: validatedAvailableVersion ?? updaterState.version,
      percent:
        typeof progress.percent === 'number'
          ? Math.max(0, Math.min(100, Math.round(progress.percent * 10) / 10))
          : 0,
      bytesPerSecond: typeof progress.bytesPerSecond === 'number' ? progress.bytesPerSecond : undefined,
      transferred: typeof progress.transferred === 'number' ? progress.transferred : undefined,
      total: typeof progress.total === 'number' ? progress.total : undefined,
    });
  });

  autoUpdater.on('update-downloaded', (rawInfo: unknown) => {
    activeDownloadCancellation = null;
    const info = rawInfo as UpdateCandidateMetadata | undefined;
    const validation = validateUpdateMetadata(
      app.getVersion(),
      info,
      subscribedUpdateChannel,
      process.arch
    );
    if (!validation.ok) {
      downloadedUpdateVersion = null;
      const classified = classifyUpdaterError(new Error(validation.reason));
      publishUpdaterState({
        status: 'error',
        version: undefined,
        message: classified.userMessage,
        category: validation.category,
        recoverable: classified.recoverable,
        requiresManualReinstall: classified.requiresManualReinstall,
      });
      return;
    }
    downloadedUpdateVersion = validation.version;
    publishUpdaterState({
      status: 'downloaded',
      version: validation.version,
      notes: extractReleaseNotesText(info?.releaseNotes),
      percent: 100,
      message: 'Update verified and ready to install.',
      category: undefined,
    });
    if (Notification.isSupported()) {
      new Notification({
        title: `SKILLIQ Desktop v${validation.version} Ready`,
        body: 'The update has been verified. Confirm installation inside Settings whenever you are ready.',
      }).show();
    }
  });

  autoUpdater.on('update-cancelled', () => {
    activeDownloadCancellation = null;
    downloadedUpdateVersion = null;
    publishUpdaterState({
      status: 'cancelled',
      percent: undefined,
      message: 'Update download was cancelled.',
      category: 'cancelled',
      recoverable: true,
    });
  });

  autoUpdater.on('error', (err: unknown) => {
    activeDownloadCancellation = null;
    downloadedUpdateVersion = null;
    const classified = classifyUpdaterError(err);
    publishUpdaterState({
      status: 'error',
      message: classified.userMessage,
      category: classified.category,
      recoverable: classified.recoverable,
      requiresManualReinstall: classified.requiresManualReinstall,
    });
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('window:minimize', (event) => {
    assertValidSender(event);
    mainWindow?.minimize();
  });

  ipcMain.handle('window:toggle-maximize', (event) => {
    assertValidSender(event);
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });

  ipcMain.handle('window:toggle-fullscreen', (event) => {
    assertValidSender(event);
    if (!mainWindow) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });

  ipcMain.handle('window:close', (event) => {
    assertValidSender(event);
    mainWindow?.close();
  });

  ipcMain.handle('app:get-info', (event) => {
    assertValidSender(event);
    return {
      isElectron: true,
      version: app.getVersion(),
      platform: process.platform,
      isMaximized: mainWindow?.isMaximized() ?? false,
      isFullScreen: mainWindow?.isFullScreen() ?? false,
    };
  });

  ipcMain.handle('app:open-external', async (event, rawUrl) => {
    assertValidSender(event);
    if (typeof rawUrl !== 'string' || !isAllowedExternalUrl(rawUrl)) {
      throw new Error('Blocked unsafe external URL');
    }
    await shell.openExternal(rawUrl);
    return true;
  });

  ipcMain.handle('app:notify', (event, payload) => {
    assertValidSender(event);
    if (!payload || typeof payload !== 'object') return false;
    const { title, body } = payload as { title?: unknown; body?: unknown };
    if (typeof title !== 'string' || typeof body !== 'string') return false;
    if (Notification.isSupported()) {
      new Notification({
        title: title.slice(0, 100),
        body: body.slice(0, 240),
      }).show();
      return true;
    }
    return false;
  });

  ipcMain.handle('updates:check', async (event) => {
    assertValidSender(event);
    return checkForDesktopUpdates();
  });

  ipcMain.handle('updates:get-status', (event) => {
    assertValidSender(event);
    return { ...updaterState, channel: subscribedUpdateChannel, currentVersion: app.getVersion() };
  });

  ipcMain.handle('updates:set-channel', (event, channel) => {
    assertValidSender(event);
    return setDesktopUpdateChannel(channel);
  });

  ipcMain.handle('updates:download', async (event) => {
    assertValidSender(event);
    return downloadDesktopUpdate();
  });

  ipcMain.handle('updates:cancel-download', (event) => {
    assertValidSender(event);
    return cancelDesktopUpdateDownload();
  });

  ipcMain.handle('auth:google-sign-in', async (event) => {
    assertValidSender(event);
    return performDesktopGoogleOAuth();
  });

  ipcMain.handle('auth:google-cancel', (event) => {
    assertValidSender(event);
    if (activeOAuthCancel) {
      activeOAuthCancel('Google sign-in was cancelled.');
      activeOAuthCancel = null;
      return true;
    }
    return false;
  });

  ipcMain.handle('updates:install', (event) => {
    assertValidSender(event);
    return installConfirmedDesktopUpdate();
  });

  ipcMain.handle('progress-queue:read', async (event, uid) => {
    assertValidSender(event);
    return getOfflineQueueStore().readForUid(uid);
  });

  ipcMain.handle('progress-queue:enqueue', async (event, payload) => {
    assertValidSender(event);
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid offline progress queue payload');
    }
    const { uid, item } = payload as { uid?: unknown; item?: unknown };
    return getOfflineQueueStore().enqueueForUid(uid, item);
  });

  ipcMain.handle('progress-queue:migrate', async (event, payload) => {
    assertValidSender(event);
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid offline progress migration payload');
    }
    const { uid, items } = payload as { uid?: unknown; items?: unknown };
    return getOfflineQueueStore().migrateLegacyForUid(uid, items);
  });

  ipcMain.handle('progress-queue:ack-synced', async (event, payload) => {
    assertValidSender(event);
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid offline progress acknowledgment payload');
    }
    const { uid, snapshots } = payload as { uid?: unknown; snapshots?: unknown };
    return getOfflineQueueStore().acknowledgeSyncedForUid(uid, snapshots);
  });
}

function createMainWindow(): void {
  const workArea = screen.getPrimaryDisplay().workArea;
  const bounds = loadSavedBounds();
  const appIcon = loadAppIcon();
  mainWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: Math.min(360, workArea.width),
    minHeight: Math.min(540, workArea.height),
    title: 'SKILLIQ Desktop',
    icon: process.platform === 'darwin' ? undefined : !appIcon.isEmpty() ? appIcon : undefined,
    titleBarStyle: 'default',
    backgroundColor: '#0B1120',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: true,
    },
  });

  if (bounds.isMaximized) {
    mainWindow.maximize();
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('resize', () => {
    if (mainWindow) scheduleSaveWindowBounds(mainWindow);
  });
  mainWindow.on('move', () => {
    if (mainWindow) scheduleSaveWindowBounds(mainWindow);
  });
  mainWindow.on('enter-full-screen', () => {
    sendToRenderer('desktop:fullscreen-changed', true);
  });
  mainWindow.on('leave-full-screen', () => {
    sendToRenderer('desktop:fullscreen-changed', false);
  });
  mainWindow.on('close', (event: unknown) => {
    if (mainWindow) flushWindowBounds(mainWindow);
    const action = resolveDesktopWindowCloseAction({
      platform: process.platform,
      isQuitting,
      isFullScreen: mainWindow?.isFullScreen() ?? false,
    });
    if (action === 'leave-fullscreen-then-hide') {
      (event as { preventDefault(): void }).preventDefault();
      const win = mainWindow;
      if (win && !win.isDestroyed()) {
        win.once('leave-full-screen', () => {
          if (!win.isDestroyed()) win.hide();
        });
        win.setFullScreen(false);
      }
    } else if (action === 'hide') {
      (event as { preventDefault(): void }).preventDefault();
      mainWindow?.hide();
    }
  });

  // Block untrusted popups and route validated HTTPS URLs to OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Prevent navigation away from the desktop application
  mainWindow.webContents.on('will-navigate', (event: unknown, targetUrl: unknown) => {
    if (
      typeof targetUrl === 'string' &&
      !isAllowedNavigationOrigin(targetUrl, activeAllowedOrigins, app.isPackaged)
    ) {
      (event as { preventDefault(): void }).preventDefault();
      if (isAllowedExternalUrl(targetUrl)) {
        void shell.openExternal(targetUrl);
      }
    }
  });

  if (app.isPackaged) {
    if (!loopbackServer) {
      throw new Error('Packaged loopback asset server is not running.');
    }
    void mainWindow.loadURL(`${loopbackServer.origin}/`);
  } else {
    void mainWindow.loadURL(DEV_SERVER_URL);
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.setAppUserModelId('edu.skilliq.desktop');

  app.on('second-instance', () => {
    focusMainWindow();
  });

  void app.whenReady().then(async () => {
    app.setAppUserModelId('edu.skilliq.desktop');

    const csp = buildDesktopCsp(!app.isPackaged, {
      configuredApiBaseUrl: resolvePackagedApiBaseUrl(),
      configuredEmbedOrigin: process.env.VITE_YOUTUBE_EMBED_ORIGIN,
    });

    if (app.isPackaged) {
      try {
        loopbackServer = await startLoopbackAssetServer({
          distDir: path.join(__dirname, '../dist'),
          csp,
          port: PACKAGED_LOOPBACK_PORT,
        });
        if (loopbackServer.port !== PACKAGED_LOOPBACK_PORT) {
          throw new Error(
            `Packaged loopback origin mismatch: expected 127.0.0.1:${PACKAGED_LOOPBACK_PORT}, received ${loopbackServer.origin}`
          );
        }
        activeAllowedOrigins = [loopbackServer.origin];
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to initialize local application server.';
        dialog.showErrorBox(
          'SKILLIQ Desktop Startup Error',
          `SKILLIQ Desktop could not start its local loopback asset server.\n\n${message}`
        );
        isQuitting = true;
        app.quit();
        return;
      }
    } else {
      activeAllowedOrigins = [...ALLOWED_DEV_ORIGINS];
    }

    setupSecurityHeaders(csp, activeAllowedOrigins);
    registerIpcHandlers();
    createApplicationMenu();
    createSystemTray();
    setupAutoUpdater();
    createMainWindow();

    screen.on('display-metrics-changed', () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      const nextArea = screen.getPrimaryDisplay().workArea;
      const clamped = clampWindowBounds(mainWindow.getBounds(), nextArea);
      mainWindow.setMinimumSize(
        Math.min(360, nextArea.width),
        Math.min(540, nextArea.height)
      );
      if (!mainWindow.isMaximized() && !mainWindow.isFullScreen()) {
        mainWindow.setBounds({
          x: clamped.x ?? nextArea.x,
          y: clamped.y ?? nextArea.y,
          width: clamped.width,
          height: clamped.height,
        });
      }
    });

    if (app.isPackaged) {
      setTimeout(() => {
        void checkForDesktopUpdates();
      }, 6000);
    }
  });

  app.on('activate', () => {
    if (app.isPackaged && !loopbackServer) {
      return;
    }
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else {
      focusMainWindow();
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (mainWindow) {
      flushWindowBounds(mainWindow);
    }
  });

  app.on('will-quit', (event) => {
    if (loopbackServer && !isCleaningUpLoopback) {
      isCleaningUpLoopback = true;
      event.preventDefault();
      void loopbackServer.close().finally(() => {
        loopbackServer = null;
        app.quit();
      });
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
