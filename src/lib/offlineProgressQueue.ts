import type { LessonProgress } from '../shared/types.ts';

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface FlushOfflineQueueResult {
  synced: number;
  remaining: number;
  stoppedReason: 'empty' | 'offline' | 'unauthenticated' | 'account_switched' | 'auth_expired' | 'sync_error' | 'completed';
}

const QUEUE_KEY_PREFIX = 'skilliq_pending_progress_sync_';

export function sanitizeQueueScopeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export function getOfflineQueueStorageKey(uid: string): string {
  const safeUid = sanitizeQueueScopeId(uid.trim());
  if (!safeUid) {
    throw new Error('Authenticated user UID is required for offline progress queue');
  }
  return `${QUEUE_KEY_PREFIX}${safeUid}`;
}

function getDefaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function sanitizeQueuedProgress(uid: string, entry: LessonProgress): LessonProgress | null {
  if (!entry || typeof entry !== 'object') return null;
  if (entry.userId !== uid) return null;
  if (typeof entry.courseId !== 'string' || !entry.courseId) return null;
  if (typeof entry.lessonId !== 'string' || !entry.lessonId) return null;

  const expectedId = sanitizeQueueScopeId(`${uid}_${entry.lessonId}`);
  const safeId =
    typeof entry.id === 'string' && entry.id.startsWith(`${uid}_`) ? entry.id : expectedId;

  return {
    id: safeId,
    userId: uid,
    courseId: entry.courseId,
    lessonId: entry.lessonId,
    lastPositionSeconds: Math.max(0, Math.floor(Number(entry.lastPositionSeconds) || 0)),
    watchedSeconds: Math.max(0, Math.floor(Number(entry.watchedSeconds) || 0)),
    watchedPercent: Math.max(0, Math.min(100, Number(entry.watchedPercent) || 0)),
    // Client-side offline position tracking can NEVER grant lesson completion or XP
    completed: false,
    updatedAt:
      typeof entry.updatedAt === 'string' && entry.updatedAt
        ? entry.updatedAt
        : new Date().toISOString(),
  };
}

function mergeProgressIdempotently(
  existing: LessonProgress,
  incoming: LessonProgress
): LessonProgress {
  const existingTime = Date.parse(existing.updatedAt) || 0;
  const incomingTime = Date.parse(incoming.updatedAt) || 0;
  const newer = incomingTime >= existingTime ? incoming : existing;

  return {
    ...newer,
    lastPositionSeconds: newer.lastPositionSeconds,
    watchedSeconds: Math.max(existing.watchedSeconds, incoming.watchedSeconds),
    watchedPercent: Math.max(existing.watchedPercent, incoming.watchedPercent),
    completed: false,
    updatedAt: newer.updatedAt,
  };
}

export function readOfflineProgressQueue(
  uid: string,
  storage: StorageLike | null = getDefaultStorage()
): LessonProgress[] {
  if (!uid || !storage) return [];
  try {
    const key = getOfflineQueueStorageKey(uid);
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const deduped = new Map<string, LessonProgress>();
    for (const item of parsed) {
      const clean = sanitizeQueuedProgress(uid, item as LessonProgress);
      if (!clean) continue;
      const prev = deduped.get(clean.id);
      deduped.set(clean.id, prev ? mergeProgressIdempotently(prev, clean) : clean);
    }
    return Array.from(deduped.values());
  } catch {
    return [];
  }
}

function writeOfflineProgressQueue(
  uid: string,
  items: LessonProgress[],
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!uid || !storage) return;
  try {
    const key = getOfflineQueueStorageKey(uid);
    if (items.length === 0) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, JSON.stringify(items));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function enqueueOfflineProgress(
  uid: string,
  progress: LessonProgress,
  storage: StorageLike | null = getDefaultStorage()
): LessonProgress[] {
  if (!uid) return [];
  const clean = sanitizeQueuedProgress(uid, progress);
  if (!clean) {
    return readOfflineProgressQueue(uid, storage);
  }
  const existing = readOfflineProgressQueue(uid, storage);
  const byId = new Map<string, LessonProgress>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  const prev = byId.get(clean.id);
  byId.set(clean.id, prev ? mergeProgressIdempotently(prev, clean) : clean);
  const next = Array.from(byId.values());
  writeOfflineProgressQueue(uid, next, storage);
  return next;
}

export function isAuthSessionError(err: unknown): boolean {
  const message =
    err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '').toLowerCase()
      : '';
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;

  return (
    status === 401 ||
    status === 403 ||
    code.includes('unauthenticated') ||
    code.includes('permission-denied') ||
    code.includes('auth/') ||
    message.includes('unauthenticated') ||
    message.includes('permission-denied') ||
    message.includes('missing or insufficient permissions') ||
    message.includes('token') ||
    message.includes('auth/')
  );
}

const activeFlushes = new Map<string, Promise<FlushOfflineQueueResult>>();

export async function flushScopedOfflineProgressQueue(params: {
  uid: string;
  getCurrentUid: () => string | null | undefined;
  isOnline: () => boolean;
  syncItem: (item: LessonProgress) => Promise<void>;
  storage?: StorageLike | null;
}): Promise<FlushOfflineQueueResult> {
  const { uid, getCurrentUid, isOnline, syncItem } = params;
  const storage = params.storage === undefined ? getDefaultStorage() : params.storage;

  if (!uid || !storage) {
    return { synced: 0, remaining: 0, stoppedReason: 'unauthenticated' };
  }

  if (getCurrentUid() !== uid) {
    return {
      synced: 0,
      remaining: readOfflineProgressQueue(uid, storage).length,
      stoppedReason: 'account_switched',
    };
  }

  if (!isOnline()) {
    return {
      synced: 0,
      remaining: readOfflineProgressQueue(uid, storage).length,
      stoppedReason: 'offline',
    };
  }

  const inflight = activeFlushes.get(uid);
  if (inflight) {
    return inflight;
  }

  const runPromise = (async (): Promise<FlushOfflineQueueResult> => {
    const queue = readOfflineProgressQueue(uid, storage);
    if (queue.length === 0) {
      return { synced: 0, remaining: 0, stoppedReason: 'empty' };
    }

    const syncedIds = new Set<string>();
    let stoppedReason: FlushOfflineQueueResult['stoppedReason'] = 'completed';

    for (const item of queue) {
      if (getCurrentUid() !== uid) {
        stoppedReason = 'account_switched';
        break;
      }
      if (!isOnline()) {
        stoppedReason = 'offline';
        break;
      }

      try {
        await syncItem(item);
        syncedIds.add(item.id);
      } catch (err) {
        stoppedReason = isAuthSessionError(err) ? 'auth_expired' : 'sync_error';
        break;
      }
    }

    // Re-read current queue before persisting remaining entries so new items queued
    // concurrently during the flush are never lost, and already-synced snapshots are removed
    // only if they weren't superseded by newer local progress.
    const latestQueue = readOfflineProgressQueue(uid, storage);
    const remainingItems = latestQueue.filter((entry) => {
      if (!syncedIds.has(entry.id)) return true;
      const flushedSnapshot = queue.find((q) => q.id === entry.id);
      if (!flushedSnapshot) return true;
      return entry.updatedAt !== flushedSnapshot.updatedAt;
    });

    writeOfflineProgressQueue(uid, remainingItems, storage);

    return {
      synced: syncedIds.size,
      remaining: remainingItems.length,
      stoppedReason,
    };
  })();

  activeFlushes.set(uid, runPromise);
  try {
    return await runPromise;
  } finally {
    if (activeFlushes.get(uid) === runPromise) {
      activeFlushes.delete(uid);
    }
  }
}

export interface OfflineProgressQueueRecord extends LessonProgress {
  completed: false;
}

export interface SyncedProgressAck {
  id: string;
  updatedAt: string;
}

export interface OfflineQueueBridge {
  read: (uid: string) => Promise<OfflineProgressQueueRecord[]>;
  enqueue: (uid: string, item: OfflineProgressQueueRecord) => Promise<OfflineProgressQueueRecord[]>;
  migrate: (uid: string, items: OfflineProgressQueueRecord[]) => Promise<OfflineProgressQueueRecord[]>;
  ackSynced: (
    uid: string,
    snapshots: SyncedProgressAck[]
  ) => Promise<OfflineProgressQueueRecord[]>;
}

export function getDefaultOfflineQueueBridge(): OfflineQueueBridge | null {
  if (typeof window === 'undefined') return null;
  const desktop = window.skilliqDesktop;
  if (
    !desktop ||
    typeof desktop.readOfflineProgressQueue !== 'function' ||
    typeof desktop.enqueueOfflineProgress !== 'function' ||
    typeof desktop.migrateOfflineProgressQueue !== 'function' ||
    typeof desktop.acknowledgeOfflineProgressSynced !== 'function'
  ) {
    return null;
  }
  return {
    read: (uid) => desktop.readOfflineProgressQueue(uid),
    enqueue: (uid, item) => desktop.enqueueOfflineProgress(uid, item),
    migrate: (uid, items) => desktop.migrateOfflineProgressQueue(uid, items),
    ackSynced: (uid, snapshots) => desktop.acknowledgeOfflineProgressSynced(uid, snapshots),
  };
}

/**
 * Safely migrates legacy same-origin `localStorage` queue entries for `uid` into the
 * Electron Main Process store. Legacy entries on Chromium origins are only cleared
 * AFTER the IPC migration call completes successfully.
 */
export async function migrateLegacyLocalStorageQueueIfNeeded(
  uid: string,
  bridge: OfflineQueueBridge,
  storage: StorageLike | null = getDefaultStorage()
): Promise<void> {
  if (!uid || !storage) return;
  const key = getOfflineQueueStorageKey(uid);
  let rawLegacy: string | null = null;
  try {
    rawLegacy = storage.getItem(key);
  } catch {
    return;
  }
  if (!rawLegacy) return;

  const legacyItems = readOfflineProgressQueue(uid, storage) as OfflineProgressQueueRecord[];
  if (legacyItems.length > 0) {
    await bridge.migrate(uid, legacyItems);
  }
  try {
    storage.removeItem(key);
  } catch {
    // Non-fatal if storage cleanup fails after durable IPC migration
  }
}

export async function readRuntimeOfflineProgressQueue(
  uid: string,
  options?: {
    bridge?: OfflineQueueBridge | null;
    storage?: StorageLike | null;
  }
): Promise<LessonProgress[]> {
  if (!uid) return [];
  const bridge =
    options?.bridge !== undefined ? options.bridge : getDefaultOfflineQueueBridge();
  const storage = options?.storage === undefined ? getDefaultStorage() : options.storage;

  if (bridge) {
    await migrateLegacyLocalStorageQueueIfNeeded(uid, bridge, storage);
    return bridge.read(uid);
  }
  return readOfflineProgressQueue(uid, storage);
}

export async function enqueueRuntimeOfflineProgress(
  uid: string,
  progress: LessonProgress,
  options?: {
    bridge?: OfflineQueueBridge | null;
    storage?: StorageLike | null;
  }
): Promise<LessonProgress[]> {
  if (!uid) return [];
  const clean = sanitizeQueuedProgress(uid, progress) as OfflineProgressQueueRecord | null;
  const bridge =
    options?.bridge !== undefined ? options.bridge : getDefaultOfflineQueueBridge();
  const storage = options?.storage === undefined ? getDefaultStorage() : options.storage;

  if (!clean) {
    return readRuntimeOfflineProgressQueue(uid, { bridge, storage });
  }

  if (bridge) {
    await migrateLegacyLocalStorageQueueIfNeeded(uid, bridge, storage);
    return bridge.enqueue(uid, clean);
  }
  return enqueueOfflineProgress(uid, clean, storage);
}

const activeRuntimeFlushes = new Map<string, Promise<FlushOfflineQueueResult>>();

export async function flushRuntimeOfflineProgressQueue(params: {
  uid: string;
  getCurrentUid: () => string | null | undefined;
  isOnline: () => boolean;
  syncItem: (item: LessonProgress) => Promise<void>;
  bridge?: OfflineQueueBridge | null;
  storage?: StorageLike | null;
}): Promise<FlushOfflineQueueResult> {
  const { uid, getCurrentUid, isOnline, syncItem } = params;
  const bridge =
    params.bridge !== undefined ? params.bridge : getDefaultOfflineQueueBridge();
  const storage = params.storage === undefined ? getDefaultStorage() : params.storage;

  if (!bridge) {
    return flushScopedOfflineProgressQueue({
      uid,
      getCurrentUid,
      isOnline,
      syncItem,
      storage,
    });
  }

  if (!uid) {
    return { synced: 0, remaining: 0, stoppedReason: 'unauthenticated' };
  }

  if (getCurrentUid() !== uid) {
    const remainingItems = await readRuntimeOfflineProgressQueue(uid, { bridge, storage });
    return {
      synced: 0,
      remaining: remainingItems.length,
      stoppedReason: 'account_switched',
    };
  }

  if (!isOnline()) {
    const remainingItems = await readRuntimeOfflineProgressQueue(uid, { bridge, storage });
    return {
      synced: 0,
      remaining: remainingItems.length,
      stoppedReason: 'offline',
    };
  }

  const inflight = activeRuntimeFlushes.get(uid);
  if (inflight) {
    return inflight;
  }

  const runPromise = (async (): Promise<FlushOfflineQueueResult> => {
    const queue = await readRuntimeOfflineProgressQueue(uid, { bridge, storage });
    if (queue.length === 0) {
      return { synced: 0, remaining: 0, stoppedReason: 'empty' };
    }

    const syncedSnapshots: SyncedProgressAck[] = [];
    let stoppedReason: FlushOfflineQueueResult['stoppedReason'] = 'completed';

    for (const item of queue) {
      if (getCurrentUid() !== uid) {
        stoppedReason = 'account_switched';
        break;
      }
      if (!isOnline()) {
        stoppedReason = 'offline';
        break;
      }

      try {
        await syncItem(item);
        syncedSnapshots.push({ id: item.id, updatedAt: item.updatedAt });
      } catch (err) {
        stoppedReason = isAuthSessionError(err) ? 'auth_expired' : 'sync_error';
        break;
      }
    }

    const remaining =
      syncedSnapshots.length > 0
        ? await bridge.ackSynced(uid, syncedSnapshots)
        : await bridge.read(uid);

    return {
      synced: syncedSnapshots.length,
      remaining: remaining.length,
      stoppedReason,
    };
  })();

  activeRuntimeFlushes.set(uid, runPromise);
  try {
    return await runPromise;
  } finally {
    if (activeRuntimeFlushes.get(uid) === runPromise) {
      activeRuntimeFlushes.delete(uid);
    }
  }
}
