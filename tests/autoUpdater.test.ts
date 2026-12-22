import { describe, expect, it } from 'vitest';
import {
  classifyUpdaterError,
  compareUpdaterSemver,
  isArchitectureCompatibleWithAsset,
  isSafeUpdateFileUrl,
  isValidSha512Digest,
  resolveFallbackManifestCandidate,
  resolveFallbackManifestTargetKey,
  validateUpdateMetadata,
  type FallbackChannelManifestInput,
} from '../electron/updater.ts';
import {
  formatChangelogMarkdown,
  getChangelogEntryForVersion,
  getLatestChangelogEntry,
  parseMarkdownReleaseNotes,
  resolveChangelogEntryForVersion,
} from '../src/shared/changelog.ts';

const VALID_SHA512 = `${'A'.repeat(86)}==`;

describe('Electron Auto-Updater Security & Validation', () => {
  it('enforces update channels (latest, beta, alpha) and rejects cross-channel leaks', () => {
    const stableUpdate = {
      version: '1.1.0',
      files: [
        {
          url: 'SKILLIQ-Desktop-Setup-1.1.0.exe',
          sha512: VALID_SHA512,
          size: 85_000_000,
        },
      ],
    };
    const betaUpdate = {
      version: '1.1.0-beta.1',
      files: [
        {
          url: 'SKILLIQ-Desktop-Setup-1.1.0-beta.1.exe',
          sha512: VALID_SHA512,
          size: 85_000_000,
        },
      ],
    };
    const alphaUpdate = {
      version: '1.1.0-alpha.1',
      files: [
        {
          url: 'SKILLIQ-Desktop-Setup-1.1.0-alpha.1.exe',
          sha512: VALID_SHA512,
          size: 85_000_000,
        },
      ],
    };

    expect(validateUpdateMetadata('1.0.0', stableUpdate, 'latest', 'x64').ok).toBe(true);
    expect(validateUpdateMetadata('1.0.0', betaUpdate, 'latest', 'x64').ok).toBe(false);
    expect(validateUpdateMetadata('1.0.0', alphaUpdate, 'latest', 'x64').ok).toBe(false);

    expect(validateUpdateMetadata('1.0.0', betaUpdate, 'beta', 'x64').ok).toBe(true);
    expect(validateUpdateMetadata('1.0.0', alphaUpdate, 'beta', 'x64').ok).toBe(false);

    expect(validateUpdateMetadata('1.0.0', alphaUpdate, 'alpha', 'x64').ok).toBe(true);
    expect(validateUpdateMetadata('1.0.0-alpha.1', betaUpdate, 'alpha', 'x64').ok).toBe(true);
  });

  it('prevents downgrades and equal-version reinstall loops', () => {
    expect(compareUpdaterSemver('1.1.0', '1.0.0')).toBe(1);
    expect(compareUpdaterSemver('1.0.0', '1.0.0-beta.1')).toBe(1);
    expect(compareUpdaterSemver('1.0.0-beta.2', '1.0.0-beta.1')).toBe(1);
    expect(compareUpdaterSemver('1.0.0-beta.1', '1.0.0-alpha.9')).toBe(1);

    const downgrade = validateUpdateMetadata(
      '1.2.0',
      {
        version: '1.1.0',
        files: [{ url: 'SKILLIQ-Desktop-Setup-1.1.0.exe', sha512: VALID_SHA512, size: 100 }],
      },
      'latest',
      'x64'
    );
    expect(downgrade.ok).toBe(false);
    if (!downgrade.ok) {
      expect(downgrade.category).toBe('downgrade-blocked');
    }

    const prereleaseDowngrade = validateUpdateMetadata(
      '1.2.0',
      {
        version: '1.2.0-beta.1',
        files: [{ url: 'SKILLIQ-Desktop-Setup-1.2.0-beta.1.exe', sha512: VALID_SHA512, size: 100 }],
      },
      'beta',
      'x64'
    );
    expect(prereleaseDowngrade.ok).toBe(false);
  });

  it('rejects missing SHA-512 checksums, unsafe paths, and mismatched CPU architectures', () => {
    expect(isValidSha512Digest(VALID_SHA512)).toBe(true);
    expect(isValidSha512Digest('short-hash')).toBe(false);

    expect(isSafeUpdateFileUrl('SKILLIQ-Desktop-1.1.0-x64.AppImage')).toBe(true);
    expect(isSafeUpdateFileUrl('../evil.exe')).toBe(false);
    expect(isSafeUpdateFileUrl('https://evil.example/evil.exe')).toBe(false);
    expect(isSafeUpdateFileUrl('http://github.com/skilliq1337/skilliq/releases/a.exe')).toBe(false);

    expect(isArchitectureCompatibleWithAsset('SKILLIQ-Desktop-1.1.0-arm64.dmg', 'arm64')).toBe(true);
    expect(isArchitectureCompatibleWithAsset('SKILLIQ-Desktop-1.1.0-arm64.dmg', 'x64')).toBe(false);
    expect(isArchitectureCompatibleWithAsset('SKILLIQ-Desktop-Setup-1.1.0.exe', 'x64')).toBe(true);

    const missingSha = validateUpdateMetadata(
      '1.0.0',
      {
        version: '1.1.0',
        files: [{ url: 'SKILLIQ-Desktop-1.1.0-x64.dmg', sha512: 'invalid', size: 100 }],
      },
      'latest',
      'x64'
    );
    expect(missingSha.ok).toBe(false);
    if (!missingSha.ok) expect(missingSha.category).toBe('integrity');

    const wrongArch = validateUpdateMetadata(
      '1.0.0',
      {
        version: '1.1.0',
        files: [{ url: 'SKILLIQ-Desktop-1.1.0-arm64.dmg', sha512: VALID_SHA512, size: 100 }],
      },
      'latest',
      'x64'
    );
    expect(wrongArch.ok).toBe(false);
    if (!wrongArch.ok) expect(wrongArch.category).toBe('architecture');
  });

  it('classifies updater failures cleanly with non-destructive recovery guidance', () => {
    expect(classifyUpdaterError(new Error('net::ERR_TIMED_OUT')).category).toBe('network');
    expect(classifyUpdaterError(new Error('HttpError: 404 Cannot find latest.yml')).category).toBe('missing-asset');
    expect(classifyUpdaterError(new Error('Cannot parse YAML update metadata')).category).toBe('invalid-metadata');
    expect(classifyUpdaterError(new Error('sha512 checksum mismatch')).category).toBe('integrity');
    expect(classifyUpdaterError(new Error('Invalid Authenticode code signature')).category).toBe('signature');
    expect(classifyUpdaterError(new Error('ENOSPC: no space left on device')).category).toBe('disk-space');
    expect(classifyUpdaterError(new Error('Download cancelled by user')).category).toBe('cancelled');
  });

  it('resolves verified fallback GitHub Release installers across Windows, macOS, and Linux including same-version commits', () => {
    const VALID_SHA256 = 'a'.repeat(64);
    expect(resolveFallbackManifestTargetKey('win32', 'x64')).toBe('windows-x64');
    expect(resolveFallbackManifestTargetKey('darwin', 'arm64')).toBe('macos-arm64');
    expect(resolveFallbackManifestTargetKey('darwin', 'x64')).toBe('macos-x64');
    expect(resolveFallbackManifestTargetKey('linux', 'x64')).toBe('linux-x64');
    expect(resolveFallbackManifestTargetKey('linux', 'arm64')).toBe('linux-arm64');

    const manifest: FallbackChannelManifestInput = {
      channel: 'latest',
      version: '1.0.2',
      releaseTag: 'v1.0.2',
      gitCommit: '1111111abcdef2222222',
      targets: {
        'windows-x64': {
          version: '1.0.2',
          releaseTag: 'v1.0.2',
          assetFilename: 'SKILLIQ-Desktop-Setup-1.0.2.exe',
          downloadUrl:
            'https://github.com/skilliq1337/skilliq/releases/download/v1.0.2/SKILLIQ-Desktop-Setup-1.0.2.exe',
          sha256: VALID_SHA256,
          sizeBytes: 90_000_000,
        },
        'macos-arm64': {
          version: '1.0.2',
          releaseTag: 'v1.0.2',
          assetFilename: 'SKILLIQ-Desktop-1.0.2-arm64.dmg',
          downloadUrl:
            'https://github.com/skilliq1337/skilliq/releases/download/v1.0.2/SKILLIQ-Desktop-1.0.2-arm64.dmg',
          sha256: VALID_SHA256,
          sizeBytes: 95_000_000,
        },
        'linux-x64': {
          version: '1.0.2',
          releaseTag: 'v1.0.2',
          assetFilename: 'SKILLIQ-Desktop-1.0.2-x86_64.AppImage',
          downloadUrl:
            'https://github.com/skilliq1337/skilliq/releases/download/v1.0.2/SKILLIQ-Desktop-1.0.2-x86_64.AppImage',
          sha256: VALID_SHA256,
          sizeBytes: 92_000_000,
        },
      },
    };

    // Upgrade from 1.0.1 -> 1.0.2 on Windows, macOS, and Linux
    const winRes = resolveFallbackManifestCandidate({
      manifest,
      currentVersion: '1.0.1',
      subscribedChannel: 'latest',
      platform: 'win32',
      arch: 'x64',
    });
    expect(winRes.ok && winRes.available).toBe(true);

    const macRes = resolveFallbackManifestCandidate({
      manifest,
      currentVersion: '1.0.1',
      subscribedChannel: 'latest',
      platform: 'darwin',
      arch: 'arm64',
    });
    expect(macRes.ok && macRes.available && macRes.assetFilename).toBe(
      'SKILLIQ-Desktop-1.0.2-arm64.dmg'
    );

    const linRes = resolveFallbackManifestCandidate({
      manifest,
      currentVersion: '1.0.1',
      subscribedChannel: 'latest',
      platform: 'linux',
      arch: 'x64',
    });
    expect(linRes.ok && linRes.available && linRes.assetFilename).toBe(
      'SKILLIQ-Desktop-1.0.2-x86_64.AppImage'
    );

    // Same SemVer version with newer commit SHA is detected as available
    const sameVerNewCommit = resolveFallbackManifestCandidate({
      manifest,
      currentVersion: '1.0.2',
      currentBuildId: '0000000abcdef1111111',
      subscribedChannel: 'latest',
      platform: 'win32',
      arch: 'x64',
    });
    expect(sameVerNewCommit.ok && sameVerNewCommit.available).toBe(true);

    // Identical SemVer version and commit SHA reports up-to-date
    const identical = resolveFallbackManifestCandidate({
      manifest,
      currentVersion: '1.0.2',
      currentBuildId: '1111111abcdef2222222',
      subscribedChannel: 'latest',
      platform: 'win32',
      arch: 'x64',
    });
    expect(identical).toEqual({ ok: true, available: false });

    // Downgrade blocked
    const downgrade = resolveFallbackManifestCandidate({
      manifest,
      currentVersion: '1.0.3',
      subscribedChannel: 'latest',
      platform: 'win32',
      arch: 'x64',
    });
    expect(downgrade.ok).toBe(false);
    if (!downgrade.ok) expect(downgrade.category).toBe('downgrade-blocked');

    // Prerelease blocked on latest channel
    const betaOnLatest = resolveFallbackManifestCandidate({
      manifest: { ...manifest, version: '1.0.3-beta.1' },
      currentVersion: '1.0.2',
      subscribedChannel: 'latest',
      platform: 'win32',
      arch: 'x64',
    });
    expect(betaOnLatest.ok).toBe(false);

    // Rejects missing SHA-256 and unsafe download URL
    const badSha = resolveFallbackManifestCandidate({
      manifest: {
        ...manifest,
        targets: {
          'windows-x64': {
            ...manifest.targets!['windows-x64']!,
            sha256: 'not-a-sha256',
          },
        },
      },
      currentVersion: '1.0.1',
      subscribedChannel: 'latest',
      platform: 'win32',
      arch: 'x64',
    });
    expect(badSha.ok).toBe(false);
    if (!badSha.ok) expect(badSha.category).toBe('integrity');

    const unsafeUrl = resolveFallbackManifestCandidate({
      manifest: {
        ...manifest,
        targets: {
          'windows-x64': {
            ...manifest.targets!['windows-x64']!,
            downloadUrl: 'https://evil.example/payload.exe',
          },
        },
      },
      currentVersion: '1.0.1',
      subscribedChannel: 'latest',
      platform: 'win32',
      arch: 'x64',
    });
    expect(unsafeUrl.ok).toBe(false);
  });

  it('exposes structured What\'s New changelog notes for current, tagged, and future versions', () => {
    const latest = getLatestChangelogEntry();
    expect(latest.version).toBe('1.0.4');
    expect(latest.highlights.length).toBeGreaterThan(0);

    const prefixed = getChangelogEntryForVersion('v1.0.2');
    expect(prefixed?.version).toBe('1.0.2');

    const dynamicFuture = resolveChangelogEntryForVersion('v1.0.9', {
      date: '2026-12-25',
      highlights: ['Added keyboard shortcuts', 'Fixed updater retry loop'],
    });
    expect(dynamicFuture.version).toBe('1.0.9');
    expect(dynamicFuture.date).toBe('2026-12-25');
    expect(dynamicFuture.highlights).toHaveLength(2);

    const md = formatChangelogMarkdown(dynamicFuture);
    expect(md).toContain("What's New in v1.0.9");
    expect(md).toContain('Released: 2026-12-25');
    expect(md).toContain('- Added keyboard shortcuts');

    const parsed = parseMarkdownReleaseNotes(
      `${md}\n\n### Installation & Integrity Notes\n- Verify installer integrity before running by checking \`SHA256SUMS.txt\`.\n- **Windows (unsigned release)**: SmartScreen note`
    );
    expect(parsed.version).toBe('1.0.9');
    expect(parsed.date).toBe('2026-12-25');
    expect(parsed.highlights).toEqual([
      'Added keyboard shortcuts',
      'Fixed updater retry loop',
    ]);
  });
});
