import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildDesktopCsp,
  clampWindowBounds,
  isAllowedExternalUrl,
  isAllowedNavigationOrigin,
  resolveScopedSecurityHeaders,
  shouldApplyDesktopCspHeader,
  validateIpcSender,
} from '../electron/security.ts';

describe('Electron Security Policy & Bounds Guard', () => {
  it('blocks unsafe protocols and private/metadata IPs on external links', () => {
    expect(isAllowedExternalUrl('https://www.youtube.com/watch?v=d56mG7DezGs')).toBe(true);
    expect(isAllowedExternalUrl('http://www.youtube.com')).toBe(false);
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedExternalUrl('https://localhost:3000')).toBe(false);
    expect(isAllowedExternalUrl('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isAllowedExternalUrl('https://192.168.1.1')).toBe(false);
  });

  it('validates navigation origins and IPC senders strictly against active HTTP/loopback origins', () => {
    const devOrigins = ['http://localhost:3000'];
    const packagedOrigins = ['http://127.0.0.1:49152'];

    expect(isAllowedNavigationOrigin('http://localhost:3000/dashboard', devOrigins, false)).toBe(true);
    expect(isAllowedNavigationOrigin('https://evil.example', devOrigins, false)).toBe(false);
    expect(isAllowedNavigationOrigin('http://127.0.0.1:49152/courses', packagedOrigins, true)).toBe(true);
    expect(isAllowedNavigationOrigin('http://127.0.0.1:9999/courses', packagedOrigins, true)).toBe(false);
    expect(isAllowedNavigationOrigin('file:///app/dist/index.html', packagedOrigins, true)).toBe(false);

    expect(validateIpcSender('http://localhost:3000', devOrigins, false)).toBe(true);
    expect(validateIpcSender('http://127.0.0.1:49152/', packagedOrigins, true)).toBe(true);
    expect(validateIpcSender('http://127.0.0.1:55555/', packagedOrigins, true)).toBe(false);
    expect(validateIpcSender('file:///app/dist/index.html', packagedOrigins, true)).toBe(false);
    expect(validateIpcSender('https://attacker.site', devOrigins, false)).toBe(false);
    expect(validateIpcSender(null, devOrigins, false)).toBe(false);
  });

  it('clamps off-screen window bounds inside primary display workArea including small screens', () => {
    const bounds = clampWindowBounds(
      { x: -5000, y: 5000, width: 280, height: 300 },
      { x: 0, y: 0, width: 1440, height: 900 }
    );
    expect(bounds.width).toBe(360);
    expect(bounds.height).toBe(540);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.y).toBeGreaterThanOrEqual(0);

    const compactScreen = clampWindowBounds(
      { x: 100, y: 100, width: 1200, height: 900 },
      { x: 0, y: 0, width: 390, height: 700 }
    );
    expect(compactScreen.width).toBe(390);
    expect(compactScreen.height).toBe(700);
    expect(compactScreen.x).toBe(0);
    expect(compactScreen.y).toBe(0);
  });

  it('enforces object-src none, frame-ancestors none, strict frame-src, and HTTPS img-src in CSP', () => {
    const csp = buildDesktopCsp(false, 'https://api.skilliq1337.online');
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("img-src 'self' data: blob: https:");
    expect(csp).toContain('https://www.youtube.com');
    expect(csp).toContain('https://api.skilliq1337.online');
    expect(csp).toContain("style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
    expect(csp).toContain("font-src 'self' https://fonts.gstatic.com data:");

    const indexHtml = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
    expect(indexHtml).toContain('fonts.googleapis.com/css2?');
    expect(indexHtml).toContain('Great+Vibes');
    expect(indexHtml).not.toMatch(/media=["']print["']/i);
    expect(indexHtml).not.toMatch(/\bonload=/i);
  });

  it('applies desktop CSP strictly to SKILLIQ loopback/dev documents and leaves third-party origins untouched', () => {
    const csp = buildDesktopCsp(false, 'https://api.skilliq1337.online');
    const devOrigins = ['http://localhost:3000'];
    const packagedOrigins = ['http://127.0.0.1:49152'];

    // Packaged loopback mainFrame document receives SKILLIQ CSP
    const packagedDoc = resolveScopedSecurityHeaders(
      {
        url: 'http://127.0.0.1:49152/',
        resourceType: 'mainFrame',
        responseHeaders: { 'content-security-policy': ['old-policy'] },
      },
      csp,
      packagedOrigins,
      true
    );
    expect(packagedDoc?.['Content-Security-Policy']).toEqual([csp]);
    expect(packagedDoc?.['content-security-policy']).toBeUndefined();
    expect(packagedDoc?.['X-Content-Type-Options']).toEqual(['nosniff']);

    // Dev server mainFrame document receives dev CSP
    expect(
      shouldApplyDesktopCspHeader(
        { url: 'http://localhost:3000/dashboard', resourceType: 'mainFrame' },
        devOrigins,
        false
      )
    ).toBe(true);

    // Subresources (scripts/xhr), wrong ports, and file:// paths do not get document CSP injected
    expect(
      shouldApplyDesktopCspHeader(
        { url: 'http://127.0.0.1:49152/assets/index.js', resourceType: 'script' },
        packagedOrigins,
        true
      )
    ).toBe(false);
    expect(
      shouldApplyDesktopCspHeader(
        { url: 'http://127.0.0.1:9999/', resourceType: 'mainFrame' },
        packagedOrigins,
        true
      )
    ).toBe(false);
    expect(
      shouldApplyDesktopCspHeader(
        { url: 'file:///opt/SKILLIQ/dist/index.html', resourceType: 'mainFrame' },
        packagedOrigins,
        true
      )
    ).toBe(false);

    // Third-party iframe & API responses (YouTube, Firebase, Google Auth) remain untouched
    for (const thirdPartyUrl of [
      'https://www.youtube.com/embed/d56mG7DezGs',
      'https://www.youtube-nocookie.com/embed/d56mG7DezGs',
      'https://skilliq1337school.firebaseapp.com/__/auth/iframe',
      'https://accounts.google.com/o/oauth2/v2/auth',
      'https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel',
    ]) {
      const headers = resolveScopedSecurityHeaders(
        {
          url: thirdPartyUrl,
          resourceType: 'subFrame',
          responseHeaders: { 'Content-Security-Policy': ["frame-ancestors 'self'"] },
        },
        csp,
        packagedOrigins,
        true
      );
      expect(headers).toBeUndefined();
    }
  });
});
