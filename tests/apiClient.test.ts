import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiClientError,
  apiFetch,
  apiRequestJson,
  normalizeApiEndpointPath,
  resolveApiUrl,
  validateApiBaseUrl,
} from '../src/lib/apiClient.ts';
import { evaluateApiCors } from '../src/shared/cors.ts';
import { buildDesktopCsp, resolveTrustedConnectOrigin } from '../electron/security.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Phase 1 — Centralized API URL Resolution & Error Handling', () => {
  it('preserves relative /api/* paths for Web deployments', () => {
    expect(
      resolveApiUrl('/api/youtube/status', {
        protocol: 'https:',
        origin: 'https://www.skilliq1337.online',
        isElectron: false,
        isDev: false,
        configuredBaseUrl: 'https://api.skilliq1337.online',
      })
    ).toBe('/api/youtube/status');

    expect(
      resolveApiUrl('/api/learning/complete-lesson', {
        protocol: 'http:',
        origin: 'http://localhost:3000',
        isElectron: false,
        isDev: true,
      })
    ).toBe('/api/learning/complete-lesson');
  });

  it('resolves configured HTTPS backend URL for packaged Electron (loopback HTTP or file://) and never falls back to local origin', () => {
    expect(
      resolveApiUrl('/api/learning/complete-lesson', {
        protocol: 'http:',
        origin: 'http://127.0.0.1:49152',
        isElectron: true,
        isDev: false,
        configuredBaseUrl: 'https://api.skilliq1337.online/',
      })
    ).toBe('https://api.skilliq1337.online/api/learning/complete-lesson');

    expect(
      resolveApiUrl('/api/learning/complete-lesson', {
        protocol: 'file:',
        origin: 'file://',
        isElectron: true,
        isDev: false,
        configuredBaseUrl: 'https://api.skilliq1337.online/',
      })
    ).toBe('https://api.skilliq1337.online/api/learning/complete-lesson');

    expect(() =>
      resolveApiUrl('/api/learning/complete-lesson', {
        protocol: 'http:',
        origin: 'http://127.0.0.1:49152',
        isElectron: true,
        isDev: false,
        configuredBaseUrl: '',
      })
    ).toThrowError(ApiClientError);

    try {
      resolveApiUrl('/api/youtube/status', {
        protocol: 'http:',
        origin: 'http://127.0.0.1:49152',
        isElectron: true,
        isDev: false,
        configuredBaseUrl: '',
      });
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      expect((err as ApiClientError).code).toBe('API_BASE_URL_MISSING');
    }
  });

  it('rejects insecure or malformed backend URLs in packaged Electron mode', () => {
    for (const badUrl of [
      'file:///app/api',
      'http://api.skilliq1337.online',
      'http://localhost:3000',
      'javascript:alert(1)',
      'https://user:pass@api.skilliq1337.online',
      'https://api.skilliq1337.online?token=secret',
      'not-a-url',
    ]) {
      expect(() =>
        validateApiBaseUrl(badUrl, { allowHttpLocalhost: false })
      ).toThrowError(ApiClientError);
    }
  });

  it('supports Electron and Web development environments with validated localhost overrides', () => {
    expect(
      resolveApiUrl('/api/youtube/playlist', {
        protocol: 'http:',
        origin: 'http://localhost:3000',
        isElectron: true,
        isDev: true,
      })
    ).toBe('http://localhost:3000/api/youtube/playlist');

    expect(
      resolveApiUrl('/api/reports', {
        protocol: 'http:',
        origin: 'http://localhost:5173',
        isElectron: false,
        isDev: true,
        configuredDevBaseUrl: 'http://127.0.0.1:3000',
      })
    ).toBe('http://127.0.0.1:3000/api/reports');
  });

  it('rejects non-/api paths and traversal attempts', () => {
    expect(() => normalizeApiEndpointPath('https://evil.example/api/health')).toThrowError(
      ApiClientError
    );
    expect(() => normalizeApiEndpointPath('//evil.example/api/health')).toThrowError(
      ApiClientError
    );
    expect(() => normalizeApiEndpointPath('/etc/passwd')).toThrowError(ApiClientError);
    expect(() => normalizeApiEndpointPath('/api/../secret')).toThrowError(ApiClientError);
  });

  it('attaches X-SKILLIQ-Client header in Electron and wraps HTTP & network failures consistently', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );

    await apiFetch('/api/youtube/status', {
      context: {
        protocol: 'file:',
        origin: 'file://',
        isElectron: true,
        isDev: false,
        configuredBaseUrl: 'https://backend.skilliq1337.online',
      },
      token: 'firebase-id-token',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchSpy.mock.calls[0];
    expect(calledUrl).toBe('https://backend.skilliq1337.online/api/youtube/status');
    const headers = (calledInit?.headers || {}) as Record<string, string>;
    expect(headers['X-SKILLIQ-Client']).toBe('skilliq-desktop');
    expect(headers.Authorization).toBe('Bearer firebase-id-token');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Sequential lock active' }), {
        status: 409,
        headers: { 'content-type': 'application/json' },
      })
    );

    await expect(
      apiRequestJson('/api/learning/complete-lesson', {
        method: 'POST',
        body: { lessonId: 'l2' },
        context: { protocol: 'https:', origin: 'https://www.skilliq1337.online', isElectron: false },
      })
    ).rejects.toMatchObject({
      name: 'ApiClientError',
      code: 'HTTP_ERROR',
      status: 409,
      message: 'Sequential lock active',
    });

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(
      apiRequestJson('/api/health', {
        context: { protocol: 'https:', origin: 'https://www.skilliq1337.online', isElectron: false },
      })
    ).rejects.toMatchObject({
      name: 'ApiClientError',
      code: 'NETWORK_ERROR',
    });
  });

  it('includes only validated trusted backend origins in Electron CSP connect-src', () => {
    expect(resolveTrustedConnectOrigin('https://api.skilliq1337.online/v1', false)).toBe(
      'https://api.skilliq1337.online'
    );
    expect(resolveTrustedConnectOrigin('https://*.evil.com', false)).toBeNull();
    expect(resolveTrustedConnectOrigin('http://insecure.example', false)).toBeNull();

    const csp = buildDesktopCsp(false, 'https://api.skilliq1337.online');
    expect(csp).toContain('https://api.skilliq1337.online');
    expect(csp).not.toContain('connect-src *');
  });

  it('enforces strict non-wildcard backend CORS allowlisting without trusting X-SKILLIQ-Client or null/file:// origins', () => {
    const allowedApp = evaluateApiCors({
      originHeader: 'https://www.skilliq1337.online',
      isDev: false,
      appUrl: 'https://www.skilliq1337.online',
      method: 'POST',
    });
    expect(allowedApp.allowed).toBe(true);
    expect(allowedApp.allowOriginHeader).toBe('https://www.skilliq1337.online');

    // Packaged Electron loopback HTTP origin is reflected without wildcard
    const desktopLoopback = evaluateApiCors({
      originHeader: 'http://127.0.0.1:49152',
      method: 'POST',
      isDev: false,
      appUrl: 'https://www.skilliq1337.online',
    });
    expect(desktopLoopback.allowed).toBe(true);
    expect(desktopLoopback.allowOriginHeader).toBe('http://127.0.0.1:49152');

    // Origin: null and file:// are rejected even if X-SKILLIQ-Client header is spoofed
    const nullWithHeader = evaluateApiCors({
      originHeader: 'null',
      clientHeader: 'skilliq-desktop',
      requestHeadersHeader: 'content-type, authorization, x-skilliq-client',
      method: 'OPTIONS',
      isDev: false,
      appUrl: 'https://www.skilliq1337.online',
    });
    expect(nullWithHeader.allowed).toBe(false);

    const fileOrigin = evaluateApiCors({
      originHeader: 'file://',
      clientHeader: 'skilliq-desktop',
      method: 'POST',
      isDev: false,
      appUrl: 'https://www.skilliq1337.online',
    });
    expect(fileOrigin.allowed).toBe(false);

    const untrustedSite = evaluateApiCors({
      originHeader: 'https://attacker.example',
      clientHeader: 'skilliq-desktop',
      method: 'POST',
      isDev: false,
      appUrl: 'https://www.skilliq1337.online',
    });
    expect(untrustedSite.allowed).toBe(false);
    expect(untrustedSite.allowOriginHeader).toBeNull();
  });
});
