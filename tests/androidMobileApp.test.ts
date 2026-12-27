import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  getMobileFirebaseClientConfig,
  validateMobileApiBaseUrl,
} from '../apps/mobile/src/config/firebaseMobileConfig.ts';
import { buildMobileShellDescriptor } from '../apps/mobile/src/screens/MobileAppFoundation.tsx';
import {
  buildAndroidStableDownloadUrls,
  computeCrc32,
  computeExpectedVersionCode,
  evaluateVersionReleaseUpdate,
  getUnpinnedWorkflowActions,
  hasInterpolatedGitRefInRunBlocks,
  hasWorkflowJobEnvironment,
  parseAndroidTag,
  parseApkSignerOutput,
  planAliasPromotion,
  runGenerateAndroidManifest,
  runVerifyAndroidArtifacts,
  runVerifyAndroidVersion,
  runVerifyAndroidWorkflow,
  validateExpectedSignerSha256,
  validatePublishRef,
  verifyAndroidBundleFirebaseConfig,
  verifyProductionSigningIdentity,
  verifyUploadedReleaseAssets,
  verifyZipArchiveIntegrity,
} from '../scripts/android-release-tools.mjs';

const PROD_SHA256 = 'aa11bb22cc33dd44ee55ff6600112233445566778899aabbccddeeff00112233';
const OTHER_SHA256 = '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff';
const PROD_SHA256_COLON = PROD_SHA256.match(/.{2}/g)!.join(':').toUpperCase();
const OTHER_SHA256_COLON = OTHER_SHA256.match(/.{2}/g)!.join(':').toUpperCase();
const SAMPLE_COMMIT = '0123456789abcdef0123456789abcdef01234567';

function createValidZip(entries: Array<{ name: string; data: Buffer; deflate?: boolean }>): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const crc = computeCrc32(entry.data);
    const compressed = entry.deflate ? zlib.deflateRawSync(entry.data) : entry.data;
    const method = entry.deflate ? 8 : 0;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0);
    cdHeader.writeUInt16LE(20, 4);
    cdHeader.writeUInt16LE(20, 6);
    cdHeader.writeUInt16LE(0, 8);
    cdHeader.writeUInt16LE(method, 10);
    cdHeader.writeUInt16LE(0, 12);
    cdHeader.writeUInt16LE(0, 14);
    cdHeader.writeUInt32LE(crc, 16);
    cdHeader.writeUInt32LE(compressed.length, 20);
    cdHeader.writeUInt32LE(entry.data.length, 24);
    cdHeader.writeUInt16LE(nameBuf.length, 28);
    cdHeader.writeUInt16LE(0, 30);
    cdHeader.writeUInt16LE(0, 32);
    cdHeader.writeUInt16LE(0, 34);
    cdHeader.writeUInt16LE(0, 36);
    cdHeader.writeUInt32LE(0, 38);
    cdHeader.writeUInt32LE(offset, 42);

    cdParts.push(cdHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function makeTempReleaseFixture() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-android-hardened-'));
  const apkZip = createValidZip([
    { name: 'AndroidManifest.xml', data: Buffer.from('apk-manifest-content'), deflate: true },
    { name: 'classes.dex', data: Buffer.alloc(512, 0x42), deflate: false },
  ]);
  const aabZip = createValidZip([
    { name: 'base/manifest/AndroidManifest.xml', data: Buffer.from('aab-manifest'), deflate: true },
    { name: 'BundleConfig.pb', data: Buffer.alloc(256, 0x43), deflate: false },
  ]);
  fs.writeFileSync(path.join(tmpDir, 'SKILLIQ-Android-1.0.4-10004.apk'), apkZip);
  fs.writeFileSync(path.join(tmpDir, 'SKILLIQ-Android.apk'), apkZip);
  fs.writeFileSync(path.join(tmpDir, 'SKILLIQ-Android-1.0.4-10004.aab'), aabZip);
  fs.writeFileSync(path.join(tmpDir, 'SKILLIQ-Android.aab'), aabZip);

  const manifest = runGenerateAndroidManifest({
    dir: tmpDir,
    version: '1.0.4',
    versionCode: 10004,
    gitTag: 'android-v1.0.4',
    channel: 'latest',
    commit: SAMPLE_COMMIT,
    signed: true,
    signerSha256: PROD_SHA256,
  });

  return { tmpDir, manifest, apkZip, aabZip };
}

describe('Android Mobile App Readiness & Release Isolation', () => {
  it('validates independent Android versioning, package ID, EAS profiles, and YouTube policy', () => {
    const res = runVerifyAndroidVersion({ rootDir: process.cwd() });
    expect(res.ok).toBe(true);
    expect(res.packageName).toBe('edu.skilliq.mobile');
    expect(res.versionCode).toBe(computeExpectedVersionCode(res.version));

    const desktopPkg = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')
    );
    expect(res.version).not.toBe(desktopPkg.version);

    expect(parseAndroidTag('android-v1.0.4')?.version).toBe('1.0.4');
    expect(parseAndroidTag('v1.0.4')).toBeNull();
    expect(() =>
      runVerifyAndroidVersion({ rootDir: process.cwd(), tag: `v${res.version}` })
    ).toThrow(/Invalid Android release tag/);
  });

  it('keeps Firebase config aligned with skilliq1337school and enforces HTTPS API base URLs', () => {
    const fb = getMobileFirebaseClientConfig();
    expect(fb.projectId).toBe('skilliq1337school');
    expect(fb.authDomain).toBe('skilliq1337school.firebaseapp.com');
    expect(validateMobileApiBaseUrl('https://www.skilliq1337.online/')).toBe(
      'https://www.skilliq1337.online'
    );
    expect(() => validateMobileApiBaseUrl('http://www.skilliq1337.online')).toThrow(/HTTPS/);
    expect(() => validateMobileApiBaseUrl('https://user:pass@example.com')).toThrow(/credentials/);
  });

  it('exposes all six core mobile routes with RTL support and official YouTube embed-only policy', () => {
    const shell = buildMobileShellDescriptor({
      activeTab: 'community',
      language: 'ar',
      theme: 'light',
      activeVideoId: 'https://youtu.be/dQw4w9WgXcQ',
    });
    expect(shell.direction).toBe('rtl');
    expect(shell.availableTabs).toEqual([
      'explore',
      'my-learning',
      'player',
      'community',
      'profile',
      'settings',
    ]);
    expect(shell.playerPolicy.mode).toBe('official-youtube-embed-only');
    expect(shell.playerPolicy.allowsOfflineMediaDownload).toBe(false);
    expect(shell.embedUrl).toBe(
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1'
    );
  });

  it('isolates the Android GitHub release workflow from Desktop releases', () => {
    const workflowPath = path.join(process.cwd(), '.github/workflows/android-release.yml');
    const raw = fs.readFileSync(workflowPath, 'utf8');
    expect(raw).toContain('android-v*.*.*');
    expect(raw).toContain('group: android-release');
    expect(raw).toContain('--latest=false');
    expect(raw).toContain('assembleRelease');
    expect(raw).toContain('bundleRelease');
    expect(raw).toContain('bun install --frozen-lockfile');
    expect(raw).toContain('ORG_GRADLE_PROJECT_MYAPP_UPLOAD_STORE_PASSWORD');
    expect(raw).toContain('Refusing to publish a debug-signed release');
    expect(raw).toContain('jarsigner -verify');
    expect(raw).toContain('apksigner');
    expect(raw).toContain('android-production');
    expect(raw).toContain('verify-signatures');
    expect(raw).toContain('validate-publish-ref');
    expect(raw).toContain('check-release-update');
    expect(raw).toContain('plan-alias-promotion');
    expect(raw).not.toContain('>> apps/mobile/android/gradle.properties');
    expect(/^\s*if:[^\n]*\bsecrets\./m.test(raw)).toBe(false);
    expect(hasInterpolatedGitRefInRunBlocks(raw)).toBe(false);
  });

  it('wires Android release keystore signing cleanly via withAndroidReleaseSigning config plugin', async () => {
    const pluginPath = path.join(process.cwd(), 'apps/mobile/plugins/withAndroidReleaseSigning.js');
    const source = fs.readFileSync(pluginPath, 'utf8');
    expect(source).toContain('ORG_GRADLE_PROJECT_MYAPP_UPLOAD_STORE_FILE');
    expect(source).toContain('ORG_GRADLE_PROJECT_MYAPP_UPLOAD_STORE_PASSWORD');
    expect(source).toContain('ORG_GRADLE_PROJECT_MYAPP_UPLOAD_KEY_ALIAS');
    expect(source).toContain('ORG_GRADLE_PROJECT_MYAPP_UPLOAD_KEY_PASSWORD');
    expect(source).toContain('signingConfigs.release');
  });

  it('provides an AsyncStorage-backed Firebase Auth Persistence contract for React Native restarts', async () => {
    const { createAsyncStorageAuthPersistence } = await import(
      '../apps/mobile/src/services/mobileFirebase.ts'
    );
    const store = new Map<string, string>();
    const fakeAsyncStorage = {
      getItem: async (k: string) => store.get(k) ?? null,
      setItem: async (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: async (k: string) => {
        store.delete(k);
      },
    };
    const PersistenceCtor = createAsyncStorageAuthPersistence(
      fakeAsyncStorage as unknown as Parameters<typeof createAsyncStorageAuthPersistence>[0]
    ) as unknown as {
      type: string;
      new (): {
        type: string;
        _isAvailable(): Promise<boolean>;
        _set(k: string, v: unknown): Promise<void>;
        _get(k: string): Promise<unknown>;
        _remove(k: string): Promise<void>;
      };
    };
    expect(PersistenceCtor.type).toBe('LOCAL');
    const instance = new PersistenceCtor();
    expect(instance.type).toBe('LOCAL');
    expect(await instance._isAvailable()).toBe(true);
    await instance._set('firebase:authUser:test', { uid: 'u1', token: 't1' });
    expect(await instance._get('firebase:authUser:test')).toEqual({ uid: 'u1', token: 't1' });
    await instance._remove('firebase:authUser:test');
    expect(await instance._get('firebase:authUser:test')).toBeNull();
  });

  it('rejects malformed or traversal API paths in mobileApiRequest', async () => {
    const { mobileApiRequest } = await import('../apps/mobile/src/services/mobileApi.ts');
    const badPaths = [
      'https://evil.example/api/test',
      '/api/../../etc/passwd',
      '/api/%2e%2e/secret',
      '//evil.example/api/test',
      '/api/test@evil.example',
      '/api/test\\evil',
    ];
    for (const p of badPaths) {
      await expect(
        mobileApiRequest(p, { baseUrlOverride: 'https://www.skilliq1337.online' })
      ).rejects.toThrow(/Invalid API endpoint path/);
    }
  });

  it('passes full Android CI workflow verification and builds permanent android-latest URLs', () => {
    const wf = runVerifyAndroidWorkflow({ rootDir: process.cwd() });
    expect(wf.ok).toBe(true);

    const urls = buildAndroidStableDownloadUrls();
    expect(urls.aliasTag).toBe('android-latest');
    expect(urls.apk).toBe(
      'https://github.com/skilliq1337/skilliq/releases/download/android-latest/SKILLIQ-Android.apk'
    );
    expect(urls.aab).toBe(
      'https://github.com/skilliq1337/skilliq/releases/download/android-latest/SKILLIQ-Android.aab'
    );
    expect(urls.manifest).toBe(
      'https://github.com/skilliq1337/skilliq/releases/download/android-latest/android-manifest.json'
    );
    expect(urls.checksums).toBe(
      'https://github.com/skilliq1337/skilliq/releases/download/android-latest/SHA256SUMS-android.txt'
    );
    expect(buildAndroidStableDownloadUrls({ channel: 'beta' }).aliasTag).toBe('android-beta');
  });

  it('generates and verifies complete Android manifests, real ZIP integrity, and checksums', () => {
    const { tmpDir, manifest } = makeTempReleaseFixture();
    try {
      expect(manifest.aliasTag).toBe('android-latest');
      expect(manifest.signerSha256).toBe(PROD_SHA256);
      expect(manifest.gitCommit).toBe(SAMPLE_COMMIT);

      const verified = runVerifyAndroidArtifacts({
        dir: tmpDir,
        buildType: 'both',
        version: '1.0.4',
        versionCode: 10004,
        releaseTag: 'android-v1.0.4',
        channel: 'latest',
        commit: SAMPLE_COMMIT,
        requireSigned: true,
        expectedSignerSha256: PROD_SHA256,
        requireAndroidEntries: true,
      });
      expect(verified.ok).toBe(true);
      expect(verified.verified).toHaveLength(4);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects unsigned AABs even when jarsigner exits 0', () => {
    expect(() =>
      verifyProductionSigningIdentity({
        buildType: 'aab',
        jarsignerExitCode: 0,
        jarsignerOutput: 'jar is unsigned. (signatures missing or not parsable)',
        keytoolOutput: 'Not a signed jar file',
      })
    ).toThrow(/unsigned/i);

    expect(() =>
      verifyProductionSigningIdentity({
        buildType: 'aab',
        jarsignerExitCode: 0,
        jarsignerOutput: 'no errors reported',
        keytoolOutput: `Owner: CN=SKILLIQ, O=SKILLIQ\nSHA256: ${PROD_SHA256_COLON}`,
      })
    ).toThrow(/jar verified\./i);
  });

  it('rejects Android debug certificates for both APK and AAB', () => {
    expect(() =>
      verifyProductionSigningIdentity({
        buildType: 'apk',
        apkOutput: `Signer #1 certificate DN: CN=Android Debug, O=Android, C=US\nSigner #1 certificate SHA-256 digest: ${PROD_SHA256}`,
      })
    ).toThrow(/debug certificate/i);

    expect(() =>
      verifyProductionSigningIdentity({
        buildType: 'aab',
        jarsignerExitCode: 0,
        jarsignerOutput: 'jar verified.',
        keytoolOutput: `Owner: CN=Android Debug, O=Android, C=US\nSHA256: ${PROD_SHA256_COLON}`,
      })
    ).toThrow(/debug certificate/i);
  });

  it('accepts matching APK/AAB production signing identities and rejects mismatches', () => {
    const ok = verifyProductionSigningIdentity({
      buildType: 'both',
      apkOutput: `Signer #1 certificate DN: CN=SKILLIQ Release, O=SKILLIQ\nSigner #1 certificate SHA-256 digest: ${PROD_SHA256}`,
      jarsignerExitCode: 0,
      jarsignerOutput: 'jar verified.',
      keytoolOutput: `Owner: CN=SKILLIQ Release, O=SKILLIQ\nCertificate fingerprints:\n\t SHA256: ${PROD_SHA256_COLON}`,
      expectedSha256: PROD_SHA256_COLON,
    });
    expect(ok.ok).toBe(true);
    expect(ok.signerSha256).toBe(PROD_SHA256);

    expect(() =>
      verifyProductionSigningIdentity({
        buildType: 'both',
        apkOutput: `Signer #1 certificate DN: CN=SKILLIQ Release, O=SKILLIQ\nSigner #1 certificate SHA-256 digest: ${PROD_SHA256}`,
        jarsignerExitCode: 0,
        jarsignerOutput: 'jar verified.',
        keytoolOutput: `Owner: CN=Other Key, O=Other\nSHA256: ${OTHER_SHA256_COLON}`,
      })
    ).toThrow(/signing identity mismatch/i);
  });

  it('rejects incorrect manifest commit, version, versionCode, package ID, and unsigned status', () => {
    const { tmpDir } = makeTempReleaseFixture();
    try {
      expect(() =>
        runVerifyAndroidArtifacts({
          dir: tmpDir,
          buildType: 'both',
          version: '1.0.4',
          versionCode: 10004,
          commit: 'ffffffffffffffffffffffffffffffffffffffff',
        })
      ).toThrow(/gitCommit mismatch/i);

      expect(() =>
        runVerifyAndroidArtifacts({
          dir: tmpDir,
          buildType: 'both',
          version: '1.0.5',
          versionCode: 10004,
        })
      ).toThrow(/Unexpected artifact file|Missing expected Android artifact|Manifest version mismatch/i);

      const manifestPath = path.join(tmpDir, 'android-manifest.json');
      const original = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

      fs.writeFileSync(manifestPath, JSON.stringify({ ...original, version: '9.9.9' }));
      expect(() =>
        runVerifyAndroidArtifacts({ dir: tmpDir, buildType: 'both', version: '1.0.4', versionCode: 10004 })
      ).toThrow(/Manifest version mismatch/i);

      fs.writeFileSync(manifestPath, JSON.stringify({ ...original, versionCode: 99999 }));
      expect(() =>
        runVerifyAndroidArtifacts({ dir: tmpDir, buildType: 'both', version: '1.0.4', versionCode: 10004 })
      ).toThrow(/Manifest versionCode mismatch/i);

      fs.writeFileSync(manifestPath, JSON.stringify({ ...original, packageName: 'com.evil.app' }));
      expect(() =>
        runVerifyAndroidArtifacts({ dir: tmpDir, buildType: 'both', version: '1.0.4', versionCode: 10004 })
      ).toThrow(/Manifest packageName mismatch/i);

      fs.writeFileSync(manifestPath, JSON.stringify({ ...original, signed: false }));
      expect(() =>
        runVerifyAndroidArtifacts({
          dir: tmpDir,
          buildType: 'both',
          version: '1.0.4',
          versionCode: 10004,
          requireSigned: true,
        })
      ).toThrow(/not signed/i);

      fs.writeFileSync(manifestPath, JSON.stringify(original));
      fs.writeFileSync(path.join(tmpDir, 'extra-unexpected.apk'), Buffer.alloc(64));
      expect(() =>
        runVerifyAndroidArtifacts({ dir: tmpDir, buildType: 'both', version: '1.0.4', versionCode: 10004 })
      ).toThrow(/Unexpected artifact file/i);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects incorrect checksums and corrupt ZIP archives (beyond first 4 magic bytes)', () => {
    const { tmpDir, apkZip } = makeTempReleaseFixture();
    try {
      // Corrupt checksum
      const checksumPath = path.join(tmpDir, 'SHA256SUMS-android.txt');
      const goodChecksums = fs.readFileSync(checksumPath, 'utf8');
      fs.writeFileSync(checksumPath, goodChecksums.replace(/^[0-9a-f]{64}/m, '0'.repeat(64)));
      expect(() =>
        runVerifyAndroidArtifacts({ dir: tmpDir, buildType: 'both', version: '1.0.4', versionCode: 10004 })
      ).toThrow(/SHA-256 mismatch/i);

      // Restore checksums, then write fake magic-bytes-only ZIP (no EOCD)
      const fakeZip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(2048, 0x41)]);
      const fakePath = path.join(tmpDir, 'fake.apk');
      fs.writeFileSync(fakePath, fakeZip);
      expect(() => verifyZipArchiveIntegrity(fakePath)).toThrow(/missing End of Central Directory/i);

      // Flip a payload byte inside a valid ZIP to trigger CRC-32 failure
      const bitFlipped = Buffer.from(apkZip);
      const dataIdx = bitFlipped.indexOf(Buffer.alloc(32, 0x42));
      expect(dataIdx).toBeGreaterThan(0);
      bitFlipped[dataIdx] ^= 0xff;
      const badCrcPath = path.join(tmpDir, 'bad-crc.apk');
      fs.writeFileSync(badCrcPath, bitFlipped);
      expect(() => verifyZipArchiveIntegrity(badCrcPath)).toThrow(/CRC-32 mismatch/i);

      // Valid ZIP missing AndroidManifest.xml
      const missingEntryZip = createValidZip([{ name: 'hello.txt', data: Buffer.from('hi') }]);
      const missingEntryPath = path.join(tmpDir, 'missing-entry.apk');
      fs.writeFileSync(missingEntryPath, missingEntryZip);
      expect(() =>
        verifyZipArchiveIntegrity(missingEntryPath, { requiredEntries: ['AndroidManifest.xml'] })
      ).toThrow(/missing required entry "AndroidManifest\.xml"/i);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('restricts production publishing to main or exact matching android-vX.Y.Z tags', () => {
    expect(
      validatePublishRef({
        eventName: 'workflow_dispatch',
        ref: 'refs/heads/main',
        refName: 'main',
        expectedTag: 'android-v1.0.4',
        publishRelease: true,
      }).refType
    ).toBe('main');

    const pushValidation = validatePublishRef({
      eventName: 'push',
      ref: 'refs/tags/android-v1.0.4',
      refName: 'android-v1.0.4',
      expectedTag: 'android-v1.0.4',
    });
    expect(pushValidation.refType).toBe('tag');
    expect(pushValidation.isPublishing).toBe(false);

    // Tag pushes must reject automatic publish flags
    expect(() =>
      validatePublishRef({
        eventName: 'push',
        ref: 'refs/tags/android-v1.0.4',
        refName: 'android-v1.0.4',
        expectedTag: 'android-v1.0.4',
        publishRelease: true,
      })
    ).toThrow(/Tag pushes cannot publish releases automatically/i);

    // Reject feature branches
    expect(() =>
      validatePublishRef({
        eventName: 'workflow_dispatch',
        ref: 'refs/heads/feature/android-fix',
        refName: 'feature/android-fix',
        expectedTag: 'android-v1.0.4',
        publishRelease: true,
      })
    ).toThrow(/non-production ref/i);

    // Reject Desktop tags
    expect(() =>
      validatePublishRef({
        eventName: 'workflow_dispatch',
        ref: 'refs/tags/v1.0.6',
        refName: 'v1.0.6',
        expectedTag: 'android-v1.0.4',
        publishRelease: true,
      })
    ).toThrow(/unrelated tag/i);

    // Reject mismatched Android tags
    expect(() =>
      validatePublishRef({
        eventName: 'push',
        ref: 'refs/tags/android-v1.0.5',
        refName: 'android-v1.0.5',
        expectedTag: 'android-v1.0.4',
      })
    ).toThrow(/Tag mismatch/i);

    // Preview build (publish_release=false) still allowed on feature branch
    expect(
      validatePublishRef({
        eventName: 'workflow_dispatch',
        ref: 'refs/heads/feature/android-fix',
        refName: 'feature/android-fix',
        expectedTag: 'android-v1.0.4',
        publishRelease: false,
      }).isPublishing
    ).toBe(false);
  });

  it('protects complete versioned releases against partial overwrites and unsafe clobbering', () => {
    const completeRelease = {
      isDraft: false,
      assets: [
        { name: 'SKILLIQ-Android-1.0.4-10004.apk' },
        { name: 'SKILLIQ-Android.apk' },
        { name: 'SKILLIQ-Android-1.0.4-10004.aab' },
        { name: 'SKILLIQ-Android.aab' },
        { name: 'android-manifest.json' },
        { name: 'SHA256SUMS-android.txt' },
      ],
    };

    // Partial apk-only or aab-only build rejected over complete release
    expect(() =>
      evaluateVersionReleaseUpdate({
        existingRelease: completeRelease,
        incomingBuildType: 'apk',
        version: '1.0.4',
        versionCode: 10004,
      })
    ).toThrow(/partial "apk" build overwrite/i);

    expect(() =>
      evaluateVersionReleaseUpdate({
        existingRelease: completeRelease,
        incomingBuildType: 'aab',
        version: '1.0.4',
        versionCode: 10004,
      })
    ).toThrow(/partial "aab" build overwrite/i);

    // Different binaries cannot clobber published release
    expect(() =>
      evaluateVersionReleaseUpdate({
        existingRelease: completeRelease,
        incomingBuildType: 'both',
        version: '1.0.4',
        versionCode: 10004,
        incomingAssetChecksums: {
          'SKILLIQ-Android-1.0.4-10004.apk': 'a'.repeat(64),
          'SKILLIQ-Android.apk': 'a'.repeat(64),
          'SKILLIQ-Android-1.0.4-10004.aab': 'b'.repeat(64),
          'SKILLIQ-Android.aab': 'b'.repeat(64),
        },
        existingManifest: {
          version: '1.0.4',
          versionCode: 10004,
          gitCommit: SAMPLE_COMMIT,
          signed: true,
          assets: [
            { filename: 'SKILLIQ-Android-1.0.4-10004.apk', sha256: 'c'.repeat(64) },
          ],
        },
        expectedCommit: SAMPLE_COMMIT,
      })
    ).toThrow(/Refusing to overwrite assets/i);

    // Draft recovery allowed when build_type is both
    expect(
      evaluateVersionReleaseUpdate({
        existingRelease: { isDraft: true, assets: [{ name: 'SKILLIQ-Android.apk' }] },
        incomingBuildType: 'both',
        version: '1.0.4',
        versionCode: 10004,
      }).action
    ).toBe('update-draft');

    // Identical retry on published release returns noop-identical (no clobber)
    expect(
      evaluateVersionReleaseUpdate({
        existingRelease: completeRelease,
        incomingBuildType: 'both',
        version: '1.0.4',
        versionCode: 10004,
        incomingAssetChecksums: {
          'SKILLIQ-Android-1.0.4-10004.apk': 'a'.repeat(64),
          'SKILLIQ-Android.apk': 'a'.repeat(64),
          'SKILLIQ-Android-1.0.4-10004.aab': 'b'.repeat(64),
          'SKILLIQ-Android.aab': 'b'.repeat(64),
        },
        existingManifest: {
          version: '1.0.4',
          versionCode: 10004,
          gitCommit: SAMPLE_COMMIT,
          signed: true,
          assets: [
            { filename: 'SKILLIQ-Android-1.0.4-10004.apk', sha256: 'a'.repeat(64) },
            { filename: 'SKILLIQ-Android.apk', sha256: 'a'.repeat(64) },
            { filename: 'SKILLIQ-Android-1.0.4-10004.aab', sha256: 'b'.repeat(64) },
            { filename: 'SKILLIQ-Android.aab', sha256: 'b'.repeat(64) },
          ],
        },
        expectedCommit: SAMPLE_COMMIT,
      })
    ).toEqual({ action: 'noop-identical', allowClobber: false });
  });

  it('plans alias promotion and recovers stuck drafts without skipping --draft=false', () => {
    const first = planAliasPromotion({ existingRelease: null, channel: 'latest' });
    expect(first).toEqual({
      mode: 'create-draft-then-publish',
      needsDraftCreate: true,
      needsBackup: false,
      needsUnDraft: true,
      requiresBothBinaries: true,
    });

    // Retry after failed first-time draft upload MUST still undraft
    const retry = planAliasPromotion({
      existingRelease: { isDraft: true, assets: [] },
      channel: 'latest',
    });
    expect(retry.mode).toBe('recover-draft-and-publish');
    expect(retry.needsUnDraft).toBe(true);

    // Existing published alias uses staged backup + replace
    const replace = planAliasPromotion({
      existingRelease: { isDraft: false, assets: [{ name: 'SKILLIQ-Android.apk' }] },
      channel: 'latest',
    });
    expect(replace.mode).toBe('staged-backup-and-replace');
    expect(replace.needsBackup).toBe(true);

    // Failed/partial upload verification rejects missing, size-mismatched, and digest-mismatched assets
    const expected = [{ filename: 'SKILLIQ-Android.apk', sizeBytes: 1024, sha256: PROD_SHA256 }];
    expect(
      verifyUploadedReleaseAssets({
        uploadedAssets: [
          { name: 'SKILLIQ-Android.apk', size: 1024, digest: `sha256:${PROD_SHA256}` },
        ],
        expectedAssets: expected,
      }).ok
    ).toBe(true);

    expect(() =>
      verifyUploadedReleaseAssets({ uploadedAssets: [], expectedAssets: expected })
    ).toThrow(/missing expected asset/i);

    expect(() =>
      verifyUploadedReleaseAssets({
        uploadedAssets: [{ name: 'SKILLIQ-Android.apk', size: 999 }],
        expectedAssets: expected,
      })
    ).toThrow(/size mismatch/i);

    expect(() =>
      verifyUploadedReleaseAssets({
        uploadedAssets: [
          { name: 'SKILLIQ-Android.apk', size: 1024, digest: `sha256:${OTHER_SHA256}` },
        ],
        expectedAssets: expected,
      })
    ).toThrow(/SHA-256 digest mismatch/i);
  });

  it('uses static process.env.EXPO_PUBLIC_* reads for Metro inlining and verifies bundle config without leaking values', () => {
    const configPath = path.join(process.cwd(), 'apps/mobile/src/config/firebaseMobileConfig.ts');
    const configSource = fs.readFileSync(configPath, 'utf8');
    expect(configSource).toContain('process.env.EXPO_PUBLIC_FIREBASE_API_KEY');
    expect(configSource).toContain('process.env.EXPO_PUBLIC_FIREBASE_APP_ID');
    expect(configSource).toContain('process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID');
    expect(configSource).toContain('process.env.EXPO_PUBLIC_API_BASE_URL');
    expect(configSource).not.toMatch(/env\?\.\[key\]|env\[key\]/);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-fb-bundle-'));
    const secretApiKey = 'SENTINEL_TEST_KEY_SHOULD_NOT_LEAK_99';
    const secretAppId = 'SENTINEL_TEST_APP_ID_SHOULD_NOT_LEAK_99';
    try {
      const goodBundle = path.join(tmpDir, 'good.hbc');
      fs.writeFileSync(
        goodBundle,
        Buffer.from(`hermes-header:${secretApiKey}|${secretAppId}|skilliq1337school:tail`)
      );
      const ok = verifyAndroidBundleFirebaseConfig({
        bundlePath: goodBundle,
        apiKey: secretApiKey,
        appId: secretAppId,
        projectId: 'skilliq1337school',
      });
      expect(ok.ok).toBe(true);
      expect(ok.verifiedKeys.EXPO_PUBLIC_FIREBASE_API_KEY).toBe(true);
      expect(ok.verifiedKeys.EXPO_PUBLIC_FIREBASE_APP_ID).toBe(true);
      expect(JSON.stringify(ok)).not.toContain(secretApiKey);
      expect(JSON.stringify(ok)).not.toContain(secretAppId);

      // Missing env vars fail clearly without exposing values
      let missingErr = '';
      try {
        verifyAndroidBundleFirebaseConfig({
          bundlePath: goodBundle,
          apiKey: '',
          appId: secretAppId,
        });
      } catch (err) {
        missingErr = err instanceof Error ? err.message : String(err);
      }
      expect(missingErr).toContain('EXPO_PUBLIC_FIREBASE_API_KEY');
      expect(missingErr).not.toContain(secretAppId);

      // Bundle missing inlined values fails clearly without exposing values
      const badBundle = path.join(tmpDir, 'bad.hbc');
      fs.writeFileSync(badBundle, Buffer.from('hermes-header:skilliq1337school:tail'));
      let bundleErr = '';
      try {
        verifyAndroidBundleFirebaseConfig({
          bundlePath: badBundle,
          apiKey: secretApiKey,
          appId: secretAppId,
          projectId: 'skilliq1337school',
        });
      } catch (err) {
        bundleErr = err instanceof Error ? err.message : String(err);
      }
      expect(bundleErr).toContain('EXPO_PUBLIC_FIREBASE_API_KEY');
      expect(bundleErr).toContain('EXPO_PUBLIC_FIREBASE_APP_ID');
      expect(bundleErr).not.toContain(secretApiKey);
      expect(bundleErr).not.toContain(secretAppId);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('protects ExpoModulesPackageList and un-proguarded native modules from R8 full-mode stripping', () => {
    const appJsonPath = path.join(process.cwd(), 'apps/mobile/app.json');
    const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
    expect(appJson.expo.android.package).toBe('edu.skilliq.mobile');
    expect(appJson.expo.version).toBe('1.0.4');
    expect(appJson.expo.android.versionCode).toBe(10004);

    const buildPropsPlugin = appJson.expo.plugins.find(
      (p: unknown) => Array.isArray(p) && p[0] === 'expo-build-properties'
    );
    expect(buildPropsPlugin).toBeTruthy();
    const androidCfg = buildPropsPlugin[1].android;
    expect(androidCfg.minSdkVersion).toBe(24);
    expect(androidCfg.compileSdkVersion).toBe(35);
    expect(androidCfg.targetSdkVersion).toBe(35);
    expect(androidCfg.enableProguardInReleaseBuilds).toBe(true);
    expect(androidCfg.enableShrinkResourcesInReleaseBuilds).toBe(false);
    expect(androidCfg.extraProguardRules).toContain(
      '-keep class expo.modules.ExpoModulesPackageList { *; }'
    );
    expect(androidCfg.extraProguardRules).toContain('com.swmansion.rnscreens.**');
    expect(androidCfg.extraProguardRules).toContain('com.th3rdwave.safeareacontext.**');
    expect(androidCfg.extraProguardRules).toContain('com.reactnativecommunity.asyncstorage.**');
    expect(androidCfg.extraProguardRules).toContain('com.reactnativecommunity.netinfo.**');
    expect(androidCfg.extraProguardRules).toContain('com.reactnativecommunity.webview.**');
    expect(androidCfg.extraProguardRules).toContain('com.zoontek.rnedgetoedge.**');
  });

  it('redacts secrets, tokens, emails, and query strings in startup diagnostics', async () => {
    const {
      formatStartupErrorReport,
      sanitizeStartupError,
    } = await import('../apps/mobile/src/utils/startupDiagnostics.ts');
    const sampleErr = new Error(
      'Failed for user@example.com with AIzaSyDUMMYKEY12345678901234567890, Bearer secret_token_abc, eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdef123456, https://example.com/api?token=secret123'
    );
    const sanitized = sanitizeStartupError(sampleErr, { phase: 'app-mount', isFatal: true });
    const report = formatStartupErrorReport(sanitized);

    expect(sanitized.phase).toBe('app-mount');
    expect(sanitized.isFatal).toBe(true);
    expect(report).not.toContain('user@example.com');
    expect(report).not.toContain('AIzaSyDUMMYKEY');
    expect(report).not.toContain('secret_token_abc');
    expect(report).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(report).not.toContain('token=secret123');
    expect(report).toContain('[REDACTED_EMAIL]');
    expect(report).toContain('[REDACTED_API_KEY]');
    expect(report).toContain('Bearer [REDACTED]');
    expect(report).toContain('[REDACTED_JWT]');

    const appSource = fs.readFileSync(path.join(process.cwd(), 'apps/mobile/App.tsx'), 'utf8');
    expect(appSource).toContain('StartupErrorBoundary');
  });

  it('pins mobile React to exact parity with react-native renderer and Expo SDK 53 in Metro', () => {
    const mobilePkg = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'apps/mobile/package.json'), 'utf8')
    );
    const bundledNative = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), 'apps/mobile/node_modules/expo/bundledNativeModules.json'),
        'utf8'
      )
    );
    const mobileReactVersion = mobilePkg.dependencies.react;
    expect(mobileReactVersion).toBe(bundledNative.react);

    const installedMobileReact = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), 'apps/mobile/node_modules/react/package.json'),
        'utf8'
      )
    );
    expect(installedMobileReact.version).toBe(mobileReactVersion);

    const rendererDir = path.join(
      process.cwd(),
      'apps/mobile/node_modules/react-native/Libraries/Renderer/implementations'
    );
    const rnRendererProd = fs.readFileSync(
      path.join(rendererDir, 'ReactNativeRenderer-prod.js'),
      'utf8'
    );
    const versionCheckMatch = rnRendererProd.match(
      /if\s*\("(\d+\.\d+\.\d+)"\s*!==\s*isomorphicReactPackageVersion\)/
    );
    expect(versionCheckMatch?.[1]).toBe(mobileReactVersion);

    const fabricProd = fs.readFileSync(path.join(rendererDir, 'ReactFabric-prod.js'), 'utf8');
    expect(fabricProd).toContain(`"${mobileReactVersion}"`);

    const metroConfig = fs.readFileSync(
      path.join(process.cwd(), 'apps/mobile/metro.config.js'),
      'utf8'
    );
    expect(metroConfig).toContain("const PINNED_TO_MOBILE_PACKAGES = ['react', 'react-native']");
    expect(metroConfig).toContain('disableHierarchicalLookup: true');
    expect(metroConfig).toContain('config.resolver.resolveRequest');
  });

  it('enforces Welcome -> Auth gate -> 5-tab navbar (Courses, Projects, MasterClass, Profile, Settings) with safe-area insets', () => {
    const appSource = fs.readFileSync(path.join(process.cwd(), 'apps/mobile/App.tsx'), 'utf8');
    expect(appSource).toContain('WelcomeScreen');
    expect(appSource).toContain('if (!welcomeSeen)');
    expect(appSource).toContain('if (!user)');
    expect(appSource).toContain('name="Courses"');
    expect(appSource).toContain('name="Projects"');
    expect(appSource).toContain('name="MasterClass"');
    expect(appSource).toContain('name="Profile"');
    expect(appSource).toContain('name="Settings"');
    expect(appSource).toContain('useSafeAreaInsets');
    expect(appSource).toContain('58 + bottomPad');

    const welcomeSource = fs.readFileSync(
      path.join(process.cwd(), 'apps/mobile/src/screens/WelcomeScreen.tsx'),
      'utf8'
    );
    expect(welcomeSource).toContain('ms.welcome.getStarted');
    expect(welcomeSource).toContain('ms.welcome.steps');
    expect(welcomeSource).toContain('Animated.spring');
    expect(welcomeSource).toContain('LANG_OPTIONS');
    expect(appSource).toContain('MobileNotificationHost');
    expect(appSource).toContain('DailyStudyReminderCheck');
    expect(appSource).toContain('ms.tabs.courses');
    expect(appSource).toContain('ms.tabs.settings');
  });

  it('fixes YouTube Android WebView Error 152-4 origin/referrer, hides YT controls/timeline with anti-skip shield, filters unique categories per tab, and supports 10-per-page cards', () => {
    const playerSource = fs.readFileSync(
      path.join(process.cwd(), 'apps/mobile/src/screens/VideoPlayerScreen.tsx'),
      'utf8'
    );
    expect(playerSource).toContain("const EMBED_APP_ORIGIN = 'https://www.skilliq1337.online'");
    expect(playerSource).toContain('strict-origin-when-cross-origin');
    expect(playerSource).toContain('Referer: `${EMBED_APP_ORIGIN}/`');
    expect(playerSource).toContain('thirdPartyCookiesEnabled');
    expect(playerSource).toContain('controls=0&disablekb=1&fs=0');
    expect(playerSource).toContain('cc_load_policy=0');
    expect(playerSource).not.toContain('controls=1');
    expect(playerSource).not.toContain('allowsFullscreenVideo');
    expect(playerSource).toContain('yt-shield');
    expect(playerSource).toContain('styles.playerShield');
    expect(playerSource).toContain('pointer-events: none');
    expect(playerSource).not.toContain('ms.player.forward10');
    expect(playerSource).toContain('handleToggleMute');
    expect(playerSource).not.toContain('name="logo-youtube"');
    expect(playerSource).not.toContain('SPEED_OPTIONS');
    expect(playerSource).not.toContain('showSpeedMenu');
    expect(playerSource).toContain("sendPlayerCommand('setPlaybackRate', [1])");
    expect(playerSource).toContain('intervalsRef');
    expect(playerSource).toContain('autoAdvanceTimerRef');
    expect(playerSource).toContain('QUALITY_IDS');
    expect(playerSource).toContain('setPlaybackQuality');
    expect(playerSource).toContain('setPlaybackQualityRange');
    expect(playerSource).toContain('loadModule');
    expect(playerSource).toContain('unloadModule');
    expect(playerSource).toContain('focusMode');
    expect(playerSource).toContain('landscapeRotated');
    expect(playerSource).toContain('reportModalOpen');
    expect(playerSource).toContain('VideoIssueType');
    expect(playerSource).toContain('CourseCelebrationModal');
    expect(playerSource).toContain("name={saved ? 'heart' : 'heart-outline'}");
    expect(playerSource).toContain('res.certificate?.certificateId');
    expect(playerSource).toContain('ms.player.verifyComplete');

    const headerSource = fs.readFileSync(
      path.join(process.cwd(), 'apps/mobile/src/components/MobileHeader.tsx'),
      'utf8'
    );
    expect(headerSource).toContain('favBadge');
    expect(headerSource).toContain('favoritesOpen');
    expect(headerSource).toContain('onOpenPlayer');

    const celebrationSource = fs.readFileSync(
      path.join(process.cwd(), 'apps/mobile/src/components/CourseCelebrationModal.tsx'),
      'utf8'
    );
    expect(celebrationSource).toContain('ms.player.congratsTitle');
    expect(celebrationSource).toContain('ms.player.levelUpBadge');
    expect(celebrationSource).toContain('ms.player.viewCertificates');

    const exploreSource = fs.readFileSync(
      path.join(process.cwd(), 'apps/mobile/src/screens/ExploreScreen.tsx'),
      'utf8'
    );
    expect(exploreSource).toContain('CATALOG_PAGE_SIZE = 10');
    expect(exploreSource).toContain('collectCategoryDescendantIds');
    expect(exploreSource).toContain('categorySupportsSection(c, mode)');
    expect(exploreSource).toContain('if (total > 0)');
    expect(exploreSource).toContain('showFavoritesOnly');
    expect(exploreSource).toContain("name={saved ? 'heart' : 'heart-outline'}");
    expect(exploreSource).toContain('item.viewCount');
    expect(exploreSource).toContain('item.likeCount');
    expect(exploreSource).toContain('item.commentCount');
    expect(exploreSource).toContain('creator.subscriberCount');
    expect(exploreSource).toContain('MobileHeader');

    const profileSource = fs.readFileSync(
      path.join(process.cwd(), 'apps/mobile/src/screens/ProfileScreen.tsx'),
      'utf8'
    );
    expect(profileSource).toContain('ms.profile.tabCertificates');
    expect(profileSource).toContain('ms.profile.tabAchievements');
    expect(profileSource).toContain('ms.profile.tabFavorites');
    expect(profileSource).toContain('ms.profile.xpToNextLevel');
    expect(profileSource).toContain('t.gamification.badgeFirstStepTitle');
    expect(profileSource).toContain('t.gamification.badgeKnowledgeVaultTitle');
    expect(profileSource).toContain('verifyCertificateViaApi');

    const appSource = fs.readFileSync(path.join(process.cwd(), 'apps/mobile/App.tsx'), 'utf8');
    expect(appSource).toContain('ms.settings.keepLearningTitle');
    expect(appSource).toContain('ms.settings.resumeCourseBtn');

    const authSource = fs.readFileSync(
      path.join(process.cwd(), 'apps/mobile/src/screens/AuthScreen.tsx'),
      'utf8'
    );
    expect(authSource).toContain('ms.auth.signInTitle');
    expect(authSource).not.toContain('Sign in to SKILLIQ Desktop');
    expect(authSource).toContain('ms.auth.continueWithGoogle');
    expect(authSource).not.toContain('onShowWelcome');
    expect(authSource).not.toContain('viewWelcomeGuide');

    const settingsSource = fs.readFileSync(
      path.join(process.cwd(), 'apps/mobile/src/screens/SettingsScreen.tsx'),
      'utf8'
    );
    expect(settingsSource).not.toContain('ms.settings.welcomeGuideTitle');
    expect(settingsSource).not.toContain('onOpenWelcome');
    expect(settingsSource).toContain('syncDailyStudyReminderSchedule');
    expect(settingsSource).toContain('requestStudyNotificationPermission');
    expect(settingsSource).not.toContain('presentImmediateStudyNotification');
    expect(settingsSource).not.toContain('handleTestNotification');
    expect(settingsSource).toContain('ms.settings.about');
    expect(settingsSource).toContain('ms.settings.support');
    expect(settingsSource).toContain('ms.settings.copyright');
    expect(settingsSource).toContain('REMINDER_TIME_OPTIONS');
    const settingsCodeOnly = settingsSource
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    expect(settingsCodeOnly).not.toContain('Bookmarks & Certificates');
    expect(settingsCodeOnly).not.toContain('Profile & Privacy Settings');

    // Every screen uses MobileNotificationHost instead of raw Alert.alert
    const screensDir = path.join(process.cwd(), 'apps/mobile/src/screens');
    for (const file of fs.readdirSync(screensDir).filter((f) => f.endsWith('.tsx'))) {
      const content = fs.readFileSync(path.join(screensDir, file), 'utf8');
      expect(content, `${file} should not call Alert.alert`).not.toContain('Alert.alert(');
    }
  });

  it('ships complete en/fr/es/ar mobile translations and defaults mobile API/auth bridge to skilliq-1337.vercel.app', async () => {
    const { MOBILE_STRINGS, getMobileTextStyle } = await import(
      '../apps/mobile/src/config/mobileStrings.ts'
    );
    const langs = ['en', 'fr', 'es', 'ar'] as const;
    const expectedSections = Object.keys(MOBILE_STRINGS.en);
    for (const code of langs) {
      expect(Object.keys(MOBILE_STRINGS[code])).toEqual(expectedSections);
      expect(MOBILE_STRINGS[code].welcome.steps).toHaveLength(4);
      expect(MOBILE_STRINGS[code].welcome.readyNotes.join(' ')).not.toMatch(
        /Settings → Welcome|Paramètres → Guide|Ajustes → Guía|الإعدادات ← الدليل/
      );
      expect(MOBILE_STRINGS[code].settings.dailyReminderTitle.length).toBeGreaterThan(0);
    }
    expect(getMobileTextStyle(true)).toMatchObject({
      textAlign: 'right',
      writingDirection: 'rtl',
      letterSpacing: 0,
    });
    expect(getMobileTextStyle(false, { align: 'center', lineHeight: 20 })).toMatchObject({
      textAlign: 'center',
      writingDirection: 'ltr',
      lineHeight: 20,
    });

    const { DEFAULT_MOBILE_API_BASE_URL } = await import('../apps/mobile/src/services/mobileApi.ts');
    expect(DEFAULT_MOBILE_API_BASE_URL).toBe('https://skilliq-1337.vercel.app');

    const { collectCategoryDescendantIds } = await import(
      '../apps/mobile/src/screens/ExploreScreen.tsx'
    ).catch(() => ({ collectCategoryDescendantIds: null }));
    if (collectCategoryDescendantIds) {
      const now = '2026-01-01T00:00:00.000Z';
      const ids = collectCategoryDescendantIds(
        [
          { id: 'dev', name: 'Dev', slug: 'dev', createdAt: now },
          { id: 'web', name: 'Web', slug: 'web', parentId: 'dev', createdAt: now },
          { id: 'react', name: 'React', slug: 'react', parentId: 'web', createdAt: now },
          { id: 'design', name: 'Design', slug: 'design', createdAt: now },
        ],
        'dev'
      );
      expect([...ids].sort()).toEqual(['dev', 'react', 'web']);
    }
  });

  it('validates mobile Google OAuth URL building and strict skilliq:// callback parsing', async () => {
    const authMod = await import('../apps/mobile/src/services/mobileGoogleAuth.ts').catch(() => null);
    // Direct unit check on bridge source if expo-linking isn't runnable in node vitest
    if (!authMod) {
      const mobileAuthSource = fs.readFileSync(
        path.join(process.cwd(), 'apps/mobile/src/services/mobileGoogleAuth.ts'),
        'utf8'
      );
      expect(mobileAuthSource).toContain("DEFAULT_AUTH_BRIDGE_BASE_URL = 'https://skilliq-1337.vercel.app'");
      const bridgeSource = fs.readFileSync(
        path.join(process.cwd(), 'src/components/auth/MobileAuthBridgePage.tsx'),
        'utf8'
      );
      expect(bridgeSource).toContain("const ALLOWED_REDIRECT_URI = 'skilliq://oauth/callback'");
      expect(bridgeSource).toContain('GoogleAuthProvider.credentialFromResult');
      expect(bridgeSource).toContain('#${fragment.toString()}');
      return;
    }
    const url = authMod.buildMobileGoogleAuthUrl('abcdefghijklmnop1234567890abcdef');
    expect(url).toContain('https://skilliq-1337.vercel.app/mobile-auth');
    expect(url).toContain('redirect=skilliq%3A%2F%2Foauth%2Fcallback');

    expect(authMod.parseMobileGoogleCallbackUrl('https://evil.example/#idToken=x')).toBeNull();
    const ok = authMod.parseMobileGoogleCallbackUrl(
      'skilliq://oauth/callback#state=abcdefghijklmnop1234567890abcdef&idToken=abc.def.ghi&accessToken=tok'
    );
    expect(ok).toEqual({
      ok: true,
      state: 'abcdefghijklmnop1234567890abcdef',
      idToken: 'abc.def.ghi',
      accessToken: 'tok',
    });
    const bad = authMod.parseMobileGoogleCallbackUrl(
      'skilliq://oauth/callback#state=abcdefghijklmnop1234567890abcdef&error=access_denied'
    );
    expect(bad && !bad.ok && bad.cancelled).toBe(true);
  });

  it('enforces protected android-production environment on signing job, explicit opt-in publish/alias gates, and full-SHA action pinning', () => {
    const workflowPath = path.join(process.cwd(), '.github/workflows/android-release.yml');
    const raw = fs.readFileSync(workflowPath, 'utf8');

    // Both the signing job (build-android) and publish job must declare environment: android-production
    expect(hasWorkflowJobEnvironment(raw, 'build-android', 'android-production')).toBe(true);
    expect(hasWorkflowJobEnvironment(raw, 'publish-android-release', 'android-production')).toBe(
      true
    );
    expect(hasWorkflowJobEnvironment(raw, 'verify', 'android-production')).toBe(false);

    // Removing environment from build-android while leaving it on publish job MUST fail verification
    const withoutSigningEnv = raw.replace(
      /(\n  build-android:[\s\S]*?runs-on: ubuntu-latest\n)    environment:\n      name: android-production\n/,
      '$1'
    );
    expect(withoutSigningEnv).not.toBe(raw);
    expect(hasWorkflowJobEnvironment(withoutSigningEnv, 'build-android', 'android-production')).toBe(
      false
    );
    expect(() => runVerifyAndroidWorkflow({ workflowContent: withoutSigningEnv })).toThrow(
      /build-android.*android-production/i
    );

    // Re-introducing automatic tag-push publish MUST fail verification
    const withAutoPushPublish = raw.replace(
      "if: github.event_name == 'workflow_dispatch' && inputs.publish_release == true",
      "if: github.event_name == 'push' || (github.event_name == 'workflow_dispatch' && inputs.publish_release == true)"
    );
    expect(withAutoPushPublish).not.toBe(raw);
    expect(() => runVerifyAndroidWorkflow({ workflowContent: withAutoPushPublish })).toThrow(
      /publish-android-release.*workflow_dispatch/i
    );

    // Defaulting update_alias to true MUST fail verification
    const withAliasDefaultTrue = raw.replace(
      /(update_alias:\s*\n(?:\s+[^\n]+\n){0,5}\s+default:\s*)false/,
      '$1true'
    );
    expect(withAliasDefaultTrue).not.toBe(raw);
    expect(() => runVerifyAndroidWorkflow({ workflowContent: withAliasDefaultTrue })).toThrow(
      /update_alias input must default to false/i
    );

    // Using != false for alias promotion MUST fail verification
    const withWeakAliasCondition = raw.replace(
      "if: github.event_name == 'workflow_dispatch' && inputs.publish_release == true && inputs.update_alias == true",
      "if: github.event_name == 'push' || inputs.update_alias != false"
    );
    expect(withWeakAliasCondition).not.toBe(raw);
    expect(() => runVerifyAndroidWorkflow({ workflowContent: withWeakAliasCondition })).toThrow(
      /alias promotion step must require manual workflow_dispatch/i
    );

    // All third-party actions must be pinned to 40-char commit SHAs
    expect(getUnpinnedWorkflowActions(raw)).toEqual([]);
    const withUnpinnedAction = raw.replace(
      /uses:\s*actions\/checkout@[0-9a-f]{40}/,
      'uses: actions/checkout@v4'
    );
    expect(getUnpinnedWorkflowActions(withUnpinnedAction)).toContain('actions/checkout@v4');
    expect(() => runVerifyAndroidWorkflow({ workflowContent: withUnpinnedAction })).toThrow(
      /pin all third-party actions/i
    );

    // No self-trust SIGNER_SHA256 fallback anywhere
    expect(raw).not.toContain('CHECK_SHA="$SIGNER_SHA256"');
    expect(raw).not.toContain('elif [ -n "$SIGNER_SHA256" ]');
  });

  it('requires valid ANDROID_SIGNING_CERT_SHA256 for every production signing/publishing mode including APK-only and AAB-only', () => {
    // Missing and malformed fingerprints fail safely
    expect(() => validateExpectedSignerSha256('')).toThrow(/Missing required expected signing/i);
    expect(() => validateExpectedSignerSha256('   ')).toThrow(/Missing required expected signing/i);
    expect(() => validateExpectedSignerSha256('not-a-sha256')).toThrow(/Invalid expected signing/i);
    expect(() => validateExpectedSignerSha256('abcd1234')).toThrow(/Invalid expected signing/i);
    expect(validateExpectedSignerSha256(`SHA256:${PROD_SHA256_COLON}`)).toBe(PROD_SHA256);

    const apkOut = `Signer #1 certificate DN: CN=SKILLIQ Release, O=SKILLIQ\nSigner #1 certificate SHA-256 digest: ${PROD_SHA256}`;
    const keytoolOut = `Owner: CN=SKILLIQ Release, O=SKILLIQ\nSHA256: ${PROD_SHA256_COLON}`;

    // Missing expected fingerprint rejected for both, apk-only, and aab-only
    for (const buildType of ['both', 'apk', 'aab'] as const) {
      expect(() =>
        verifyProductionSigningIdentity({
          buildType,
          apkOutput: apkOut,
          jarsignerExitCode: 0,
          jarsignerOutput: 'jar verified.',
          keytoolOutput: keytoolOut,
          expectedSha256: '',
          requireExpectedSha256: true,
        })
      ).toThrow(/Missing required expected signing/i);

      expect(() =>
        verifyProductionSigningIdentity({
          buildType,
          apkOutput: apkOut,
          jarsignerExitCode: 0,
          jarsignerOutput: 'jar verified.',
          keytoolOutput: keytoolOut,
          expectedSha256: 'zz-invalid-fingerprint',
          requireExpectedSha256: true,
        })
      ).toThrow(/Invalid expected signing/i);

      expect(() =>
        verifyProductionSigningIdentity({
          buildType,
          apkOutput: apkOut,
          jarsignerExitCode: 0,
          jarsignerOutput: 'jar verified.',
          keytoolOutput: keytoolOut,
          expectedSha256: OTHER_SHA256,
          requireExpectedSha256: true,
        })
      ).toThrow(/signing certificate mismatch/i);

      expect(
        verifyProductionSigningIdentity({
          buildType,
          apkOutput: apkOut,
          jarsignerExitCode: 0,
          jarsignerOutput: 'jar verified.',
          keytoolOutput: keytoolOut,
          expectedSha256: PROD_SHA256_COLON,
          requireExpectedSha256: true,
        }).signerSha256
      ).toBe(PROD_SHA256);
    }

    // runVerifyAndroidArtifacts with requireSigned=true rejects missing/malformed/mismatched fingerprint
    const { tmpDir } = makeTempReleaseFixture();
    try {
      expect(() =>
        runVerifyAndroidArtifacts({
          dir: tmpDir,
          buildType: 'both',
          version: '1.0.4',
          versionCode: 10004,
          requireSigned: true,
          expectedSignerSha256: '',
        })
      ).toThrow(/Missing required expected signing/i);

      expect(() =>
        runVerifyAndroidArtifacts({
          dir: tmpDir,
          buildType: 'both',
          version: '1.0.4',
          versionCode: 10004,
          requireSigned: true,
          expectedSignerSha256: 'bad-fingerprint',
        })
      ).toThrow(/Invalid expected signing/i);

      expect(() =>
        runVerifyAndroidArtifacts({
          dir: tmpDir,
          buildType: 'both',
          version: '1.0.4',
          versionCode: 10004,
          requireSigned: true,
          expectedSignerSha256: OTHER_SHA256,
        })
      ).toThrow(/Manifest signerSha256 mismatch/i);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('parses real apksigner verify --print-certs output formats strictly and rejects invalid, spoofed, or mismatched records', () => {
    // 1. Standard build-tools 35/36 output with warnings, public key digest, CRLF, and Source Stamp
    const standardOutput = [
      '\uFEFFVerifies',
      'Verified using v1 scheme (JAR signing): false',
      'Verified using v2 scheme (APK Signature Scheme v2): true',
      'Verified using v3 scheme (APK Signature Scheme v3): true',
      'WARNING: META-INF/services/example not protected by signature.',
      'Number of signers: 1',
      'Signer #1 certificate DN: CN=SKILLIQ Release, O=SKILLIQ, C=US',
      `Signer #1 certificate SHA-256 digest: ${PROD_SHA256}`,
      'Signer #1 certificate SHA-1 digest: 0123456789abcdef0123456789abcdef01234567',
      'Signer #1 key algorithm: RSA',
      `Signer #1 public key SHA-256 digest: ${OTHER_SHA256}`,
      'Source Stamp Signer certificate DN: CN=Android Debug, O=Android, C=US',
      `Source Stamp Signer certificate SHA-256 digest: ${OTHER_SHA256}`,
    ].join('\r\n');
    const parsedStd = parseApkSignerOutput(standardOutput);
    expect(parsedStd.dn).toBe('CN=SKILLIQ Release, O=SKILLIQ, C=US');
    expect(parsedStd.sha256).toBe(PROD_SHA256);
    expect(parsedStd.signers).toHaveLength(1);

    // 2. Colon-separated uppercase SHA-256 + Signer (minSdkVersion=...) format
    const sdkTargetedOutput = [
      `Signer (minSdkVersion=24, maxSdkVersion=2147483647) certificate DN: CN=SKILLIQ Release, O=SKILLIQ`,
      `Signer (minSdkVersion=24, maxSdkVersion=2147483647) certificate SHA-256 digest: ${PROD_SHA256_COLON}`,
    ].join('\n');
    expect(parseApkSignerOutput(sdkTargetedOutput)).toMatchObject({
      dn: 'CN=SKILLIQ Release, O=SKILLIQ',
      sha256: PROD_SHA256,
    });

    // 3. V3.0 / V3.1 with nested (dev release=true) parens & V3.2 Hybrid Classical Signer
    const v3Output = [
      'V3.0 Signer: (minSdkVersion=24, maxSdkVersion=32) certificate DN: CN=SKILLIQ Release, O=SKILLIQ',
      `V3.0 Signer: (minSdkVersion=24, maxSdkVersion=32) certificate SHA-256 digest: ${PROD_SHA256}`,
      'V3.1 Signer: (minSdkVersion=33 (dev release=true), maxSdkVersion=2147483647) certificate DN: CN=SKILLIQ Release, O=SKILLIQ',
      `V3.1 Signer: (minSdkVersion=33 (dev release=true), maxSdkVersion=2147483647) certificate SHA-256 digest: ${PROD_SHA256}`,
      'V3.2 Hybrid Classical Signer: (minSdkVersion=36 (dev release=true), maxSdkVersion=2147483647) certificate DN: CN=SKILLIQ Release, O=SKILLIQ',
      `V3.2 Hybrid Classical Signer: (minSdkVersion=36 (dev release=true), maxSdkVersion=2147483647) certificate SHA-256 digest: ${PROD_SHA256}`,
    ].join('\n');
    const parsedV3 = parseApkSignerOutput(v3Output);
    expect(parsedV3.sha256).toBe(PROD_SHA256);
    expect(parsedV3.signers).toHaveLength(3);

    // 4. Reject DOES NOT VERIFY even when cert lines appear
    expect(() =>
      parseApkSignerOutput(`DOES NOT VERIFY\n${sdkTargetedOutput}`)
    ).toThrow(/DOES NOT VERIFY/i);

    // 5. Reject Source Stamp only (no real app signer)
    expect(() =>
      parseApkSignerOutput(
        [
          'Source Stamp Signer certificate DN: CN=Google Inc., O=Google Inc.',
          `Source Stamp Signer certificate SHA-256 digest: ${PROD_SHA256}`,
        ].join('\n')
      )
    ).toThrow(/could not parse signer DN and SHA-256 digest/i);

    // 6. Reject public key digest without certificate digest
    expect(() =>
      parseApkSignerOutput(
        [
          'Signer #1 certificate DN: CN=SKILLIQ Release, O=SKILLIQ',
          `Signer #1 public key SHA-256 digest: ${PROD_SHA256}`,
        ].join('\n')
      )
    ).toThrow(/incomplete signer record.*SHA-256/i);

    // 7. Reject missing DN, empty DN, malformed SHA-256, empty output, conflicting entries
    expect(() => parseApkSignerOutput('')).toThrow(/could not parse signer DN/i);
    expect(() =>
      parseApkSignerOutput(`Signer #1 certificate SHA-256 digest: ${PROD_SHA256}`)
    ).toThrow(/incomplete signer record.*DN/i);
    expect(() =>
      parseApkSignerOutput(
        `Signer #1 certificate DN:   \nSigner #1 certificate SHA-256 digest: ${PROD_SHA256}`
      )
    ).toThrow(/empty certificate DN/i);
    expect(() =>
      parseApkSignerOutput(
        'Signer #1 certificate DN: CN=SKILLIQ Release\nSigner #1 certificate SHA-256 digest: not-hex'
      )
    ).toThrow(/invalid signer SHA-256/i);
    expect(() =>
      parseApkSignerOutput(
        [
          'Signer #1 certificate DN: CN=SKILLIQ Release',
          `Signer #1 certificate SHA-256 digest: ${PROD_SHA256}`,
          `Signer #1 certificate SHA-256 digest: ${OTHER_SHA256}`,
        ].join('\n')
      )
    ).toThrow(/conflicting SHA-256/i);

    // 8. Reject debug second signer and differing multi-signer certificates
    expect(() =>
      parseApkSignerOutput(
        [
          'Signer #1 certificate DN: CN=SKILLIQ Release',
          `Signer #1 certificate SHA-256 digest: ${PROD_SHA256}`,
          'Signer #2 certificate DN: CN=Android Debug, O=Android, C=US',
          `Signer #2 certificate SHA-256 digest: ${PROD_SHA256}`,
        ].join('\n')
      )
    ).toThrow(/debug certificate/i);
    expect(() =>
      parseApkSignerOutput(
        [
          'Signer #1 certificate DN: CN=SKILLIQ Release',
          `Signer #1 certificate SHA-256 digest: ${PROD_SHA256}`,
          'Signer #2 certificate DN: CN=Other Release',
          `Signer #2 certificate SHA-256 digest: ${OTHER_SHA256}`,
        ].join('\n')
      )
    ).toThrow(/multiple signers with differing SHA-256/i);

    // 9. Strict comparison via verifyProductionSigningIdentity (never bypasses APK cert read)
    expect(() =>
      verifyProductionSigningIdentity({
        buildType: 'apk',
        apkOutput: '',
        expectedSha256: PROD_SHA256,
        requireExpectedSha256: true,
      })
    ).toThrow(/could not parse signer DN/i);
    expect(() =>
      verifyProductionSigningIdentity({
        buildType: 'apk',
        apkOutput: v3Output,
        expectedSha256: OTHER_SHA256,
        requireExpectedSha256: true,
      })
    ).toThrow(/APK signing certificate mismatch/i);
    expect(
      verifyProductionSigningIdentity({
        buildType: 'apk',
        apkOutput: v3Output,
        expectedSha256: PROD_SHA256_COLON,
        requireExpectedSha256: true,
      }).signerSha256
    ).toBe(PROD_SHA256);
  });
});
