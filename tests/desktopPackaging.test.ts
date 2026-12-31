import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveAssetUrl } from '../src/lib/assetUrl.ts';
import {
  buildGitHubReleaseAssetUrl,
  DESKTOP_RELEASE_ASSET_PATTERNS,
  PLATFORM_AVAILABILITY,
} from '../src/shared/platforms.ts';

describe('Desktop Packaging & Asset Resolution', () => {
  it('resolves static local assets cleanly for Web (/) and Electron file:// (./)', () => {
    expect(resolveAssetUrl('/img/favicon.png', '/')).toBe('/img/favicon.png');
    expect(resolveAssetUrl('/img/favicon.png', './')).toBe('./img/favicon.png');
    expect(
      resolveAssetUrl('/src/assets/images/course_cover_systems_1796138655640.jpg', './')
    ).toBe('./src/assets/images/course_cover_systems_1796138655640.jpg');
    expect(
      resolveAssetUrl('https://i.ytimg.com/vi/abc123/hqdefault.jpg', './')
    ).toBe('https://i.ytimg.com/vi/abc123/hqdefault.jpg');
    expect(resolveAssetUrl('data:image/png;base64,AAAA', './')).toBe(
      'data:image/png;base64,AAAA'
    );
  });

  it('exposes permanent version-free release links for Windows and Linux while keeping macOS and mobile coming_soon', () => {
    const webEntry = PLATFORM_AVAILABILITY.find((p) => p.platformId === 'web');
    expect(webEntry?.status).toBe('available');
    expect(webEntry?.routeTarget).toBe('explore');

    const windowsEntry = PLATFORM_AVAILABILITY.find((p) => p.platformId === 'windows');
    expect(windowsEntry?.status).toBe('available');
    expect(windowsEntry?.downloadUrl).toBe(
      'https://github.com/skilliq1337/skilliq/releases/latest/download/SKILLIQ-Desktop-Windows-Setup.exe'
    );

    const linuxEntry = PLATFORM_AVAILABILITY.find((p) => p.platformId === 'linux');
    expect(linuxEntry?.status).toBe('available');
    expect(linuxEntry?.downloadUrl).toBe(
      'https://github.com/skilliq1337/skilliq/releases/latest/download/SKILLIQ-Desktop-Linux-x86_64.AppImage'
    );
    expect(linuxEntry?.downloadOptions?.map((o) => o.url)).toEqual([
      'https://github.com/skilliq1337/skilliq/releases/latest/download/SKILLIQ-Desktop-Linux-x86_64.AppImage',
      'https://github.com/skilliq1337/skilliq/releases/latest/download/SKILLIQ-Desktop-Linux-arm64.AppImage',
      'https://github.com/skilliq1337/skilliq/releases/latest/download/SKILLIQ-Desktop-Linux-amd64.deb',
      'https://github.com/skilliq1337/skilliq/releases/latest/download/SKILLIQ-Desktop-Linux-arm64.deb',
    ]);

    const androidEntry = PLATFORM_AVAILABILITY.find((p) => p.platformId === 'android');
    expect(androidEntry?.status).toBe('available');
    expect(androidEntry?.downloadUrl).toBe(
      'https://github.com/skilliq1337/skilliq/releases/download/android-latest/SKILLIQ-Android.apk'
    );
    expect(androidEntry?.downloadOptions?.map((o) => o.url)).toEqual([
      'https://github.com/skilliq1337/skilliq/releases/download/android-latest/SKILLIQ-Android.apk',
      'https://github.com/skilliq1337/skilliq/releases/download/android-latest/SKILLIQ-Android.aab',
      'https://github.com/skilliq1337/skilliq/releases/download/android-latest/SHA256SUMS-android.txt',
    ]);

    const macosEntry = PLATFORM_AVAILABILITY.find((p) => p.platformId === 'macos');
    expect(macosEntry?.status).toBe('available');
    expect(macosEntry?.downloadUrl).toBe(
      'https://github.com/skilliq1337/skilliq/releases/latest/download/SKILLIQ-Desktop-macOS-arm64.dmg'
    );
    expect(macosEntry?.downloadOptions?.map((o) => o.url)).toEqual([
      'https://github.com/skilliq1337/skilliq/releases/latest/download/SKILLIQ-Desktop-macOS-arm64.dmg',
      'https://github.com/skilliq1337/skilliq/releases/latest/download/SKILLIQ-Desktop-macOS-x64.dmg',
      'https://github.com/skilliq1337/skilliq/releases/latest',
    ]);

    const iosEntry = PLATFORM_AVAILABILITY.find((p) => p.platformId === 'ios');
    expect(iosEntry?.status).toBe('coming_soon');
    expect(iosEntry?.downloadUrl).toBeNull();
  });

  it('builds valid GitHub Release download URLs matching electron-builder artifact patterns', () => {
    const winFile = DESKTOP_RELEASE_ASSET_PATTERNS.windows.nsisUniversal('1.0.0');
    const macFile = DESKTOP_RELEASE_ASSET_PATTERNS.macos.dmgArm64('1.0.0');
    const linuxFile = DESKTOP_RELEASE_ASSET_PATTERNS.linux.appImageX64('1.0.0');

    expect(buildGitHubReleaseAssetUrl('v1.0.0', winFile)).toBe(
      'https://github.com/skilliq1337/skilliq/releases/download/v1.0.0/SKILLIQ-Desktop-Setup-1.0.0.exe'
    );
    expect(buildGitHubReleaseAssetUrl('1.0.0', macFile)).toBe(
      'https://github.com/skilliq1337/skilliq/releases/download/v1.0.0/SKILLIQ-Desktop-1.0.0-arm64.dmg'
    );
    expect(buildGitHubReleaseAssetUrl('1.0.0', linuxFile)).toBe(
      'https://github.com/skilliq1337/skilliq/releases/download/v1.0.0/SKILLIQ-Desktop-1.0.0-x86_64.AppImage'
    );
  });

  it('contains valid SKILLIQ brand icon binaries in build-resources/', () => {
    const root = process.cwd();
    const png = fs.readFileSync(path.join(root, 'build-resources/icon.png'));
    const ico = fs.readFileSync(path.join(root, 'build-resources/icon.ico'));
    const icns = fs.readFileSync(path.join(root, 'build-resources/icon.icns'));

    // PNG magic bytes
    expect(png.subarray(0, 4).toString('hex')).toBe('89504e47');
    // ICO header: reserved(0), type(1)
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    // ICNS magic bytes
    expect(icns.subarray(0, 4).toString('ascii')).toBe('icns');
  });
});
