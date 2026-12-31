import { describe, expect, it } from 'vitest';
import {
  getPathForCourse,
  getPathForCreator,
  getPathForMasterclass,
  getPathForRoute,
  isGuestAllowedRoute,
  isPublicInfoRoute,
  resolveRouteFromLocation,
  resolveRouteTargetFromLocation,
} from '../src/shared/routes.ts';
import {
  PLATFORM_AVAILABILITY,
  PLATFORM_CAPABILITY_ROWS,
  getPlatformAvailabilityById,
} from '../src/shared/platforms.ts';
import { detectNativeAppFromSignals } from '../src/lib/desktopBridge.ts';

describe('Public Info Routes & URL Path Mapping', () => {
  it('resolves all requested public page URLs without authentication', () => {
    expect(resolveRouteFromLocation('/about')).toBe('about');
    expect(resolveRouteFromLocation('/copyright')).toBe('copyright');
    expect(resolveRouteFromLocation('/dmca')).toBe('copyright');
    expect(resolveRouteFromLocation('/privacy')).toBe('privacy');
    expect(resolveRouteFromLocation('/privacy-policy')).toBe('privacy');
    expect(resolveRouteFromLocation('/terms')).toBe('terms');
    expect(resolveRouteFromLocation('/terms-of-service')).toBe('terms');
    expect(resolveRouteFromLocation('/cookies')).toBe('cookies');
    expect(resolveRouteFromLocation('/cookie-policy')).toBe('cookies');
    expect(resolveRouteFromLocation('/accessibility')).toBe('accessibility');
    expect(resolveRouteFromLocation('/contact')).toBe('contact');
    expect(resolveRouteFromLocation('/support')).toBe('help-desk');
    expect(resolveRouteFromLocation('/creator')).toBe('creator-program');
    expect(resolveRouteFromLocation('/desktop')).toBe('desktop-app');
    expect(resolveRouteFromLocation('/download')).toBe('desktop-app');
    expect(getPathForRoute('desktop-app')).toBe('/download');
    expect(resolveRouteFromLocation('/about/')).toBe('about');
    expect(resolveRouteFromLocation('/', '?verify=SKQ-2026-ABCDEF1')).toBe('verify-certificate');
  });

  it('resolves and builds crawlable URLs for courses, projects, masterclasses, and creators', () => {
    expect(resolveRouteTargetFromLocation('/courses/react-101')).toEqual({
      route: 'course-details',
      courseId: 'react-101',
    });
    expect(resolveRouteTargetFromLocation('/projects/nextjs-shop')).toEqual({
      route: 'course-details',
      courseId: 'nextjs-shop',
    });
    expect(resolveRouteTargetFromLocation('/masterclasses/system-design')).toEqual({
      route: 'masterclass-details',
      masterclassId: 'system-design',
    });
    expect(resolveRouteTargetFromLocation('/creators/UC12345')).toEqual({
      route: 'creator',
      creatorId: 'UC12345',
    });

    expect(getPathForCourse('react-101', false)).toBe('/courses/react-101');
    expect(getPathForCourse('nextjs-shop', true)).toBe('/projects/nextjs-shop');
    expect(getPathForMasterclass('system-design')).toBe('/masterclasses/system-design');
    expect(getPathForCreator('UC12345')).toBe('/creators/UC12345');
  });

  it('marks public info pages as guest-accessible while keeping private workspace routes protected', () => {
    for (const r of [
      'about',
      'copyright',
      'privacy',
      'terms',
      'cookies',
      'accessibility',
      'contact',
      'help-desk',
      'creator-program',
      'desktop-app',
    ] as const) {
      expect(isPublicInfoRoute(r)).toBe(true);
      expect(isGuestAllowedRoute(r)).toBe(true);
      expect(getPathForRoute(r)).toBeTruthy();
    }

    expect(isGuestAllowedRoute('dashboard')).toBe(false);
    expect(isGuestAllowedRoute('admin')).toBe(false);
    expect(isGuestAllowedRoute('support')).toBe(false);
    expect(isPublicInfoRoute('explore')).toBe(false);
  });
});

describe('Cross-Platform Availability & Permanent Desktop Release Links', () => {
  it('exposes Web, Windows, macOS, Linux, and Android as available with stable URLs while keeping iOS Coming Soon', () => {
    expect(PLATFORM_AVAILABILITY.map((p) => p.platformId).sort()).toEqual([
      'android',
      'ios',
      'linux',
      'macos',
      'web',
      'windows',
    ]);

    const web = getPlatformAvailabilityById('web');
    expect(web?.status).toBe('available');
    expect(web?.routeTarget).toBe('explore');
    expect(web?.downloadUrl).toBe('/courses');

    for (const desktopId of ['windows', 'macos', 'linux'] as const) {
      const entry = getPlatformAvailabilityById(desktopId);
      expect(entry?.status).toBe('available');
      expect(entry?.routeTarget).toBeNull();
      expect(entry?.downloadUrl).toMatch(
        /^https:\/\/github\.com\/skilliq1337\/skilliq\/releases\/latest\/download\/SKILLIQ-Desktop-/
      );
      expect(entry?.downloadOptions?.length).toBeGreaterThanOrEqual(1);
    }

    const android = getPlatformAvailabilityById('android');
    expect(android?.status).toBe('available');
    expect(android?.routeTarget).toBeNull();
    expect(android?.downloadUrl).toBe(
      'https://github.com/skilliq1337/skilliq/releases/download/android-latest/SKILLIQ-Android.apk'
    );
    expect(android?.downloadOptions?.length).toBe(3);

    const ios = getPlatformAvailabilityById('ios');
    expect(ios?.status).toBe('coming_soon');
    expect(ios?.downloadUrl).toBeNull();
    expect(ios?.routeTarget).toBeNull();
  });

  it('contains all 10 ecosystem comparison rows cleanly with live Web and Android support', () => {
    expect(PLATFORM_CAPABILITY_ROWS).toHaveLength(10);
    const webSupported = PLATFORM_CAPABILITY_ROWS.every(
      (row) => row.supportByPlatform.web === 'supported'
    );
    expect(webSupported).toBe(true);

    const androidSupportedIds = PLATFORM_CAPABILITY_ROWS.filter(
      (row) => row.supportByPlatform.android === 'supported'
    ).map((row) => row.id);
    expect(androidSupportedIds).toEqual([
      'courses',
      'progressSync',
      'userAccount',
      'certificates',
      'xpAchievements',
      'creatorProfiles',
      'onlineAccess',
      'mobileExperience',
    ]);
  });

  it('hides native download triggers when Electron, Android, or iOS bridges are detected', () => {
    expect(detectNativeAppFromSignals({})).toBe(false);
    expect(detectNativeAppFromSignals({ hasElectronBridge: true })).toBe(true);
    expect(detectNativeAppFromSignals({ isCapacitorNative: true })).toBe(true);
    expect(detectNativeAppFromSignals({ hasAndroidBridge: true })).toBe(true);
    expect(detectNativeAppFromSignals({ hasIosWebkitBridge: true })).toBe(true);
    expect(detectNativeAppFromSignals({ hasCordova: true })).toBe(true);
    expect(detectNativeAppFromSignals({ hasReactNativeWebView: true })).toBe(true);
  });
});
