export interface CorsEvaluationInput {
  originHeader?: string;
  hostHeader?: string;
  forwardedHostHeader?: string;
  forwardedProtoHeader?: string;
  clientHeader?: string;
  requestHeadersHeader?: string;
  method?: string;
  isDev: boolean;
  appUrl?: string;
  extraAllowedOrigins?: string;
}

export interface CorsDecision {
  allowed: boolean;
  allowOriginHeader: string | null;
  isPreflight: boolean;
  rejectReason?: string;
}

function normalizeOriginCandidate(raw: string | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*') return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function collectAllowedCorsOrigins(input: {
  hostHeader?: string;
  forwardedHostHeader?: string;
  forwardedProtoHeader?: string;
  isDev: boolean;
  appUrl?: string;
  extraAllowedOrigins?: string;
}): Set<string> {
  const allowed = new Set<string>();

  const configuredAppOrigin = normalizeOriginCandidate(input.appUrl);
  if (configuredAppOrigin) {
    allowed.add(configuredAppOrigin);
  }

  if (input.extraAllowedOrigins) {
    for (const part of input.extraAllowedOrigins.split(',')) {
      const origin = normalizeOriginCandidate(part);
      if (origin) {
        allowed.add(origin);
      }
    }
  }

  const hostCandidates = [input.forwardedHostHeader, input.hostHeader]
    .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
    .map((h) => h.split(',')[0].trim())
    .filter((h) => /^[a-zA-Z0-9.-]+(:\d+)?$/.test(h));

  const rawForwardedProto =
    typeof input.forwardedProtoHeader === 'string'
      ? input.forwardedProtoHeader.split(',')[0].trim().toLowerCase()
      : '';
  const proto = rawForwardedProto === 'http' || rawForwardedProto === 'https' ? rawForwardedProto : 'https';

  for (const host of hostCandidates) {
    allowed.add(`https://${host}`);
    if (input.isDev || host.startsWith('localhost') || host.startsWith('127.0.0.1')) {
      allowed.add(`http://${host}`);
    } else {
      allowed.add(`${proto}://${host}`);
    }
  }

  if (input.isDev) {
    allowed.add('http://localhost:3000');
    allowed.add('http://127.0.0.1:3000');
    allowed.add('http://localhost:5173');
    allowed.add('http://127.0.0.1:5173');
  }

  return allowed;
}

export function isStrictLoopbackIpOrigin(origin: string): boolean {
  const match = /^http:\/\/127\.0\.0\.1:(\d{1,5})$/.exec(origin);
  if (!match) return false;
  const port = Number(match[1]);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

/**
 * Evaluates CORS policy for `/api/*` endpoints without wildcard `*`.
 * - CORS is never treated as authentication; protected endpoints validate Firebase ID tokens server-side.
 * - `X-SKILLIQ-Client` is a public header and is NEVER used as proof of a trusted client.
 * - `Origin: null` and `file://` are always rejected.
 * - Explicit allowlisted HTTPS origins, strict `http://127.0.0.1:<port>` desktop loopback origins,
 *   and dev localhost origins are reflected without credentials.
 * - Unknown origins are explicitly rejected.
 */
export function evaluateApiCors(input: CorsEvaluationInput): CorsDecision {
  const isPreflight = input.method?.toUpperCase() === 'OPTIONS';
  const rawOrigin = input.originHeader?.trim();

  if (!rawOrigin) {
    return {
      allowed: true,
      allowOriginHeader: null,
      isPreflight,
    };
  }

  if (rawOrigin === 'null' || rawOrigin.startsWith('file://')) {
    return {
      allowed: false,
      allowOriginHeader: null,
      isPreflight,
      rejectReason: 'Null and file:// origins are not permitted by CORS policy',
    };
  }

  const normalizedOrigin = normalizeOriginCandidate(rawOrigin);
  if (!normalizedOrigin) {
    return {
      allowed: false,
      allowOriginHeader: null,
      isPreflight,
      rejectReason: 'Malformed or unsupported Origin header',
    };
  }

  if (isStrictLoopbackIpOrigin(normalizedOrigin)) {
    return {
      allowed: true,
      allowOriginHeader: normalizedOrigin,
      isPreflight,
    };
  }

  const allowedOrigins = collectAllowedCorsOrigins(input);
  if (allowedOrigins.has(normalizedOrigin)) {
    return {
      allowed: true,
      allowOriginHeader: normalizedOrigin,
      isPreflight,
    };
  }

  return {
    allowed: false,
    allowOriginHeader: null,
    isPreflight,
    rejectReason: `Origin "${normalizedOrigin}" is not in the trusted CORS allowlist`,
  };
}
