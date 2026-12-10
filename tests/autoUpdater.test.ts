import { describe, expect, it } from 'vitest';
import {
  classifyUpdaterError,
  compareUpdaterSemver,
  isArchitectureCompatibleWithAsset,
  isSafeUpdateFileUrl,
  isValidSha512Digest,
  validateUpdateMetadata,
} from '../electron/updater.ts';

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
    expect(isSafeUpdateFileUrl('http://github.com/skilliq/skilliq-desktop/releases/a.exe')).toBe(false);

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
});
