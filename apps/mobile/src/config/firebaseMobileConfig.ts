/**
 * Shared Firebase client project identity for Android & iOS.
 * Matches Web and Electron Desktop Firebase project (`skilliq1337school`) so accounts,
 * course IDs, lesson progress, XP, and certificates stay consistent across platforms.
 *
 * Authentication tokens are NEVER copied across devices: React Native must configure
 * platform-native AsyncStorage / Keychain / Keystore Auth persistence separately.
 */
export const MOBILE_FIREBASE_PUBLIC_CONFIG = {
  projectId: 'skilliq1337school',
  authDomain: 'skilliq1337school.firebaseapp.com',
  storageBucket: 'skilliq1337school.firebasestorage.app',
  messagingSenderId: '122781032523',
  databaseId: '(default)',
} as const;

export interface MobileRuntimeConfigInput {
  apiBaseUrl?: string;
}

export function validateMobileApiBaseUrl(rawUrl: string | undefined): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Missing EXPO_PUBLIC_API_BASE_URL for SKILLIQ Mobile.');
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:') {
    throw new Error('Mobile API base URL must use HTTPS.');
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
}
