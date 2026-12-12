import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ElectronOfflineQueueStore,
  OFFLINE_QUEUE_FILENAME,
  writeAtomicFileWithRetrySync,
} from '../electron/offlineQueueStore.ts';
import {
  PACKAGED_LOOPBACK_PORT,
  resolveLoopbackAssetPath,
  startLoopbackAssetServer,
  type LoopbackAssetServerInstance,
} from '../electron/loopbackServer.ts';
import {
  buildDesktopCsp,
  clampWindowBounds,
  isAllowedExternalUrl,
  isAllowedNavigationOrigin,
  validateIpcSender,
} from '../electron/security.ts';
import {
  buildGoogleAuthorizeUrl,
  buildLoopbackRedirectUri,
  generateOAuthRandomToken,
  generatePkcePair,
  validateGoogleIdTokenClaims,
  validateOAuthCallbackRequest,
  verifyPkceChallenge,
} from '../electron/oauth.ts';
import {
  inspectWindowsAppUpdateTrust,
  validateUpdateMetadata,
} from '../electron/updater.ts';
import {
  resolvePublicCertificateVerificationUrl,
  validateDesktopRuntimeConfig,
} from '../src/lib/runtimeConfig.ts';
import {
  clearChannelManifestCache,
  resolvePermanentDownloadRequest,
} from '../src/lib/downloadResolver.ts';
import {
  resolveDownloadAssetFromChannelManifest,
  type ChannelReleaseManifest,
} from '../packages/release-contracts/src/index.ts';
import {
  runGenerateAliasManifest,
  runGenerateManifest,
  runVerifyChecksums,
} from '../scripts/release-tools.mjs';

const VALID_SHA512 = `${'B'.repeat(86)}==`;

const tempDirs: string[] = [];
const activeServers: LoopbackAssetServerInstance[] = [];

afterEach(async () => {
  clearChannelManifestCache();
  while (activeServers.length > 0) {
    await activeServers.pop()!.close();
  }
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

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

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
}

function createFakeMultiArchReleaseDir(
  dir: string,
  version: string,
  channel: 'latest' | 'beta' | 'alpha',
  perArchWindows = false
) {
  const sha512 = (buf: Buffer) => crypto.createHash('sha512').update(buf).digest('base64');

  if (perArchWindows) {
    const winX64 = `SKILLIQ-Desktop-Setup-${version}-x64.exe`;
    const winArm = `SKILLIQ-Desktop-Setup-${version}-arm64.exe`;
    const winX64Buf = Buffer.from(`win-x64-${version}`);
    const winArmBuf = Buffer.from(`win-arm64-${version}`);
    fs.writeFileSync(path.join(dir, winX64), winX64Buf);
    fs.writeFileSync(path.join(dir, winArm), winArmBuf);
    fs.writeFileSync(
      path.join(dir, `${channel}.yml`),
      `version: ${version}\nfiles:\n  - url: ${winX64}\n    sha512: ${sha512(winX64Buf)}\n    size: ${winX64Buf.length}\n  - url: ${winArm}\n    sha512: ${sha512(winArmBuf)}\n    size: ${winArmBuf.length}\n`
    );
  } else {
    const winFile = `SKILLIQ-Desktop-Setup-${version}.exe`;
    const winBuf = Buffer.from(`win-universal-${version}`);
    fs.writeFileSync(path.join(dir, winFile), winBuf);
    fs.writeFileSync(
      path.join(dir, `${channel}.yml`),
      `version: ${version}\nfiles:\n  - url: ${winFile}\n    sha512: ${sha512(winBuf)}\n    size: ${winBuf.length}\n`
    );
  }

  const macX64 = `SKILLIQ-Desktop-${version}-x64.dmg`;
  const macArm = `SKILLIQ-Desktop-${version}-arm64.dmg`;
  const linX64 = `SKILLIQ-Desktop-${version}-x64.AppImage`;
  const linArm = `SKILLIQ-Desktop-${version}-arm64.AppImage`;
  const macX64Buf = Buffer.from(`mac-x64-${version}`);
  const macArmBuf = Buffer.from(`mac-arm64-${version}`);
  const linX64Buf = Buffer.from(`lin-x64-${version}`);
  const linArmBuf = Buffer.from(`lin-arm64-${version}`);
  fs.writeFileSync(path.join(dir, macX64), macX64Buf);
  fs.writeFileSync(path.join(dir, macArm), macArmBuf);
  fs.writeFileSync(path.join(dir, linX64), linX64Buf);
  fs.writeFileSync(path.join(dir, linArm), linArmBuf);

  fs.writeFileSync(
    path.join(dir, `${channel}-mac.yml`),
    `version: ${version}\nfiles:\n  - url: ${macX64}\n    sha512: ${sha512(macX64Buf)}\n    size: ${macX64Buf.length}\n  - url: ${macArm}\n    sha512: ${sha512(macArmBuf)}\n    size: ${macArmBuf.length}\n`
  );
  fs.writeFileSync(
    path.join(dir, `${channel}-linux.yml`),
    `version: ${version}\nfiles:\n  - url: ${linX64}\n    sha512: ${sha512(linX64Buf)}\n    size: ${linX64Buf.length}\n  - url: ${linArm}\n    sha512: ${sha512(linArmBuf)}\n    size: ${linArmBuf.length}\n`
  );

  runGenerateManifest({
    dir,
    version,
    channel,
    gitTag: `v${version}`,
    gitCommit: 'phase6-qa-commit',
  });
}

describe('Phase 6 — Windows Runtime QA & Packaging Verification', () => {
  it('validates multi-resolution Windows icon.ico entries and NSIS/Authenticode builder config', () => {
    const root = process.cwd();
    const ico = fs.readFileSync(path.join(root, 'build-resources/icon.ico'));

    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    const entryCount = ico.readUInt16LE(4);
    expect(entryCount).toBeGreaterThanOrEqual(6);

    const dimensions: number[] = [];
    for (let i = 0; i < entryCount; i += 1) {
      const off = 6 + i * 16;
      const w = ico[off] === 0 ? 256 : ico[off];
      const h = ico[off + 1] === 0 ? 256 : ico[off + 1];
      const bpp = ico.readUInt16LE(off + 6);
      const size = ico.readUInt32LE(off + 8);
      const imgOffset = ico.readUInt32LE(off + 12);

      expect(w).toBe(h);
      expect(bpp).toBeGreaterThanOrEqual(24);
      expect(size).toBeGreaterThan(0);
      expect(imgOffset + size).toBeLessThanOrEqual(ico.length);
      dimensions.push(w);
    }
    expect(dimensions).toContain(16);
    expect(dimensions).toContain(32);
    expect(dimensions).toContain(48);
    expect(dimensions).toContain(256);

    const builderYml = fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8');
    expect(builderYml).toContain('appId: edu.skilliq.desktop');
    expect(builderYml).toContain('icon: build-resources/icon.ico');
    expect(builderYml).toContain('verifyUpdateCodeSignature: true');
    expect(builderYml).toContain('- sha256');
    expect(builderYml).toContain('unicode: true');
    expect(builderYml).toContain('deleteAppDataOnUninstall: false');
    expect(builderYml).toContain('oneClick: false');
    expect(builderYml).toContain('perMachine: false');
    expect(builderYml).toContain('allowToChangeInstallationDirectory: true');
    expect(builderYml).toContain('createDesktopShortcut: true');
    expect(builderYml).toContain('createStartMenuShortcut: true');
    expect(builderYml).toContain('- x64');
    expect(builderYml).toContain('- arm64');
    expect(builderYml).toContain('!**/*.pfx');
    expect(builderYml).toContain('!**/*.p12');

    const releaseYml = fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8');
    expect(releaseYml).toContain('Get-AuthenticodeSignature');
    expect(releaseYml).toContain('publisherName');
    expect(releaseYml).toContain('CSC_LINK');
    expect(releaseYml).toContain('CSC_KEY_PASSWORD');
    expect(releaseYml).toContain("CSC_IDENTITY_AUTO_DISCOVERY: 'false'");
    expect(releaseYml).not.toContain('Missing Windows code-signing secrets');
    expect(releaseYml).not.toContain('Missing repository variable VITE_PUBLIC_APP_URL');
    expect(releaseYml).not.toContain('Missing repository variable VITE_GOOGLE_OAUTH_CLIENT_ID');

    const winQaYml = fs.readFileSync(
      path.join(root, '.github/workflows/windows-internal-qa.yml'),
      'utf8'
    );
    expect(winQaYml).toContain('workflow_dispatch:');
    expect(winQaYml).toContain('contents: read');
    expect(winQaYml).not.toContain('contents: write');
    expect(winQaYml).toContain('runs-on: windows-latest');
    expect(winQaYml).toContain('bun install --frozen-lockfile');
    expect(winQaYml).toContain('--win nsis --x64 --publish never');
    expect(winQaYml).toContain('--win nsis --arm64 --publish never');
    expect(winQaYml).toContain('retention-days: 7');
    expect(winQaYml).not.toMatch(/gh\s+release/i);

    const psRunner = fs.readFileSync(path.join(root, 'scripts/windows-qa-runner.ps1'), 'utf8');
    expect(psRunner).toContain('Get-AuthenticodeSignature');
    expect(psRunner).toContain('SKILLIQ QA Test José');
    expect(psRunner).toContain('http://127.0.0.1:28473/');
    expect(psRunner).toContain('offline-progress-queue.v1.json');
  });

  it('enforces Windows Authenticode publisher trust verification and never relies on unsigned checksums alone', () => {
    expect(inspectWindowsAppUpdateTrust('')).toMatchObject({ trusted: false, publishers: [] });
    expect(inspectWindowsAppUpdateTrust('provider: github\nowner: skilliq1337\nrepo: skilliq\n')).toMatchObject({
      trusted: false,
      publishers: [],
    });
    expect(inspectWindowsAppUpdateTrust('publisherName: []\n')).toMatchObject({
      trusted: false,
      publishers: [],
    });

    const singlePublisher = inspectWindowsAppUpdateTrust(
      'provider: github\nowner: skilliq1337\nrepo: skilliq\npublisherName: "CN=SKILLIQ, O=SKILLIQ, C=US"\n'
    );
    expect(singlePublisher).toEqual({
      trusted: true,
      publishers: ['CN=SKILLIQ, O=SKILLIQ, C=US'],
    });

    const listPublisher = inspectWindowsAppUpdateTrust(
      'provider: github\npublisherName:\n  - "SKILLIQ Inc."\n  - "SKILLIQ"\n'
    );
    expect(listPublisher).toEqual({
      trusted: true,
      publishers: ['SKILLIQ Inc.', 'SKILLIQ'],
    });

    // Dual-arch Windows installer validates cleanly for both x64 and arm64 with valid SHA-512
    const winCandidate = {
      version: '1.1.0',
      files: [{ url: 'SKILLIQ-Desktop-Setup-1.1.0.exe', sha512: VALID_SHA512, size: 80_000_000 }],
    };
    expect(validateUpdateMetadata('1.0.0', winCandidate, 'latest', 'x64').ok).toBe(true);
    expect(validateUpdateMetadata('1.0.0', winCandidate, 'latest', 'arm64').ok).toBe(true);

    // Non-HTTPS or tampered file path rejected cleanly
    expect(
      validateUpdateMetadata(
        '1.0.0',
        {
          version: '1.1.0',
          files: [{ url: 'http://cdn.example/SKILLIQ-Desktop-Setup-1.1.0.exe', sha512: VALID_SHA512 }],
        },
        'latest',
        'x64'
      ).ok
    ).toBe(false);
  });

  it('retries transient Windows EPERM/EBUSY file locks during atomic persistence and cleans temp files on failure', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-win-José-'));
    tempDirs.push(tempDir);
    const targetFile = path.join(tempDir, OFFLINE_QUEUE_FILENAME);

    let attempts = 0;
    writeAtomicFileWithRetrySync(targetFile, '{"ok":1}', {
      maxAttempts: 4,
      retryDelayMs: 0,
      renameImpl: (oldPath, newPath) => {
        attempts += 1;
        if (attempts < 3) {
          const err = new Error('EPERM: operation not permitted, rename') as NodeJS.ErrnoException;
          err.code = attempts === 1 ? 'EPERM' : 'EBUSY';
          throw err;
        }
        fs.renameSync(oldPath, newPath);
      },
    });
    expect(attempts).toBe(3);
    expect(fs.readFileSync(targetFile, 'utf8')).toBe('{"ok":1}');
    expect(fs.readdirSync(tempDir).filter((f) => f.includes('.tmp.'))).toHaveLength(0);

    // Exhaustive failure cleans temporary file and rethrows cleanly
    expect(() =>
      writeAtomicFileWithRetrySync(targetFile, '{"ok":2}', {
        maxAttempts: 2,
        retryDelayMs: 0,
        renameImpl: () => {
          const err = new Error('EACCES: permission denied') as NodeJS.ErrnoException;
          err.code = 'EACCES';
          throw err;
        },
      })
    ).toThrow(/EACCES/);
    expect(fs.readdirSync(tempDir).filter((f) => f.includes('.tmp.'))).toHaveLength(0);

    // Unicode directory store persistence survives instance restart
    const store = new ElectronOfflineQueueStore(targetFile);
    await store.enqueueForUid('uid-win-1', {
      id: 'uid-win-1_lesson-w1',
      userId: 'uid-win-1',
      courseId: 'course-win',
      lessonId: 'lesson-w1',
      lastPositionSeconds: 95,
      watchedSeconds: 95,
      watchedPercent: 60,
      completed: false,
      updatedAt: '2026-12-08T09:00:00.000Z',
    });
    const reopened = new ElectronOfflineQueueStore(targetFile);
    const readBack = await reopened.readForUid('uid-win-1');
    expect(readBack).toHaveLength(1);
    expect(readBack[0].watchedSeconds).toBe(95);
  });

  it('blocks Windows case-insensitive /API paths, backslash traversal, and measures Node loopback asset server latency', async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-win-loopback-'));
    tempDirs.push(rootDir);
    const distDir = path.join(rootDir, 'dist');
    fs.mkdirSync(path.join(distDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><html><body>SKILLIQ</body></html>');
    fs.writeFileSync(path.join(distDir, 'assets', 'main.js'), 'console.log("ok");');
    fs.writeFileSync(
      path.join(distDir, 'desktop-runtime.json'),
      JSON.stringify({ apiBaseUrl: 'https://api.skilliq1337.online' })
    );
    fs.writeFileSync(path.join(rootDir, 'win-secret.txt'), 'SHOULD_NOT_LEAK');

    const csp = buildDesktopCsp(false, 'https://api.skilliq1337.online');
    const t0 = performance.now();
    const server = await startLoopbackAssetServer({ distDir, csp, port: 0 });
    const coldBindMs = performance.now() - t0;
    activeServers.push(server);

    expect(server.host).toBe('127.0.0.1');
    expect(PACKAGED_LOOPBACK_PORT).toBe(28473);
    expect(coldBindMs).toBeLessThan(1000);

    // Windows NTFS case-insensitive checks & backslash traversal guards
    for (const badPath of [
      '/API/health',
      '/Api/courses',
      '/DESKTOP-RUNTIME.JSON',
      '/..%5cwin-secret.txt',
      '/assets\\..\\..\\win-secret.txt',
      '/.GIT/config',
    ]) {
      const res = await rawHttpRequest({
        port: server.port,
        path: badPath,
        headers: { Host: `127.0.0.1:${server.port}` },
      });
      expect([400, 403, 404]).toContain(res.status);
      expect(res.body).not.toContain('SHOULD_NOT_LEAK');
      expect(res.body).not.toContain('api.skilliq1337.online');
    }

    // Disallow localhost, [::1], 0.0.0.0 Host headers
    for (const badHost of [`localhost:${server.port}`, `[::1]:${server.port}`, `0.0.0.0:${server.port}`]) {
      const res = await rawHttpRequest({
        port: server.port,
        path: '/',
        headers: { Host: badHost },
      });
      expect(res.status).toBe(403);
    }

    // Verify helper directly with Windows-like URL sequences
    expect(resolveLoopbackAssetPath(fs.realpathSync(distDir), '/assets/main.js').ok).toBe(true);
    expect(resolveLoopbackAssetPath(fs.realpathSync(distDir), '/API/admin').ok).toBe(false);

    // Measure 25 sequential static requests cleanly (reported strictly as Node loopback latency)
    const reqStart = performance.now();
    for (let i = 0; i < 25; i += 1) {
      const res = await rawHttpRequest({
        port: server.port,
        path: i % 2 === 0 ? '/' : '/assets/main.js',
        headers: { Host: `127.0.0.1:${server.port}`, 'Sec-Fetch-Site': 'same-origin' },
      });
      expect(res.status).toBe(200);
    }
    const avgReqMs = (performance.now() - reqStart) / 25;
    expect(avgReqMs).toBeLessThan(100);
  });

  it('clamps Windows multi-monitor negative coordinates, DPI-scaled smaller workAreas, and enforces navigation/OAuth guards', () => {
    // Disconnected negative secondary monitor bounds get recentered cleanly onto primary Windows workArea
    const clampedNegative = clampWindowBounds(
      { x: -1920, y: -400, width: 1400, height: 900 },
      { x: 0, y: 0, width: 1280, height: 720 } // e.g. 1920x1080 at 150% DPI
    );
    expect(clampedNegative.x).toBeGreaterThanOrEqual(0);
    expect(clampedNegative.y).toBeGreaterThanOrEqual(0);
    expect(clampedNegative.width).toBe(1280);
    expect(clampedNegative.height).toBe(720);

    // IPC, external URL, and navigation restrictions
    const allowedOrigin = `http://127.0.0.1:${PACKAGED_LOOPBACK_PORT}`;
    expect(validateIpcSender(`${allowedOrigin}/#/dashboard`, [allowedOrigin], true)).toBe(true);
    expect(validateIpcSender('file:///C:/Program%20Files/SKILLIQ/index.html', [allowedOrigin], true)).toBe(false);
    expect(isAllowedNavigationOrigin(`${allowedOrigin}/explore`, [allowedOrigin], true)).toBe(true);
    expect(isAllowedNavigationOrigin('https://evil.example', [allowedOrigin], true)).toBe(false);
    expect(isAllowedExternalUrl('https://www.skilliq1337.online')).toBe(true);
    expect(isAllowedExternalUrl('file:///C:/Windows/System32/cmd.exe')).toBe(false);
    expect(isAllowedExternalUrl('ms-msdt:id')).toBe(false);

    // OAuth loopback + PKCE + expiry
    const clientId = '122781032523-winqa123.apps.googleusercontent.com';
    const { codeVerifier, codeChallenge } = generatePkcePair();
    expect(verifyPkceChallenge(codeVerifier, codeChallenge)).toBe(true);
    const state = generateOAuthRandomToken(24);
    const nonce = generateOAuthRandomToken(24);
    const redirectUri = buildLoopbackRedirectUri(54321);
    const authUrl = buildGoogleAuthorizeUrl({ clientId, redirectUri, state, nonce, codeChallenge });
    expect(authUrl).toContain('code_challenge_method=S256');

    expect(
      validateOAuthCallbackRequest({
        method: 'GET',
        requestUrl: `/oauth/google/callback?state=${encodeURIComponent(state)}&code=valid-auth-code-1234`,
        hostHeader: '127.0.0.1:54321',
        expectedPort: 54321,
        expectedState: state,
        expiresAtMs: 2000,
        nowMs: 1500,
      })
    ).toEqual({ ok: true, code: 'valid-auth-code-1234' });

    expect(
      validateOAuthCallbackRequest({
        method: 'GET',
        requestUrl: `/oauth/google/callback?state=${encodeURIComponent(state)}&code=valid-auth-code-1234`,
        hostHeader: '127.0.0.1:54321',
        expectedPort: 54321,
        expectedState: state,
        expiresAtMs: 1000,
        nowMs: 1500,
      })
    ).toMatchObject({ ok: false, errorCode: 'STATE_EXPIRED' });

    const validJwt = makeFakeJwt({
      iss: 'https://accounts.google.com',
      aud: clientId,
      nonce,
      sub: 'win-user-sub-1',
      exp: Math.floor(Date.now() / 1000) + 300,
    });
    expect(validateGoogleIdTokenClaims(validJwt, nonce, clientId).sub).toBe('win-user-sub-1');
  });

  it('resolves Windows x64 + ARM64 permanent download aliases safely across latest, beta, and alpha and protects desktop verification URLs', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-win-aliases-'));
    tempDirs.push(tmpDir);

    createFakeMultiArchReleaseDir(tmpDir, '1.0.0', 'latest', false);
    createFakeMultiArchReleaseDir(tmpDir, '1.1.0-beta.1', 'beta', true);
    createFakeMultiArchReleaseDir(tmpDir, '1.2.0-alpha.1', 'alpha', false);

    runVerifyChecksums({ dir: tmpDir, requireAllPlatforms: true });
    runGenerateAliasManifest({ dir: tmpDir, channel: 'latest', version: '1.0.0', gitTag: 'v1.0.0' });
    runGenerateAliasManifest({ dir: tmpDir, channel: 'beta', version: '1.1.0-beta.1', gitTag: 'v1.1.0-beta.1' });
    runGenerateAliasManifest({ dir: tmpDir, channel: 'alpha', version: '1.2.0-alpha.1', gitTag: 'v1.2.0-alpha.1' });

    const latestWinX64 = await resolvePermanentDownloadRequest('latest', 'windows-x64', { localManifestDir: tmpDir });
    const latestWinArm = await resolvePermanentDownloadRequest('latest', 'windows-arm64', { localManifestDir: tmpDir });
    expect(latestWinX64.ok).toBe(true);
    expect(latestWinArm.ok).toBe(true);
    if (latestWinX64.ok && latestWinArm.ok) {
      expect(latestWinX64.entry.assetFilename).toBe('SKILLIQ-Desktop-Setup-1.0.0.exe');
      expect(latestWinArm.entry.assetFilename).toBe('SKILLIQ-Desktop-Setup-1.0.0.exe');
      expect(latestWinX64.entry.downloadUrl).toBe(
        'https://github.com/skilliq1337/skilliq/releases/download/v1.0.0/SKILLIQ-Desktop-Setup-1.0.0.exe'
      );
    }

    const betaWinX64 = await resolvePermanentDownloadRequest('beta', 'windows-x64', { localManifestDir: tmpDir });
    const betaWinArm = await resolvePermanentDownloadRequest('beta', 'windows-arm64', { localManifestDir: tmpDir });
    expect(betaWinX64.ok && betaWinX64.entry.assetFilename).toBe('SKILLIQ-Desktop-Setup-1.1.0-beta.1-x64.exe');
    expect(betaWinArm.ok && betaWinArm.entry.assetFilename).toBe('SKILLIQ-Desktop-Setup-1.1.0-beta.1-arm64.exe');

    const alphaWinArm = await resolvePermanentDownloadRequest('alpha', 'windows-arm64', { localManifestDir: tmpDir });
    expect(alphaWinArm.ok && alphaWinArm.entry.assetFilename).toBe('SKILLIQ-Desktop-Setup-1.2.0-alpha.1.exe');

    // Open-redirect rejection in Windows manifest
    const badManifest = JSON.parse(
      fs.readFileSync(path.join(tmpDir, 'channel-manifest-latest.json'), 'utf8')
    ) as ChannelReleaseManifest;
    badManifest.targets['windows-x64'].downloadUrl = 'https://attacker.example/setup.exe';
    expect(resolveDownloadAssetFromChannelManifest(badManifest, 'latest', 'windows-x64')).toMatchObject({
      ok: false,
      status: 502,
    });

    // Desktop verification URL never falls back to http://127.0.0.1:28473 when VITE_PUBLIC_APP_URL is unset
    expect(
      resolvePublicCertificateVerificationUrl('CERT-WIN-123', {
        isElectron: true,
        isDev: false,
        protocol: 'http:',
        origin: 'http://127.0.0.1:28473',
        configuredPublicAppUrl: '',
      })
    ).toMatchObject({ ok: false, errorCode: 'PUBLIC_APP_URL_MISSING' });

    expect(
      resolvePublicCertificateVerificationUrl('CERT-WIN-123', {
        isElectron: true,
        isDev: false,
        protocol: 'http:',
        origin: 'http://127.0.0.1:28473',
        configuredPublicAppUrl: 'https://www.skilliq1337.online',
      })
    ).toEqual({
      ok: true,
      url: 'https://www.skilliq1337.online/?verify=CERT-WIN-123',
      source: 'public_app_url',
    });

    expect(
      validateDesktopRuntimeConfig({
        isElectron: true,
        isDev: false,
        protocol: 'http:',
        origin: 'http://127.0.0.1:28473',
        configuredApiBaseUrl: 'https://api.skilliq1337.online',
        configuredPublicAppUrl: 'https://www.skilliq1337.online',
        configuredGoogleOAuthClientId: '122781032523-winqa123.apps.googleusercontent.com',
      }).readyForLearningSession
    ).toBe(true);
  });

  it('loads CommonJS electron-updater via createRequire and uses CommonJS preload.cjs for sandboxed BrowserWindow', () => {
    const root = process.cwd();
    const mainTs = fs.readFileSync(path.join(root, 'electron/main.ts'), 'utf8');
    const preloadCts = fs.readFileSync(path.join(root, 'electron/preload.cts'), 'utf8');
    const electronTsconfig = fs.readFileSync(path.join(root, 'electron/tsconfig.json'), 'utf8');

    expect(mainTs).not.toMatch(/import\s*\{[^}]*\}\s*from\s*['"]electron-updater['"]/);
    expect(mainTs).toContain("createRequire(import.meta.url)");
    expect(mainTs).toContain("require('electron-updater')");
    expect(mainTs).toContain("preload: path.join(__dirname, 'preload.cjs')");

    expect(preloadCts).toContain("contextBridge.exposeInMainWorld('skilliqDesktop', api)");
    expect(electronTsconfig).toContain('./**/*.cts');
  });
});
