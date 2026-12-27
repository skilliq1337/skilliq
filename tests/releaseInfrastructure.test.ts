import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  compareSemver,
  formatDisplayVersion,
  isValidSemver,
  MARKETING_RELEASE_NAME,
  MARKETING_RELEASE_STAGE,
  MARKETING_RELEASE_VERSION,
  parseSemver,
  resolveReleaseChannel,
  validateReleaseTagMatchesPackageVersion,
} from '../src/shared/versioning.ts';
import {
  evaluateDesktopVersionReleaseUpdate,
  runAuditSecrets,
  runBuildReleaseNotes,
  runGenerateManifest,
  runVerifyChecksums,
  runVerifyVersion,
  runVerifyWorkflows,
  validateDesktopPublishRef,
} from '../scripts/release-tools.mjs';

describe('Release Infrastructure, Versioning & Integrity', () => {
  it('validates Semantic Versioning for stable, beta, and alpha releases', () => {
    expect(isValidSemver('1.0.0')).toBe(true);
    expect(isValidSemver('1.2.3-beta.1')).toBe(true);
    expect(isValidSemver('1.2.3-alpha.0')).toBe(true);
    expect(isValidSemver('1.2')).toBe(false);
    expect(isValidSemver('1.2.3-rc.1')).toBe(false);

    expect(resolveReleaseChannel('1.0.0')).toBe('latest');
    expect(resolveReleaseChannel('1.0.0-beta.2')).toBe('beta');
    expect(resolveReleaseChannel('1.0.0-alpha.1')).toBe('alpha');
    expect(parseSemver('v2.1.0-beta.3')?.normalized).toBe('2.1.0-beta.3');
    expect(compareSemver('1.0.0', '1.0.0-beta.1')).toBe(1);

    expect(validateReleaseTagMatchesPackageVersion('v1.0.0', '1.0.0').ok).toBe(true);
    expect(validateReleaseTagMatchesPackageVersion('v1.0.0-beta.1', '1.0.0-beta.1').ok).toBe(true);
    expect(validateReleaseTagMatchesPackageVersion('v1.0.1', '1.0.0').ok).toBe(false);
    expect(validateReleaseTagMatchesPackageVersion('1.0.0', '1.0.0').ok).toBe(false);
  });

  it('verifies repository version, electron-builder config, entitlements, and CI workflows', () => {
    const versionRes = runVerifyVersion({ rootDir: process.cwd() });
    expect(versionRes.ok).toBe(true);
    expect(versionRes.channel).toBe('latest');

    const workflowRes = runVerifyWorkflows({ rootDir: process.cwd() });
    expect(workflowRes.ok).toBe(true);

    const winLinuxNotes = runBuildReleaseNotes({
      version: '1.0.4',
      winSigned: false,
      macSigned: false,
      macNotarized: false,
      platforms: ['windows', 'linux'],
    });
    expect(winLinuxNotes).toContain("What's New in v1.0.4");
    expect(winLinuxNotes).toContain('Windows (unsigned release)');
    expect(winLinuxNotes).not.toContain('macOS (unsigned');

    const futureVersionNotes = runBuildReleaseNotes({
      version: '1.0.99',
      winSigned: false,
      macSigned: false,
      macNotarized: false,
      platforms: ['windows', 'linux'],
    });
    expect(futureVersionNotes).toContain("What's New in v1.0.99");
    expect(futureVersionNotes).not.toContain("What's New in v1.0.2");

    const builderYml = fs.readFileSync(path.join(process.cwd(), 'electron-builder.yml'), 'utf8');
    expect(builderYml).toContain('signingHashAlgorithms:');
    expect(builderYml).toContain('sha256');
    expect(builderYml).toContain('hardenedRuntime: true');
    expect(builderYml).toContain('entitlements: build-resources/entitlements.mac.plist');
    expect(builderYml).toContain('!**/*.p12');
    expect(builderYml).toContain('!**/*.key');
    expect(builderYml).toContain('!**/*.map');

    const mainTs = fs.readFileSync(path.join(process.cwd(), 'electron/main.ts'), 'utf8');
    expect(mainTs).toContain('autoUpdater.allowDowngrade = false');
    expect(mainTs).toContain('autoUpdater.autoInstallOnAppQuit = false');

    const macPlist = fs.readFileSync(
      path.join(process.cwd(), 'build-resources/entitlements.mac.plist'),
      'utf8'
    );
    expect(macPlist).toContain('com.apple.security.cs.allow-jit');
    expect(macPlist).toContain('com.apple.security.network.client');
  });

  it('generates SHA256SUMS + release-manifest.json and catches tampered installers or updater YAML', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-release-test-'));
    try {
      const winBin = Buffer.from('fake-pe-installer-payload');
      const macBin = Buffer.from('fake-dmg-payload');
      const linBin = Buffer.from('fake-appimage-payload');

      fs.writeFileSync(path.join(tmpDir, 'SKILLIQ-Desktop-Setup-1.0.0.exe'), winBin);
      fs.writeFileSync(path.join(tmpDir, 'SKILLIQ-Desktop-1.0.0-x64.dmg'), macBin);
      fs.writeFileSync(path.join(tmpDir, 'SKILLIQ-Desktop-1.0.0-x64.AppImage'), linBin);

      const sha512 = (buf: Buffer) => crypto.createHash('sha512').update(buf).digest('base64');
      fs.writeFileSync(
        path.join(tmpDir, 'latest.yml'),
        `version: 1.0.0\nfiles:\n  - url: SKILLIQ-Desktop-Setup-1.0.0.exe\n    sha512: ${sha512(winBin)}\n    size: ${winBin.length}\n`
      );
      fs.writeFileSync(
        path.join(tmpDir, 'latest-mac.yml'),
        `version: 1.0.0\nfiles:\n  - url: SKILLIQ-Desktop-1.0.0-x64.dmg\n    sha512: ${sha512(macBin)}\n    size: ${macBin.length}\n`
      );
      fs.writeFileSync(
        path.join(tmpDir, 'latest-linux.yml'),
        `version: 1.0.0\nfiles:\n  - url: SKILLIQ-Desktop-1.0.0-x64.AppImage\n    sha512: ${sha512(linBin)}\n    size: ${linBin.length}\n`
      );

      const manifest = runGenerateManifest({
        dir: tmpDir,
        version: '1.0.0',
        channel: 'latest',
        gitTag: 'v1.0.0',
        gitCommit: 'abc1234',
      });
      expect(manifest.artifactCount).toBe(6);
      expect(manifest.displayVersion).toBe(MARKETING_RELEASE_VERSION);
      expect(manifest.releaseLabel).toBe(MARKETING_RELEASE_NAME);
      expect(manifest.stage).toBe(MARKETING_RELEASE_STAGE);
      expect(formatDisplayVersion('1.0.6')).toBe('SKILLIQ 1.0.0 GA (build 1.0.6)');
      expect(formatDisplayVersion('0.0.0-unknown')).toBe('SKILLIQ 1.0.0 GA');
      expect(fs.existsSync(path.join(tmpDir, 'SHA256SUMS.txt'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'release-manifest.json'))).toBe(true);

      const verified = runVerifyChecksums({ dir: tmpDir, requireAllPlatforms: true });
      expect(verified.ok).toBe(true);
      expect(verified.verifiedChecksums).toBe(6);
      expect(verified.verifiedUpdaterFeeds).toBe(3);

      // Tamper installer bytes without updating checksums -> verification MUST fail
      fs.writeFileSync(path.join(tmpDir, 'SKILLIQ-Desktop-Setup-1.0.0.exe'), Buffer.from('tampered'));
      expect(() => runVerifyChecksums({ dir: tmpDir, requireAllPlatforms: true })).toThrow(
        /SHA-256 mismatch/
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('audits built output directories and fails if private keys, certificates, or server secrets appear', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-audit-test-'));
    try {
      const distDir = path.join(tmpRoot, 'dist');
      fs.mkdirSync(distDir, { recursive: true });
      fs.writeFileSync(
        path.join(distDir, 'desktop-runtime.json'),
        JSON.stringify({
          apiBaseUrl: 'https://api.skilliq1337.online',
          publicAppUrl: 'https://skilliq1337.online',
          googleOAuthClientId: '122781032523-test.apps.googleusercontent.com',
        })
      );
      expect(runAuditSecrets({ rootDir: tmpRoot, dirs: ['dist'] }).ok).toBe(true);

      // Literal DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET assignment in client JS triggers failure
      const leakJsPath = path.join(distDir, 'leak.js');
      fs.writeFileSync(
        leakJsPath,
        'const x = "DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET=GOCSPX-fake_desktop_secret_value";'
      );
      expect(() => runAuditSecrets({ rootDir: tmpRoot, dirs: ['dist'] })).toThrow(
        /Secret hygiene audit failed/
      );
      fs.rmSync(leakJsPath);

      // Live process.env.DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET leaked into dist-electron triggers failure
      const distElectronDir = path.join(tmpRoot, 'dist-electron');
      fs.mkdirSync(distElectronDir, { recursive: true });
      const prevSecret = process.env.DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET;
      process.env.DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET = 'super_unique_desktop_oauth_secret_987';
      try {
        fs.writeFileSync(
          path.join(distElectronDir, 'main.js'),
          'console.log("super_unique_desktop_oauth_secret_987");'
        );
        expect(() =>
          runAuditSecrets({ rootDir: tmpRoot, dirs: ['dist', 'dist-electron'] })
        ).toThrow(/DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET/);
      } finally {
        if (prevSecret === undefined) {
          delete process.env.DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET;
        } else {
          process.env.DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET = prevSecret;
        }
        fs.rmSync(distElectronDir, { recursive: true, force: true });
      }

      // Adding unexpected key or certificate file triggers failure
      fs.writeFileSync(path.join(distDir, 'signing-cert.p12'), 'binary');
      expect(() => runAuditSecrets({ rootDir: tmpRoot, dirs: ['dist'] })).toThrow(
        /Secret hygiene audit failed/
      );
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('enforces immutable Desktop release refs, prohibits overwriting published releases, and verifies hardened workflows', () => {
    expect(
      validateDesktopPublishRef({
        eventName: 'workflow_dispatch',
        ref: 'refs/heads/main',
        refName: 'main',
        expectedTag: 'v1.0.6',
        publishRelease: true,
      }).isPublishing
    ).toBe(true);

    // Push events cannot auto-publish
    expect(() =>
      validateDesktopPublishRef({
        eventName: 'push',
        ref: 'refs/tags/v1.0.6',
        refName: 'v1.0.6',
        expectedTag: 'v1.0.6',
        publishRelease: true,
      })
    ).toThrow(/cannot publish Desktop releases automatically/i);

    // Push tag builds are build/verify only
    expect(
      validateDesktopPublishRef({
        eventName: 'push',
        ref: 'refs/tags/v1.0.6',
        refName: 'v1.0.6',
        expectedTag: 'v1.0.6',
        publishRelease: false,
      }).isPublishing
    ).toBe(false);

    // Android tags rejected on Desktop pipeline
    expect(() =>
      validateDesktopPublishRef({
        eventName: 'workflow_dispatch',
        ref: 'refs/tags/android-v1.0.4',
        refName: 'android-v1.0.4',
        expectedTag: 'v1.0.6',
        publishRelease: true,
      })
    ).toThrow(/Android tag/i);

    // Feature branch publish rejected
    expect(() =>
      validateDesktopPublishRef({
        eventName: 'workflow_dispatch',
        ref: 'refs/heads/feature/test',
        refName: 'feature/test',
        expectedTag: 'v1.0.6',
        publishRelease: true,
      })
    ).toThrow(/non-production ref/i);

    // Immutability & draft recovery checks
    expect(evaluateDesktopVersionReleaseUpdate({ existingRelease: null, version: '1.0.6' })).toEqual({
      action: 'create-and-upload',
      allowClobber: false,
    });
    expect(
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: true },
        version: '1.0.6',
      })
    ).toEqual({
      action: 'update-draft',
      allowClobber: true,
    });

    const hashExe = 'a'.repeat(64);
    const hashAppImage = 'b'.repeat(64);
    const hashYml = 'c'.repeat(64);
    const hashOther = 'd'.repeat(64);
    const publishedManifest = {
      version: '1.0.6',
      gitCommit: 'abc123def456',
      artifacts: [
        { file: 'SKILLIQ-Desktop-Setup-1.0.6.exe', sha256: hashExe },
        { file: 'SKILLIQ-Desktop-1.0.6-x86_64.AppImage', sha256: hashAppImage },
        { file: 'latest.yml', sha256: hashYml },
      ],
    };

    // 1. Exact matching multiple assets (including case-insensitive hex SHA-256) -> noop-identical
    const exactMatch = evaluateDesktopVersionReleaseUpdate({
      existingRelease: { isDraft: false },
      version: '1.0.6',
      incomingAssetChecksums: {
        'SKILLIQ-Desktop-Setup-1.0.6.exe': hashExe.toUpperCase(),
        'SKILLIQ-Desktop-1.0.6-x86_64.AppImage': hashAppImage,
        'latest.yml': hashYml.toUpperCase(),
      },
      existingManifest: publishedManifest,
      expectedCommit: 'abc123def456',
    });
    expect(exactMatch).toEqual({ action: 'noop-identical', allowClobber: false });

    // Published release must NEVER permit update-draft or allowClobber: true
    expect(exactMatch.allowClobber).toBe(false);
    expect(exactMatch.action).not.toBe('update-draft');

    // 2. Missing incoming asset (subset of published artifacts) -> reject
    expect(() =>
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: false },
        version: '1.0.6',
        incomingAssetChecksums: {
          'SKILLIQ-Desktop-Setup-1.0.6.exe': hashExe,
          'latest.yml': hashYml,
        },
        existingManifest: publishedManifest,
        expectedCommit: 'abc123def456',
      })
    ).toThrow(/immutable/i);

    // 3. Extra incoming asset -> reject
    expect(() =>
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: false },
        version: '1.0.6',
        incomingAssetChecksums: {
          'SKILLIQ-Desktop-Setup-1.0.6.exe': hashExe,
          'SKILLIQ-Desktop-1.0.6-x86_64.AppImage': hashAppImage,
          'latest.yml': hashYml,
          'extra-installer.deb': hashOther,
        },
        existingManifest: publishedManifest,
        expectedCommit: 'abc123def456',
      })
    ).toThrow(/immutable/i);

    // 4. Missing existing manifest asset (or missing/empty manifest) -> reject
    expect(() =>
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: false },
        version: '1.0.6',
        incomingAssetChecksums: {
          'SKILLIQ-Desktop-Setup-1.0.6.exe': hashExe,
          'SKILLIQ-Desktop-1.0.6-x86_64.AppImage': hashAppImage,
          'latest.yml': hashYml,
        },
        existingManifest: {
          version: '1.0.6',
          gitCommit: 'abc123def456',
          artifacts: [
            { file: 'SKILLIQ-Desktop-Setup-1.0.6.exe', sha256: hashExe },
            { file: 'latest.yml', sha256: hashYml },
          ],
        },
        expectedCommit: 'abc123def456',
      })
    ).toThrow(/immutable/i);
    expect(() =>
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: false },
        version: '1.0.6',
        incomingAssetChecksums: { 'SKILLIQ-Desktop-Setup-1.0.6.exe': hashExe },
        existingManifest: null,
        expectedCommit: 'abc123def456',
      })
    ).toThrow(/immutable/i);

    // 5. Different checksum -> reject
    expect(() =>
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: false },
        version: '1.0.6',
        incomingAssetChecksums: {
          'SKILLIQ-Desktop-Setup-1.0.6.exe': hashExe,
          'SKILLIQ-Desktop-1.0.6-x86_64.AppImage': hashOther,
          'latest.yml': hashYml,
        },
        existingManifest: publishedManifest,
        expectedCommit: 'abc123def456',
      })
    ).toThrow(/immutable/i);

    // 6. Duplicate artifact filenames (in existing manifest or incoming list) -> reject
    expect(() =>
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: false },
        version: '1.0.6',
        incomingAssetChecksums: {
          'SKILLIQ-Desktop-Setup-1.0.6.exe': hashExe,
          'latest.yml': hashYml,
        },
        existingManifest: {
          version: '1.0.6',
          gitCommit: 'abc123def456',
          artifacts: [
            { file: 'SKILLIQ-Desktop-Setup-1.0.6.exe', sha256: hashExe },
            { file: 'SKILLIQ-Desktop-Setup-1.0.6.exe', sha256: hashExe },
            { file: 'latest.yml', sha256: hashYml },
          ],
        },
        expectedCommit: 'abc123def456',
      })
    ).toThrow(/immutable/i);
    expect(() =>
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: false },
        version: '1.0.6',
        incomingAssetChecksums: [
          { file: 'SKILLIQ-Desktop-Setup-1.0.6.exe', sha256: hashExe },
          { file: 'SKILLIQ-Desktop-Setup-1.0.6.exe', sha256: hashExe },
        ],
        existingManifest: {
          version: '1.0.6',
          gitCommit: 'abc123def456',
          artifacts: [{ file: 'SKILLIQ-Desktop-Setup-1.0.6.exe', sha256: hashExe }],
        },
        expectedCommit: 'abc123def456',
      })
    ).toThrow(/immutable/i);

    // 7. Invalid, empty, prefixed, or malformed checksums and empty filenames -> reject
    for (const badHash of ['', 'abc', 'g'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), `sha256:${hashExe}`, ` ${hashExe}`]) {
      expect(() =>
        evaluateDesktopVersionReleaseUpdate({
          existingRelease: { isDraft: false },
          version: '1.0.6',
          incomingAssetChecksums: {
            'SKILLIQ-Desktop-Setup-1.0.6.exe': badHash,
          },
          existingManifest: {
            version: '1.0.6',
            gitCommit: 'abc123def456',
            artifacts: [{ file: 'SKILLIQ-Desktop-Setup-1.0.6.exe', sha256: badHash }],
          },
          expectedCommit: 'abc123def456',
        })
      ).toThrow(/immutable/i);
    }
    expect(() =>
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: false },
        version: '1.0.6',
        incomingAssetChecksums: { '': hashExe },
        existingManifest: {
          version: '1.0.6',
          gitCommit: 'abc123def456',
          artifacts: [{ file: '', sha256: hashExe }],
        },
        expectedCommit: 'abc123def456',
      })
    ).toThrow(/immutable/i);

    // 8. Different or missing commit -> reject
    expect(() =>
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: false },
        version: '1.0.6',
        incomingAssetChecksums: {
          'SKILLIQ-Desktop-Setup-1.0.6.exe': hashExe,
          'SKILLIQ-Desktop-1.0.6-x86_64.AppImage': hashAppImage,
          'latest.yml': hashYml,
        },
        existingManifest: publishedManifest,
        expectedCommit: '999999999999',
      })
    ).toThrow(/immutable/i);
    expect(() =>
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: false },
        version: '1.0.6',
        incomingAssetChecksums: {
          'SKILLIQ-Desktop-Setup-1.0.6.exe': hashExe,
          'SKILLIQ-Desktop-1.0.6-x86_64.AppImage': hashAppImage,
          'latest.yml': hashYml,
        },
        existingManifest: publishedManifest,
        expectedCommit: '',
      })
    ).toThrow(/immutable/i);

    // 9. Different version -> reject
    expect(() =>
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: false },
        version: '1.0.7',
        incomingAssetChecksums: {
          'SKILLIQ-Desktop-Setup-1.0.6.exe': hashExe,
          'SKILLIQ-Desktop-1.0.6-x86_64.AppImage': hashAppImage,
          'latest.yml': hashYml,
        },
        existingManifest: publishedManifest,
        expectedCommit: 'abc123def456',
      })
    ).toThrow(/immutable/i);
    expect(() =>
      evaluateDesktopVersionReleaseUpdate({
        existingRelease: { isDraft: undefined },
        version: '1.0.6',
        incomingAssetChecksums: {
          'SKILLIQ-Desktop-Setup-1.0.6.exe': hashExe,
          'SKILLIQ-Desktop-1.0.6-x86_64.AppImage': hashAppImage,
          'latest.yml': hashYml,
        },
        existingManifest: publishedManifest,
        expectedCommit: 'abc123def456',
      })
    ).toThrow(/immutable/i);

    // Workflow tamper detection
    const releaseRaw = fs.readFileSync(
      path.join(process.cwd(), '.github/workflows/release.yml'),
      'utf8'
    );
    expect(() =>
      runVerifyWorkflows({
        rootDir: process.cwd(),
        releaseContent: releaseRaw.replace('environment:\n      name: desktop-production', ''),
      })
    ).toThrow(/desktop-production/i);
    expect(() =>
      runVerifyWorkflows({
        rootDir: process.cwd(),
        releaseContent: `${releaseRaw}\n        git tag -f "$TAG_NAME"\n`,
      })
    ).toThrow(/git tag -f/i);
    expect(() =>
      runVerifyWorkflows({
        rootDir: process.cwd(),
        releaseContent: `${releaseRaw}\n        git push --force origin "refs/tags/\${TAG_NAME}"\n`,
      })
    ).toThrow(/force-push/i);
    expect(() =>
      runVerifyWorkflows({
        rootDir: process.cwd(),
        releaseContent: releaseRaw.replace(
          'actions/checkout@11d5960a326750d5838078e36cf38b85af677262',
          'actions/checkout@v4'
        ),
      })
    ).toThrow(/unpinned/i);
  });
});
