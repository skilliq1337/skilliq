/**
 * Shared Firebase client project identity for Android & iOS.
 * Matches Web and Electron Desktop Firebase project (`skilliq1337school`) so accounts,
 * course IDs, lesson progress, XP, and certificates stay consistent across platforms.
 *
 * Authentication tokens are NEVER copied across devices: React Native configures
 * platform-native AsyncStorage / Keystore-backed Auth persistence separately.
 */
export const MOBILE_FIREBASE_PUBLIC_CONFIG = {
  projectId: 'skilliq1337school',
  authDomain: 'skilliq1337school.firebaseapp.com',
  storageBucket: 'skilliq1337school.firebasestorage.app',
  messagingSenderId: '122781032523',
  databaseId: '(default)',
} as const;

export interface MobileFirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  databaseId: string;
}

export interface MobileRuntimeConfigInput {
  apiBaseUrl?: string;
  publicAppUrl?: string;
}

declare const process: { env?: Record<string, string | undefined> } | undefined;

function normalizeEnvValue(val: string | undefined): string {
  return typeof val === 'string' ? val.trim() : '';
}

/**
 * Resolves Firebase public client configuration for React Native.
 * Uses direct static `process.env.EXPO_PUBLIC_*` reads so Expo SDK 53 /
 * `babel-preset-expo` statically inlines them during Metro/Hermes bundling,
 * falling back to the shared `skilliq1337school` public Web client identifiers.
 * Never embeds server secrets, service accounts, or YOUTUBE_API_KEY.
 */
export function getMobileFirebaseClientConfig(): MobileFirebaseClientConfig {
  return {
    apiKey:
      normalizeEnvValue(
        typeof process !== 'undefined' && process?.env
          ? process.env.EXPO_PUBLIC_FIREBASE_API_KEY
          : undefined
      ) || 'AIzaSyCRF2mKBmhkl2h_WOlLikd0jCGZa8Fuqjg',
    authDomain:
      normalizeEnvValue(
        typeof process !== 'undefined' && process?.env
          ? process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN
          : undefined
      ) || MOBILE_FIREBASE_PUBLIC_CONFIG.authDomain,
    projectId:
      normalizeEnvValue(
        typeof process !== 'undefined' && process?.env
          ? process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID
          : undefined
      ) || MOBILE_FIREBASE_PUBLIC_CONFIG.projectId,
    storageBucket:
      normalizeEnvValue(
        typeof process !== 'undefined' && process?.env
          ? process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET
          : undefined
      ) || MOBILE_FIREBASE_PUBLIC_CONFIG.storageBucket,
    messagingSenderId:
      normalizeEnvValue(
        typeof process !== 'undefined' && process?.env
          ? process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
          : undefined
      ) || MOBILE_FIREBASE_PUBLIC_CONFIG.messagingSenderId,
    appId:
      normalizeEnvValue(
        typeof process !== 'undefined' && process?.env
          ? process.env.EXPO_PUBLIC_FIREBASE_APP_ID
          : undefined
      ) || '1:122781032523:web:c63602501c02c7a58aedce',
    databaseId:
      normalizeEnvValue(
        typeof process !== 'undefined' && process?.env
          ? process.env.EXPO_PUBLIC_FIREBASE_DATABASE_ID
          : undefined
      ) || MOBILE_FIREBASE_PUBLIC_CONFIG.databaseId,
  };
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
  if (parsed.username || parsed.password) {
    throw new Error('Mobile API base URL must not contain credentials.');
  }
  if (parsed.search || parsed.hash) {
    throw new Error('Mobile API base URL must not contain query parameters or fragments.');
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
}

export function getOptionalMobileApiBaseUrl(): string | null {
  const raw = normalizeEnvValue(
    typeof process !== 'undefined' && process?.env
      ? process.env.EXPO_PUBLIC_API_BASE_URL
      : undefined
  );
  if (!raw) return null;
  try {
    return validateMobileApiBaseUrl(raw);
  } catch {
    return null;
  }
}

export function getOptionalMobilePublicAppUrl(): string | null {
  const raw = normalizeEnvValue(
    typeof process !== 'undefined' && process?.env
      ? process.env.EXPO_PUBLIC_PUBLIC_APP_URL
      : undefined
  );
  if (!raw) return null;
  try {
    return validateMobileApiBaseUrl(raw);
  } catch {
    return null;
  }
}
