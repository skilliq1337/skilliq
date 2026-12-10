import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import { describe, expect, it } from 'vitest';
import {
  buildGoogleAuthorizeUrl,
  buildLoopbackRedirectUri,
  generateOAuthRandomToken,
  generatePkcePair,
  isValidGoogleClientId,
  OAUTH_STATE_TTL_MS,
  validateGoogleIdTokenClaims,
  validateLoopbackRedirectUri,
  validateOAuthCallbackRequest,
  verifyPkceChallenge,
} from '../electron/oauth.ts';

function encodeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

describe('Phase 2 — Electron System-Browser Google OAuth PKCE Flow', () => {
  const validClientId = '122781032523-desktopclient123.apps.googleusercontent.com';

  it('generates valid S256 PKCE code_verifier and code_challenge', () => {
    const { codeVerifier, codeChallenge, codeChallengeMethod } = generatePkcePair();
    expect(codeChallengeMethod).toBe('S256');
    expect(codeVerifier.length).toBeGreaterThanOrEqual(43);

    const expectedChallenge = crypto
      .createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');
    expect(codeChallenge).toBe(expectedChallenge);
  });

  it('strictly validates loopback redirect URIs and blocks arbitrary external callback URLs', () => {
    expect(validateLoopbackRedirectUri('http://127.0.0.1:49152/oauth/google/callback')).toBe(true);
    expect(buildLoopbackRedirectUri(51234)).toBe(
      'http://127.0.0.1:51234/oauth/google/callback'
    );

    for (const bad of [
      'https://evil.example/oauth/google/callback',
      'http://localhost:49152/oauth/google/callback',
      'http://127.0.0.1:80/oauth/google/callback',
      'https://127.0.0.1:49152/oauth/google/callback',
      'http://127.0.0.1:49152/wrong/path',
      'http://127.0.0.1:49152/oauth/google/callback?extra=1',
      'skilliq://oauth/callback',
      'javascript:alert(1)',
    ]) {
      expect(validateLoopbackRedirectUri(bad)).toBe(false);
    }
  });

  it('builds Google OAuth authorize URL with PKCE, state, and nonce and rejects missing config', () => {
    const state = generateOAuthRandomToken(32);
    const nonce = generateOAuthRandomToken(32);
    const pkce = generatePkcePair();
    const redirectUri = buildLoopbackRedirectUri(52001);

    const rawUrl = buildGoogleAuthorizeUrl({
      clientId: validClientId,
      redirectUri,
      state,
      nonce,
      codeChallenge: pkce.codeChallenge,
    });

    const parsed = new URL(rawUrl);
    expect(parsed.origin).toBe('https://accounts.google.com');
    expect(parsed.pathname).toBe('/o/oauth2/v2/auth');
    expect(parsed.searchParams.get('client_id')).toBe(validClientId);
    expect(parsed.searchParams.get('redirect_uri')).toBe(redirectUri);
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('code_challenge')).toBe(pkce.codeChallenge);
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('state')).toBe(state);
    expect(parsed.searchParams.get('nonce')).toBe(nonce);

    expect(isValidGoogleClientId('')).toBe(false);
    expect(isValidGoogleClientId('YOUR_CLIENT_ID')).toBe(false);
    expect(() =>
      buildGoogleAuthorizeUrl({
        clientId: '',
        redirectUri,
        state,
        nonce,
        codeChallenge: pkce.codeChallenge,
      })
    ).toThrow('GOOGLE_OAUTH_NOT_CONFIGURED');
  });

  it('validates OAuth callback state, host, method, and cancellation gracefully', () => {
    const state = 'valid_state_token_1234567890';

    expect(
      validateOAuthCallbackRequest({
        method: 'GET',
        requestUrl: `/oauth/google/callback?state=${state}&code=4/0AValidAuthCodeValue`,
        hostHeader: '127.0.0.1:53000',
        expectedPort: 53000,
        expectedState: state,
      })
    ).toEqual({
      ok: true,
      code: '4/0AValidAuthCodeValue',
    });

    expect(
      validateOAuthCallbackRequest({
        method: 'GET',
        requestUrl: `/oauth/google/callback?state=tampered_state&code=4/0AValidAuthCodeValue`,
        hostHeader: '127.0.0.1:53000',
        expectedPort: 53000,
        expectedState: state,
      })
    ).toMatchObject({ ok: false, errorCode: 'STATE_MISMATCH' });

    expect(
      validateOAuthCallbackRequest({
        method: 'GET',
        requestUrl: `/oauth/google/callback?state=${state}&error=access_denied`,
        hostHeader: '127.0.0.1:53000',
        expectedPort: 53000,
        expectedState: state,
      })
    ).toMatchObject({ ok: false, cancelled: true, errorCode: 'AUTH_CANCELLED' });

    expect(
      validateOAuthCallbackRequest({
        method: 'GET',
        requestUrl: `/oauth/google/callback?state=${state}&code=4/0AValidAuthCodeValue`,
        hostHeader: 'evil.example:53000',
        expectedPort: 53000,
        expectedState: state,
      })
    ).toMatchObject({ ok: false, errorCode: 'INVALID_CALLBACK_ORIGIN' });
  });

  it('validates Google ID token issuer, audience, nonce, and expiration', () => {
    const nonce = 'nonce_token_value_123456';
    const goodToken = encodeJwt({
      iss: 'https://accounts.google.com',
      aud: validClientId,
      sub: 'google-uid-123',
      email: 'student@example.com',
      nonce,
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    expect(validateGoogleIdTokenClaims(goodToken, nonce, validClientId)).toMatchObject({
      sub: 'google-uid-123',
      aud: validClientId,
    });

    expect(() =>
      validateGoogleIdTokenClaims(goodToken, 'wrong_nonce', validClientId)
    ).toThrow('nonce');

    const expiredToken = encodeJwt({
      iss: 'https://accounts.google.com',
      aud: validClientId,
      sub: 'google-uid-123',
      nonce,
      exp: Math.floor(Date.now() / 1000) - 10,
    });
    expect(() =>
      validateGoogleIdTokenClaims(expiredToken, nonce, validClientId)
    ).toThrow('expired');
  });

  it('rejects OAuth callback when Host header is missing or non-matching, even over raw HTTP/1.0 socket', async () => {
    const state = 'valid_state_token_1234567890';

    expect(
      validateOAuthCallbackRequest({
        method: 'GET',
        requestUrl: `/oauth/google/callback?state=${state}&code=4/0AValidAuthCodeValue`,
        hostHeader: undefined,
        expectedPort: 53000,
        expectedState: state,
      })
    ).toMatchObject({ ok: false, errorCode: 'INVALID_CALLBACK_ORIGIN' });

    expect(
      validateOAuthCallbackRequest({
        method: 'GET',
        requestUrl: `/oauth/google/callback?state=${state}&code=4/0AValidAuthCodeValue`,
        hostHeader: '',
        expectedPort: 53000,
        expectedState: state,
      })
    ).toMatchObject({ ok: false, errorCode: 'INVALID_CALLBACK_ORIGIN' });

    // Real HTTP/1.0 socket request omitting the Host header completely
    let assignedPort = 0;
    const server = http.createServer((req, res) => {
      const result = validateOAuthCallbackRequest({
        method: req.method,
        requestUrl: req.url,
        hostHeader: typeof req.headers.host === 'string' ? req.headers.host : undefined,
        expectedPort: assignedPort,
        expectedState: state,
      });
      res.statusCode = result.ok ? 200 : 400;
      res.end(result.ok ? 'OK' : result.errorCode);
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr !== 'string') assignedPort = addr.port;
        resolve();
      });
    });

    try {
      const rawResponse = await new Promise<string>((resolve, reject) => {
        const sock = net.connect({ host: '127.0.0.1', port: assignedPort }, () => {
          sock.write(
            `GET /oauth/google/callback?state=${state}&code=4/0AValidAuthCodeValue HTTP/1.0\r\n\r\n`
          );
        });
        const chunks: Buffer[] = [];
        sock.on('data', (chunk) => chunks.push(chunk));
        sock.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        sock.on('error', reject);
      });

      expect(rawResponse).toContain('400 Bad Request');
      expect(rawResponse).toContain('INVALID_CALLBACK_ORIGIN');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('rejects expired OAuth state tokens and verifies PKCE code_verifier against S256 code_challenge', () => {
    const state = 'valid_state_token_1234567890';
    const createdAt = 1_700_000_000_000;
    const expiresAtMs = createdAt + OAUTH_STATE_TTL_MS;

    expect(
      validateOAuthCallbackRequest({
        method: 'GET',
        requestUrl: `/oauth/google/callback?state=${state}&code=4/0AValidAuthCodeValue`,
        hostHeader: '127.0.0.1:53000',
        expectedPort: 53000,
        expectedState: state,
        expiresAtMs,
        nowMs: expiresAtMs + 1,
      })
    ).toMatchObject({ ok: false, errorCode: 'STATE_EXPIRED' });

    const pkce = generatePkcePair();
    expect(verifyPkceChallenge(pkce.codeVerifier, pkce.codeChallenge)).toBe(true);
    expect(verifyPkceChallenge('tampered_verifier_value_01234567890123456789', pkce.codeChallenge)).toBe(false);
    expect(verifyPkceChallenge(pkce.codeVerifier, 'tampered_challenge_value_01234567890123')).toBe(false);
    expect(verifyPkceChallenge('short', pkce.codeChallenge)).toBe(false);
  });
});
