import { isElectronEnvironment } from './desktopBridge.ts';

export type ApiClientErrorCode =
  | 'API_BASE_URL_MISSING'
  | 'INVALID_API_BASE_URL'
  | 'INVALID_API_PATH'
  | 'NETWORK_ERROR'
  | 'TIMEOUT_ERROR'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE';

export class ApiClientError extends Error {
  readonly code: ApiClientErrorCode;
  readonly status?: number;
  readonly details?: unknown;

  constructor(
    message: string,
    code: ApiClientErrorCode,
    status?: number,
    details?: unknown
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface ApiBaseUrlValidationOptions {
  allowHttpLocalhost?: boolean;
}

export interface ApiResolutionContext {
  protocol?: string;
  origin?: string;
  isElectron?: boolean;
  isDev?: boolean;
  configuredBaseUrl?: string;
  configuredDevBaseUrl?: string;
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  token?: string | null;
  timeoutMs?: number;
  signal?: AbortSignal;
  context?: ApiResolutionContext;
}

const DEFAULT_TIMEOUT_MS = 20_000;

function isLocalhostHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '[::1]';
}

/**
 * Validates a configured backend base URL.
 * Rejects file://, javascript:, data:, credentials, queries, hashes, and non-HTTPS URLs
 * (except http://localhost or http://127.0.0.1 when allowHttpLocalhost is explicitly true).
 */
export function validateApiBaseUrl(
  rawUrl: string,
  options: ApiBaseUrlValidationOptions = {}
): { origin: string; baseUrl: string } {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new ApiClientError(
      'Backend API base URL is required.',
      'API_BASE_URL_MISSING'
    );
  }

  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ApiClientError(
      `Invalid backend API base URL: "${trimmed}"`,
      'INVALID_API_BASE_URL'
    );
  }

  if (parsed.username || parsed.password) {
    throw new ApiClientError(
      'Backend API base URL must not contain embedded credentials.',
      'INVALID_API_BASE_URL'
    );
  }

  if (parsed.search || parsed.hash) {
    throw new ApiClientError(
      'Backend API base URL must not contain query parameters or fragments.',
      'INVALID_API_BASE_URL'
    );
  }

  const isHttps = parsed.protocol === 'https:';
  const isAllowedDevHttp =
    Boolean(options.allowHttpLocalhost) &&
    parsed.protocol === 'http:' &&
    isLocalhostHostname(parsed.hostname);

  if (!isHttps && !isAllowedDevHttp) {
    throw new ApiClientError(
      `Unsupported backend API protocol "${parsed.protocol}". Packaged desktop builds require an https:// URL.`,
      'INVALID_API_BASE_URL'
    );
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  const baseUrl =
    normalizedPath && normalizedPath !== '/'
      ? `${parsed.origin}${normalizedPath}`
      : parsed.origin;

  return {
    origin: parsed.origin,
    baseUrl,
  };
}

/**
 * Normalizes and validates an API endpoint path (must begin with `/api/`).
 */
export function normalizeApiEndpointPath(endpointPath: string): string {
  if (typeof endpointPath !== 'string' || !endpointPath.trim()) {
    throw new ApiClientError('API endpoint path must not be empty.', 'INVALID_API_PATH');
  }
  const trimmed = endpointPath.trim();
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith('//')) {
    throw new ApiClientError(
      `API endpoint must be a relative /api/* path, received "${trimmed}".`,
      'INVALID_API_PATH'
    );
  }
  if (!trimmed.startsWith('/api/') && trimmed !== '/api') {
    throw new ApiClientError(
      `API endpoint must target /api/*, received "${trimmed}".`,
      'INVALID_API_PATH'
    );
  }
  if (trimmed.includes('..') || trimmed.includes('\\')) {
    throw new ApiClientError(
      `Invalid path traversal sequence in API endpoint "${trimmed}".`,
      'INVALID_API_PATH'
    );
  }
  return trimmed;
}

function readRuntimeResolutionContext(
  overrides?: ApiResolutionContext
): Required<ApiResolutionContext> {
  const hasWindow = typeof window !== 'undefined' && typeof window.location !== 'undefined';
  const protocol = overrides?.protocol ?? (hasWindow ? window.location.protocol : 'https:');
  const origin = overrides?.origin ?? (hasWindow ? window.location.origin : '');
  const isElectron = overrides?.isElectron ?? isElectronEnvironment();
  const env =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, string | boolean | undefined>)
      : {};
  const isDev = overrides?.isDev ?? Boolean(env.DEV);
  const configuredBaseUrl =
    overrides?.configuredBaseUrl ??
    (typeof env.VITE_API_BASE_URL === 'string' ? env.VITE_API_BASE_URL : '');
  const configuredDevBaseUrl =
    overrides?.configuredDevBaseUrl ??
    (typeof env.VITE_DEV_API_BASE_URL === 'string' ? env.VITE_DEV_API_BASE_URL : '');

  return {
    protocol,
    origin,
    isElectron,
    isDev,
    configuredBaseUrl,
    configuredDevBaseUrl,
  };
}

/**
 * Resolves an `/api/*` endpoint for Web, Electron dev, and packaged Electron (`http://127.0.0.1:<port>`).
 * Never falls back to `file://` or to the local read-only loopback asset server.
 */
export function resolveApiUrl(
  endpointPath: string,
  contextOverrides?: ApiResolutionContext
): string {
  const cleanPath = normalizeApiEndpointPath(endpointPath);
  const ctx = readRuntimeResolutionContext(contextOverrides);

  const isFileProtocol = ctx.protocol === 'file:';
  const isHttpProtocol = ctx.protocol === 'http:' || ctx.protocol === 'https:';

  // Packaged Electron (including loopback http://127.0.0.1:<port> or any non-HTTP context):
  // always require a configured HTTPS production backend URL.
  if (isFileProtocol || (ctx.isElectron && !ctx.isDev) || (ctx.isElectron && !isHttpProtocol)) {
    if (!ctx.configuredBaseUrl.trim()) {
      throw new ApiClientError(
        'Packaged desktop API base URL is not configured (set VITE_API_BASE_URL to an https:// backend origin).',
        'API_BASE_URL_MISSING'
      );
    }
    const validated = validateApiBaseUrl(ctx.configuredBaseUrl, {
      allowHttpLocalhost: false,
    });
    return `${validated.baseUrl}${cleanPath}`;
  }

  // Electron running against local Vite/Express dev server (http://localhost:3000)
  if (ctx.isElectron && ctx.isDev && isHttpProtocol) {
    if (ctx.configuredDevBaseUrl.trim()) {
      const validated = validateApiBaseUrl(ctx.configuredDevBaseUrl, {
        allowHttpLocalhost: true,
      });
      return `${validated.baseUrl}${cleanPath}`;
    }
    if (ctx.origin && ctx.origin !== 'null') {
      const validated = validateApiBaseUrl(ctx.origin, {
        allowHttpLocalhost: true,
      });
      return `${validated.baseUrl}${cleanPath}`;
    }
    return cleanPath;
  }

  // Development override when explicitly configured on non-packaged dev
  if (ctx.isDev && ctx.configuredDevBaseUrl.trim()) {
    const validated = validateApiBaseUrl(ctx.configuredDevBaseUrl, {
      allowHttpLocalhost: true,
    });
    return `${validated.baseUrl}${cleanPath}`;
  }

  // Web deployments preserve existing relative /api/* behavior
  return cleanPath;
}

export async function apiFetch(
  endpointPath: string,
  options: ApiRequestOptions = {}
): Promise<Response> {
  const url = resolveApiUrl(endpointPath, options.context);
  const ctx = readRuntimeResolutionContext(options.context);

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers || {}),
  };

  let bodyPayload: BodyInit | undefined;
  if (options.body !== undefined) {
    if (typeof options.body === 'string' || options.body instanceof FormData) {
      bodyPayload = options.body;
    } else {
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/json';
      }
      bodyPayload = JSON.stringify(options.body);
    }
  }

  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  if (ctx.isElectron) {
    headers['X-SKILLIQ-Client'] = 'skilliq-desktop';
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timeoutHandle =
    timeoutMs > 0
      ? globalThis.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  try {
    return await fetch(url, {
      method: options.method ?? (bodyPayload !== undefined ? 'POST' : 'GET'),
      headers,
      body: bodyPayload,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new ApiClientError(
        'Request timed out while contacting SKILLIQ API.',
        'TIMEOUT_ERROR'
      );
    }
    throw new ApiClientError(
      err instanceof Error && err.message
        ? err.message
        : 'Network error while contacting SKILLIQ API.',
      'NETWORK_ERROR'
    );
  } finally {
    if (timeoutHandle !== null) {
      globalThis.clearTimeout(timeoutHandle);
    }
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function apiRequestJson<T>(
  endpointPath: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const response = await apiFetch(endpointPath, options);
  const contentType = response.headers.get('content-type') || '';
  const rawText = await response.text();

  let parsed: unknown = null;
  if (rawText) {
    if (contentType.includes('application/json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
    }
  }

  if (!response.ok) {
    const errBody =
      parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    const serverMessage =
      typeof errBody?.error === 'string' && errBody.error.trim()
        ? errBody.error.trim()
        : `Request failed with status ${response.status}`;
    throw new ApiClientError(serverMessage, 'HTTP_ERROR', response.status, parsed);
  }

  if (parsed === null && rawText) {
    throw new ApiClientError(
      'Received non-JSON response from SKILLIQ API.',
      'INVALID_RESPONSE',
      response.status
    );
  }

  return parsed as T;
}
