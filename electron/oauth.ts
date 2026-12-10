import crypto from 'node:crypto';

export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
}

export const OAUTH_LOOPBACK_PATH = '/oauth/google/callback';
export const OAUTH_STATE_TTL_MS = 180_000;

export interface CallbackValidationInput {
  method?: string;
  requestUrl?: string;
  hostHeader?: string;
  expectedPort: number;
  expectedState: string;
  expiresAtMs?: number;
  nowMs?: number;
}

export type CallbackValidationResult =
  | {
      ok: true;
      code: string;
    }
  | {
      ok: false;
      cancelled: boolean;
      errorCode: string;
      message: string;
    };

function toBase64Url(buf: Buffer): string {
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function generateOAuthRandomToken(byteLength = 32): string {
  return toBase64Url(crypto.randomBytes(byteLength));
}

export function generatePkcePair(): PkcePair {
  const codeVerifier = toBase64Url(crypto.randomBytes(32));
  const codeChallenge = toBase64Url(
    crypto.createHash('sha256').update(codeVerifier).digest()
  );
  return {
    codeVerifier,
    codeChallenge,
    codeChallengeMethod: 'S256',
  };
}

export function verifyPkceChallenge(
  codeVerifier: string | undefined | null,
  expectedCodeChallenge: string | undefined | null
): boolean {
  if (
    typeof codeVerifier !== 'string' ||
    typeof expectedCodeChallenge !== 'string' ||
    codeVerifier.trim().length < 32 ||
    expectedCodeChallenge.trim().length < 32
  ) {
    return false;
  }
  const derived = toBase64Url(
    crypto.createHash('sha256').update(codeVerifier.trim()).digest()
  );
  return timingSafeStringEqual(derived, expectedCodeChallenge.trim());
}

/**
 * Validates that a Google OAuth client ID looks like a legitimate public OAuth Client ID
 * and is not a placeholder or malformed string.
 */
export function isValidGoogleClientId(rawClientId: string | undefined | null): boolean {
  if (!rawClientId || typeof rawClientId !== 'string') return false;
  const trimmed = rawClientId.trim();
  return /^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(trimmed);
}

/**
 * Strictly validates an RFC 8252 loopback redirect URI for Electron desktop OAuth.
 * Only `http://127.0.0.1:<ephemeralPort>/oauth/google/callback` is permitted.
 */
export function validateLoopbackRedirectUri(rawUri: string | undefined | null): boolean {
  if (!rawUri || typeof rawUri !== 'string') return false;
  try {
    const parsed = new URL(rawUri);
    if (parsed.protocol !== 'http:') return false;
    if (parsed.hostname !== '127.0.0.1') return false;
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return false;
    const port = Number(parsed.port);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) return false;
    return parsed.pathname === OAUTH_LOOPBACK_PATH;
  } catch {
    return false;
  }
}

export function buildLoopbackRedirectUri(port: number): string {
  const uri = `http://127.0.0.1:${port}${OAUTH_LOOPBACK_PATH}`;
  if (!validateLoopbackRedirectUri(uri)) {
    throw new Error(`Invalid loopback OAuth port: ${port}`);
  }
  return uri;
}

export function buildGoogleAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
}): string {
  if (!isValidGoogleClientId(params.clientId)) {
    throw new Error('GOOGLE_OAUTH_NOT_CONFIGURED');
  }
  if (!validateLoopbackRedirectUri(params.redirectUri)) {
    throw new Error('Invalid loopback OAuth redirect URI');
  }
  if (!params.state || params.state.length < 16 || !params.nonce || params.nonce.length < 16) {
    throw new Error('OAuth state and nonce must be cryptographically random');
  }
  if (!params.codeChallenge || params.codeChallenge.length < 32) {
    throw new Error('PKCE code challenge is required');
  }

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', params.clientId.trim());
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', params.state);
  url.searchParams.set('nonce', params.nonce);
  url.searchParams.set('prompt', 'select_account');
  return url.toString();
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

/**
 * Validates the local loopback HTTP callback request received from the system browser.
 */
export function validateOAuthCallbackRequest(
  input: CallbackValidationInput
): CallbackValidationResult {
  if ((input.method || '').toUpperCase() !== 'GET') {
    return {
      ok: false,
      cancelled: false,
      errorCode: 'INVALID_METHOD',
      message: 'OAuth callback only accepts GET requests.',
    };
  }

  const expectedHost = `127.0.0.1:${input.expectedPort}`;
  const normalizedHost = typeof input.hostHeader === 'string' ? input.hostHeader.trim() : '';
  if (!normalizedHost || normalizedHost !== expectedHost) {
    return {
      ok: false,
      cancelled: false,
      errorCode: 'INVALID_CALLBACK_ORIGIN',
      message: 'OAuth callback requires an exact loopback Host header.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(input.requestUrl || '/', `http://${expectedHost}`);
  } catch {
    return {
      ok: false,
      cancelled: false,
      errorCode: 'MALFORMED_CALLBACK_URL',
      message: 'Malformed OAuth callback request.',
    };
  }

  if (parsed.pathname !== OAUTH_LOOPBACK_PATH) {
    return {
      ok: false,
      cancelled: false,
      errorCode: 'INVALID_CALLBACK_PATH',
      message: 'Unexpected OAuth callback path.',
    };
  }

  if (
    typeof input.expiresAtMs === 'number' &&
    (input.nowMs ?? Date.now()) > input.expiresAtMs
  ) {
    return {
      ok: false,
      cancelled: false,
      errorCode: 'STATE_EXPIRED',
      message: 'OAuth sign-in state has expired. Please try again.',
    };
  }

  const stateParam = parsed.searchParams.get('state') || '';
  if (!stateParam || !timingSafeStringEqual(stateParam, input.expectedState)) {
    return {
      ok: false,
      cancelled: false,
      errorCode: 'STATE_MISMATCH',
      message: 'OAuth state verification failed.',
    };
  }

  const oauthError = parsed.searchParams.get('error');
  if (oauthError) {
    const cancelled = oauthError === 'access_denied';
    return {
      ok: false,
      cancelled,
      errorCode: cancelled ? 'AUTH_CANCELLED' : `OAUTH_${oauthError.toUpperCase()}`,
      message: cancelled
        ? 'Google sign-in was cancelled.'
        : `Google sign-in failed (${oauthError}).`,
    };
  }

  const code = (parsed.searchParams.get('code') || '').trim();
  if (!code || code.length < 8 || code.length > 2048) {
    return {
      ok: false,
      cancelled: false,
      errorCode: 'MISSING_AUTH_CODE',
      message: 'Missing or invalid authorization code in OAuth callback.',
    };
  }

  return { ok: true, code };
}

/**
 * Verifies Google ID token claims returned from our backend token exchange before
 * passing the token to Firebase Auth signInWithCredential().
 */
export function validateGoogleIdTokenClaims(
  idToken: string,
  expectedNonce: string,
  expectedClientId?: string
): { sub: string; email?: string; aud: string; iss: string } {
  if (typeof idToken !== 'string') {
    throw new Error('Missing Google ID token');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3 || !parts[1]) {
    throw new Error('Malformed Google ID token JWT');
  }
  let payload: Record<string, unknown>;
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const decoded = Buffer.from(normalized, 'base64').toString('utf8');
    payload = JSON.parse(decoded) as Record<string, unknown>;
  } catch {
    throw new Error('Unable to parse Google ID token payload');
  }

  const iss = typeof payload.iss === 'string' ? payload.iss : '';
  if (iss !== 'https://accounts.google.com' && iss !== 'accounts.google.com') {
    throw new Error('Untrusted Google ID token issuer');
  }

  const aud = typeof payload.aud === 'string' ? payload.aud : '';
  if (expectedClientId && aud !== expectedClientId) {
    throw new Error('Google ID token audience mismatch');
  }

  const nonce = typeof payload.nonce === 'string' ? payload.nonce : '';
  if (!nonce || !timingSafeStringEqual(nonce, expectedNonce)) {
    throw new Error('Google ID token nonce mismatch');
  }

  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  if (!exp || exp * 1000 <= Date.now()) {
    throw new Error('Google ID token is expired');
  }

  const sub = typeof payload.sub === 'string' ? payload.sub : '';
  if (!sub) {
    throw new Error('Google ID token missing subject');
  }

  return {
    sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    aud,
    iss,
  };
}
