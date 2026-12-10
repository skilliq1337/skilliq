import { describe, expect, it } from 'vitest';
import {
  enqueueOfflineProgress,
  flushScopedOfflineProgressQueue,
  getOfflineQueueStorageKey,
  readOfflineProgressQueue,
  type StorageLike,
} from '../src/lib/offlineProgressQueue.ts';
import type { LessonProgress } from '../src/shared/types.ts';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  dump: () => Record<string, string>;
} {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key, value) {
      store.set(key, value);
    },
    removeItem(key) {
      store.delete(key);
    },
    dump() {
      return Object.fromEntries(store.entries());
    },
  };
}

function makeProgress(
  uid: string,
  lessonId: string,
  overrides: Partial<LessonProgress> = {}
): LessonProgress {
  return {
    id: `${uid}_${lessonId}`,
    userId: uid,
    courseId: 'course-1',
    lessonId,
    lastPositionSeconds: 45,
    watchedSeconds: 45,
    watchedPercent: 30,
    completed: false,
    updatedAt: '2026-12-06T01:00:00.000Z',
    ...overrides,
  };
}

describe('Offline Progress Queue Reliability', () => {
  it('queues offline playback scoped by UID and never grants completion client-side', () => {
    const storage = createMemoryStorage();

    enqueueOfflineProgress(
      'user-a',
      makeProgress('user-a', 'lesson-1', {
        watchedSeconds: 120,
        watchedPercent: 95,
        completed: true,
      }),
      storage
    );

    // Cross-account item injected with wrong UID should be ignored when scoped to user-a
    enqueueOfflineProgress(
      'user-a',
      makeProgress('user-b', 'lesson-2', { watchedSeconds: 200 }),
      storage
    );

    const userAQueue = readOfflineProgressQueue('user-a', storage);
    expect(userAQueue).toHaveLength(1);
    expect(userAQueue[0].userId).toBe('user-a');
    expect(userAQueue[0].completed).toBe(false);
    expect(readOfflineProgressQueue('user-b', storage)).toEqual([]);
  });

  it('persists across an offline restart and flushes cleanly once online', async () => {
    const firstSessionStorage = createMemoryStorage();
    enqueueOfflineProgress(
      'user-a',
      makeProgress('user-a', 'lesson-1', {
        lastPositionSeconds: 90,
        watchedSeconds: 90,
        watchedPercent: 60,
      }),
      firstSessionStorage
    );

    // Simulate app restart while still offline using persisted storage snapshot
    const restartedStorage = createMemoryStorage(firstSessionStorage.dump());
    let online = false;
    const synced: LessonProgress[] = [];

    const offlineResult = await flushScopedOfflineProgressQueue({
      uid: 'user-a',
      getCurrentUid: () => 'user-a',
      isOnline: () => online,
      syncItem: async (item) => {
        synced.push(item);
      },
      storage: restartedStorage,
    });

    expect(offlineResult).toEqual({
      synced: 0,
      remaining: 1,
      stoppedReason: 'offline',
    });
    expect(synced).toHaveLength(0);

    // Reconnect after restart
    online = true;
    const onlineResult = await flushScopedOfflineProgressQueue({
      uid: 'user-a',
      getCurrentUid: () => 'user-a',
      isOnline: () => online,
      syncItem: async (item) => {
        synced.push(item);
      },
      storage: restartedStorage,
    });

    expect(onlineResult).toEqual({
      synced: 1,
      remaining: 0,
      stoppedReason: 'completed',
    });
    expect(synced).toHaveLength(1);
    expect(synced[0].completed).toBe(false);
    expect(readOfflineProgressQueue('user-a', restartedStorage)).toEqual([]);
  });

  it('prevents cross-account queue leakage and aborts mid-flush on account switch', async () => {
    const storage = createMemoryStorage();
    enqueueOfflineProgress('user-a', makeProgress('user-a', 'lesson-1'), storage);
    enqueueOfflineProgress('user-a', makeProgress('user-a', 'lesson-2'), storage);
    enqueueOfflineProgress('user-b', makeProgress('user-b', 'lesson-9'), storage);

    let activeUid: string | null = 'user-b';
    const wrongAccountResult = await flushScopedOfflineProgressQueue({
      uid: 'user-a',
      getCurrentUid: () => activeUid,
      isOnline: () => true,
      syncItem: async () => {
        throw new Error('Should not sync while signed into another account');
      },
      storage,
    });
    expect(wrongAccountResult).toEqual({
      synced: 0,
      remaining: 2,
      stoppedReason: 'account_switched',
    });

    // Now start as user-a, then switch to user-b after the first item syncs
    activeUid = 'user-a';
    const syncedForA: string[] = [];
    const midFlushSwitch = await flushScopedOfflineProgressQueue({
      uid: 'user-a',
      getCurrentUid: () => activeUid,
      isOnline: () => true,
      syncItem: async (item) => {
        syncedForA.push(item.lessonId);
        activeUid = 'user-b';
      },
      storage,
    });

    expect(midFlushSwitch).toEqual({
      synced: 1,
      remaining: 1,
      stoppedReason: 'account_switched',
    });
    expect(syncedForA).toEqual(['lesson-1']);
    expect(readOfflineProgressQueue('user-a', storage).map((i) => i.lessonId)).toEqual(['lesson-2']);
    expect(readOfflineProgressQueue('user-b', storage).map((i) => i.lessonId)).toEqual(['lesson-9']);
  });

  it('preserves unsynced items when auth session expires and syncs them after re-authentication', async () => {
    const storage = createMemoryStorage();
    enqueueOfflineProgress('user-a', makeProgress('user-a', 'lesson-1'), storage);
    enqueueOfflineProgress('user-a', makeProgress('user-a', 'lesson-2'), storage);

    let attempt = 0;
    const synced: string[] = [];

    const expiredResult = await flushScopedOfflineProgressQueue({
      uid: 'user-a',
      getCurrentUid: () => 'user-a',
      isOnline: () => true,
      syncItem: async (item) => {
        attempt += 1;
        if (attempt === 2) {
          const authErr = new Error('Missing or insufficient permissions');
          (authErr as Error & { code?: string }).code = 'permission-denied';
          throw authErr;
        }
        synced.push(item.lessonId);
      },
      storage,
    });

    expect(expiredResult).toEqual({
      synced: 1,
      remaining: 1,
      stoppedReason: 'auth_expired',
    });
    expect(readOfflineProgressQueue('user-a', storage).map((i) => i.lessonId)).toEqual(['lesson-2']);

    // Re-authenticated flush
    const resumedResult = await flushScopedOfflineProgressQueue({
      uid: 'user-a',
      getCurrentUid: () => 'user-a',
      isOnline: () => true,
      syncItem: async (item) => {
        synced.push(item.lessonId);
      },
      storage,
    });

    expect(resumedResult).toEqual({
      synced: 1,
      remaining: 0,
      stoppedReason: 'completed',
    });
    expect(synced).toEqual(['lesson-1', 'lesson-2']);
  });

  it('merges duplicate updates monotonically and deduplicates concurrent flushes', async () => {
    const storage = createMemoryStorage();
    enqueueOfflineProgress(
      'user-a',
      makeProgress('user-a', 'lesson-1', {
        lastPositionSeconds: 180,
        watchedSeconds: 180,
        watchedPercent: 75,
        updatedAt: '2026-12-06T01:05:00.000Z',
      }),
      storage
    );
    // Out-of-order / smaller older metrics arriving later still preserve monotonic watched totals
    enqueueOfflineProgress(
      'user-a',
      makeProgress('user-a', 'lesson-1', {
        lastPositionSeconds: 60,
        watchedSeconds: 90,
        watchedPercent: 40,
        completed: true,
        updatedAt: '2026-12-06T01:06:00.000Z',
      }),
      storage
    );

    // Corrupt duplicate entry stored directly should also dedupe monotonically on read
    const key = getOfflineQueueStorageKey('user-a');
    const queued = readOfflineProgressQueue('user-a', storage);
    expect(queued).toHaveLength(1);
    expect(queued[0].watchedSeconds).toBe(180);
    expect(queued[0].watchedPercent).toBe(75);
    expect(queued[0].lastPositionSeconds).toBe(60);
    expect(queued[0].completed).toBe(false);
    expect(storage.getItem(key)).toBeTruthy();

    let calls = 0;
    let releaseSync!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseSync = resolve;
    });

    const p1 = flushScopedOfflineProgressQueue({
      uid: 'user-a',
      getCurrentUid: () => 'user-a',
      isOnline: () => true,
      syncItem: async () => {
        calls += 1;
        // Simulate newer progress arriving locally while flush is in flight
        enqueueOfflineProgress(
          'user-a',
          makeProgress('user-a', 'lesson-1', {
            lastPositionSeconds: 210,
            watchedSeconds: 210,
            watchedPercent: 88,
            updatedAt: '2026-12-06T01:07:00.000Z',
          }),
          storage
        );
        await gate;
      },
      storage,
    });

    const p2 = flushScopedOfflineProgressQueue({
      uid: 'user-a',
      getCurrentUid: () => 'user-a',
      isOnline: () => true,
      syncItem: async () => {
        calls += 1;
      },
      storage,
    });

    releaseSync();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(calls).toBe(1);
    expect(r1).toEqual(r2);
    // Newer item enqueued mid-flush was preserved instead of overwritten
    expect(r1.remaining).toBe(1);
    expect(readOfflineProgressQueue('user-a', storage)[0].watchedSeconds).toBe(210);
  });
});
