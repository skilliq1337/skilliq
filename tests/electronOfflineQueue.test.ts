import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ElectronOfflineQueueStore,
  OFFLINE_QUEUE_FILENAME,
  sanitizeOfflineProgressRecord,
} from '../electron/offlineQueueStore.ts';
import {
  ApiClientError,
} from '../src/lib/apiClient.ts';
import {
  enqueueRuntimeOfflineProgress,
  flushRuntimeOfflineProgressQueue,
  getOfflineQueueStorageKey,
  migrateLegacyLocalStorageQueueIfNeeded,
  readOfflineProgressQueue,
  readRuntimeOfflineProgressQueue,
  type OfflineProgressQueueRecord,
  type OfflineQueueBridge,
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

function createStoreBridge(store: ElectronOfflineQueueStore): OfflineQueueBridge {
  return {
    read: (uid) => store.readForUid(uid),
    enqueue: (uid, item) => store.enqueueForUid(uid, item),
    migrate: (uid, items) => store.migrateLegacyForUid(uid, items),
    ackSynced: (uid, snapshots) => store.acknowledgeSyncedForUid(uid, snapshots),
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
    courseId: 'course-101',
    lessonId,
    lastPositionSeconds: 75,
    watchedSeconds: 75,
    watchedPercent: 50,
    completed: false,
    updatedAt: '2026-12-07T08:00:00.000Z',
    ...overrides,
  };
}

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function createTempQueueFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-offline-queue-'));
  tempDirs.push(dir);
  return path.join(dir, OFFLINE_QUEUE_FILENAME);
}

describe('Phase 5 — Electron Main-Process Offline Progress Queue & Migration', () => {
  it('persists offline progress on disk across Electron Main Process restarts and syncs on reconnect', async () => {
    const queueFile = createTempQueueFile();

    // Session 1 (offline): enqueue progress through Electron-backed bridge
    const storeLaunch1 = new ElectronOfflineQueueStore(queueFile);
    const bridgeLaunch1 = createStoreBridge(storeLaunch1);

    await enqueueRuntimeOfflineProgress(
      'uid-student-a',
      makeProgress('uid-student-a', 'lesson-1', {
        lastPositionSeconds: 140,
        watchedSeconds: 140,
        watchedPercent: 65,
        completed: true, // tampering must be stripped
      }),
      { bridge: bridgeLaunch1, storage: null }
    );

    expect(fs.existsSync(queueFile)).toBe(true);

    // Session 2 (restart on fresh ElectronOfflineQueueStore instance reading same userData path)
    const storeLaunch2 = new ElectronOfflineQueueStore(queueFile);
    const bridgeLaunch2 = createStoreBridge(storeLaunch2);
    const persisted = await readRuntimeOfflineProgressQueue('uid-student-a', {
      bridge: bridgeLaunch2,
      storage: null,
    });
    expect(persisted).toHaveLength(1);
    expect(persisted[0].watchedSeconds).toBe(140);
    expect(persisted[0].completed).toBe(false);

    // Flush online after restart
    const syncedIds: string[] = [];
    const flushResult = await flushRuntimeOfflineProgressQueue({
      uid: 'uid-student-a',
      getCurrentUid: () => 'uid-student-a',
      isOnline: () => true,
      syncItem: async (item) => {
        syncedIds.push(item.lessonId);
      },
      bridge: bridgeLaunch2,
      storage: null,
    });

    expect(flushResult).toEqual({
      synced: 1,
      remaining: 0,
      stoppedReason: 'completed',
    });
    expect(syncedIds).toEqual(['lesson-1']);
    expect(
      await readRuntimeOfflineProgressQueue('uid-student-a', {
        bridge: bridgeLaunch2,
        storage: null,
      })
    ).toEqual([]);
  });

  it('recovers automatically from corrupted/truncated primary JSON via .bak and leaves no broken state on concurrent writes', async () => {
    const queueFile = createTempQueueFile();
    const store = new ElectronOfflineQueueStore(queueFile);

    // Write #1 creates primary file
    await store.enqueueForUid(
      'uid-recovery',
      makeProgress('uid-recovery', 'lesson-1', {
        lastPositionSeconds: 60,
        watchedSeconds: 60,
        watchedPercent: 40,
        updatedAt: '2026-12-07T08:01:00.000Z',
      })
    );
    // Write #2 persists backup (.bak) containing write #1, then updates primary with write #2
    await store.enqueueForUid(
      'uid-recovery',
      makeProgress('uid-recovery', 'lesson-2', {
        lastPositionSeconds: 120,
        watchedSeconds: 120,
        watchedPercent: 80,
        updatedAt: '2026-12-07T08:02:00.000Z',
      })
    );

    expect(fs.existsSync(store.backupPath)).toBe(true);

    // Simulate power loss / truncated write corrupting primary JSON + leftover tmp file
    fs.writeFileSync(queueFile, '{"version": 1, "queuesByUid": {"uid-recovery": [BROKEN', 'utf8');
    fs.writeFileSync(`${queueFile}.tmp.99999.deadbeef`, '{"corrupt": true', 'utf8');

    const restartedStore = new ElectronOfflineQueueStore(queueFile);
    const recovered = await restartedStore.readForUid('uid-recovery');
    expect(recovered.length).toBeGreaterThanOrEqual(1);
    expect(recovered[0].lessonId).toBe('lesson-1');
    expect(recovered[0].watchedSeconds).toBe(60);

    // Primary file is repaired cleanly after recovery read
    const reparsed = JSON.parse(fs.readFileSync(queueFile, 'utf8')) as {
      version: number;
      queuesByUid: Record<string, OfflineProgressQueueRecord[]>;
    };
    expect(reparsed.version).toBe(1);
    expect(reparsed.queuesByUid['uid-recovery']).toHaveLength(1);

    // Concurrent serialized mutations preserve all updates safely without race corruption
    await Promise.all([
      restartedStore.enqueueForUid(
        'uid-recovery',
        makeProgress('uid-recovery', 'lesson-3', {
          watchedSeconds: 90,
          updatedAt: '2026-12-07T08:03:00.000Z',
        })
      ),
      restartedStore.enqueueForUid(
        'uid-recovery',
        makeProgress('uid-recovery', 'lesson-4', {
          watchedSeconds: 45,
          updatedAt: '2026-12-07T08:04:00.000Z',
        })
      ),
    ]);

    const afterConcurrent = await restartedStore.readForUid('uid-recovery');
    expect(afterConcurrent.map((e) => e.lessonId).sort()).toEqual([
      'lesson-1',
      'lesson-3',
      'lesson-4',
    ]);
  });

  it('strictly isolates queues per UID and aborts runtime flush on account switch without cross-user contamination', async () => {
    const queueFile = createTempQueueFile();
    const store = new ElectronOfflineQueueStore(queueFile);
    const bridge = createStoreBridge(store);

    await store.enqueueForUid('uid-a', makeProgress('uid-a', 'lesson-a1'));
    await store.enqueueForUid('uid-a', makeProgress('uid-a', 'lesson-a2'));
    await store.enqueueForUid('uid-b', makeProgress('uid-b', 'lesson-b1'));
    // Attempt cross-account injection under uid-a
    await store.enqueueForUid('uid-a', makeProgress('uid-b', 'lesson-malicious'));

    const uidAItems = await store.readForUid('uid-a');
    expect(uidAItems.map((i) => i.lessonId)).toEqual(['lesson-a1', 'lesson-a2']);
    expect((await store.readForUid('uid-b')).map((i) => i.lessonId)).toEqual(['lesson-b1']);

    let currentUid: string | null = 'uid-b';
    const wrongAccount = await flushRuntimeOfflineProgressQueue({
      uid: 'uid-a',
      getCurrentUid: () => currentUid,
      isOnline: () => true,
      syncItem: async () => {
        throw new Error('Must not sync uid-a items while uid-b is active');
      },
      bridge,
      storage: null,
    });
    expect(wrongAccount).toEqual({
      synced: 0,
      remaining: 2,
      stoppedReason: 'account_switched',
    });

    // Switch mid-flush after syncing first uid-a item
    currentUid = 'uid-a';
    const synced: string[] = [];
    const midSwitch = await flushRuntimeOfflineProgressQueue({
      uid: 'uid-a',
      getCurrentUid: () => currentUid,
      isOnline: () => true,
      syncItem: async (item) => {
        synced.push(item.lessonId);
        currentUid = 'uid-b';
      },
      bridge,
      storage: null,
    });
    expect(midSwitch).toEqual({
      synced: 1,
      remaining: 1,
      stoppedReason: 'account_switched',
    });
    expect(synced).toEqual(['lesson-a1']);
    expect((await store.readForUid('uid-a')).map((i) => i.lessonId)).toEqual(['lesson-a2']);
    expect((await store.readForUid('uid-b')).map((i) => i.lessonId)).toEqual(['lesson-b1']);
  });

  it('prevents duplicate sync runs, pauses cleanly on 401/403 auth expiry, and keeps newer concurrent progress', async () => {
    const queueFile = createTempQueueFile();
    const store = new ElectronOfflineQueueStore(queueFile);
    const bridge = createStoreBridge(store);

    await store.enqueueForUid(
      'uid-auth',
      makeProgress('uid-auth', 'lesson-1', {
        watchedSeconds: 100,
        watchedPercent: 50,
        updatedAt: '2026-12-07T08:00:00.000Z',
      })
    );
    await store.enqueueForUid(
      'uid-auth',
      makeProgress('uid-auth', 'lesson-2', {
        watchedSeconds: 30,
        watchedPercent: 20,
        updatedAt: '2026-12-07T08:01:00.000Z',
      })
    );

    // Pause cleanly on HTTP 401 ApiClientError
    let calls = 0;
    const authPaused = await flushRuntimeOfflineProgressQueue({
      uid: 'uid-auth',
      getCurrentUid: () => 'uid-auth',
      isOnline: () => true,
      syncItem: async () => {
        calls += 1;
        if (calls === 2) {
          throw new ApiClientError('Invalid or expired Firebase ID token', 'HTTP_ERROR', 401);
        }
      },
      bridge,
      storage: null,
    });
    expect(authPaused).toEqual({
      synced: 1,
      remaining: 1,
      stoppedReason: 'auth_expired',
    });

    // Concurrent flush while new progress supersedes lesson-2
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    let syncExecutions = 0;

    const p1 = flushRuntimeOfflineProgressQueue({
      uid: 'uid-auth',
      getCurrentUid: () => 'uid-auth',
      isOnline: () => true,
      syncItem: async () => {
        syncExecutions += 1;
        await store.enqueueForUid(
          'uid-auth',
          makeProgress('uid-auth', 'lesson-2', {
            watchedSeconds: 180,
            watchedPercent: 90,
            updatedAt: '2026-12-07T08:05:00.000Z',
          })
        );
        await gate;
      },
      bridge,
      storage: null,
    });
    const p2 = flushRuntimeOfflineProgressQueue({
      uid: 'uid-auth',
      getCurrentUid: () => 'uid-auth',
      isOnline: () => true,
      syncItem: async () => {
        syncExecutions += 1;
      },
      bridge,
      storage: null,
    });

    release();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(syncExecutions).toBe(1);
    expect(r1).toEqual(r2);
    expect(r1.remaining).toBe(1);
    const remaining = await store.readForUid('uid-auth');
    expect(remaining[0].watchedSeconds).toBe(180);

    // Clamp & reject tampered offline values
    const tampered = sanitizeOfflineProgressRecord('uid-auth', {
      id: 'uid-auth_lesson-9',
      userId: 'uid-auth',
      courseId: 'c1',
      lessonId: 'lesson-9',
      lastPositionSeconds: -50,
      watchedSeconds: 999_999,
      watchedPercent: 250,
      completed: true,
    });
    expect(tampered).toMatchObject({
      lastPositionSeconds: 0,
      watchedSeconds: 86_400,
      watchedPercent: 100,
      completed: false,
    });
  });

  it('safely migrates legacy same-origin localStorage entries for the signed-in UID and preserves data if migration fails', async () => {
    const queueFile = createTempQueueFile();
    const store = new ElectronOfflineQueueStore(queueFile);
    const workingBridge = createStoreBridge(store);

    const legacyItemA = makeProgress('uid-mig-a', 'lesson-m1', {
      watchedSeconds: 200,
      watchedPercent: 85,
      completed: true,
    });
    const legacyItemB = makeProgress('uid-mig-b', 'lesson-m2', {
      watchedSeconds: 50,
      watchedPercent: 25,
    });
    const storage = createMemoryStorage({
      [getOfflineQueueStorageKey('uid-mig-a')]: JSON.stringify([legacyItemA]),
      [getOfflineQueueStorageKey('uid-mig-b')]: JSON.stringify([legacyItemB]),
    });

    // If IPC migration fails, legacy data MUST remain untouched
    const failingBridge: OfflineQueueBridge = {
      ...workingBridge,
      migrate: async () => {
        throw new Error('Disk write error');
      },
    };
    await expect(
      migrateLegacyLocalStorageQueueIfNeeded('uid-mig-a', failingBridge, storage)
    ).rejects.toThrow('Disk write error');
    expect(readOfflineProgressQueue('uid-mig-a', storage)).toHaveLength(1);

    // Successful migration moves uid-mig-a to Main Process file and preserves uid-mig-b
    const migratedItems = await readRuntimeOfflineProgressQueue('uid-mig-a', {
      bridge: workingBridge,
      storage,
    });
    expect(migratedItems).toHaveLength(1);
    expect(migratedItems[0].watchedSeconds).toBe(200);
    expect(migratedItems[0].completed).toBe(false);
    expect(storage.getItem(getOfflineQueueStorageKey('uid-mig-a'))).toBeNull();
    expect(readOfflineProgressQueue('uid-mig-b', storage)).toHaveLength(1);
  });
});
