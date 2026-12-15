import { isElectronEnvironment } from './desktopBridge.ts';
import { ApiClientError, validateApiBaseUrl } from './apiClient.ts';

export type PublicUrlErrorCode =
  | 'PUBLIC_APP_URL_MISSING'
  | 'INVALID_PUBLIC_APP_URL';

export type RuntimeConfigIssueCode =
  | 'API_BASE_URL_MISSING'
  | 'INVALID_API_BASE_URL'
  | 'GOOGLE_OAUTH_CLIENT_ID_MISSING'
  | 'INVALID_GOOGLE_OAUTH_CLIENT_ID'
  | 'PUBLIC_APP_URL_MISSING'
  | 'INVALID_PUBLIC_APP_URL';

export interface RuntimeConfigIssue {
  code: RuntimeConfigIssueCode;
  variable: 'VITE_API_BASE_URL' | 'VITE_GOOGLE_OAUTH_CLIENT_ID' | 'VITE_PUBLIC_APP_URL';
  severity: 'error' | 'warning';
  message: string;
}

export interface RuntimeConfigContext {
  protocol?: string;
  origin?: string;
  isElectron?: boolean;
  isDev?: boolean;
  configuredApiBaseUrl?: string;
  configuredGoogleOAuthClientId?: string;
  configuredPublicAppUrl?: string;
}

export interface DesktopRuntimeValidationResult {
  isElectron: boolean;
  isPackagedDesktop: boolean;
  readyForLearningSession: boolean;
  apiBaseUrl: string | null;
  googleOAuthConfigured: boolean;
  googleOAuthClientId: string | null;
  publicShareConfigured: boolean;
  publicAppUrl: string | null;
  blockingError: string | null;
  issues: RuntimeConfigIssue[];
}

export type CertificateVerificationUrlResult =
  | {
      ok: true;
      url: string;
      source: 'public_app_url' | 'web_origin';
    }
  | {
      ok: false;
      errorCode: PublicUrlErrorCode;
      error: string;
    };

const PRIVATE_OR_LOOPBACK_HOSTS = [
  /^localhost$/i,
  /^127\./,
  /^0\.0\.0\.0$/,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[?::1\]?$/i,
  /^\[?::\]?$/i,
  /^\[?fe80:/i,
  /^\[?fc[0-9a-f]{2}:/i,
  /^\[?fd[0-9a-f]{2}:/i,
  /\.local$/i,
  /\.internal$/i,
];

export function isLoopbackOrPrivateHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return true;
  return PRIVATE_OR_LOOPBACK_HOSTS.some((pattern) => pattern.test(normalized));
}

export function isValidPublicGoogleClientId(rawClientId: string | undefined | null): boolean {
  if (typeof rawClientId !== 'string') return false;
  const trimmed = rawClientId.trim();
  return /^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(trimmed);
}

/**
 * Validates `VITE_PUBLIC_APP_URL` as a public HTTPS base URL safe for externally shareable
 * certificate verification links. Rejects `http://`, `file://`, credentials, queries, hashes,
 * wildcards, loopback (`127.0.0.1`, `localhost`), private IPs, and `.local`/`.internal` hosts.
 */
export function validatePublicAppUrl(
  rawUrl: string
): { ok: true; origin: string; baseUrl: string } | { ok: false; errorCode: PublicUrlErrorCode; error: string } {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return {
      ok: false,
      errorCode: 'PUBLIC_APP_URL_MISSING',
      error:
        'Certificate sharing is disabled in the desktop app until VITE_PUBLIC_APP_URL is configured to a public https:// verification URL.',
    };
  }

  const trimmed = rawUrl.trim();
  if (trimmed.includes('*')) {
    return {
      ok: false,
      errorCode: 'INVALID_PUBLIC_APP_URL',
      error: 'VITE_PUBLIC_APP_URL cannot contain wildcard characters.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      errorCode: 'INVALID_PUBLIC_APP_URL',
      error: `VITE_PUBLIC_APP_URL must be a valid https:// URL (received "${trimmed}").`,
    };
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return {
      ok: false,
      errorCode: 'INVALID_PUBLIC_APP_URL',
      error:
        'VITE_PUBLIC_APP_URL cannot contain embedded credentials, query parameters, or URL fragments.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      errorCode: 'INVALID_PUBLIC_APP_URL',
      error: 'VITE_PUBLIC_APP_URL must use the https:// protocol.',
    };
  }

  if (isLoopbackOrPrivateHostname(parsed.hostname)) {
    return {
      ok: false,
      errorCode: 'INVALID_PUBLIC_APP_URL',
      error:
        'VITE_PUBLIC_APP_URL cannot point to localhost, loopback (127.0.0.1), or a private internal network host.',
    };
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  const baseUrl =
    normalizedPath && normalizedPath !== '/'
      ? `${parsed.origin}${normalizedPath}`
      : parsed.origin;

  return {
    ok: true,
    origin: parsed.origin,
    baseUrl,
  };
}

function readRuntimeContext(overrides?: RuntimeConfigContext): Required<RuntimeConfigContext> {
  const hasWindow = typeof window !== 'undefined' && typeof window.location !== 'undefined';
  const env =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, string | boolean | undefined>)
      : {};

  return {
    protocol: overrides?.protocol ?? (hasWindow ? window.location.protocol : 'https:'),
    origin: overrides?.origin ?? (hasWindow ? window.location.origin : ''),
    isElectron: overrides?.isElectron ?? isElectronEnvironment(),
    isDev: overrides?.isDev ?? Boolean(env.DEV),
    configuredApiBaseUrl:
      overrides?.configuredApiBaseUrl ??
      (typeof env.VITE_API_BASE_URL === 'string' ? env.VITE_API_BASE_URL : ''),
    configuredGoogleOAuthClientId:
      overrides?.configuredGoogleOAuthClientId ??
      (typeof env.VITE_GOOGLE_OAUTH_CLIENT_ID === 'string'
        ? env.VITE_GOOGLE_OAUTH_CLIENT_ID
        : ''),
    configuredPublicAppUrl:
      overrides?.configuredPublicAppUrl ??
      (typeof env.VITE_PUBLIC_APP_URL === 'string' ? env.VITE_PUBLIC_APP_URL : ''),
  };
}

/**
 * Resolves the externally shareable certificate verification URL.
 * - In Web deployments: uses validated `VITE_PUBLIC_APP_URL` if set, otherwise preserves `window.location.origin`.
 * - In Electron Desktop (packaged or loopback): NEVER derives share links from `window.location.origin`.
 *   Requires a valid public HTTPS `VITE_PUBLIC_APP_URL`, disabling sharing cleanly otherwise.
 */
export function resolvePublicCertificateVerificationUrl(
  certificateId: string,
  contextOverrides?: RuntimeConfigContext
): CertificateVerificationUrlResult {
  const cleanId = encodeURIComponent(certificateId.trim());
  const ctx = readRuntimeContext(contextOverrides);
  const rawPublicUrl = ctx.configuredPublicAppUrl.trim();
  const isDesktopRuntime = ctx.isElectron || ctx.protocol === 'file:';

  if (rawPublicUrl) {
    const validated = validatePublicAppUrl(rawPublicUrl);
    if (!validated.ok) {
      return validated;
    }
    return {
      ok: true,
      url: `${validated.baseUrl}/?verify=${cleanId}`,
      source: 'public_app_url',
    };
  }

  if (isDesktopRuntime) {
    return {
      ok: false,
      errorCode: 'PUBLIC_APP_URL_MISSING',
      error:
        'External certificate sharing is unavailable because VITE_PUBLIC_APP_URL is not configured for this desktop build.',
    };
  }

  if (ctx.origin && (ctx.origin.startsWith('https://') || ctx.origin.startsWith('http://'))) {
    return {
      ok: true,
      url: `${ctx.origin.replace(/\/+$/, '')}/?verify=${cleanId}`,
      source: 'web_origin',
    };
  }

  return {
    ok: false,
    errorCode: 'PUBLIC_APP_URL_MISSING',
    error: 'Unable to determine a public certificate verification URL for this environment.',
  };
}

/**
 * Validates desktop build/runtime public configuration (`VITE_*`) before learning sessions or OAuth start.
 * Server-side secrets (`YOUTUBE_API_KEY`, `DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_CLIENT_SECRET`) remain strictly on the backend.
 */
export function validateDesktopRuntimeConfig(
  contextOverrides?: RuntimeConfigContext
): DesktopRuntimeValidationResult {
  const ctx = readRuntimeContext(contextOverrides);
  const isPackagedDesktop = ctx.protocol === 'file:' || (ctx.isElectron && !ctx.isDev);
  const issues: RuntimeConfigIssue[] = [];

  let resolvedApiBaseUrl: string | null = null;
  const rawApiBase = ctx.configuredApiBaseUrl.trim();

  if (isPackagedDesktop) {
    if (!rawApiBase) {
      issues.push({
        code: 'API_BASE_URL_MISSING',
        variable: 'VITE_API_BASE_URL',
        severity: 'error',
        message:
          'Desktop build configuration is incomplete: VITE_API_BASE_URL is missing. Learning sync and verification require a configured https:// SKILLIQ API origin.',
      });
    } else {
      try {
        const validated = validateApiBaseUrl(rawApiBase, { allowHttpLocalhost: false });
        const host = new URL(validated.baseUrl).hostname;
        if (isLoopbackOrPrivateHostname(host)) {
          issues.push({
            code: 'INVALID_API_BASE_URL',
            variable: 'VITE_API_BASE_URL',
            severity: 'error',
            message:
              'Desktop build configuration is invalid: VITE_API_BASE_URL cannot reference localhost, loopback, or a private network address.',
          });
        } else {
          resolvedApiBaseUrl = validated.baseUrl;
        }
      } catch (err) {
        const msg =
          err instanceof ApiClientError
            ? err.message
            : 'Invalid VITE_API_BASE_URL configuration.';
        issues.push({
          code: 'INVALID_API_BASE_URL',
          variable: 'VITE_API_BASE_URL',
          severity: 'error',
          message: `Desktop build configuration error: ${msg}`,
        });
      }
    }
  } else if (rawApiBase) {
    try {
      resolvedApiBaseUrl = validateApiBaseUrl(rawApiBase, { allowHttpLocalhost: ctx.isDev }).baseUrl;
    } catch (err) {
      issues.push({
        code: 'INVALID_API_BASE_URL',
        variable: 'VITE_API_BASE_URL',
        severity: 'warning',
        message:
          err instanceof Error ? err.message : 'VITE_API_BASE_URL is malformed.',
      });
    }
  }

  let googleOAuthClientId: string | null = null;
  const rawClientId = ctx.configuredGoogleOAuthClientId.trim();
  if (rawClientId) {
    if (isValidPublicGoogleClientId(rawClientId)) {
      googleOAuthClientId = rawClientId;
    } else if (ctx.isElectron) {
      issues.push({
        code: 'INVALID_GOOGLE_OAUTH_CLIENT_ID',
        variable: 'VITE_GOOGLE_OAUTH_CLIENT_ID',
        severity: 'warning',
        message:
          'Desktop Google Sign-In configuration is invalid: VITE_GOOGLE_OAUTH_CLIENT_ID must be a valid Google OAuth Client ID.',
      });
    }
  } else if (isPackagedDesktop) {
    issues.push({
      code: 'GOOGLE_OAUTH_CLIENT_ID_MISSING',
      variable: 'VITE_GOOGLE_OAUTH_CLIENT_ID',
      severity: 'warning',
      message:
        'Desktop Google Sign-In is disabled because VITE_GOOGLE_OAUTH_CLIENT_ID is not configured.',
    });
  }

  let publicAppUrl: string | null = null;
  const rawPublicUrl = ctx.configuredPublicAppUrl.trim();
  if (rawPublicUrl) {
    const validatedPublic = validatePublicAppUrl(rawPublicUrl);
    if (validatedPublic.ok) {
      publicAppUrl = validatedPublic.baseUrl;
    } else {
      issues.push({
        code: 'INVALID_PUBLIC_APP_URL',
        variable: 'VITE_PUBLIC_APP_URL',
        severity: 'warning',
        message: validatedPublic.error,
      });
    }
  } else if (ctx.isElectron) {
    issues.push({
      code: 'PUBLIC_APP_URL_MISSING',
      variable: 'VITE_PUBLIC_APP_URL',
      severity: 'warning',
      message:
        'Certificate sharing is disabled in SKILLIQ Desktop because VITE_PUBLIC_APP_URL is not configured.',
    });
  }

  const blockingIssue = issues.find((i) => i.severity === 'error') || null;

  return {
    isElectron: ctx.isElectron,
    isPackagedDesktop,
    readyForLearningSession: blockingIssue === null,
    apiBaseUrl: resolvedApiBaseUrl,
    googleOAuthConfigured: Boolean(googleOAuthClientId),
    googleOAuthClientId,
    publicShareConfigured: Boolean(publicAppUrl),
    publicAppUrl,
    blockingError: blockingIssue?.message || null,
    issues,
  };
}

/**
 * Returns true strictly when running inside the Google AI Studio preview workspace
 * (never in Electron Desktop and never on public production Web deployments such as skilliq1337.online or vercel.app).
 */
export function isGoogleAiStudioEnvironment(overrides?: {
  hostname?: string;
  referrer?: string;
  isElectron?: boolean;
}): boolean {
  const inElectron = overrides?.isElectron ?? isElectronEnvironment();
  if (inElectron) return false;

  const host = (
    overrides?.hostname ??
    (typeof window !== 'undefined' ? window.location.hostname : '')
  )
    .trim()
    .toLowerCase();

  if (
    host &&
    (/^ais-(?:dev|pre)-/i.test(host) ||
      (host.endsWith('.run.app') && host.includes('ais-')) ||
      host.endsWith('.usercontent.goog') ||
      host === 'aistudio.google.com' ||
      host.endsWith('.aistudio.google.com'))
  ) {
    return true;
  }

  try {
    const rawReferrer =
      overrides?.referrer ?? (typeof document !== 'undefined' ? document.referrer : '');
    if (rawReferrer) {
      const refHost = new URL(rawReferrer).hostname.toLowerCase();
      if (refHost === 'aistudio.google.com' || refHost.endsWith('.aistudio.google.com')) {
        return true;
      }
    }
  } catch {
    // ignore invalid referrer URL
  }

  return false;
}

