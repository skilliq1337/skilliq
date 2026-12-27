import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildPermanentDownloadPath,
  buildPermanentDownloadUrl,
  isChannelCompatibleWithVersionTag,
  parsePermanentDownloadParams,
  resolveDownloadAssetFromChannelManifest,
  type ChannelReleaseManifest,
} from '../packages/release-contracts/src/index.ts';
import { PERMANENT_DESKTOP_DOWNLOAD_ENDPOINTS } from '../src/shared/platforms.ts';
import {
  loadChannelReleaseManifest,
  resolvePermanentDownloadRequest,
} from '../src/lib/downloadResolver.ts';
import {
  runGenerateAliasManifest,
  runGenerateManifest,
} from '../scripts/release-tools.mjs';

function createFakeReleaseDir(dir: string, version: string, channel: 'latest' | 'beta' | 'alpha') {
  const sha512 = (buf: Buffer) => crypto.createHash('sha512').update(buf).digest('base64');

  const winFile = `SKILLIQ-Desktop-Setup-${version}.exe`;
  const macX64File = `SKILLIQ-Desktop-${version}-x64.dmg`;
  const macArmFile = `SKILLIQ-Desktop-${version}-arm64.dmg`;
  const linX64File = `SKILLIQ-Desktop-${version}-x64.AppImage`;
  const linArmFile = `SKILLIQ-Desktop-${version}-arm64.AppImage`;

  const winBuf = Buffer.from(`win-${version}`);
  const macX64Buf = Buffer.from(`mac-x64-${version}`);
  const macArmBuf = Buffer.from(`mac-arm64-${version}`);
  const linX64Buf = Buffer.from(`lin-x64-${version}`);
  const linArmBuf = Buffer.from(`lin-arm64-${version}`);

  fs.writeFileSync(path.join(dir, winFile), winBuf);
  fs.writeFileSync(path.join(dir, macX64File), macX64Buf);
  fs.writeFileSync(path.join(dir, macArmFile), macArmBuf);
  fs.writeFileSync(path.join(dir, linX64File), linX64Buf);
  fs.writeFileSync(path.join(dir, linArmFile), linArmBuf);

  fs.writeFileSync(
    path.join(dir, `${channel}.yml`),
    `version: ${version}\nfiles:\n  - url: ${winFile}\n    sha512: ${sha512(winBuf)}\n    size: ${winBuf.length}\n`
  );
  fs.writeFileSync(
    path.join(dir, `${channel}-mac.yml`),
    `version: ${version}\nfiles:\n  - url: ${macX64File}\n    sha512: ${sha512(macX64Buf)}\n    size: ${macX64Buf.length}\n  - url: ${macArmFile}\n    sha512: ${sha512(macArmBuf)}\n    size: ${macArmBuf.length}\n`
  );
  fs.writeFileSync(
    path.join(dir, `${channel}-linux.yml`),
    `version: ${version}\nfiles:\n  - url: ${linX64File}\n    sha512: ${sha512(linX64Buf)}\n    size: ${linX64Buf.length}\n  - url: ${linArmFile}\n    sha512: ${sha512(linArmBuf)}\n    size: ${linArmBuf.length}\n`
  );

  runGenerateManifest({
    dir,
    version,
    channel,
    gitTag: `v${version}`,
    gitCommit: 'deadbeef',
  });
}

describe('Release Aliases, Channel Manifest & Permanent Download URLs', () => {
  it('constructs permanent version-free download URLs across latest, beta, and alpha', () => {
    expect(buildPermanentDownloadPath('latest', 'windows-x64')).toBe('/downloads/latest/windows-x64');
    expect(buildPermanentDownloadPath('beta', 'macos-arm64')).toBe('/downloads/beta/macos-arm64');
    expect(buildPermanentDownloadPath('alpha', 'linux-arm64')).toBe('/downloads/alpha/linux-arm64');
    expect(
      buildPermanentDownloadUrl('latest', 'macos-x64', 'https://skilliq1337.online/')
    ).toBe('https://skilliq1337.online/downloads/latest/macos-x64');

    expect(PERMANENT_DESKTOP_DOWNLOAD_ENDPOINTS.latest['windows-arm64']).toBe(
      '/downloads/latest/windows-arm64'
    );
    expect(parsePermanentDownloadParams('latest', 'linux-x64').ok).toBe(true);
    expect(parsePermanentDownloadParams('nightly', 'linux-x64').ok).toBe(false);
    expect(parsePermanentDownloadParams('latest', 'solaris-sparc').ok).toBe(false);
  });

  it('enforces strict channel isolation across latest, beta, and alpha', () => {
    expect(isChannelCompatibleWithVersionTag('latest', 'v1.2.0')).toBe(true);
    expect(isChannelCompatibleWithVersionTag('latest', 'v1.2.0-beta.1')).toBe(false);
    expect(isChannelCompatibleWithVersionTag('latest', 'v1.2.0-alpha.1')).toBe(false);
    expect(isChannelCompatibleWithVersionTag('beta', 'v1.2.0-beta.1')).toBe(true);
    expect(isChannelCompatibleWithVersionTag('beta', 'v1.2.0-alpha.1')).toBe(false);
    expect(isChannelCompatibleWithVersionTag('alpha', 'v1.2.0-alpha.1')).toBe(true);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-alias-iso-'));
    try {
      createFakeReleaseDir(tmpDir, '1.2.0-alpha.1', 'alpha');
      expect(() =>
        runGenerateAliasManifest({
          dir: tmpDir,
          channel: 'latest',
          version: '1.2.0-alpha.1',
          gitTag: 'v1.2.0-alpha.1',
        })
      ).toThrow(/Channel isolation violation/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('generates verified channel manifest for all 6 platform/arch targets and blocks failed or incomplete releases', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-alias-ok-'));
    try {
      createFakeReleaseDir(tmpDir, '1.4.0', 'latest');
      const aliasManifest = runGenerateAliasManifest({
        dir: tmpDir,
        channel: 'latest',
        version: '1.4.0',
        gitTag: 'v1.4.0',
        repository: 'skilliq1337/skilliq',
        publishedAt: '2026-12-07T18:00:00.000Z',
      }) as unknown as ChannelReleaseManifest;

      expect(aliasManifest.channel).toBe('latest');
      expect(aliasManifest.aliasTag).toBe('desktop-latest');
      expect((aliasManifest as ChannelReleaseManifest & { displayVersion?: string }).displayVersion).toBe('1.0.0');
      expect((aliasManifest as ChannelReleaseManifest & { releaseLabel?: string }).releaseLabel).toBe('SKILLIQ 1.0.0 GA');
      expect((aliasManifest as ChannelReleaseManifest & { stage?: string }).stage).toBe('GA');
      expect(Object.keys(aliasManifest.targets)).toEqual([
        'windows-x64',
        'windows-arm64',
        'macos-x64',
        'macos-arm64',
        'linux-x64',
        'linux-arm64',
      ]);
      expect(aliasManifest.targets['macos-arm64'].downloadUrl).toBe(
        'https://github.com/skilliq1337/skilliq/releases/download/v1.4.0/SKILLIQ-Desktop-1.4.0-arm64.dmg'
      );

      // Resolver finds local manifest and resolves permanent path cleanly
      const loaded = await loadChannelReleaseManifest('latest', { localManifestDir: tmpDir });
      expect(loaded?.version).toBe('1.4.0');

      const resolvedMac = await resolvePermanentDownloadRequest('latest', 'macos-arm64', {
        localManifestDir: tmpDir,
      });
      expect(resolvedMac.ok).toBe(true);
      if (resolvedMac.ok) {
        expect(resolvedMac.entry.assetFilename).toBe('SKILLIQ-Desktop-1.4.0-arm64.dmg');
        expect(resolvedMac.entry.sha256).toMatch(/^[a-f0-9]{64}$/);
      }

      // Missing beta manifest returns clean 404 without falling back to latest
      const missingBeta = await resolvePermanentDownloadRequest('beta', 'windows-x64', {
        localManifestDir: tmpDir,
      });
      expect(missingBeta.ok).toBe(false);
      if (!missingBeta.ok) {
        expect(missingBeta.status).toBe(404);
      }

      // Missing asset or untrusted download URL in manifest is safely rejected
      const badManifest: ChannelReleaseManifest = JSON.parse(JSON.stringify(aliasManifest));
      badManifest.targets['linux-x64'].downloadUrl = 'https://evil.example/payload.AppImage';
      const rejectedUntrusted = resolveDownloadAssetFromChannelManifest(
        badManifest,
        'latest',
        'linux-x64'
      );
      expect(rejectedUntrusted.ok).toBe(false);
      if (!rejectedUntrusted.ok) {
        expect(rejectedUntrusted.status).toBe(502);
      }

      // Deleting a required asset breaks checksum verification and blocks alias update
      fs.unlinkSync(path.join(tmpDir, 'SKILLIQ-Desktop-1.4.0-arm64.AppImage'));
      expect(() =>
        runGenerateAliasManifest({
          dir: tmpDir,
          channel: 'latest',
          version: '1.4.0',
          gitTag: 'v1.4.0',
        })
      ).toThrow();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports Windows + Linux release verification and alias manifests when macOS is excluded', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-win-lin-only-'));
    try {
      const sha512 = (buf: Buffer) => crypto.createHash('sha512').update(buf).digest('base64');
      const winBuf = Buffer.from('win-1.0.0');
      const linX64Buf = Buffer.from('lin-x64-1.0.0');
      const linArmBuf = Buffer.from('lin-arm64-1.0.0');

      fs.writeFileSync(path.join(tmpDir, 'SKILLIQ-Desktop-Setup-1.0.0.exe'), winBuf);
      fs.writeFileSync(path.join(tmpDir, 'SKILLIQ-Desktop-1.0.0-x86_64.AppImage'), linX64Buf);
      fs.writeFileSync(path.join(tmpDir, 'SKILLIQ-Desktop-1.0.0-arm64.AppImage'), linArmBuf);

      fs.writeFileSync(
        path.join(tmpDir, 'latest.yml'),
        `version: 1.0.0\nfiles:\n  - url: SKILLIQ-Desktop-Setup-1.0.0.exe\n    sha512: ${sha512(winBuf)}\n    size: ${winBuf.length}\n`
      );
      fs.writeFileSync(
        path.join(tmpDir, 'latest-linux.yml'),
        `version: 1.0.0\nfiles:\n  - url: SKILLIQ-Desktop-1.0.0-x86_64.AppImage\n    sha512: ${sha512(linX64Buf)}\n    size: ${linX64Buf.length}\n`
      );
      fs.writeFileSync(
        path.join(tmpDir, 'latest-linux-arm64.yml'),
        `version: 1.0.0\nfiles:\n  - url: SKILLIQ-Desktop-1.0.0-arm64.AppImage\n    sha512: ${sha512(linArmBuf)}\n    size: ${linArmBuf.length}\n`
      );

      runGenerateManifest({
        dir: tmpDir,
        version: '1.0.0',
        channel: 'latest',
        gitTag: 'v1.0.0',
        gitCommit: 'winlin',
      });

      const aliasManifest = runGenerateAliasManifest({
        dir: tmpDir,
        channel: 'latest',
        version: '1.0.0',
        gitTag: 'v1.0.0',
        platforms: ['windows', 'linux'],
      }) as unknown as ChannelReleaseManifest;

      expect(Object.keys(aliasManifest.targets)).toEqual([
        'windows-x64',
        'windows-arm64',
        'linux-x64',
        'linux-arm64',
      ]);

      const resolvedWin = await resolvePermanentDownloadRequest('latest', 'windows-x64', {
        localManifestDir: tmpDir,
      });
      const resolvedLin = await resolvePermanentDownloadRequest('latest', 'linux-x64', {
        localManifestDir: tmpDir,
      });
      expect(resolvedWin.ok && resolvedWin.entry.assetFilename).toBe('SKILLIQ-Desktop-Setup-1.0.0.exe');
      expect(resolvedLin.ok && resolvedLin.entry.assetFilename).toBe('SKILLIQ-Desktop-1.0.0-x86_64.AppImage');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
