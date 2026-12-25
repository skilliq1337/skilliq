export interface WindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized?: boolean;
}

export interface DisplayWorkArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

const PRIVATE_IP_PATTERNS = [
  /^localhost$/i,
  /^0\.0\.0\.0$/,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[::1\]$/,
  /^::1$/,
  /\.local$/i,
  /\.internal$/i,
];

/**
 * Validates whether an external URL is safe to open in the user's system browser.
 * Blocks javascript:, data:, file:, vbscript:, embedded credentials, and private/loopback addresses.
 */
export function isAllowedExternalUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname || PRIVATE_IP_PATTERNS.some((pattern) => pattern.test(hostname))) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates whether a top-level navigation target inside the Electron BrowserWindow is allowed.
 */
export function isAllowedNavigationOrigin(
  targetUrl: string,
  allowedOrigins: string[],
  _isPackaged?: boolean
): boolean {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return allowedOrigins.includes(parsed.origin);
  } catch {
    return false;
  }
}

/**
 * Validates IPC sender frame URL to reject calls from untrusted origins or subframes.
 */
export function validateIpcSender(
  senderUrl: string | undefined | null,
  allowedOrigins: string[],
  _isPackaged?: boolean
): boolean {
  if (!senderUrl || typeof senderUrl !== 'string') {
    return false;
  }
  try {
    const parsed = new URL(senderUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return allowedOrigins.includes(parsed.origin);
  } catch {
    return false;
  }
}

/**
 * Clamps persisted window bounds so off-screen monitors never hide the desktop window.
 */
export function clampWindowBounds(
  saved: Partial<WindowBounds> | null | undefined,
  workArea: DisplayWorkArea
): WindowBounds {
  const minWidth = Math.min(360, workArea.width);
  const minHeight = Math.min(540, workArea.height);
  const defaultWidth = Math.min(1360, workArea.width);
  const defaultHeight = Math.min(860, workArea.height);
  const width = Math.min(
    Math.max(typeof saved?.width === 'number' ? saved.width : defaultWidth, minWidth),
    workArea.width
  );
  const height = Math.min(
    Math.max(typeof saved?.height === 'number' ? saved.height : defaultHeight, minHeight),
    workArea.height
  );

  let x = typeof saved?.x === 'number' ? saved.x : workArea.x + Math.round((workArea.width - width) / 2);
  let y = typeof saved?.y === 'number' ? saved.y : workArea.y + Math.round((workArea.height - height) / 2);

  if (x < workArea.x || x + width > workArea.x + workArea.width) {
    x = workArea.x + Math.max(0, Math.round((workArea.width - width) / 2));
  }
  if (y < workArea.y || y + height > workArea.y + workArea.height) {
    y = workArea.y + Math.max(0, Math.round((workArea.height - height) / 2));
  }

  return {
    x,
    y,
    width,
    height,
    isMaximized: Boolean(saved?.isMaximized),
  };
}

/**
 * Validates a configured backend API origin for Electron's CSP `connect-src`.
 * Rejects wildcards, embedded credentials, queries, hashes, and non-HTTPS URLs
 * (except http://localhost or http://127.0.0.1 in development mode).
 */
export function resolveTrustedConnectOrigin(
  rawUrl: string | undefined | null,
  isDev: boolean
): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes('*')) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
    if (parsed.protocol === 'https:') {
      return parsed.origin;
    }
    if (isDev && parsed.protocol === 'http:' && isLocalhost) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

export interface DesktopCspOptions {
  configuredApiBaseUrl?: string;
  configuredEmbedOrigin?: string;
}

export interface HeadersReceivedDetailsLike {
  url: string;
  resourceType?: string;
  responseHeaders?: Record<string, string[]>;
}

/**
 * Determines whether Electron's `onHeadersReceived` hook should inject SKILLIQ's
 * application Content-Security-Policy onto a response.
 *
 * Strictly scoped to SKILLIQ application document responses so third-party origins
 * (YouTube embeds/API, Firebase, Google Auth, GitHub, etc.) keep their own headers untouched.
 */
export function shouldApplyDesktopCspHeader(
  details: Pick<HeadersReceivedDetailsLike, 'url' | 'resourceType'>,
  allowedAppOrigins: string[],
  _isPackaged?: boolean
): boolean {
  if (!details || typeof details.url !== 'string' || !details.url) {
    return false;
  }

  // Only apply document-level CSP to mainFrame HTML documents (or when resourceType is omitted in synthetic tests)
  if (details.resourceType && details.resourceType !== 'mainFrame') {
    return false;
  }

  try {
    const parsed = new URL(details.url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return allowedAppOrigins.includes(parsed.origin);
  } catch {
    return false;
  }
}

/**
 * Applies SKILLIQ's CSP and X-Content-Type-Options ONLY to SKILLIQ app document responses.
 * Returns undefined for third-party / non-document responses so original headers remain untouched.
 */
export function resolveScopedSecurityHeaders(
  details: HeadersReceivedDetailsLike,
  csp: string,
  allowedAppOrigins: string[],
  isPackaged?: boolean
): Record<string, string[]> | undefined {
  if (!shouldApplyDesktopCspHeader(details, allowedAppOrigins, isPackaged)) {
    return undefined;
  }

  const nextHeaders: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(details.responseHeaders || {})) {
    const lower = key.toLowerCase();
    if (lower === 'content-security-policy' || lower === 'x-content-type-options') {
      continue;
    }
    nextHeaders[key] = value;
  }
  nextHeaders['Content-Security-Policy'] = [csp];
  nextHeaders['X-Content-Type-Options'] = ['nosniff'];
  return nextHeaders;
}

/**
 * Strict Content-Security-Policy for the Electron Desktop shell.
 */
export function buildDesktopCsp(
  isDev: boolean,
  configuredApiBaseUrlOrOptions?: string | DesktopCspOptions
): string {
  const options: DesktopCspOptions =
    typeof configuredApiBaseUrlOrOptions === 'string'
      ? { configuredApiBaseUrl: configuredApiBaseUrlOrOptions }
      : configuredApiBaseUrlOrOptions || {};

  const scriptSrc = isDev
    ? "'self' 'unsafe-inline' https://www.youtube.com https://s.ytimg.com https://apis.google.com"
    : "'self' https://www.youtube.com https://s.ytimg.com https://apis.google.com";

  const connectSources = [
    "'self'",
    'https://*.googleapis.com',
    'https://*.firebaseio.com',
    'https://firestore.googleapis.com',
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://api.github.com',
  ];

  const trustedApiOrigin = resolveTrustedConnectOrigin(options.configuredApiBaseUrl, isDev);
  if (trustedApiOrigin && !connectSources.includes(trustedApiOrigin)) {
    connectSources.push(trustedApiOrigin);
  }

  const frameSources = [
    'https://www.youtube.com',
    'https://www.youtube-nocookie.com',
    'https://skilliq1337school.firebaseapp.com',
    'https://accounts.google.com',
  ];

  const trustedEmbedOrigin = resolveTrustedConnectOrigin(options.configuredEmbedOrigin, isDev);
  if (trustedEmbedOrigin && !frameSources.includes(trustedEmbedOrigin)) {
    frameSources.push(trustedEmbedOrigin);
  }

  if (isDev) {
    connectSources.push('http://localhost:3000', 'ws://localhost:3000');
  }

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    `frame-src ${frameSources.join(' ')}`,
    `connect-src ${connectSources.join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
