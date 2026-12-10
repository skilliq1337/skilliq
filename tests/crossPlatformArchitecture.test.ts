import { describe, expect, it } from 'vitest';
import {
  calculateLevelFromXp,
  calculateWatchedPercentage,
  canCompleteLesson,
  extractYouTubeVideoId,
  parseSemver,
} from '../packages/shared-core/src/index.ts';
import {
  assertPlatformAdapterBoundary,
  isSafePublicExternalHttpsUrl,
} from '../packages/platform-adapters/src/index.ts';
import { createWebPlatformAdapter } from '../src/lib/platformAdapters.ts';
import { createMobilePlatformAdapter } from '../apps/mobile/src/adapters/mobileAdapter.ts';
import {
  MOBILE_FIREBASE_PUBLIC_CONFIG,
  validateMobileApiBaseUrl,
} from '../apps/mobile/src/config/firebaseMobileConfig.ts';
import { buildMobileShellDescriptor } from '../apps/mobile/src/screens/MobileAppFoundation.tsx';

describe('Phase 9 Cross-Platform Architecture & Adapters', () => {
  it('shares domain learning, YouTube parsing, and SemVer utilities across @skilliq/shared-core', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    const pct = calculateWatchedPercentage([{ start: 0, end: 90 }], 100);
    expect(pct).toBe(90);
    expect(canCompleteLesson(pct, 85)).toBe(true);
    expect(calculateLevelFromXp(450).level).toBeGreaterThanOrEqual(1);
    expect(parseSemver('1.2.3-beta.1')?.channel).toBe('beta');
  });

  it('implements safe Web adapter isolated from Electron IPC and offline media caching', async () => {
    const web = createWebPlatformAdapter();
    expect(web.runtimeKind).toBe('web');
    expect(web.auth.persistenceMechanism).toBe('browser-indexeddb');
    expect(web.downloads.supportsOfflineYouTubeAudiovisualCache).toBe(false);
    expect(web.updater.isSupported).toBe(false);
    expect(isSafePublicExternalHttpsUrl('https://skilliq1337.online/verify')).toBe(true);
    expect(isSafePublicExternalHttpsUrl('http://127.0.0.1:28473/')).toBe(false);
    expect(isSafePublicExternalHttpsUrl('javascript:alert(1)')).toBe(false);

    expect(() =>
      assertPlatformAdapterBoundary(web, { hasElectronBridge: true })
    ).toThrow(/Platform boundary violation/);
  });

  it('provides isolated Android/iOS mobile foundation aligned with Firebase project and official YouTube embed policy', () => {
    const mem = new Map<string, string>();
    const mobileAndroid = createMobilePlatformAdapter('android', {
      storage: {
        getItem: async (k) => mem.get(k) ?? null,
        setItem: async (k, v) => {
          mem.set(k, v);
        },
        removeItem: async (k) => {
          mem.delete(k);
        },
      },
      openExternalUrl: async () => true,
    });

    expect(mobileAndroid.runtimeKind).toBe('mobile-android');
    expect(mobileAndroid.auth.persistenceMechanism).toBe('native-secure-storage');
    expect(mobileAndroid.downloads.supportsOfflineYouTubeAudiovisualCache).toBe(false);

    expect(MOBILE_FIREBASE_PUBLIC_CONFIG.projectId).toBe('skilliq1337school');
    expect(validateMobileApiBaseUrl('https://api.skilliq1337.online/')).toBe(
      'https://api.skilliq1337.online'
    );
    expect(() => validateMobileApiBaseUrl('http://api.skilliq1337.online')).toThrow(/HTTPS/);

    const rtlShell = buildMobileShellDescriptor({
      activeTab: 'player',
      language: 'ar',
      theme: 'dark',
      activeVideoId: 'dQw4w9WgXcQ',
    });
    expect(rtlShell.direction).toBe('rtl');
    expect(rtlShell.playerPolicy.mode).toBe('official-youtube-embed-only');
    expect(rtlShell.playerPolicy.allowsOfflineMediaDownload).toBe(false);
    expect(rtlShell.embedUrl).toBe(
      'https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1'
    );
  });
});
