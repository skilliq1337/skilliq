import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const OFFLINE_QUEUE_STORAGE_VERSION = 1 as const;
export const OFFLINE_QUEUE_FILENAME = 'offline-progress-queue.v1.json';

export interface OfflineProgressRecord {
  id: string;
  userId: string;
  courseId: string;
  lessonId: string;
  lastPositionSeconds: number;
  watchedSeconds: number;
  watchedPercent: number;
  completed: false;
  updatedAt: string;
}

export interface OfflineQueueFileV1 {
  version: typeof OFFLINE_QUEUE_STORAGE_VERSION;
  updatedAt: string;
  queuesByUid: Record<string, OfflineProgressRecord[]>;
}

export interface SyncedSnapshotAck {
  id: string;
  updatedAt: string;
}

export function sanitizeQueueId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export function validateAuthenticatedUid(uid: unknown): string {
  if (typeof uid !== 'string') {
    throw new Error('Authenticated user UID must be a string');
  }
  const trimmed = uid.trim();
  if (!trimmed || trimmed.length > 128 || !/^[a-zA-Z0-9_.:-]+$/.test(trimmed)) {
    throw new Error('Invalid authenticated user UID');
  }
  return trimmed;
}

export function sanitizeOfflineProgressRecord(
  uid: string,
  raw: unknown
): OfflineProgressRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const entry = raw as Record<string, unknown>;
  if (entry.userId !== uid) return null;
  if (typeof entry.courseId !== 'string' || !entry.courseId.trim() || entry.courseId.length > 128) {
    return null;
  }
  if (typeof entry.lessonId !== 'string' || !entry.lessonId.trim() || entry.lessonId.length > 128) {
    return null;
  }

  const courseId = entry.courseId.trim();
  const lessonId = entry.lessonId.trim();
  const expectedId = sanitizeQueueId(`${uid}_${lessonId}`);
  const safeId =
    typeof entry.id === 'string' && entry.id.startsWith(`${uid}_`) && entry.id.length <= 160
      ? sanitizeQueueId(entry.id)
      : expectedId;

  const updatedAtRaw =
    typeof entry.updatedAt === 'string' && Number.isFinite(Date.parse(entry.updatedAt))
      ? entry.updatedAt
      : new Date().toISOString();

  return {
    id: safeId,
    userId: uid,
    courseId,
    lessonId,
    lastPositionSeconds: Math.max(0, Math.min(86_400, Math.floor(Number(entry.lastPositionSeconds) || 0))),
    watchedSeconds: Math.max(0, Math.min(86_400, Math.floor(Number(entry.watchedSeconds) || 0))),
    watchedPercent: Math.max(0, Math.min(100, Number(entry.watchedPercent) || 0)),
    // Offline progress tracking can NEVER independently grant lesson completion or XP
    completed: false,
    updatedAt: updatedAtRaw,
  };
}

export function mergeOfflineProgressMonotonic(
  existing: OfflineProgressRecord,
  incoming: OfflineProgressRecord
): OfflineProgressRecord {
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

function dedupeAndSanitizeUidList(uid: string, items: unknown): OfflineProgressRecord[] {
  if (!Array.isArray(items)) return [];
  const byId = new Map<string, OfflineProgressRecord>();
  for (const item of items) {
    const clean = sanitizeOfflineProgressRecord(uid, item);
    if (!clean) continue;
    const prev = byId.get(clean.id);
    byId.set(clean.id, prev ? mergeOfflineProgressMonotonic(prev, clean) : clean);
  }
  return Array.from(byId.values());
}

function parseValidatedQueueFile(rawText: string): OfflineQueueFileV1 | null {
  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== OFFLINE_QUEUE_STORAGE_VERSION) {
      return null;
    }
    if (!obj.queuesByUid || typeof obj.queuesByUid !== 'object' || Array.isArray(obj.queuesByUid)) {
      return null;
    }

    const sanitizedMap: Record<string, OfflineProgressRecord[]> = {};
    for (const [rawUid, list] of Object.entries(obj.queuesByUid as Record<string, unknown>)) {
      let cleanUid: string;
      try {
        cleanUid = validateAuthenticatedUid(rawUid);
      } catch {
        continue;
      }
      const cleanList = dedupeAndSanitizeUidList(cleanUid, list);
      if (cleanList.length > 0) {
        sanitizedMap[cleanUid] = cleanList;
      }
    }

    return {
      version: OFFLINE_QUEUE_STORAGE_VERSION,
      updatedAt:
        typeof obj.updatedAt === 'string' && Number.isFinite(Date.parse(obj.updatedAt))
          ? obj.updatedAt
          : new Date().toISOString(),
      queuesByUid: sanitizedMap,
    };
  } catch {
    return null;
  }
}

const RETRYABLE_WIN_FS_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);

function sleepSync(ms: number): void {
  if (ms <= 0) return;
  try {
    const sab = new SharedArrayBuffer(4);
    const view = new Int32Array(sab);
    Atomics.wait(view, 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      // Bounded fallback wait when SharedArrayBuffer is unavailable
    }
  }
}

export function writeAtomicFileWithRetrySync(
  targetPath: string,
  content: string,
  options?: {
    renameImpl?: (oldPath: string, newPath: string) => void;
    maxAttempts?: number;
    retryDelayMs?: number;
  }
): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  const renameFn = options?.renameImpl ?? fs.renameSync;
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 5);
  const retryDelayMs = Math.max(0, options?.retryDelayMs ?? 12);
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpPath, 'w', 0o600);
    fs.writeSync(fd, content, 0, 'utf8');
    try {
      fs.fsyncSync(fd);
    } catch {
      // fsync may be unsupported on virtual filesystems
    }
    fs.closeSync(fd);
    fd = null;

    let lastErr: unknown = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        renameFn(tmpPath, targetPath);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        if (!RETRYABLE_WIN_FS_CODES.has(code) || attempt === maxAttempts) {
          throw err;
        }
        sleepSync(retryDelayMs * attempt);
      }
    }
    if (lastErr) {
      throw lastErr;
    }
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close failure
      }
    }
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup failure
      }
    }
  }
}

function writeAtomicSync(targetPath: string, content: string): void {
  writeAtomicFileWithRetrySync(targetPath, content);
}

/**
 * Crash-safe, atomic, UID-isolated offline progress store owned by Electron Main Process.
 * Lives exclusively inside Electron's `userData` directory and is never directly exposed to renderer FS APIs.
 */
export class ElectronOfflineQueueStore {
  readonly filePath: string;
  readonly backupPath: string;
  private mutationTail: Promise<unknown> = Promise.resolve();

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
    this.backupPath = `${this.filePath}.bak`;
  }

  private enqueueMutation<T>(task: () => Promise<T> | T): Promise<T> {
    const next = this.mutationTail.then(task, task);
    this.mutationTail = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private readStoreUnlocked(): { store: OfflineQueueFileV1; recoveredFromBackup: boolean } {
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const validated = parseValidatedQueueFile(raw);
        if (validated) {
          return { store: validated, recoveredFromBackup: false };
        }
      } catch {
        // Fall through to backup recovery
      }
    }

    if (fs.existsSync(this.backupPath)) {
      try {
        const rawBak = fs.readFileSync(this.backupPath, 'utf8');
        const validatedBak = parseValidatedQueueFile(rawBak);
        if (validatedBak) {
          return { store: validatedBak, recoveredFromBackup: true };
        }
      } catch {
        // Both files unreadable or corrupt
      }
    }

    return {
      store: {
        version: OFFLINE_QUEUE_STORAGE_VERSION,
        updatedAt: new Date().toISOString(),
        queuesByUid: {},
      },
      recoveredFromBackup: false,
    };
  }

  private writeStoreUnlocked(store: OfflineQueueFileV1): void {
    // Preserve last known-good primary file as .bak before replacing main file
    if (fs.existsSync(this.filePath)) {
      try {
        const existingRaw = fs.readFileSync(this.filePath, 'utf8');
        if (parseValidatedQueueFile(existingRaw)) {
          writeAtomicSync(this.backupPath, existingRaw);
        }
      } catch {
        // Non-fatal backup error
      }
    }

    const serialized = JSON.stringify(
      {
        version: OFFLINE_QUEUE_STORAGE_VERSION,
        updatedAt: new Date().toISOString(),
        queuesByUid: store.queuesByUid,
      } satisfies OfflineQueueFileV1,
      null,
      2
    );
    writeAtomicSync(this.filePath, serialized);
  }

  async readForUid(rawUid: unknown): Promise<OfflineProgressRecord[]> {
    const uid = validateAuthenticatedUid(rawUid);
    return this.enqueueMutation(() => {
      const { store, recoveredFromBackup } = this.readStoreUnlocked();
      if (recoveredFromBackup) {
        this.writeStoreUnlocked(store);
      }
      return [...(store.queuesByUid[uid] || [])];
    });
  }

  async enqueueForUid(rawUid: unknown, rawEntry: unknown): Promise<OfflineProgressRecord[]> {
    const uid = validateAuthenticatedUid(rawUid);
    const clean = sanitizeOfflineProgressRecord(uid, rawEntry);
    return this.enqueueMutation(() => {
      const { store } = this.readStoreUnlocked();
      const current = store.queuesByUid[uid] || [];
      if (!clean) {
        return [...current];
      }
      const next = dedupeAndSanitizeUidList(uid, [...current, clean]);
      store.queuesByUid[uid] = next;
      this.writeStoreUnlocked(store);
      return [...next];
    });
  }

  async migrateLegacyForUid(rawUid: unknown, rawItems: unknown): Promise<OfflineProgressRecord[]> {
    const uid = validateAuthenticatedUid(rawUid);
    const cleanLegacy = dedupeAndSanitizeUidList(uid, rawItems);
    return this.enqueueMutation(() => {
      const { store, recoveredFromBackup } = this.readStoreUnlocked();
      const current = store.queuesByUid[uid] || [];
      if (cleanLegacy.length === 0) {
        if (recoveredFromBackup) {
          this.writeStoreUnlocked(store);
        }
        return [...current];
      }
      const merged = dedupeAndSanitizeUidList(uid, [...current, ...cleanLegacy]);
      store.queuesByUid[uid] = merged;
      this.writeStoreUnlocked(store);
      return [...merged];
    });
  }

  async acknowledgeSyncedForUid(
    rawUid: unknown,
    rawSyncedSnapshots: unknown
  ): Promise<OfflineProgressRecord[]> {
    const uid = validateAuthenticatedUid(rawUid);
    const snapshots = Array.isArray(rawSyncedSnapshots)
      ? rawSyncedSnapshots.filter(
          (s): s is SyncedSnapshotAck =>
            Boolean(s) &&
            typeof s === 'object' &&
            typeof (s as SyncedSnapshotAck).id === 'string' &&
            typeof (s as SyncedSnapshotAck).updatedAt === 'string'
        )
      : [];

    const ackedById = new Map<string, string>();
    for (const s of snapshots) {
      ackedById.set(sanitizeQueueId(s.id), s.updatedAt);
    }

    return this.enqueueMutation(() => {
      const { store } = this.readStoreUnlocked();
      const current = store.queuesByUid[uid] || [];
      if (current.length === 0 || ackedById.size === 0) {
        return [...current];
      }

      const remaining = current.filter((entry) => {
        const ackedAt = ackedById.get(entry.id);
        if (!ackedAt) return true;
        // Keep entry if local progress was updated more recently than the synced snapshot
        return entry.updatedAt !== ackedAt;
      });

      if (remaining.length === 0) {
        delete store.queuesByUid[uid];
      } else {
        store.queuesByUid[uid] = remaining;
      }
      this.writeStoreUnlocked(store);
      return [...remaining];
    });
  }
}
