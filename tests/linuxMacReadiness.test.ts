import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildDesktopApplicationMenuTemplate,
  resolveDesktopWindowCloseAction,
} from '../electron/desktopLifecycle.ts';
import {
  classifyUpdaterError,
  inspectDesktopUpdaterRuntime,
  validateUpdateMetadata,
} from '../electron/updater.ts';
import {
  ElectronOfflineQueueStore,
  OFFLINE_QUEUE_FILENAME,
} from '../electron/offlineQueueStore.ts';
import {
  clearChannelManifestCache,
  resolvePermanentDownloadRequest,
} from '../src/lib/downloadResolver.ts';
import {
  runAuditSecrets,
  runGenerateAliasManifest,
  runGenerateManifest,
  runVerifyChecksums,
  runVerifyWorkflows,
} from '../scripts/release-tools.mjs';

const VALID_SHA512 = `${'C'.repeat(86)}==`;
const tempDirs: string[] = [];

afterEach(() => {
  clearChannelManifestCache();
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Phase 7 — Linux & macOS Production Readiness', () => {
  it('provides macOS Edit/Window/App roles (enabling Cmd+C/V/X/A) and preserves fullscreen-safe close-to-hide', () => {
    const noop = () => {};
    const actions = {
      onNavigateDashboard: noop,
      onNavigateExplore: noop,
      onOpenSearch: noop,
      onNavigateSettings: noop,
      onCheckForUpdates: noop,
      onQuit: noop,
    };

    const macMenu = buildDesktopApplicationMenuTemplate('darwin', actions);
    expect(macMenu.map((m) => m.label)).toEqual(['SKILLIQ', 'Edit', 'View', 'Window', 'Updates']);

    const macEditRoles = macMenu[1].submenu?.map((item) => item.role).filter(Boolean);
    expect(macEditRoles).toEqual(['undo', 'redo', 'cut', 'copy', 'paste', 'delete', 'selectAll']);

    const macWindowRoles = macMenu[3].submenu?.map((item) => item.role).filter(Boolean);
    expect(macWindowRoles).toEqual(['minimize', 'zoom', 'front', 'close']);

    const macAppRoles = macMenu[0].submenu?.map((item) => item.role).filter(Boolean);
    expect(macAppRoles).toEqual(['about', 'services', 'hide', 'hideOthers', 'unhide']);

    const linuxMenu = buildDesktopApplicationMenuTemplate('linux', actions);
    expect(linuxMenu.map((m) => m.label)).toEqual(['SKILLIQ', 'Edit', 'View', 'Updates']);
    expect(linuxMenu[1].submenu?.map((item) => item.role).filter(Boolean)).toEqual([
      'undo',
      'redo',
      'cut',
      'copy',
      'paste',
      'selectAll',
    ]);

    expect(
      resolveDesktopWindowCloseAction({ platform: 'darwin', isQuitting: false, isFullScreen: false })
    ).toBe('hide');
    expect(
      resolveDesktopWindowCloseAction({ platform: 'darwin', isQuitting: false, isFullScreen: true })
    ).toBe('leave-fullscreen-then-hide');
    expect(
      resolveDesktopWindowCloseAction({ platform: 'darwin', isQuitting: true, isFullScreen: true })
    ).toBe('allow-close');
    expect(
      resolveDesktopWindowCloseAction({ platform: 'linux', isQuitting: false, isFullScreen: false })
    ).toBe('allow-close');
  });

  it('validates Linux & macOS updater runtime prerequisites, architecture feeds, and failure classifications', () => {
    const validYml = 'provider: github\nowner: skilliq1337\nrepo: skilliq\n';

    // Windows Authenticode publisher trust remains strictly enforced
    expect(
      inspectDesktopUpdaterRuntime({
        platform: 'win32',
        isPackaged: true,
        rawAppUpdateYml: validYml,
      }).supported
    ).toBe(false);

    // macOS checks official repository + /Applications placement for Squirrel.Mac updates
    expect(
      inspectDesktopUpdaterRuntime({
        platform: 'darwin',
        isPackaged: true,
        rawAppUpdateYml: validYml,
        isInApplicationsFolder: true,
      }).supported
    ).toBe(true);
    expect(
      inspectDesktopUpdaterRuntime({
        platform: 'darwin',
        isPackaged: true,
        rawAppUpdateYml: validYml,
        isInApplicationsFolder: false,
      })
    ).toMatchObject({ supported: false, category: 'restart-failed' });

    // Linux supports official AppImage & deb packages, blocks Snap/unpackaged archives safely
    expect(
      inspectDesktopUpdaterRuntime({
        platform: 'linux',
        isPackaged: true,
        rawAppUpdateYml: validYml,
        appImagePath: '/home/student/Apps/SKILLIQ-Desktop-1.0.0-x64.AppImage',
      }).supported
    ).toBe(true);
    expect(
      inspectDesktopUpdaterRuntime({
        platform: 'linux',
        isPackaged: true,
        rawAppUpdateYml: validYml,
        linuxPackageType: 'deb',
      }).supported
    ).toBe(true);
    expect(
      inspectDesktopUpdaterRuntime({
        platform: 'linux',
        isPackaged: true,
        rawAppUpdateYml: validYml,
        snapEnv: '/snap/skilliq/current',
      }).supported
    ).toBe(false);
    expect(
      inspectDesktopUpdaterRuntime({
        platform: 'linux',
        isPackaged: true,
        rawAppUpdateYml: validYml,
      }).supported
    ).toBe(false);

    // Multi-arch metadata matching for macOS (arm64/x64 zip) & Linux (AppImage/deb)
    const macFeed = {
      version: '1.1.0',
      files: [
        { url: 'SKILLIQ-Desktop-1.1.0-x64-mac.zip', sha512: VALID_SHA512, size: 95_000_000 },
        { url: 'SKILLIQ-Desktop-1.1.0-arm64-mac.zip', sha512: VALID_SHA512, size: 92_000_000 },
      ],
    };
    expect(validateUpdateMetadata('1.0.0', macFeed, 'latest', 'arm64').ok).toBe(true);
    expect(validateUpdateMetadata('1.0.0', macFeed, 'latest', 'x64').ok).toBe(true);

    const linuxFeed = {
      version: '1.1.0',
      files: [
        { url: 'SKILLIQ-Desktop-1.1.0-x86_64.AppImage', sha512: VALID_SHA512, size: 98_000_000 },
        { url: 'skilliq-desktop_1.1.0_amd64.deb', sha512: VALID_SHA512, size: 75_000_000 },
        { url: 'skilliq-desktop_1.1.0_arm64.deb', sha512: VALID_SHA512, size: 73_000_000 },
      ],
    };
    expect(validateUpdateMetadata('1.0.0', linuxFeed, 'latest', 'x64').ok).toBe(true);
    expect(validateUpdateMetadata('1.0.0', linuxFeed, 'latest', 'arm64').ok).toBe(true);

    expect(classifyUpdaterError(new Error('Code signature at URL did not pass validation')).category).toBe(
      'signature'
    );
    expect(classifyUpdaterError(new Error('APPIMAGE env is not defined')).category).toBe(
      'restart-failed'
    );
    expect(classifyUpdaterError(new Error('Neither dpkg nor apt command found')).category).toBe(
      'restart-failed'
    );
  });

  it('verifies Linux & macOS packaging config, icon assets, workflow gates, and .p8 secret blocking', () => {
    const root = process.cwd();
    const builderYml = fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8');
    const pkgJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      desktopName?: string;
      author?: string;
      scripts?: Record<string, string>;
    };

    // package.json desktopName + Electron scripts
    expect(pkgJson.desktopName).toBe('skilliq-desktop.desktop');
    expect(pkgJson.author).toContain('SKILLIQ');
    expect(pkgJson.scripts?.['dist:mac']).toBeTruthy();
    expect(pkgJson.scripts?.['dist:mac:universal']).toContain('--universal');
    expect(pkgJson.scripts?.['dist:linux']).toBeTruthy();

    // macOS builder config
    expect(builderYml).toContain('icon: build-resources/icon.icns');
    expect(builderYml).toContain('minimumSystemVersion: "12.0"');
    expect(builderYml).toContain('darkModeSupport: true');
    expect(builderYml).toContain('hardenedRuntime: true');
    expect(builderYml).toContain('strictVerify: true');
    expect(builderYml).toContain('entitlements: build-resources/entitlements.mac.plist');
    expect(builderYml).toContain('entitlementsInherit: build-resources/entitlements.mac.inherit.plist');
    expect(builderYml).toContain('!**/*.p8');

    // Linux builder config
    expect(builderYml).toContain('icon: build-resources/icon.png');
    expect(builderYml).toContain('category: Education');
    expect(builderYml).toContain('syncDesktopName: true');
    expect(builderYml).toContain('packageCategory: education');
    expect(builderYml).toContain('skilliq-desktop_${version}_${arch}.${ext}');
    expect(builderYml).toContain('SKILLIQ-Desktop-${version}-${arch}.${ext}');

    // Validate PNG 512x512 & ICNS chunk integrity
    const png = fs.readFileSync(path.join(root, 'build-resources/icon.png'));
    expect(png.subarray(0, 4).toString('hex')).toBe('89504e47');
    expect(png.readUInt32BE(16)).toBe(512);
    expect(png.readUInt32BE(20)).toBe(512);

    const icns = fs.readFileSync(path.join(root, 'build-resources/icon.icns'));
    expect(icns.subarray(0, 4).toString('ascii')).toBe('icns');
    expect(icns.includes('ic10')).toBe(true);

    // Workflow verification passes cleanly
    expect(runVerifyWorkflows({ rootDir: root }).ok).toBe(true);

    // Secret hygiene audit blocks leaked Apple Notary .p8 key files
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-p8-audit-'));
    tempDirs.push(tmpRoot);
    const distDir = path.join(tmpRoot, 'dist');
    fs.mkdirSync(distDir, { recursive: true });
    fs.writeFileSync(path.join(distDir, 'AuthKey_TEST123.p8'), 'private-key');
    expect(() => runAuditSecrets({ rootDir: tmpRoot, dirs: ['dist'] })).toThrow(
      /Secret hygiene audit failed/
    );
  });

  it('resolves Linux and macOS permanent aliases accurately and persists offline queues under spaces/Unicode paths', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq linux macOS José '));
    tempDirs.push(tmpDir);

    // Verify spaces + Unicode path persistence for Linux XDG / macOS Application Support
    const queueFile = path.join(tmpDir, OFFLINE_QUEUE_FILENAME);
    const store = new ElectronOfflineQueueStore(queueFile);
    await store.enqueueForUid('uid-unix-1', {
      id: 'uid-unix-1_lesson-u1',
      userId: 'uid-unix-1',
      courseId: 'course-linux',
      lessonId: 'lesson-u1',
      lastPositionSeconds: 42,
      watchedSeconds: 42,
      watchedPercent: 35,
      completed: false,
      updatedAt: '2026-12-08T10:00:00.000Z',
    });
    const reopened = new ElectronOfflineQueueStore(queueFile);
    expect(await reopened.readForUid('uid-unix-1')).toHaveLength(1);

    // Permanent download aliases for macos-x64, macos-arm64, linux-x64, linux-arm64
    const relDir = path.join(tmpDir, 'rel');
    fs.mkdirSync(relDir, { recursive: true });
    const sha512 = (buf: Buffer) => crypto.createHash('sha512').update(buf).digest('base64');

    const files = {
      win: ['SKILLIQ-Desktop-Setup-1.0.0.exe', Buffer.from('win')],
      macX64: ['SKILLIQ-Desktop-1.0.0-x64.dmg', Buffer.from('macx64')],
      macArm: ['SKILLIQ-Desktop-1.0.0-arm64.dmg', Buffer.from('macarm')],
      macZipX64: ['SKILLIQ-Desktop-1.0.0-x64-mac.zip', Buffer.from('zipx64')],
      macZipArm: ['SKILLIQ-Desktop-1.0.0-arm64-mac.zip', Buffer.from('ziparm')],
      linAppX64: ['SKILLIQ-Desktop-1.0.0-x86_64.AppImage', Buffer.from('linappx64')],
      linAppArm: ['SKILLIQ-Desktop-1.0.0-arm64.AppImage', Buffer.from('linapparm')],
      linDebX64: ['skilliq-desktop_1.0.0_amd64.deb', Buffer.from('lindebx64')],
      linDebArm: ['skilliq-desktop_1.0.0_arm64.deb', Buffer.from('lindebarm')],
    } as const;

    for (const [, [name, data]] of Object.entries(files)) {
      fs.writeFileSync(path.join(relDir, name), data);
    }
    fs.writeFileSync(path.join(relDir, 'builder-debug.yml'), 'electronDownload:\n  mirror: custom\n');

    fs.writeFileSync(
      path.join(relDir, 'latest.yml'),
      `version: 1.0.0\nfiles:\n  - url: ${files.win[0]}\n    sha512: ${sha512(files.win[1])}\n    size: ${files.win[1].length}\n`
    );
    fs.writeFileSync(
      path.join(relDir, 'latest-mac.yml'),
      `version: 1.0.0\nfiles:\n  - url: ${files.macZipX64[0]}\n    sha512: ${sha512(files.macZipX64[1])}\n    size: ${files.macZipX64[1].length}\n  - url: ${files.macZipArm[0]}\n    sha512: ${sha512(files.macZipArm[1])}\n    size: ${files.macZipArm[1].length}\n`
    );
    fs.writeFileSync(
      path.join(relDir, 'latest-linux.yml'),
      `version: 1.0.0\nfiles:\n  - url: ${files.linAppX64[0]}\n    sha512: ${sha512(files.linAppX64[1])}\n    size: ${files.linAppX64[1].length}\n  - url: ${files.linDebX64[0]}\n    sha512: ${sha512(files.linDebX64[1])}\n    size: ${files.linDebX64[1].length}\n`
    );
    fs.writeFileSync(
      path.join(relDir, 'latest-linux-arm64.yml'),
      `version: 1.0.0\nfiles:\n  - url: ${files.linAppArm[0]}\n    sha512: ${sha512(files.linAppArm[1])}\n    size: ${files.linAppArm[1].length}\n  - url: ${files.linDebArm[0]}\n    sha512: ${sha512(files.linDebArm[1])}\n    size: ${files.linDebArm[1].length}\n`
    );

    runGenerateManifest({
      dir: relDir,
      version: '1.0.0',
      channel: 'latest',
      gitTag: 'v1.0.0',
      gitCommit: 'phase7-commit',
    });
    expect(runVerifyChecksums({ dir: relDir, requireAllPlatforms: true }).ok).toBe(true);
    runGenerateAliasManifest({ dir: relDir, channel: 'latest', version: '1.0.0', gitTag: 'v1.0.0' });

    const macX64 = await resolvePermanentDownloadRequest('latest', 'macos-x64', {
      localManifestDir: relDir,
    });
    const macArm = await resolvePermanentDownloadRequest('latest', 'macos-arm64', {
      localManifestDir: relDir,
    });
    const linX64 = await resolvePermanentDownloadRequest('latest', 'linux-x64', {
      localManifestDir: relDir,
    });
    const linArm = await resolvePermanentDownloadRequest('latest', 'linux-arm64', {
      localManifestDir: relDir,
    });

    expect(macX64.ok && macX64.entry.assetFilename).toBe('SKILLIQ-Desktop-1.0.0-x64.dmg');
    expect(macArm.ok && macArm.entry.assetFilename).toBe('SKILLIQ-Desktop-1.0.0-arm64.dmg');
    expect(linX64.ok && linX64.entry.assetFilename).toBe('SKILLIQ-Desktop-1.0.0-x86_64.AppImage');
    expect(linArm.ok && linArm.entry.assetFilename).toBe('SKILLIQ-Desktop-1.0.0-arm64.AppImage');
  });
});
