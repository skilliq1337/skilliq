import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Linking } from 'react-native';
import { isSafePublicExternalHttpsUrl, type PlatformStorage } from '../../../../packages/platform-adapters/src/index.ts';
import type { LessonProgress } from '../../../../packages/shared-core/src/index.ts';
import { createMobilePlatformAdapter } from '../adapters/mobileAdapter.ts';

const MOBILE_QUEUE_KEY_PREFIX = 'skilliq_pending_progress_sync_';

export function getMobileOfflineQueueStorageKey(uid: string): string {
  const safeUid = uid.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (!safeUid) {
    throw new Error('Authenticated user UID is required for offline progress queue');
  }
  return `${MOBILE_QUEUE_KEY_PREFIX}${safeUid}`;
}

/**
 * OS Keystore-backed SecureStore adapter for sensitive preference flags/metadata.
 * Fails closed on SecureStore errors (never silently downgrades to plaintext AsyncStorage).
 * Note: Android SecureStore enforces a 2048-byte limit per key; use mobileAsyncStorage
 * only for non-sensitive preferences and offline playback position queues.
 */
export const mobileSecureStorage: PlatformStorage = {
  async getItem(key: string): Promise<string | null> {
    return SecureStore.getItemAsync(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    if (value.length > 2048) {
      throw new Error('SecureStore value exceeds Android 2048-byte safety limit.');
    }
    await SecureStore.setItemAsync(key, value);
  },
  async removeItem(key: string): Promise<void> {
    await SecureStore.deleteItemAsync(key);
  },
};

export const mobileAsyncStorage: PlatformStorage = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
};

export function createAndroidPlatformAdapter(isOnline: () => boolean) {
  return createMobilePlatformAdapter('android', {
    storage: mobileSecureStorage,
    openExternalUrl: async (httpsUrl: string) => {
      if (!isSafePublicExternalHttpsUrl(httpsUrl)) return false;
      const supported = await Linking.canOpenURL(httpsUrl);
      if (!supported) return false;
      await Linking.openURL(httpsUrl);
      return true;
    },
    isOnline,
  });
}

/**
 * AsyncStorage-backed per-UID offline progress queue.
 * Mirrors web/desktop invariants: client-side offline entries NEVER mark completed: true or grant XP.
 */
export async function readMobileOfflineQueue(uid: string): Promise<LessonProgress[]> {
  if (!uid) return [];
  try {
    const raw = await AsyncStorage.getItem(getMobileOfflineQueueStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is LessonProgress => {
        if (!item || typeof item !== 'object') return false;
        const candidate = item as Partial<LessonProgress>;
        return (
          candidate.userId === uid &&
          typeof candidate.courseId === 'string' &&
          typeof candidate.lessonId === 'string'
        );
      })
      .map((item) => ({
        ...item,
        completed: false,
      }));
  } catch {
    return [];
  }
}

export async function enqueueMobileOfflineProgress(
  uid: string,
  progress: LessonProgress
): Promise<void> {
  if (!uid || progress.userId !== uid) return;
  const key = getMobileOfflineQueueStorageKey(uid);
  const existing = await readMobileOfflineQueue(uid);
  const byId = new Map<string, LessonProgress>(existing.map((i) => [i.id, i]));
  const prev = byId.get(progress.id);
  const sanitized: LessonProgress = {
    ...progress,
    watchedSeconds: Math.max(prev?.watchedSeconds ?? 0, Math.round(progress.watchedSeconds || 0)),
    watchedPercent: Math.max(prev?.watchedPercent ?? 0, Math.min(100, Number(progress.watchedPercent) || 0)),
    completed: false,
    updatedAt: progress.updatedAt || new Date().toISOString(),
  };
  byId.set(sanitized.id, sanitized);
  await AsyncStorage.setItem(key, JSON.stringify(Array.from(byId.values())));
}

export async function removeMobileOfflineQueueItem(uid: string, id: string): Promise<void> {
  if (!uid) return;
  const key = getMobileOfflineQueueStorageKey(uid);
  const remaining = (await readMobileOfflineQueue(uid)).filter((item) => item.id !== id);
  if (remaining.length === 0) {
    await AsyncStorage.removeItem(key);
  } else {
    await AsyncStorage.setItem(key, JSON.stringify(remaining));
  }
}
