import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getMimeTypeForPath,
  isValidLoopbackHostHeader,
  PACKAGED_LOOPBACK_PORT,
  resolveLoopbackAssetPath,
  startLoopbackAssetServer,
  type LoopbackAssetServerInstance,
} from '../electron/loopbackServer.ts';
import { buildDesktopCsp } from '../electron/security.ts';

function rawHttpRequest(options: {
  port: number;
  method?: string;
  path: string;
  headers?: Record<string, string>;
}): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: options.port,
        method: options.method || 'GET',
        path: options.path,
        headers: options.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function createTempDistFixture(): {
  rootDir: string;
  distDir: string;
  outsideSecretPath: string;
} {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-loopback-test-'));
  const distDir = path.join(rootDir, 'dist');
  fs.mkdirSync(path.join(distDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'img'), { recursive: true });
  fs.mkdirSync(path.join(distDir, 'fonts'), { recursive: true });

  fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><html><body>SKILLIQ</body></html>', 'utf8');
  fs.writeFileSync(path.join(distDir, 'assets', 'app-abc123.js'), 'console.log("skilliq");', 'utf8');
  fs.writeFileSync(path.join(distDir, 'assets', 'app-abc123.css'), 'body { color: #0b1120; }', 'utf8');
  fs.writeFileSync(path.join(distDir, 'img', 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  fs.writeFileSync(path.join(distDir, 'fonts', 'inter.woff2'), Buffer.from('wOF2'));
  fs.writeFileSync(path.join(distDir, '.env'), 'SECRET_SHOULD_NOT_SERVE=1', 'utf8');
  fs.writeFileSync(
    path.join(distDir, 'desktop-runtime.json'),
    JSON.stringify({ apiBaseUrl: 'https://api.skilliq1337.online' }),
    'utf8'
  );

  const outsideSecretPath = path.join(rootDir, 'outside-secret.txt');
  fs.writeFileSync(outsideSecretPath, 'TOP_SECRET_OUTSIDE_DIST', 'utf8');

  try {
    fs.symlinkSync(outsideSecretPath, path.join(distDir, 'escape-link.txt'));
  } catch {
    // Symlink creation may be restricted in some environments; handled conditionally in tests
  }

  return { rootDir, distDir, outsideSecretPath };
}

const activeServers: LoopbackAssetServerInstance[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  while (activeServers.length > 0) {
    const srv = activeServers.pop()!;
    await srv.close();
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 5 — Stable Packaged Loopback Origin & Server Security', () => {
  it('binds deterministically to 127.0.0.1:28473 across restarts and refuses silent random-port fallback on conflict', async () => {
    const fixture = createTempDistFixture();
    tempDirs.push(fixture.rootDir);

    const csp = buildDesktopCsp(false, 'https://api.skilliq1337.online');

    // Launch #1 on stable documented port
    const launchOne = await startLoopbackAssetServer({ distDir: fixture.distDir, csp });
    expect(PACKAGED_LOOPBACK_PORT).toBe(28473);
    expect(launchOne.host).toBe('127.0.0.1');
    expect(launchOne.port).toBe(PACKAGED_LOOPBACK_PORT);
    expect(launchOne.origin).toBe(`http://127.0.0.1:${PACKAGED_LOOPBACK_PORT}`);
    await launchOne.close();

    // Launch #2 preserves exact identical Chromium origin so localStorage/IndexedDB continuity survives restarts
    const launchTwo = await startLoopbackAssetServer({ distDir: fixture.distDir, csp });
    activeServers.push(launchTwo);
    expect(launchTwo.origin).toBe(launchOne.origin);
    expect(launchTwo.port).toBe(PACKAGED_LOOPBACK_PORT);

    // Competing bind on the same port MUST fail explicitly instead of silently falling back to a random port
    await expect(
      startLoopbackAssetServer({ distDir: fixture.distDir, csp, port: PACKAGED_LOOPBACK_PORT })
    ).rejects.toThrow(/already in use|silent port fallback is disabled/i);

    await expect(
      startLoopbackAssetServer({ distDir: path.join(fixture.rootDir, 'does-not-exist'), port: 0 })
    ).rejects.toThrow();
  });

  it('validates Host headers, blocks cross-origin browser requests, and rejects non-GET/HEAD methods', async () => {
    const fixture = createTempDistFixture();
    tempDirs.push(fixture.rootDir);

    const server = await startLoopbackAssetServer({ distDir: fixture.distDir, port: 0 });
    activeServers.push(server);

    expect(isValidLoopbackHostHeader(`127.0.0.1:${server.port}`, server.port)).toBe(true);
    expect(isValidLoopbackHostHeader(`localhost:${server.port}`, server.port)).toBe(false);
    expect(isValidLoopbackHostHeader(`0.0.0.0:${server.port}`, server.port)).toBe(false);
    expect(isValidLoopbackHostHeader(`127.0.0.1:${server.port + 1}`, server.port)).toBe(false);

    const badHost = await rawHttpRequest({
      port: server.port,
      path: '/',
      headers: { Host: `localhost:${server.port}` },
    });
    expect(badHost.status).toBe(403);

    const evilHost = await rawHttpRequest({
      port: server.port,
      path: '/',
      headers: { Host: 'evil.example' },
    });
    expect(evilHost.status).toBe(403);

    const crossOriginOrigin = await rawHttpRequest({
      port: server.port,
      path: '/',
      headers: {
        Host: `127.0.0.1:${server.port}`,
        Origin: 'https://evil.example',
      },
    });
    expect(crossOriginOrigin.status).toBe(403);
    expect(crossOriginOrigin.headers['access-control-allow-origin']).toBeUndefined();

    const crossSiteFetch = await rawHttpRequest({
      port: server.port,
      path: '/assets/app-abc123.js',
      headers: {
        Host: `127.0.0.1:${server.port}`,
        'Sec-Fetch-Site': 'cross-site',
      },
    });
    expect(crossSiteFetch.status).toBe(403);

    const postMethod = await rawHttpRequest({
      port: server.port,
      method: 'POST',
      path: '/',
      headers: { Host: `127.0.0.1:${server.port}` },
    });
    expect(postMethod.status).toBe(405);
    expect(postMethod.headers.allow).toBe('GET, HEAD');
  });

  it('rejects path traversal, dotfiles, internal runtime files, /api/* paths, and symlink escapes', async () => {
    const fixture = createTempDistFixture();
    tempDirs.push(fixture.rootDir);

    const server = await startLoopbackAssetServer({ distDir: fixture.distDir, port: 0 });
    activeServers.push(server);

    const traversalPayloads = [
      '/../outside-secret.txt',
      '/%2e%2e/outside-secret.txt',
      '/assets/../../outside-secret.txt',
      '/..%5coutside-secret.txt',
      '/.env',
      '/desktop-runtime.json',
      '/api/health',
      '/assets/missing.js',
    ];

    for (const payload of traversalPayloads) {
      const res = await rawHttpRequest({
        port: server.port,
        path: payload,
        headers: { Host: `127.0.0.1:${server.port}` },
      });
      expect([400, 403, 404]).toContain(res.status);
      expect(res.body).not.toContain('TOP_SECRET_OUTSIDE_DIST');
      expect(res.body).not.toContain('SECRET_SHOULD_NOT_SERVE');
    }

    if (fs.existsSync(path.join(fixture.distDir, 'escape-link.txt'))) {
      const symlinkAttempt = resolveLoopbackAssetPath(
        fs.realpathSync(fixture.distDir),
        '/escape-link.txt'
      );
      expect(symlinkAttempt.ok).toBe(false);
    }
  });

  it('serves static assets with accurate MIME types, strict CSP on HTML, cache headers, and shuts down cleanly', async () => {
    const fixture = createTempDistFixture();
    tempDirs.push(fixture.rootDir);

    const csp = buildDesktopCsp(false, 'https://api.skilliq1337.online');
    const server = await startLoopbackAssetServer({ distDir: fixture.distDir, csp, port: 0 });
    activeServers.push(server);

    expect(getMimeTypeForPath('index.html')).toBe('text/html; charset=utf-8');
    expect(getMimeTypeForPath('app.js')).toBe('application/javascript; charset=utf-8');
    expect(getMimeTypeForPath('styles.css')).toBe('text/css; charset=utf-8');
    expect(getMimeTypeForPath('logo.png')).toBe('image/png');
    expect(getMimeTypeForPath('inter.woff2')).toBe('font/woff2');

    const htmlRes = await rawHttpRequest({
      port: server.port,
      path: '/',
      headers: {
        Host: `127.0.0.1:${server.port}`,
        'Sec-Fetch-Site': 'none',
      },
    });
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(htmlRes.headers['content-security-policy']).toBe(csp);
    expect(htmlRes.headers['cache-control']).toBe('no-store');
    expect(htmlRes.headers['x-frame-options']).toBe('DENY');
    expect(htmlRes.headers['x-content-type-options']).toBe('nosniff');
    expect(htmlRes.headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(htmlRes.headers['access-control-allow-origin']).toBeUndefined();
    expect(htmlRes.body).toContain('SKILLIQ');

    // SPA route reload serves index.html
    const spaRes = await rawHttpRequest({
      port: server.port,
      path: '/courses',
      headers: { Host: `127.0.0.1:${server.port}` },
    });
    expect(spaRes.status).toBe(200);
    expect(spaRes.headers['content-type']).toBe('text/html; charset=utf-8');

    const jsRes = await rawHttpRequest({
      port: server.port,
      path: '/assets/app-abc123.js',
      headers: {
        Host: `127.0.0.1:${server.port}`,
        'Sec-Fetch-Site': 'same-origin',
      },
    });
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers['content-type']).toBe('application/javascript; charset=utf-8');
    expect(jsRes.headers['cache-control']).toContain('immutable');
    expect(jsRes.headers['content-security-policy']).toBeUndefined();

    const headRes = await rawHttpRequest({
      port: server.port,
      method: 'HEAD',
      path: '/img/logo.png',
      headers: { Host: `127.0.0.1:${server.port}` },
    });
    expect(headRes.status).toBe(200);
    expect(headRes.headers['content-type']).toBe('image/png');
    expect(headRes.body).toBe('');

    const closedPort = server.port;
    await server.close();
    await expect(
      rawHttpRequest({
        port: closedPort,
        path: '/',
        headers: { Host: `127.0.0.1:${closedPort}` },
      })
    ).rejects.toThrow();
  });
});
