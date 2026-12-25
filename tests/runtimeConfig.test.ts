import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isGoogleAiStudioEnvironment,
  resolvePublicCertificateVerificationUrl,
  validateDesktopRuntimeConfig,
  validatePublicAppUrl,
} from '../src/lib/runtimeConfig.ts';

describe('Phase 5 — Certificate Verification URLs, Config Validation & Storage Hygiene', () => {
  it('generates public HTTPS certificate verification links in Electron when VITE_PUBLIC_APP_URL is configured and preserves Web links', () => {
    const packagedResult = resolvePublicCertificateVerificationUrl('SKQ-2026-CERT1', {
      protocol: 'http:',
      origin: 'http://127.0.0.1:28473',
      isElectron: true,
      isDev: false,
      configuredPublicAppUrl: 'https://skilliq1337.online/',
    });
    expect(packagedResult).toEqual({
      ok: true,
      url: 'https://skilliq1337.online/?verify=SKQ-2026-CERT1',
      source: 'public_app_url',
    });

    const webDefault = resolvePublicCertificateVerificationUrl('SKQ-2026-CERT2', {
      protocol: 'https:',
      origin: 'https://www.skilliq1337.online',
      isElectron: false,
      isDev: false,
      configuredPublicAppUrl: '',
    });
    expect(webDefault).toEqual({
      ok: true,
      url: 'https://www.skilliq1337.online/?verify=SKQ-2026-CERT2',
      source: 'web_origin',
    });
  });

  it('disables desktop certificate sharing cleanly when VITE_PUBLIC_APP_URL is missing or points to loopback/http/private hosts', () => {
    const missingInElectron = resolvePublicCertificateVerificationUrl('SKQ-2026-CERT1', {
      protocol: 'http:',
      origin: 'http://127.0.0.1:28473',
      isElectron: true,
      isDev: false,
      configuredPublicAppUrl: '',
    });
    expect(missingInElectron.ok).toBe(false);
    if (!missingInElectron.ok) {
      expect(missingInElectron.errorCode).toBe('PUBLIC_APP_URL_MISSING');
      expect(missingInElectron.error).toContain('VITE_PUBLIC_APP_URL');
    }

    for (const invalidUrl of [
      'http://skilliq1337.online',
      'https://127.0.0.1:28473',
      'https://localhost:3000',
      'https://10.0.0.5',
      'https://192.168.1.10',
      'https://172.16.0.4',
      'https://app.local',
      'https://internal.internal',
      'https://user:pass@skilliq1337.online',
      'https://skilliq1337.online?x=1',
      'file:///app/index.html',
      'https://*.skilliq1337.online',
    ]) {
      const res = validatePublicAppUrl(invalidUrl);
      expect(res.ok).toBe(false);
    }

    const unsafeDesktop = resolvePublicCertificateVerificationUrl('SKQ-2026-CERT1', {
      protocol: 'http:',
      origin: 'http://127.0.0.1:28473',
      isElectron: true,
      isDev: false,
      configuredPublicAppUrl: 'http://127.0.0.1:28473',
    });
    expect(unsafeDesktop.ok).toBe(false);
  });

  it('detects missing or invalid packaged build configuration before a learning session starts', () => {
    const missingApi = validateDesktopRuntimeConfig({
      protocol: 'http:',
      origin: 'http://127.0.0.1:28473',
      isElectron: true,
      isDev: false,
      configuredApiBaseUrl: '',
      configuredGoogleOAuthClientId: '',
      configuredPublicAppUrl: '',
    });
    expect(missingApi.isPackagedDesktop).toBe(true);
    expect(missingApi.readyForLearningSession).toBe(false);
    expect(missingApi.googleOAuthConfigured).toBe(false);
    expect(missingApi.publicShareConfigured).toBe(false);
    expect(missingApi.blockingError).toContain('VITE_API_BASE_URL');

    const loopbackApi = validateDesktopRuntimeConfig({
      protocol: 'http:',
      origin: 'http://127.0.0.1:28473',
      isElectron: true,
      isDev: false,
      configuredApiBaseUrl: 'https://127.0.0.1:3000',
      configuredGoogleOAuthClientId: '122781032523-abc123.apps.googleusercontent.com',
      configuredPublicAppUrl: 'https://skilliq1337.online',
    });
    expect(loopbackApi.readyForLearningSession).toBe(false);
    expect(loopbackApi.blockingError).toContain('VITE_API_BASE_URL');

    const validPackaged = validateDesktopRuntimeConfig({
      protocol: 'http:',
      origin: 'http://127.0.0.1:28473',
      isElectron: true,
      isDev: false,
      configuredApiBaseUrl: 'https://api.skilliq1337.online/',
      configuredGoogleOAuthClientId: '122781032523-abc123.apps.googleusercontent.com',
      configuredPublicAppUrl: 'https://skilliq1337.online/',
    });
    expect(validPackaged.readyForLearningSession).toBe(true);
    expect(validPackaged.apiBaseUrl).toBe('https://api.skilliq1337.online');
    expect(validPackaged.googleOAuthConfigured).toBe(true);
    expect(validPackaged.publicShareConfigured).toBe(true);
    expect(validPackaged.publicAppUrl).toBe('https://skilliq1337.online');
    expect(validPackaged.blockingError).toBeNull();
  });

  it('uses Firebase SDK persistence primitives cleanly and keeps server secrets out of VITE_ client variables', () => {
    const firebaseSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/firebase.ts'), 'utf8');
    expect(firebaseSrc).toContain('indexedDBLocalPersistence');
    expect(firebaseSrc).toContain('browserLocalPersistence');
    expect(firebaseSrc).toContain('persistentLocalCache');
    expect(firebaseSrc).toContain('experimentalAutoDetectLongPolling: true');
    expect(firebaseSrc).not.toContain('experimentalForceLongPolling: true');
    expect(firebaseSrc).toContain('enableNetwork');
    expect(firebaseSrc).not.toContain('refreshToken');

    const envExample = fs.readFileSync(path.resolve(process.cwd(), '.env.example'), 'utf8');
    expect(envExample).toContain('VITE_API_BASE_URL');
    expect(envExample).toContain('VITE_PUBLIC_APP_URL');
    expect(envExample).toContain('VITE_GOOGLE_OAUTH_CLIENT_ID');
    expect(envExample).toContain('DESKTOP_GOOGLE_OAUTH_CLIENT_ID');
    expect(envExample).toContain('DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET');
    expect(envExample).not.toContain('VITE_GOOGLE_OAUTH_CLIENT_SECRET');
    expect(envExample).not.toContain('VITE_DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET');
    expect(envExample).not.toContain('VITE_YOUTUBE_API_KEY');
  });

  it('allows Admin Desktop Welcome preview strictly inside Google AI Studio and never on public Web or Electron', () => {
    expect(
      isGoogleAiStudioEnvironment({
        hostname: 'ais-dev-icafomnqbuiajvpjup6uhf-1027513651557.europe-west2.run.app',
        isElectron: false,
      })
    ).toBe(true);
    expect(
      isGoogleAiStudioEnvironment({
        hostname: 'ais-pre-icafomnqbuiajvpjup6uhf-1027513651557.europe-west2.run.app',
        isElectron: false,
      })
    ).toBe(true);
    expect(
      isGoogleAiStudioEnvironment({
        hostname: 'example.usercontent.goog',
        isElectron: false,
      })
    ).toBe(true);
    expect(
      isGoogleAiStudioEnvironment({
        hostname: 'aistudio.google.com',
        isElectron: false,
      })
    ).toBe(true);

    // Public production web domains & Electron must return false
    expect(
      isGoogleAiStudioEnvironment({
        hostname: 'www.skilliq1337.online',
        isElectron: false,
      })
    ).toBe(false);
    expect(
      isGoogleAiStudioEnvironment({
        hostname: 'skilliq.vercel.app',
        isElectron: false,
      })
    ).toBe(false);
    expect(
      isGoogleAiStudioEnvironment({
        hostname: 'ais-dev-icafomnqbuiajvpjup6uhf-1027513651557.europe-west2.run.app',
        isElectron: true,
      })
    ).toBe(false);
  });
});
