import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { cert, getApp, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import {
  calculateLevelFromXp,
  calculateSmartWatchedPercentage,
  calculateWatchedPercentage,
  calculateWatchedSeconds,
  canCompleteLesson,
  filterPlayableLessons,
  generateCertificateId,
  isEligibleForCourseCertificate,
  isPlayableLesson,
  isProjectCourse,
} from './src/shared/learning.ts';
import {
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  parseIso8601Duration,
} from './src/shared/youtube.ts';
import { evaluateApiCors } from './src/shared/cors.ts';
import {
  isValidGoogleClientId,
  validateLoopbackRedirectUri,
} from './electron/oauth.ts';
import {
  loadChannelReleaseManifest,
  resolvePermanentDownloadRequest,
} from './src/lib/downloadResolver.ts';
import {
  isReleaseAliasChannel,
  isTrustedReleaseDownloadUrl,
} from './packages/release-contracts/src/index.ts';
import {
  getChangelogEntryForVersion,
  resolveChangelogEntryForVersion,
} from './src/shared/changelog.ts';
import {
  MARKETING_RELEASE_NAME,
  MARKETING_RELEASE_STAGE,
  MARKETING_RELEASE_VERSION,
} from './src/shared/versioning.ts';
import type {
  CreatorChannel,
  VideoLesson,
  WatchedInterval,
  YouTubeCommentItem,
  YouTubePlaylistImportResult,
  YouTubePublicStatsItem,
  YouTubePublicStatsResponse,
  YouTubeVideoDetailsResponse,
  YouTubeVideoImportResult,
} from './src/shared/types.ts';

if (!process.env.VERCEL && !process.env.VITEST) {
  dotenv.config();
}

const __filename =
  typeof import.meta !== 'undefined' && typeof import.meta.url === 'string' && import.meta.url.length > 0
    ? fileURLToPath(import.meta.url)
    : path.resolve(process.cwd(), 'server.ts');
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const FIREBASE_PROJECT_ID = (
  process.env.FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  'skilliq1337school'
).trim();
const FIREBASE_DATABASE_ID = (
  process.env.FIREBASE_DATABASE_ID ||
  process.env.VITE_FIREBASE_DATABASE_ID ||
  '(default)'
).trim();
const INITIAL_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'skilliq1337@gmail.com').toLowerCase();
const RAW_SESSION_SECRET = process.env.SESSION_SECRET?.trim() || '';
const HAS_PERSISTENT_SESSION_SECRET = RAW_SESSION_SECRET.length >= 32;
const RECEIPT_SECRET = RAW_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function parseServiceAccountFromEnv(): {
  serviceAccount: ServiceAccount | null;
  source: 'service-account-json' | 'service-account-base64' | 'google-application-credentials' | 'adc-default';
} {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  const rawBase64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64?.trim();

  let decodedJson = '';
  let source: 'service-account-json' | 'service-account-base64' | 'google-application-credentials' | 'adc-default' =
    process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()
      ? 'google-application-credentials'
      : 'adc-default';

  if (rawJson) {
    decodedJson = rawJson;
    source = 'service-account-json';
  } else if (rawBase64) {
    decodedJson = Buffer.from(rawBase64, 'base64').toString('utf8');
    source = 'service-account-base64';
  }

  if (!decodedJson) {
    return { serviceAccount: null, source };
  }

  try {
    let parsedRaw: unknown = JSON.parse(decodedJson);
    if (typeof parsedRaw === 'string') {
      parsedRaw = JSON.parse(parsedRaw);
    }
    const parsed = parsedRaw as {
      project_id?: string;
      client_email?: string;
      private_key?: string;
    };
    if (!parsed || typeof parsed !== 'object' || !parsed.client_email || !parsed.private_key) {
      throw new Error('Service account JSON missing client_email or private_key');
    }
    if (parsed.project_id && parsed.project_id !== FIREBASE_PROJECT_ID) {
      console.warn(
        `[firebase-admin] Service account project_id "${parsed.project_id}" differs from configured FIREBASE_PROJECT_ID "${FIREBASE_PROJECT_ID}".`
      );
    }
    return {
      source,
      serviceAccount: {
        projectId: parsed.project_id || FIREBASE_PROJECT_ID,
        clientEmail: parsed.client_email,
        privateKey: parsed.private_key.replace(/\\n/g, '\n'),
      },
    };
  } catch (err) {
    console.error(
      '[firebase-admin] Failed to parse service account env credentials; falling back to Application Default Credentials:',
      err instanceof Error ? err.message : 'invalid JSON'
    );
    return { serviceAccount: null, source: 'adc-default' };
  }
}

const { serviceAccount: envServiceAccount, source: adminCredentialSource } =
  parseServiceAccountFromEnv();

function initFirebaseAdminApp() {
  if (getApps().length > 0) {
    return getApp();
  }
  if (envServiceAccount) {
    try {
      return initializeApp({
        credential: cert(envServiceAccount),
        projectId: FIREBASE_PROJECT_ID,
      });
    } catch (err) {
      console.error(
        '[firebase-admin] Invalid service account certificate; falling back to project-scoped initialization:',
        err instanceof Error ? err.message : 'invalid certificate'
      );
    }
  }
  return initializeApp({
    projectId: FIREBASE_PROJECT_ID,
  });
}

// Initialize Firebase Admin once (uses explicit Service Account when set, or GCP ADC / GOOGLE_APPLICATION_CREDENTIALS)
let adminApp: ReturnType<typeof initializeApp> | null = null;
let adminAuth: ReturnType<typeof getAuth> | null = null;
let adminDb: ReturnType<typeof getFirestore> | null = null;
let adminInitErrorMessage: string | null = null;

try {
  adminApp = initFirebaseAdminApp();
  adminAuth = getAuth(adminApp);
  adminDb =
    FIREBASE_DATABASE_ID && FIREBASE_DATABASE_ID !== '(default)'
      ? getFirestore(adminApp, FIREBASE_DATABASE_ID)
      : getFirestore(adminApp);
} catch (err) {
  adminInitErrorMessage =
    err instanceof Error ? err.message : 'Firebase Admin initialization failed';
  console.error(
    '[firebase-admin] Non-fatal startup initialization error:',
    adminInitErrorMessage
  );
}

type FirestoreHealthState =
  | 'ready'
  | 'credentials_missing'
  | 'permission_denied'
  | 'unavailable';

interface FirestoreHealthSnapshot {
  connected: boolean;
  state: FirestoreHealthState;
  checkedAtMs: number;
}

let firestoreHealthCache: FirestoreHealthSnapshot | null = null;
const FIRESTORE_HEALTH_CACHE_MS = 30_000;

async function probeFirestoreHealth(forceRefresh = false): Promise<FirestoreHealthSnapshot> {
  const now = Date.now();
  if (
    !forceRefresh &&
    firestoreHealthCache &&
    now - firestoreHealthCache.checkedAtMs < FIRESTORE_HEALTH_CACHE_MS
  ) {
    return firestoreHealthCache;
  }

  if (!adminDb) {
    firestoreHealthCache = {
      connected: false,
      state: adminInitErrorMessage ? 'unavailable' : 'credentials_missing',
      checkedAtMs: now,
    };
    return firestoreHealthCache;
  }

  if (
    process.env.VERCEL &&
    adminCredentialSource === 'adc-default' &&
    !process.env.FIRESTORE_EMULATOR_HOST?.trim()
  ) {
    firestoreHealthCache = {
      connected: false,
      state: 'credentials_missing',
      checkedAtMs: now,
    };
    return firestoreHealthCache;
  }

  let timeoutId: NodeJS.Timeout | undefined;
  try {
    const probePromise = adminDb.collection('platformSettings').doc('global').get();
    probePromise.catch(() => {
      // Prevent late gRPC/ADC rejection from becoming unhandled if FIRESTORE_HEALTH_TIMEOUT wins the race
    });
    await Promise.race([
      probePromise,
      new Promise<never>((_, reject) => {
        const timer = setTimeout(
          () => reject(new Error('FIRESTORE_HEALTH_TIMEOUT')),
          4000
        ) as unknown as NodeJS.Timeout;
        timeoutId = timer;
        timer.unref?.();
      }),
    ]);
    firestoreHealthCache = {
      connected: true,
      state: 'ready',
      checkedAtMs: now,
    };
  } catch (err) {
    return recordFirestoreError(err);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  return firestoreHealthCache;
}

function classifyFirestoreError(err: unknown): FirestoreHealthState | null {
  const rawMsg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  if (
    rawMsg.includes('default credentials') ||
    rawMsg.includes('could not load') ||
    rawMsg.includes('unable to detect')
  ) {
    return 'credentials_missing';
  }
  if (
    rawMsg.includes('permission_denied') ||
    rawMsg.includes('missing or insufficient permissions')
  ) {
    return 'permission_denied';
  }
  return null;
}

function isFirestorePermissionOrAuthError(err: unknown): boolean {
  return classifyFirestoreError(err) !== null;
}

function recordFirestoreError(err: unknown): FirestoreHealthSnapshot {
  const classified = classifyFirestoreError(err);
  const snapshot: FirestoreHealthSnapshot = {
    connected: false,
    state: classified ?? 'unavailable',
    checkedAtMs: Date.now(),
  };
  firestoreHealthCache = snapshot;
  return snapshot;
}

// In-memory YouTube metadata TTL cache (10 minutes for fresh metrics while conserving quota)
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}
const ytCache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 5 * 60 * 1000;
const COURSE_SYNC_COOLDOWN_MS = 5 * 60 * 1000;
const CHANNEL_SYNC_COOLDOWN_MS = 5 * 60 * 1000;
const AUTO_SYNC_INTERVAL_MS = 60 * 60 * 1000;
const courseSyncTimestamps = new Map<string, number>();
const channelSyncTimestamps = new Map<string, number>();
const lastKnownChannelNames = new Map<string, string>();
let autoSyncInFlight = false;
let lastFullAutoSyncAt = 0;

function getCached<T>(key: string): T | null {
  const entry = ytCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    ytCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs = CACHE_TTL_MS): void {
  if (ytCache.size >= 1000) {
    const firstKey = ytCache.keys().next().value;
    if (firstKey) ytCache.delete(firstKey);
  }
  ytCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function parseStatCount(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function sanitizeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 150);
}

// Sliding-window rate limiter per IP (with bounded map cleanup)
const rateBuckets = new Map<string, number[]>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    if (rateBuckets.size > 5000) {
      for (const [bucketKey, timestamps] of rateBuckets.entries()) {
        if (timestamps.length === 0 || now - timestamps[timestamps.length - 1] >= windowMs) {
          rateBuckets.delete(bucketKey);
        }
      }
    }
    const recent = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait before retrying.' });
      return;
    }
    recent.push(now);
    rateBuckets.set(key, recent);
    next();
  };
}

interface AuthedRequest extends Request {
  user?: DecodedIdToken;
  isAdmin?: boolean;
  isPartner?: boolean;
  isStaff?: boolean;
}

async function resolveCallerRole(decoded: DecodedIdToken): Promise<'admin' | 'partner' | 'student'> {
  if (
    decoded.email &&
    decoded.email.toLowerCase() === INITIAL_ADMIN_EMAIL &&
    decoded.email_verified === true
  ) {
    return 'admin';
  }
  if (decoded.role === 'partner') {
    return 'partner';
  }
  if (!adminDb) {
    return 'student';
  }
  const fsHealth = await probeFirestoreHealth();
  if (fsHealth.state !== 'ready') {
    return 'student';
  }
  try {
    const roleSnap = await adminDb.collection('roles').doc(decoded.uid).get();
    const roleVal = roleSnap.data()?.role;
    if (roleVal === 'partner') return 'partner';
  } catch {
    // IAM may not be granted in preview; fallback to token claims / verified admin email
  }
  return 'student';
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token' });
    return;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Empty ID token' });
    return;
  }
  if (!adminAuth) {
    res.status(503).json({ error: 'Authentication verification service temporarily unavailable' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const callerRole = await resolveCallerRole(decoded);
    req.user = decoded;
    req.isAdmin = callerRole === 'admin';
    req.isPartner = callerRole === 'partner';
    req.isStaff = callerRole === 'admin' || callerRole === 'partner';
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token' });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || !req.isAdmin) {
    res.status(403).json({ error: 'Administrator privileges required' });
    return;
  }
  next();
}

function requireStaff(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || !req.isStaff) {
    res.status(403).json({ error: 'Administrator or verified Partner privileges required' });
    return;
  }
  next();
}

function getYouTubeApiKey(): string | null {
  const key = process.env.YOUTUBE_API_KEY?.trim();
  return key && key.length > 10 ? key : null;
}

const YOUTUBE_RETRYABLE_STATUSES = new Set([500, 502, 503, 504]);
const YOUTUBE_DEFAULT_MAX_RETRIES = 2;
const YOUTUBE_DEFAULT_RETRY_BASE_MS = 250;
const PLAYLIST_ITEMS_FAILURE_COOLDOWN_MS = 10 * 60 * 1000;
const playlistItemsFailureCooldown = new Map<string, number>();

export class YouTubeApiError extends Error {
  readonly status: number;
  readonly endpoint: string;
  readonly reason?: string;

  constructor(endpoint: string, status: number, reason?: string) {
    super(`YouTube API request failed (status ${status})`);
    this.name = 'YouTubeApiError';
    this.status = status;
    this.endpoint = endpoint;
    this.reason = reason;
  }
}

function summarizeYouTubeErrorBody(rawBody: string): { message: string; reason?: string } {
  const trimmed = rawBody.trim();
  if (!trimmed) return { message: 'empty upstream response' };
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: {
        message?: unknown;
        errors?: Array<{ reason?: unknown; message?: unknown }>;
      };
    };
    const reason =
      typeof parsed?.error?.errors?.[0]?.reason === 'string'
        ? parsed.error.errors[0].reason
        : undefined;
    const rawMsg =
      typeof parsed?.error?.message === 'string'
        ? parsed.error.message
        : typeof parsed?.error?.errors?.[0]?.message === 'string'
          ? parsed.error.errors[0].message
          : trimmed;
    const compact = rawMsg.replace(/\s+/g, ' ').trim().slice(0, 160);
    return { message: compact || 'unknown upstream error', reason };
  } catch {
    return { message: trimmed.replace(/\s+/g, ' ').slice(0, 160) };
  }
}

function sleepMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isRetryableNetworkError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === 'AbortError' || err.name === 'TimeoutError') return true;
  if (err.name === 'TypeError') return true;
  return false;
}

export async function fetchYouTubeJson<T>(
  endpoint: string,
  params: Record<string, string>,
  options?: { maxRetries?: number; baseDelayMs?: number }
): Promise<T> {
  const apiKey = getYouTubeApiKey();
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY_MISSING');
  }
  const url = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  url.searchParams.set('key', apiKey);

  const maxRetries = Math.max(0, options?.maxRetries ?? YOUTUBE_DEFAULT_MAX_RETRIES);
  const baseDelayMs = Math.max(0, options?.baseDelayMs ?? YOUTUBE_DEFAULT_RETRY_BASE_MS);

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    let response: globalThis.Response;
    try {
      response = await fetch(url.toString(), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
    } catch (err) {
      if (attempt < maxRetries && isRetryableNetworkError(err)) {
        const jitter = baseDelayMs > 0 ? Math.floor(Math.random() * 80) : 0;
        await sleepMs(baseDelayMs * 2 ** attempt + jitter);
        continue;
      }
      const errMsg = err instanceof Error ? err.message : 'network error';
      console.warn(
        `[youtube-api] Network error on ${endpoint} (attempt ${attempt + 1}/${maxRetries + 1}): ${errMsg}`
      );
      throw err;
    }

    if (response.ok) {
      return (await response.json()) as T;
    }

    const bodyText = await response.text().catch(() => '');
    const summary = summarizeYouTubeErrorBody(bodyText);
    const isRetryable = YOUTUBE_RETRYABLE_STATUSES.has(response.status);

    if (isRetryable && attempt < maxRetries) {
      const jitter = baseDelayMs > 0 ? Math.floor(Math.random() * 80) : 0;
      await sleepMs(baseDelayMs * 2 ** attempt + jitter);
      continue;
    }

    const reasonPart = summary.reason ? ` [${summary.reason}]` : '';
    console.warn(
      `[youtube-api] Upstream ${response.status} on ${endpoint}${reasonPart}: ${summary.message}`
    );
    throw new YouTubeApiError(endpoint, response.status, summary.reason);
  }

  throw new YouTubeApiError(endpoint, 500, 'retries_exhausted');
}

interface YouTubeChannelApiItem {
  id: string;
  snippet?: {
    title?: string;
    customUrl?: string;
    description?: string;
    thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } };
  };
  statistics?: {
    subscriberCount?: string;
    hiddenSubscriberCount?: boolean;
    videoCount?: string;
  };
  brandingSettings?: {
    image?: {
      bannerExternalUrl?: string;
    };
  };
}

function normalizeYouTubeBannerUrl(rawUrl?: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    const allowedHost =
      host === 'yt3.ggpht.com' ||
      host.endsWith('.googleusercontent.com') ||
      host.endsWith('.ggpht.com') ||
      host.endsWith('.ytimg.com');
    if (!allowedHost) return '';
    let result = parsed.toString();
    if (
      (host.endsWith('.googleusercontent.com') || host.endsWith('.ggpht.com')) &&
      !/=[sw]\d+/.test(result)
    ) {
      result = `${result}=w1707-fcrop64=1,00005a57ffffa5a8-k-c0xffffffff-no-nd-rj`;
    }
    return result.length <= 512 ? result : '';
  } catch {
    return '';
  }
}

function normalizeYouTubeHandle(rawHandle?: string): string {
  if (!rawHandle || typeof rawHandle !== 'string') return '';
  const cleaned = rawHandle.trim();
  if (!cleaned) return '';
  const withAt = cleaned.startsWith('@') ? cleaned : `@${cleaned}`;
  if (!/^@[a-zA-Z0-9._-]{1,98}$/.test(withAt)) return '';
  return withAt.slice(0, 100);
}

function buildCreatorChannelFromApiItem(item: YouTubeChannelApiItem, nowIso: string): CreatorChannel {
  const hiddenSubs =
    Boolean(item.statistics?.hiddenSubscriberCount) || !item.statistics?.subscriberCount;
  const customUrl = normalizeYouTubeHandle(item.snippet?.customUrl);
  const bannerUrl = normalizeYouTubeBannerUrl(item.brandingSettings?.image?.bannerExternalUrl);
  const channelUrl = customUrl
    ? `https://www.youtube.com/${customUrl}`
    : `https://www.youtube.com/channel/${encodeURIComponent(item.id)}`;

  const channel: CreatorChannel = {
    channelId: item.id,
    channelName: (item.snippet?.title || 'YouTube Creator').slice(0, 160),
    description: (item.snippet?.description || '').slice(0, 5000),
    thumbnailUrl:
      item.snippet?.thumbnails?.high?.url ||
      item.snippet?.thumbnails?.medium?.url ||
      item.snippet?.thumbnails?.default?.url ||
      '',
    subscriberCount: hiddenSubs ? null : parseStatCount(item.statistics?.subscriberCount),
    subscriberCountHidden: hiddenSubs,
    videoCount: parseStatCount(item.statistics?.videoCount),
    channelUrl: channelUrl.slice(0, 256),
    syncedAt: nowIso,
  };
  if (customUrl) channel.customUrl = customUrl;
  if (bannerUrl) channel.bannerUrl = bannerUrl;
  return channel;
}

async function propagateCreatorMetadataToCatalog(channel: CreatorChannel): Promise<void> {
  if (!adminDb || !channel.channelId || !channel.channelName) return;
  const fsHealth = await probeFirestoreHealth();
  if (fsHealth.state !== 'ready') return;
  const safeName = channel.channelName.slice(0, 160);
  try {
    const [coursesSnap, mcSnap, videosSnap] = await Promise.all([
      adminDb.collection('courses').where('channelId', '==', channel.channelId).limit(200).get(),
      adminDb.collection('masterclasses').where('channelId', '==', channel.channelId).limit(200).get(),
      adminDb.collection('videos').where('channelId', '==', channel.channelId).limit(500).get(),
    ]);

    const refsToUpdate: FirebaseFirestore.DocumentReference[] = [];
    for (const docSnap of coursesSnap.docs) {
      if (docSnap.data()?.channelName !== safeName) refsToUpdate.push(docSnap.ref);
    }
    for (const docSnap of mcSnap.docs) {
      if (docSnap.data()?.channelName !== safeName) refsToUpdate.push(docSnap.ref);
    }
    for (const docSnap of videosSnap.docs) {
      if (docSnap.data()?.channelName !== safeName) refsToUpdate.push(docSnap.ref);
    }

    const nowIso = new Date().toISOString();
    for (let i = 0; i < refsToUpdate.length; i += 400) {
      const batch = adminDb.batch();
      for (const ref of refsToUpdate.slice(i, i + 400)) {
        batch.set(ref, { channelName: safeName, updatedAt: nowIso }, { merge: true });
      }
      await batch.commit();
    }
    lastKnownChannelNames.set(channel.channelId, safeName);
  } catch (err) {
    if (isFirestorePermissionOrAuthError(err)) {
      recordFirestoreError(err);
      return;
    }
    console.warn(
      `[yt-sync-creator] Failed propagating metadata for ${channel.channelId}:`,
      err instanceof Error ? err.message : 'unknown'
    );
  }
}

async function fetchChannelDetails(channelId: string, options?: { bypassCache?: boolean }) {
  const cacheKey = `channel:${channelId}`;
  if (!options?.bypassCache) {
    const cached = getCached<YouTubeVideoImportResult['channel']>(cacheKey);
    if (cached) return cached;
  }

  interface ChannelApiResponse {
    items?: YouTubeChannelApiItem[];
  }

  const data = await fetchYouTubeJson<ChannelApiResponse>('channels', {
    part: 'snippet,statistics,brandingSettings',
    id: channelId,
  });

  const item = data.items?.[0];
  if (!item) {
    throw new Error('YouTube channel not found');
  }

  const channel = buildCreatorChannelFromApiItem(item, new Date().toISOString());
  setCached(cacheKey, channel);
  return channel;
}

async function fetchChannelsBatch(
  channelIds: string[],
  options?: { bypassCache?: boolean }
): Promise<Map<string, CreatorChannel>> {
  interface ChannelApiResponse {
    items?: YouTubeChannelApiItem[];
  }

  const map = new Map<string, CreatorChannel>();
  const uniqueIds = Array.from(new Set(channelIds.filter(Boolean)));
  const missing: string[] = [];

  for (const id of uniqueIds) {
    const cached = options?.bypassCache ? null : getCached<CreatorChannel>(`channel:${id}`);
    if (cached) {
      map.set(id, cached);
    } else {
      missing.push(id);
    }
  }

  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    const data = await fetchYouTubeJson<ChannelApiResponse>('channels', {
      part: 'snippet,statistics,brandingSettings',
      id: chunk.join(','),
    });
    const nowIso = new Date().toISOString();
    for (const item of data.items || []) {
      const channel = buildCreatorChannelFromApiItem(item, nowIso);
      setCached(`channel:${item.id}`, channel);
      map.set(item.id, channel);
    }
  }

  return map;
}

function recordPlaylistItemsFailure(playlistId: string): void {
  if (playlistItemsFailureCooldown.size >= 1000) {
    const firstKey = playlistItemsFailureCooldown.keys().next().value;
    if (firstKey) playlistItemsFailureCooldown.delete(firstKey);
  }
  playlistItemsFailureCooldown.set(playlistId, Date.now() + PLAYLIST_ITEMS_FAILURE_COOLDOWN_MS);
}

function isPlaylistItemsInCooldown(playlistId: string): boolean {
  const retryAt = playlistItemsFailureCooldown.get(playlistId);
  if (!retryAt) return false;
  if (Date.now() >= retryAt) {
    playlistItemsFailureCooldown.delete(playlistId);
    return false;
  }
  return true;
}

export async function fetchPlaylistItemsAllPages(
  playlistId: string,
  maxPages = 4,
  options?: {
    bypassCooldown?: boolean;
    allowPartialOnUpstreamError?: boolean;
    maxRetries?: number;
    baseDelayMs?: number;
  }
): Promise<Array<{ videoId: string; position: number; title: string }>> {
  interface PlaylistItemsResponse {
    nextPageToken?: string;
    items?: Array<{
      snippet?: {
        position?: number;
        title?: string;
        resourceId?: { videoId?: string };
      };
    }>;
  }

  if (!options?.bypassCooldown && isPlaylistItemsInCooldown(playlistId)) {
    throw new YouTubeApiError('playlistItems', 503, 'cooldown_active');
  }

  const orderedItems: Array<{ videoId: string; position: number; title: string }> = [];
  let pageToken: string | undefined;
  let pageCount = 0;

  do {
    const params: Record<string, string> = {
      part: 'snippet',
      playlistId,
      maxResults: '50',
    };
    if (pageToken) params.pageToken = pageToken;
    let itemsRes: PlaylistItemsResponse;
    try {
      itemsRes = await fetchYouTubeJson<PlaylistItemsResponse>('playlistItems', params, {
        maxRetries: options?.maxRetries,
        baseDelayMs: options?.baseDelayMs,
      });
    } catch (err) {
      const isUpstream5xx =
        err instanceof YouTubeApiError && YOUTUBE_RETRYABLE_STATUSES.has(err.status);
      const isMissingPlaylist =
        err instanceof YouTubeApiError && (err.status === 404 || err.reason === 'playlistNotFound');
      if (isUpstream5xx || isMissingPlaylist) {
        recordPlaylistItemsFailure(playlistId);
      }
      if (options?.allowPartialOnUpstreamError && isUpstream5xx && orderedItems.length > 0) {
        return orderedItems;
      }
      throw err;
    }

    for (const entry of itemsRes.items || []) {
      const vid = entry.snippet?.resourceId?.videoId;
      if (vid) {
        orderedItems.push({
          videoId: vid,
          position: entry.snippet?.position ?? orderedItems.length,
          title: entry.snippet?.title || 'Unavailable video',
        });
      }
    }
    pageToken = itemsRes.nextPageToken;
    pageCount += 1;
  } while (pageToken && pageCount < maxPages);

  playlistItemsFailureCooldown.delete(playlistId);
  return orderedItems;
}

interface YouTubeVideoMetaItem {
  id: string;
  snippet?: {
    title?: string;
    description?: string;
    publishedAt?: string;
    channelId?: string;
    channelTitle?: string;
    thumbnails?: {
      maxres?: { url?: string };
      high?: { url?: string };
      medium?: { url?: string };
      default?: { url?: string };
    };
  };
  contentDetails?: {
    duration?: string;
    contentRating?: { ytRating?: string };
  };
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
  status?: {
    privacyStatus?: string;
    embeddable?: boolean;
    uploadStatus?: string;
    rejectionReason?: string;
  };
}

const YOUTUBE_UNAVAILABLE_TITLES = new Set([
  'private video',
  'deleted video',
  'unavailable video',
  'removed video',
  'video unavailable',
]);

function isYouTubeVideoPlayable(
  meta: YouTubeVideoMetaItem | undefined,
  entryTitle?: string
): boolean {
  if (!meta) return false;
  const titleNorm = (meta.snippet?.title || entryTitle || '').trim().toLowerCase();
  const entryNorm = (entryTitle || '').trim().toLowerCase();
  if (!titleNorm || YOUTUBE_UNAVAILABLE_TITLES.has(titleNorm) || YOUTUBE_UNAVAILABLE_TITLES.has(entryNorm)) {
    return false;
  }
  const privacy = meta.status?.privacyStatus;
  if (privacy === 'private' || (privacy && privacy !== 'public' && privacy !== 'unlisted')) {
    return false;
  }
  if (meta.status?.embeddable === false) {
    return false;
  }
  const uploadStatus = meta.status?.uploadStatus;
  if (uploadStatus === 'deleted' || uploadStatus === 'failed' || uploadStatus === 'rejected') {
    return false;
  }
  if (meta.contentDetails?.contentRating?.ytRating === 'ytAgeRestricted') {
    return false;
  }
  const durationSeconds = parseIso8601Duration(meta.contentDetails?.duration);
  if (durationSeconds <= 0) {
    return false;
  }
  return true;
}

async function fetchVideosMetadata(videoIds: string[]) {
  interface VideosApiResponse {
    items?: YouTubeVideoMetaItem[];
  }

  const uniqueIds = Array.from(new Set(videoIds.filter(Boolean)));
  const map = new Map<string, YouTubeVideoMetaItem>();
  for (let i = 0; i < uniqueIds.length; i += 50) {
    const chunk = uniqueIds.slice(i, i + 50);
    const data = await fetchYouTubeJson<VideosApiResponse>('videos', {
      part: 'snippet,contentDetails,statistics,status',
      id: chunk.join(','),
    });
    for (const item of data.items || []) {
      map.set(item.id, item);
    }
  }
  return map;
}

function aggregateVideoStats(
  videoIds: string[],
  metaMap: Map<
    string,
    {
      contentDetails?: { duration?: string };
      statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
    }
  >
): YouTubePublicStatsItem {
  let viewsSum = 0;
  let hasViews = false;
  let likesSum = 0;
  let hasLikes = false;
  let commentsSum = 0;
  let hasComments = false;
  let totalDurationSeconds = 0;

  for (const vid of videoIds) {
    const meta = metaMap.get(vid);
    const st = meta?.statistics;
    const v = parseStatCount(st?.viewCount);
    if (v !== null) {
      viewsSum += v;
      hasViews = true;
    }
    const l = parseStatCount(st?.likeCount);
    if (l !== null) {
      likesSum += l;
      hasLikes = true;
    }
    const c = parseStatCount(st?.commentCount);
    if (c !== null) {
      commentsSum += c;
      hasComments = true;
    }
    if (meta?.contentDetails?.duration) {
      totalDurationSeconds += parseIso8601Duration(meta.contentDetails.duration);
    }
  }

  return {
    viewCount: hasViews ? viewsSum : null,
    likeCount: hasLikes ? likesSum : null,
    commentCount: hasComments ? commentsSum : null,
    lessonCount: videoIds.length,
    totalDurationSeconds,
  };
}

async function syncCourseFromYouTube(
  courseId: string,
  options?: { force?: boolean }
): Promise<{
  updated: boolean;
  skipped?: boolean;
  addedCount: number;
  updatedCount: number;
  removedCount: number;
  stats?: YouTubePublicStatsItem;
  channel?: CreatorChannel | null;
}> {
  const emptyResult = {
    updated: false,
    skipped: true,
    addedCount: 0,
    updatedCount: 0,
    removedCount: 0,
  };

  if (!adminDb || !getYouTubeApiKey()) return emptyResult;
  const safeCourseId = sanitizeDocId(courseId);
  if (!safeCourseId) return emptyResult;

  const lastRun = courseSyncTimestamps.get(safeCourseId) || 0;
  if (!options?.force && Date.now() - lastRun < COURSE_SYNC_COOLDOWN_MS) {
    return emptyResult;
  }

  const fsHealth = await probeFirestoreHealth();
  if (fsHealth.state !== 'ready') {
    return emptyResult;
  }

  courseSyncTimestamps.set(safeCourseId, Date.now());

  const courseRef = adminDb.collection('courses').doc(safeCourseId);
  let courseSnap: FirebaseFirestore.DocumentSnapshot;
  try {
    courseSnap = await courseRef.get();
  } catch (err) {
    if (isFirestorePermissionOrAuthError(err)) {
      recordFirestoreError(err);
      return emptyResult;
    }
    throw err;
  }
  if (!courseSnap.exists) return emptyResult;

  const courseData = courseSnap.data() as Record<string, unknown>;
  if (courseData.isFixture === true || typeof courseData.playlistId !== 'string') {
    return emptyResult;
  }
  const playlistId = extractYouTubePlaylistId(courseData.playlistId);
  if (!playlistId) return emptyResult;

  interface PlaylistResponse {
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        description?: string;
        channelId?: string;
        thumbnails?: {
          maxres?: { url?: string };
          high?: { url?: string };
          medium?: { url?: string };
        };
      };
      contentDetails?: { itemCount?: number };
    }>;
  }

  const playlistRes = await fetchYouTubeJson<PlaylistResponse>('playlists', {
    part: 'snippet,contentDetails',
    id: playlistId,
  });
  const playlistItem = playlistRes.items?.[0];
  if (!playlistItem || !playlistItem.snippet?.channelId) return emptyResult;

  const orderedItems = await fetchPlaylistItemsAllPages(playlistId, 10, {
    bypassCooldown: Boolean(options?.force),
  });
  if (orderedItems.length === 0 && (playlistItem.contentDetails?.itemCount ?? 0) > 0) {
    return emptyResult;
  }

  const [channelMap, videoDetailsMap, existingVideosSnap] = await Promise.all([
    fetchChannelsBatch([playlistItem.snippet.channelId], { bypassCache: Boolean(options?.force) }),
    fetchVideosMetadata(orderedItems.map((i) => i.videoId)),
    adminDb.collection('videos').where('courseId', '==', safeCourseId).get(),
  ]);

  const channel = channelMap.get(playlistItem.snippet.channelId) || null;
  const existingByVideoId = new Map<string, { docId: string; data: Record<string, unknown> }>();
  for (const docSnap of existingVideosSnap.docs) {
    const d = docSnap.data() as Record<string, unknown>;
    if (typeof d.videoId === 'string') {
      existingByVideoId.set(d.videoId, { docId: docSnap.id, data: d });
    }
  }

  const activeVideoIds = new Set<string>();
  const keptVideoIds: string[] = [];
  const nowIso = new Date().toISOString();

  let addedCount = 0;
  let updatedCount = 0;
  let removedCount = 0;

  const batchOps: Array<
    | { type: 'set'; ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown>; merge?: boolean }
    | { type: 'delete'; ref: FirebaseFirestore.DocumentReference }
  > = [];

  for (let idx = 0; idx < orderedItems.length; idx += 1) {
    const entry = orderedItems[idx];
    if (activeVideoIds.has(entry.videoId)) continue;

    const meta = videoDetailsMap.get(entry.videoId);
    // Automatically skip private, deleted, age-restricted, zero-duration, or non-embeddable videos
    // so they are permanently excluded/deleted from the SKILLIQ playlist.
    if (!isYouTubeVideoPlayable(meta, entry.title)) {
      continue;
    }

    activeVideoIds.add(entry.videoId);
    const normalizedOrderIndex = keptVideoIds.length;
    keptVideoIds.push(entry.videoId);

    const existing = existingByVideoId.get(entry.videoId);
    const lessonId =
      existing?.docId || sanitizeDocId(`${safeCourseId}_v_${entry.videoId}_${normalizedOrderIndex}`);
    const thumb =
      meta?.snippet?.thumbnails?.maxres?.url ||
      meta?.snippet?.thumbnails?.high?.url ||
      meta?.snippet?.thumbnails?.medium?.url ||
      (typeof existing?.data.thumbnailUrl === 'string' ? existing.data.thumbnailUrl : '');

    const lessonDoc: VideoLesson = {
      id: lessonId,
      courseId: safeCourseId,
      playlistId,
      videoId: entry.videoId,
      orderIndex: normalizedOrderIndex,
      title: (meta?.snippet?.title || entry.title).slice(0, 220),
      description: (meta?.snippet?.description || '').slice(0, 5000),
      thumbnailUrl: thumb,
      durationSeconds: parseIso8601Duration(meta?.contentDetails?.duration),
      channelId: channel?.channelId || playlistItem.snippet.channelId,
      channelName:
        channel?.channelName ||
        (typeof courseData.channelName === 'string' ? courseData.channelName : 'YouTube Creator'),
      publishedAt: meta?.snippet?.publishedAt || (existing?.data.publishedAt as string | undefined),
      viewCount: parseStatCount(meta?.statistics?.viewCount),
      likeCount: parseStatCount(meta?.statistics?.likeCount),
      commentCount: parseStatCount(meta?.statistics?.commentCount),
      isAvailable: true,
    };

    if (!existing) {
      addedCount += 1;
    } else if (
      existing.data.title !== lessonDoc.title ||
      existing.data.description !== lessonDoc.description ||
      existing.data.channelName !== lessonDoc.channelName ||
      existing.data.orderIndex !== lessonDoc.orderIndex ||
      existing.data.durationSeconds !== lessonDoc.durationSeconds ||
      existing.data.isAvailable !== lessonDoc.isAvailable ||
      existing.data.viewCount !== lessonDoc.viewCount ||
      existing.data.likeCount !== lessonDoc.likeCount ||
      existing.data.commentCount !== lessonDoc.commentCount ||
      existing.data.thumbnailUrl !== lessonDoc.thumbnailUrl
    ) {
      updatedCount += 1;
    }

    batchOps.push({
      type: 'set',
      ref: adminDb.collection('videos').doc(lessonId),
      data: lessonDoc as unknown as Record<string, unknown>,
      merge: true,
    });
  }

  const stats = aggregateVideoStats(keptVideoIds, videoDetailsMap);

  for (const [vid, existing] of existingByVideoId.entries()) {
    if (!activeVideoIds.has(vid)) {
      removedCount += 1;
      batchOps.push({
        type: 'delete',
        ref: adminDb.collection('videos').doc(existing.docId),
      });
    }
  }

  const playlistThumb =
    playlistItem.snippet.thumbnails?.maxres?.url ||
    playlistItem.snippet.thumbnails?.high?.url ||
    playlistItem.snippet.thumbnails?.medium?.url ||
    (typeof courseData.thumbnailUrl === 'string' ? courseData.thumbnailUrl : '');

  const courseUpdate: Record<string, unknown> = {
    lessonCount: keptVideoIds.length,
    totalDurationSeconds: stats.totalDurationSeconds || 0,
    viewCount: stats.viewCount,
    likeCount: stats.likeCount,
    commentCount: stats.commentCount,
    statsSyncedAt: nowIso,
    updatedAt: nowIso,
  };
  if (playlistThumb) courseUpdate.thumbnailUrl = playlistThumb;
  if (channel) {
    courseUpdate.channelName = channel.channelName;
  }

  batchOps.push({ type: 'set', ref: courseRef, data: courseUpdate, merge: true });
  batchOps.push({
    type: 'set',
    ref: adminDb.collection('playlists').doc(playlistId),
    data: {
      playlistId,
      title: (playlistItem.snippet.title || String(courseData.title || 'Playlist')).slice(0, 200),
      description: (playlistItem.snippet.description || '').slice(0, 5000),
      channelId: playlistItem.snippet.channelId,
      itemCount: activeVideoIds.size,
      syncedAt: nowIso,
    },
    merge: true,
  });

  if (channel) {
    batchOps.push({
      type: 'set',
      ref: adminDb.collection('creators').doc(channel.channelId),
      data: channel as unknown as Record<string, unknown>,
      merge: true,
    });
  }

  // Commit in Firestore-safe batches of 400 operations
  for (let i = 0; i < batchOps.length; i += 400) {
    const chunk = batchOps.slice(i, i + 400);
    const batch = adminDb.batch();
    for (const op of chunk) {
      if (op.type === 'set') {
        batch.set(op.ref, op.data, { merge: op.merge ?? true });
      } else {
        batch.delete(op.ref);
      }
    }
    await batch.commit();
  }

  setCached(`pubstats:p:${playlistId}`, {
    ...stats,
    lessonCount: activeVideoIds.size,
  });

  if (channel && courseData.channelName !== channel.channelName) {
    void propagateCreatorMetadataToCatalog(channel);
  }

  return {
    updated: true,
    addedCount,
    updatedCount,
    removedCount,
    stats: { ...stats, lessonCount: activeVideoIds.size },
    channel,
  };
}

async function runAutomaticYouTubeCatalogSync(options?: { force?: boolean }): Promise<{
  skipped?: boolean;
  coursesSynced: number;
  videosAdded: number;
  videosRemoved: number;
  masterclassesSynced: number;
  creatorsSynced: number;
}> {
  const result = {
    coursesSynced: 0,
    videosAdded: 0,
    videosRemoved: 0,
    masterclassesSynced: 0,
    creatorsSynced: 0,
  };

  if (autoSyncInFlight || !adminDb || !getYouTubeApiKey()) {
    return { ...result, skipped: true };
  }
  if (!options?.force && Date.now() - lastFullAutoSyncAt < AUTO_SYNC_INTERVAL_MS) {
    return { ...result, skipped: true };
  }

  autoSyncInFlight = true;
  try {
    const fsHealth = await probeFirestoreHealth();
    if (fsHealth.state !== 'ready') {
      return { ...result, skipped: true };
    }

    const [coursesSnap, mcSnap, creatorsSnap] = await Promise.all([
      adminDb.collection('courses').where('status', '==', 'published').limit(300).get(),
      adminDb.collection('masterclasses').where('status', '==', 'published').limit(300).get(),
      adminDb.collection('creators').limit(300).get(),
    ]);

    // 1. Sync courses/projects playlists in small polite chunks
    const courseDocs = coursesSnap.docs.filter((d) => d.data()?.isFixture !== true);
    for (let i = 0; i < courseDocs.length; i += 2) {
      const pair = courseDocs.slice(i, i + 2);
      await Promise.all(
        pair.map(async (docSnap) => {
          try {
            const syncRes = await syncCourseFromYouTube(docSnap.id, { force: options?.force });
            if (syncRes.updated) {
              result.coursesSynced += 1;
              result.videosAdded += syncRes.addedCount;
              result.videosRemoved += syncRes.removedCount;
            }
          } catch (err) {
            console.warn(
              `[yt-auto-sync] Course ${docSnap.id} sync skipped:`,
              err instanceof Error ? err.message : 'error'
            );
          }
        })
      );
    }

    // 2. Sync masterclasses in batched video API calls (50 per request)
    const mcDocs = mcSnap.docs.filter(
      (d) => d.data()?.isFixture !== true && typeof d.data()?.videoId === 'string'
    );
    const mcVideoIds = mcDocs
      .map((d) => String(d.data()?.videoId || ''))
      .filter((id) => /^[a-zA-Z0-9_-]{11}$/.test(id));
    if (mcVideoIds.length > 0) {
      const mcMetaMap = await fetchVideosMetadata(mcVideoIds);
      const nowIso = new Date().toISOString();
      const mcBatch = adminDb.batch();
      for (const docSnap of mcDocs) {
        const d = docSnap.data() as Record<string, unknown>;
        const vid = String(d.videoId || '');
        const meta = mcMetaMap.get(vid);
        if (!meta) continue;
        const statsItem: YouTubePublicStatsItem = {
          viewCount: parseStatCount(meta.statistics?.viewCount),
          likeCount: parseStatCount(meta.statistics?.likeCount),
          commentCount: parseStatCount(meta.statistics?.commentCount),
        };
        setCached(`pubstats:v:${vid}`, statsItem);
        const updateData: Record<string, unknown> = {
          viewCount: statsItem.viewCount,
          likeCount: statsItem.likeCount,
          commentCount: statsItem.commentCount,
          updatedAt: nowIso,
        };
        const thumb =
          meta.snippet?.thumbnails?.maxres?.url ||
          meta.snippet?.thumbnails?.high?.url ||
          meta.snippet?.thumbnails?.medium?.url;
        if (thumb) updateData.thumbnailUrl = thumb;
        if (meta.snippet?.title) updateData.title = meta.snippet.title.slice(0, 200);
        if (typeof meta.snippet?.description === 'string') {
          updateData.description = meta.snippet.description.slice(0, 5000);
        }
        if (meta.snippet?.channelTitle) {
          updateData.channelName = meta.snippet.channelTitle.slice(0, 160);
        }
        if (meta.contentDetails?.duration) {
          updateData.durationSeconds = parseIso8601Duration(meta.contentDetails.duration);
        }
        mcBatch.set(docSnap.ref, updateData, { merge: true });
        result.masterclassesSynced += 1;
      }
      await mcBatch.commit();
    }

    // 3. Sync all creator channels in batched API calls (50 per request)
    const previousCreatorNames = new Map<string, string>();
    for (const docSnap of creatorsSnap.docs) {
      const name = docSnap.data()?.channelName;
      if (typeof name === 'string') previousCreatorNames.set(docSnap.id, name);
    }
    const creatorIds = creatorsSnap.docs
      .map((d) => d.id)
      .filter((id) => /^[a-zA-Z0-9_-]{10,64}$/.test(id));
    if (creatorIds.length > 0) {
      const freshChannels = await fetchChannelsBatch(creatorIds, {
        bypassCache: Boolean(options?.force),
      });
      const crBatch = adminDb.batch();
      const renamedChannels: CreatorChannel[] = [];
      for (const channel of freshChannels.values()) {
        crBatch.set(
          adminDb.collection('creators').doc(channel.channelId),
          channel as unknown as Record<string, unknown>,
          { merge: true }
        );
        const prevName = previousCreatorNames.get(channel.channelId);
        if (prevName && prevName !== channel.channelName) {
          renamedChannels.push(channel);
        }
        result.creatorsSynced += 1;
      }
      if (result.creatorsSynced > 0) {
        await crBatch.commit();
      }
      for (const renamed of renamedChannels) {
        await propagateCreatorMetadataToCatalog(renamed);
      }
    }

    lastFullAutoSyncAt = Date.now();
    console.log(
      `[yt-auto-sync] Complete: courses=${result.coursesSynced} (+${result.videosAdded}/-${result.videosRemoved} lessons), masterclasses=${result.masterclassesSynced}, creators=${result.creatorsSynced}`
    );
    return result;
  } catch (err) {
    if (isFirestorePermissionOrAuthError(err)) {
      recordFirestoreError(err);
      return result;
    }
    console.warn(
      '[yt-auto-sync] Catalog sync failed:',
      err instanceof Error ? err.message : 'unknown'
    );
    return result;
  } finally {
    autoSyncInFlight = false;
  }
}

async function persistPublicStatsToFirestore(params: {
  playlists: Record<string, YouTubePublicStatsItem>;
  videos: Record<string, YouTubePublicStatsItem>;
  channels: Record<string, CreatorChannel>;
}): Promise<void> {
  if (!adminDb) return;
  try {
    const fsHealth = await probeFirestoreHealth();
    if (fsHealth.state !== 'ready') return;
    const nowIso = new Date().toISOString();
    const ops: Array<{ ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }> = [];

    const renamedChannels: CreatorChannel[] = [];
    for (const channel of Object.values(params.channels)) {
      const prevCachedName = lastKnownChannelNames.get(channel.channelId);
      if (prevCachedName && prevCachedName !== channel.channelName) {
        renamedChannels.push(channel);
      } else {
        lastKnownChannelNames.set(channel.channelId, channel.channelName);
      }
      ops.push({
        ref: adminDb.collection('creators').doc(channel.channelId),
        data: channel as unknown as Record<string, unknown>,
      });
    }

    const playlistEntries = Object.entries(params.playlists);
    if (playlistEntries.length > 0) {
      const coursePromises = playlistEntries.slice(0, 30).map(async ([pid, st]) => {
        if (st.viewCount === null && st.likeCount === null && st.commentCount === null) return;
        const snap = await adminDb!.collection('courses').where('playlistId', '==', pid).limit(3).get();
        for (const docSnap of snap.docs) {
          ops.push({
            ref: docSnap.ref,
            data: {
              viewCount: st.viewCount,
              likeCount: st.likeCount,
              commentCount: st.commentCount,
              statsSyncedAt: nowIso,
            },
          });
        }
      });
      await Promise.all(coursePromises);
    }

    const videoEntries = Object.entries(params.videos);
    if (videoEntries.length > 0) {
      const mcPromises = videoEntries.slice(0, 30).map(async ([vid, st]) => {
        if (st.viewCount === null && st.likeCount === null && st.commentCount === null) return;
        const snap = await adminDb!.collection('masterclasses').where('videoId', '==', vid).limit(3).get();
        for (const docSnap of snap.docs) {
          ops.push({
            ref: docSnap.ref,
            data: {
              viewCount: st.viewCount,
              likeCount: st.likeCount,
              commentCount: st.commentCount,
              updatedAt: nowIso,
            },
          });
        }
      });
      await Promise.all(mcPromises);
    }

    for (let i = 0; i < ops.length; i += 400) {
      const batch = adminDb.batch();
      for (const op of ops.slice(i, i + 400)) {
        batch.set(op.ref, op.data, { merge: true });
      }
      await batch.commit();
    }

    for (const renamed of renamedChannels) {
      void propagateCreatorMetadataToCatalog(renamed);
    }
  } catch {
    // Non-blocking background write-through
  }
}

async function syncCreatorFromYouTube(
  channelId: string,
  options?: { force?: boolean }
): Promise<{ updated: boolean; skipped?: boolean; channel: CreatorChannel | null }> {
  if (!getYouTubeApiKey()) {
    return { updated: false, skipped: true, channel: null };
  }
  const lastRun = channelSyncTimestamps.get(channelId) || 0;
  if (!options?.force && Date.now() - lastRun < CHANNEL_SYNC_COOLDOWN_MS) {
    const cached = getCached<CreatorChannel>(`channel:${channelId}`);
    return { updated: false, skipped: true, channel: cached || null };
  }
  channelSyncTimestamps.set(channelId, Date.now());

  // Always fetch fresh creator metadata from YouTube (banner, @handle, avatar, name, description, subscribers)
  const channel = await fetchChannelDetails(channelId, { bypassCache: true });

  // Only persist back to Firestore when the server has valid Firestore IAM permissions
  if (adminDb) {
    const fsHealth = await probeFirestoreHealth();
    if (fsHealth.state === 'ready') {
      try {
        const creatorRef = adminDb.collection('creators').doc(channelId);
        const existingSnap = await creatorRef.get();
        const existingData = existingSnap.exists
          ? (existingSnap.data() as Record<string, unknown>)
          : null;
        const previousName =
          typeof existingData?.channelName === 'string' ? existingData.channelName : '';

        await creatorRef.set(channel as unknown as Record<string, unknown>, { merge: true });

        const nameChanged = Boolean(previousName) && previousName !== channel.channelName;
        if (nameChanged) {
          await propagateCreatorMetadataToCatalog(channel);
        } else {
          lastKnownChannelNames.set(channel.channelId, channel.channelName);
        }
      } catch (err) {
        if (isFirestorePermissionOrAuthError(err)) {
          recordFirestoreError(err);
        }
      }
    }
  }

  return { updated: true, channel };
}

async function persistVideoDetailsToFirestore(
  videoId: string,
  details: {
    stats: YouTubePublicStatsItem;
    channel: CreatorChannel | null;
    title?: string;
    description?: string;
    thumbnailUrl?: string;
    durationSeconds?: number;
  }
): Promise<void> {
  if (!adminDb) return;
  try {
    const fsHealth = await probeFirestoreHealth();
    if (fsHealth.state !== 'ready') return;
    const nowIso = new Date().toISOString();
    const mcSnap = await adminDb
      .collection('masterclasses')
      .where('videoId', '==', videoId)
      .limit(3)
      .get();

    const batch = adminDb.batch();
    let writeCount = 0;

    for (const docSnap of mcSnap.docs) {
      const update: Record<string, unknown> = {
        viewCount: details.stats.viewCount,
        likeCount: details.stats.likeCount,
        commentCount: details.stats.commentCount,
        updatedAt: nowIso,
      };
      if (details.title) update.title = details.title.slice(0, 200);
      if (typeof details.description === 'string') {
        update.description = details.description.slice(0, 5000);
      }
      if (details.thumbnailUrl) update.thumbnailUrl = details.thumbnailUrl;
      if (typeof details.durationSeconds === 'number' && details.durationSeconds > 0) {
        update.durationSeconds = details.durationSeconds;
      }
      if (details.channel?.channelName) {
        update.channelName = details.channel.channelName.slice(0, 160);
      }
      batch.set(docSnap.ref, update, { merge: true });
      writeCount += 1;
    }

    if (details.channel) {
      const prevName = lastKnownChannelNames.get(details.channel.channelId);
      batch.set(
        adminDb.collection('creators').doc(details.channel.channelId),
        details.channel as unknown as Record<string, unknown>,
        { merge: true }
      );
      writeCount += 1;
      if (writeCount > 0) await batch.commit();
      if (prevName && prevName !== details.channel.channelName) {
        await propagateCreatorMetadataToCatalog(details.channel);
      } else {
        lastKnownChannelNames.set(details.channel.channelId, details.channel.channelName);
      }
      return;
    }

    if (writeCount > 0) {
      await batch.commit();
    }
  } catch (err) {
    if (isFirestorePermissionOrAuthError(err)) {
      recordFirestoreError(err);
    }
    // Non-blocking background write-through
  }
}

export function resolveDesktopGoogleOAuthCredentials(
  env: Record<string, string | undefined> = process.env
): {
  clientId: string;
  clientSecret: string;
  configured: boolean;
} {
  const clientId = (env.DESKTOP_GOOGLE_OAUTH_CLIENT_ID || '').trim();
  const clientSecret = (env.DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
  return {
    clientId,
    clientSecret,
    configured: isValidGoogleClientId(clientId) && Boolean(clientSecret),
  };
}

function isGoogleDesktopOAuthConfigured(): boolean {
  return resolveDesktopGoogleOAuthCredentials().configured;
}

export interface CreateBackendAppOptions {
  serverless?: boolean;
  httpServer?: http.Server;
}

export async function createBackendApp(
  options: CreateBackendAppOptions = {}
): Promise<express.Express> {
  const isServerless = Boolean(options.serverless || process.env.VERCEL);
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const distPath = path.resolve(__dirname, 'dist');
  const serveWebApp =
    isServerless
      ? false
      : process.env.NODE_ENV === 'production'
        ? process.env.SERVE_WEB_APP !== 'false' && fs.existsSync(path.join(distPath, 'index.html'))
        : true;

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    // Lightweight zero-dependency gzip compression for text/JSON/asset responses
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (acceptEncoding.includes('gzip') && req.method === 'GET' && !req.path.startsWith('/downloads/')) {
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      const chunks: Buffer[] = [];
      let shouldCompress: boolean | null = null;

      const checkCompressible = () => {
        if (shouldCompress !== null) return shouldCompress;
        if (res.getHeader('Content-Encoding')) {
          shouldCompress = false;
          return false;
        }
        const ct = String(res.getHeader('Content-Type') || '').toLowerCase();
        shouldCompress =
          /^(text\/|application\/(json|javascript|xml|manifest\+json)|image\/svg\+xml)/.test(ct);
        return shouldCompress;
      };

      res.write = ((chunk: unknown, encodingOrCb?: BufferEncoding | ((err?: Error | null) => void), cb?: (err?: Error | null) => void) => {
        if (!checkCompressible()) {
          return origWrite(chunk as never, encodingOrCb as never, cb as never);
        }
        if (chunk) {
          chunks.push(
            Buffer.isBuffer(chunk)
              ? chunk
              : Buffer.from(String(chunk), typeof encodingOrCb === 'string' ? encodingOrCb : 'utf8')
          );
        }
        if (typeof encodingOrCb === 'function') encodingOrCb();
        else if (cb) cb();
        return true;
      }) as typeof res.write;

      res.end = ((chunk?: unknown, encodingOrCb?: BufferEncoding | (() => void), cb?: () => void) => {
        if (!checkCompressible()) {
          return origEnd(chunk as never, encodingOrCb as never, cb as never);
        }
        if (chunk) {
          chunks.push(
            Buffer.isBuffer(chunk)
              ? chunk
              : Buffer.from(String(chunk), typeof encodingOrCb === 'string' ? encodingOrCb : 'utf8')
          );
        }
        const raw = Buffer.concat(chunks);
        if (raw.length < 1024) {
          res.setHeader('Content-Length', String(raw.length));
          return origEnd(raw, cb as never);
        }
        const gz = zlib.gzipSync(raw, { level: 6 });
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.removeHeader('Content-Length');
        res.setHeader('Content-Length', String(gz.length));
        return origEnd(gz, cb as never);
      }) as typeof res.end;
    }

    next();
  });

  app.use('/api', (req, res, next) => {
    const dynamicCorsOrigins = [
      process.env.CORS_ALLOWED_ORIGINS,
      process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : undefined,
      process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : undefined,
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    ]
      .filter((entry): entry is string => Boolean(entry && entry.trim()))
      .join(',');

    const decision = evaluateApiCors({
      originHeader: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
      hostHeader: typeof req.headers.host === 'string' ? req.headers.host : undefined,
      forwardedHostHeader:
        typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host']
          : undefined,
      forwardedProtoHeader:
        typeof req.headers['x-forwarded-proto'] === 'string'
          ? req.headers['x-forwarded-proto']
          : undefined,
      clientHeader:
        typeof req.headers['x-skilliq-client'] === 'string'
          ? req.headers['x-skilliq-client']
          : undefined,
      requestHeadersHeader:
        typeof req.headers['access-control-request-headers'] === 'string'
          ? req.headers['access-control-request-headers']
          : undefined,
      method: req.method,
      isDev: !isServerless && process.env.NODE_ENV !== 'production',
      appUrl: process.env.APP_URL,
      extraAllowedOrigins: dynamicCorsOrigins,
    });

    res.setHeader('Vary', 'Origin');

    if (!decision.allowed) {
      res.status(403).json({ error: decision.rejectReason || 'CORS origin rejected' });
      return;
    }

    if (decision.allowOriginHeader) {
      res.setHeader('Access-Control-Allow-Origin', decision.allowOriginHeader);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-SKILLIQ-Client'
      );
      res.setHeader('Access-Control-Max-Age', '600');
    }

    if (decision.isPreflight) {
      res.status(204).end();
      return;
    }

    next();
  });

  app.use(express.json({ limit: '100kb' }));

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok', service: 'skilliq-api', timestamp: new Date().toISOString() });
  });

  // Dynamic XML Sitemap for Google Search indexing (includes every published course, project, masterclass, creator, and legal page)
  let sitemapCache: { xml: string; expiresAt: number } | null = null;
  const SITEMAP_CACHE_MS = 15 * 60 * 1000;
  const escapeXml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  app.get('/sitemap.xml', async (_req, res) => {
    const now = Date.now();
    if (sitemapCache && sitemapCache.expiresAt > now) {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=900');
      res.send(sitemapCache.xml);
      return;
    }

    const origin = 'https://skilliq1337.online';
    const staticEntries: Array<{ path: string; freq: string; priority: string }> = [
      { path: '/', freq: 'daily', priority: '1.0' },
      { path: '/courses', freq: 'daily', priority: '0.9' },
      { path: '/projects', freq: 'weekly', priority: '0.9' },
      { path: '/masterclasses', freq: 'weekly', priority: '0.8' },
      { path: '/download', freq: 'weekly', priority: '0.8' },
      { path: '/verify', freq: 'monthly', priority: '0.7' },
      { path: '/about', freq: 'monthly', priority: '0.6' },
      { path: '/creator', freq: 'monthly', priority: '0.6' },
      { path: '/support', freq: 'monthly', priority: '0.5' },
      { path: '/contact', freq: 'monthly', priority: '0.5' },
      { path: '/privacy', freq: 'monthly', priority: '0.5' },
      { path: '/terms', freq: 'monthly', priority: '0.5' },
      { path: '/cookies', freq: 'yearly', priority: '0.4' },
      { path: '/accessibility', freq: 'yearly', priority: '0.4' },
      { path: '/copyright', freq: 'yearly', priority: '0.4' },
    ];

    const urlBlocks = staticEntries.map(
      (entry) =>
        `  <url>\n    <loc>${escapeXml(`${origin}${entry.path}`)}</loc>\n    <changefreq>${entry.freq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
    );

    if (adminDb) {
      try {
        const fsHealth = await probeFirestoreHealth();
        if (fsHealth.state === 'ready') {
          const [coursesSnap, mcSnap, creatorsSnap] = await Promise.all([
            adminDb.collection('courses').where('status', '==', 'published').limit(1000).get(),
            adminDb.collection('masterclasses').where('status', '==', 'published').limit(1000).get(),
            adminDb.collection('creators').limit(500).get(),
          ]);

          for (const docSnap of coursesSnap.docs) {
            const d = docSnap.data() || {};
            const isProject = d.contentType === 'project' || d.isProject === true;
            const loc = `${origin}/${isProject ? 'projects' : 'courses'}/${encodeURIComponent(docSnap.id)}`;
            const lastmod =
              typeof d.updatedAt === 'string' && d.updatedAt.length >= 10
                ? `\n    <lastmod>${escapeXml(d.updatedAt.slice(0, 10))}</lastmod>`
                : '';
            urlBlocks.push(
              `  <url>\n    <loc>${escapeXml(loc)}</loc>${lastmod}\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`
            );
          }

          for (const docSnap of mcSnap.docs) {
            const d = docSnap.data() || {};
            const loc = `${origin}/masterclasses/${encodeURIComponent(docSnap.id)}`;
            const lastmod =
              typeof d.updatedAt === 'string' && d.updatedAt.length >= 10
                ? `\n    <lastmod>${escapeXml(d.updatedAt.slice(0, 10))}</lastmod>`
                : '';
            urlBlocks.push(
              `  <url>\n    <loc>${escapeXml(loc)}</loc>${lastmod}\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`
            );
          }

          for (const docSnap of creatorsSnap.docs) {
            const loc = `${origin}/creators/${encodeURIComponent(docSnap.id)}`;
            urlBlocks.push(
              `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>\n  </url>`
            );
          }
        }
      } catch (err) {
        if (isFirestorePermissionOrAuthError(err)) {
          recordFirestoreError(err);
        }
        // Non-fatal: still serve static core + legal URLs
      }
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlBlocks.join('\n')}\n</urlset>\n`;
    sitemapCache = { xml, expiresAt: now + SITEMAP_CACHE_MS };
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.send(xml);
  });

  app.get('/api/health', async (req, res) => {
    const forceRefresh = req.query.refresh === 'true';
    const strict = req.query.strict === 'true';
    let firestoreHealth: FirestoreHealthSnapshot = {
      connected: false,
      state: 'unavailable',
      checkedAtMs: Date.now(),
    };
    try {
      firestoreHealth = await probeFirestoreHealth(forceRefresh);
    } catch {
      firestoreHealth = { connected: false, state: 'unavailable', checkedAtMs: Date.now() };
    }
    const payload = {
      status: firestoreHealth.connected ? 'ok' : 'degraded',
      service: 'skilliq-api',
      environment: process.env.NODE_ENV || 'development',
      projectId: FIREBASE_PROJECT_ID,
      databaseId: FIREBASE_DATABASE_ID,
      firestore: {
        connected: firestoreHealth.connected,
        state: firestoreHealth.state,
      },
      youtubeConfigured: Boolean(getYouTubeApiKey()),
      googleDesktopOAuthConfigured: isGoogleDesktopOAuthConfigured(),
      sessionSecretConfigured: HAS_PERSISTENT_SESSION_SECRET,
      webAppServed: serveWebApp,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
    if (strict && !firestoreHealth.connected) {
      res.status(503).json(payload);
      return;
    }
    res.json(payload);
  });

  app.get('/api/health/ready', async (_req, res) => {
    let firestoreHealth: FirestoreHealthSnapshot = {
      connected: false,
      state: 'unavailable',
      checkedAtMs: Date.now(),
    };
    try {
      firestoreHealth = await probeFirestoreHealth(true);
    } catch {
      firestoreHealth = { connected: false, state: 'unavailable', checkedAtMs: Date.now() };
    }
    const payload = {
      ready: firestoreHealth.connected,
      status: firestoreHealth.connected ? 'ready' : 'not_ready',
      projectId: FIREBASE_PROJECT_ID,
      databaseId: FIREBASE_DATABASE_ID,
      firestore: {
        connected: firestoreHealth.connected,
        state: firestoreHealth.state,
      },
      youtubeConfigured: Boolean(getYouTubeApiKey()),
      googleDesktopOAuthConfigured: isGoogleDesktopOAuthConfigured(),
      sessionSecretConfigured: HAS_PERSISTENT_SESSION_SECRET,
      timestamp: new Date().toISOString(),
    };
    res.status(firestoreHealth.connected ? 200 : 503).json(payload);
  });

  app.get('/api/youtube/status', (_req, res) => {
    res.json({
      configured: Boolean(getYouTubeApiKey()),
    });
  });

  app.get('/api/app/version', (_req, res) => {
    const distVersionPath = path.resolve(__dirname, 'dist/version.json');
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (fs.existsSync(distVersionPath)) {
        const parsed = JSON.parse(fs.readFileSync(distVersionPath, 'utf8')) as Record<string, unknown>;
        res.json({
          displayVersion: MARKETING_RELEASE_VERSION,
          releaseLabel: MARKETING_RELEASE_NAME,
          stage: MARKETING_RELEASE_STAGE,
          ...parsed,
        });
        return;
      }
    } catch {
      // Fall back to package.json + shared changelog
    }
    let pkgVersion = '0.0.0-unknown';
    try {
      const pkg = JSON.parse(
        fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')
      ) as { version?: unknown };
      if (typeof pkg.version === 'string' && pkg.version.trim()) {
        pkgVersion = pkg.version.trim();
      }
    } catch {
      // Keep safe unknown fallback
    }
    const buildId = (
      process.env.VERCEL_GIT_COMMIT_SHA ||
      process.env.GITHUB_SHA ||
      pkgVersion
    ).trim();
    res.json({
      version: pkgVersion,
      displayVersion: MARKETING_RELEASE_VERSION,
      releaseLabel: MARKETING_RELEASE_NAME,
      stage: MARKETING_RELEASE_STAGE,
      buildId,
      whatsNew: getChangelogEntryForVersion(pkgVersion) || resolveChangelogEntryForVersion(pkgVersion),
    });
  });

  // Electron Desktop: Server-assisted Google OAuth PKCE code exchange (keeps client_secret server-side)
  app.post(
    '/api/auth/google/desktop-exchange',
    rateLimit(15, 60_000),
    async (req: Request, res: Response) => {
      const {
        clientId,
        clientSecret,
        configured: desktopOAuthConfigured,
      } = resolveDesktopGoogleOAuthCredentials();

      if (!desktopOAuthConfigured) {
        res.status(503).json({
          error:
            'Google Desktop OAuth is not configured on the server (set DESKTOP_GOOGLE_OAUTH_CLIENT_ID and DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET).',
          code: 'GOOGLE_OAUTH_NOT_CONFIGURED',
        });
        return;
      }

      const { code, codeVerifier, redirectUri } = req.body as {
        code?: unknown;
        codeVerifier?: unknown;
        redirectUri?: unknown;
      };

      if (
        typeof code !== 'string' ||
        code.trim().length < 8 ||
        code.trim().length > 2048 ||
        typeof codeVerifier !== 'string' ||
        codeVerifier.trim().length < 32 ||
        codeVerifier.trim().length > 256 ||
        !/^[A-Za-z0-9._~-]+$/.test(codeVerifier.trim()) ||
        typeof redirectUri !== 'string' ||
        !validateLoopbackRedirectUri(redirectUri)
      ) {
        res.status(400).json({ error: 'Invalid Google OAuth exchange parameters or redirect URI' });
        return;
      }

      try {
        const tokenParams = new URLSearchParams({
          grant_type: 'authorization_code',
          code: code.trim(),
          code_verifier: codeVerifier.trim(),
          redirect_uri: redirectUri.trim(),
          client_id: clientId,
          client_secret: clientSecret,
        });

        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: tokenParams.toString(),
          signal: AbortSignal.timeout(10_000),
        });

        const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
          id_token?: string;
          access_token?: string;
          expires_in?: number;
          error?: string;
          error_description?: string;
        };

        if (!tokenRes.ok || !tokenJson.id_token) {
          console.warn(
            '[desktop-oauth] Google token exchange rejected:',
            tokenJson.error || tokenRes.status
          );
          res.status(401).json({
            error: 'Google OAuth exchange failed',
          });
          return;
        }

        // Verify Google ID token signature & audience against Google's tokeninfo endpoint
        const infoUrl = new URL('https://oauth2.googleapis.com/tokeninfo');
        infoUrl.searchParams.set('id_token', tokenJson.id_token);
        const infoRes = await fetch(infoUrl.toString(), {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(10_000),
        });
        const infoJson = (await infoRes.json().catch(() => ({}))) as {
          aud?: string;
          sub?: string;
        };

        if (!infoRes.ok || infoJson.aud !== clientId || !infoJson.sub) {
          res.status(401).json({ error: 'Google ID token verification failed' });
          return;
        }

        res.json({
          idToken: tokenJson.id_token,
          accessToken: tokenJson.access_token,
          expiresIn: tokenJson.expires_in,
        });
      } catch (err) {
        console.error(
          '[desktop-oauth] Upstream token exchange error:',
          err instanceof Error ? err.message : 'unknown'
        );
        res.status(502).json({
          error: 'Unable to complete Google OAuth exchange',
        });
      }
    }
  );

  // Admin & Partner: Import & synchronize YouTube Playlist metadata
  app.post(
    '/api/youtube/playlist',
    rateLimit(25, 60_000),
    requireAuth,
    requireStaff,
    async (req: AuthedRequest, res: Response) => {
      const { urlOrId, forceRefresh } = req.body as { urlOrId?: unknown; forceRefresh?: unknown };
      if (typeof urlOrId !== 'string') {
        res.status(400).json({ error: 'urlOrId must be a string' });
        return;
      }

      const playlistId = extractYouTubePlaylistId(urlOrId);
      if (!playlistId) {
        res.status(400).json({ error: 'Invalid YouTube Playlist URL or Playlist ID' });
        return;
      }

      const cacheKey = `playlist:${playlistId}`;
      if (!forceRefresh) {
        const cached = getCached<YouTubePlaylistImportResult>(cacheKey);
        if (cached) {
          res.json({ ...cached, cached: true });
          return;
        }
      }

      try {
        interface PlaylistResponse {
          items?: Array<{
            id: string;
            snippet?: {
              title?: string;
              description?: string;
              channelId?: string;
              thumbnails?: {
                maxres?: { url?: string };
                high?: { url?: string };
                medium?: { url?: string };
              };
            };
            contentDetails?: { itemCount?: number };
          }>;
        }

        const playlistRes = await fetchYouTubeJson<PlaylistResponse>('playlists', {
          part: 'snippet,contentDetails',
          id: playlistId,
        });

        const playlistItem = playlistRes.items?.[0];
        if (!playlistItem || !playlistItem.snippet?.channelId) {
          res.status(404).json({ error: 'YouTube playlist not found or is private' });
          return;
        }

        const orderedItems = await fetchPlaylistItemsAllPages(playlistId, 4, {
          bypassCooldown: Boolean(forceRefresh),
        });

        const [channel, videoDetailsMap] = await Promise.all([
          fetchChannelDetails(playlistItem.snippet.channelId),
          fetchVideosMetadata(orderedItems.map((i) => i.videoId)),
        ]);

        const videos: YouTubePlaylistImportResult['videos'] = [];
        const seenImportIds = new Set<string>();
        for (const entry of orderedItems) {
          if (seenImportIds.has(entry.videoId)) continue;
          const meta = videoDetailsMap.get(entry.videoId);
          // Skip private, deleted, age-restricted, zero-duration, or non-embeddable videos on import
          if (!isYouTubeVideoPlayable(meta, entry.title)) continue;
          seenImportIds.add(entry.videoId);
          videos.push({
            videoId: entry.videoId,
            orderIndex: videos.length,
            title: meta?.snippet?.title || entry.title,
            description: meta?.snippet?.description || '',
            thumbnailUrl:
              meta?.snippet?.thumbnails?.maxres?.url ||
              meta?.snippet?.thumbnails?.high?.url ||
              meta?.snippet?.thumbnails?.medium?.url ||
              '',
            durationSeconds: parseIso8601Duration(meta?.contentDetails?.duration),
            publishedAt: meta?.snippet?.publishedAt,
            viewCount: meta?.statistics?.viewCount ? Number(meta.statistics.viewCount) : null,
            likeCount: meta?.statistics?.likeCount ? Number(meta.statistics.likeCount) : null,
            commentCount: meta?.statistics?.commentCount ? Number(meta.statistics.commentCount) : null,
            isAvailable: true,
          });
        }

        const result: YouTubePlaylistImportResult = {
          playlist: {
            playlistId,
            title: playlistItem.snippet.title || 'Untitled Playlist',
            description: playlistItem.snippet.description || '',
            thumbnailUrl:
              playlistItem.snippet.thumbnails?.maxres?.url ||
              playlistItem.snippet.thumbnails?.high?.url ||
              playlistItem.snippet.thumbnails?.medium?.url ||
              videos.find((v) => v.thumbnailUrl)?.thumbnailUrl ||
              '',
            itemCount: videos.length,
          },
          channel,
          videos,
        };

        setCached(cacheKey, result);
        res.json(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : '';
        if (message === 'YOUTUBE_API_KEY_MISSING') {
          res.status(503).json({
            error: 'YOUTUBE_API_KEY is not configured on the server. Add it to your environment secrets.',
            code: 'YOUTUBE_API_KEY_MISSING',
          });
          return;
        }
        const safeMessage =
          message.startsWith('YouTube API request failed') || message === 'YouTube channel not found'
            ? message
            : 'Failed to fetch YouTube playlist metadata';
        res.status(502).json({ error: safeMessage });
      }
    }
  );

  // Admin & Partner: Import single YouTube video for Masterclasses
  app.post(
    '/api/youtube/video',
    rateLimit(30, 60_000),
    requireAuth,
    requireStaff,
    async (req: AuthedRequest, res: Response) => {
      const { urlOrId } = req.body as { urlOrId?: unknown };
      if (typeof urlOrId !== 'string') {
        res.status(400).json({ error: 'urlOrId must be a string' });
        return;
      }

      const videoId = extractYouTubeVideoId(urlOrId);
      if (!videoId) {
        res.status(400).json({ error: 'Invalid YouTube Video URL or Video ID' });
        return;
      }

      const cacheKey = `video:${videoId}`;
      const cached = getCached<YouTubeVideoImportResult>(cacheKey);
      if (cached) {
        res.json({ ...cached, cached: true });
        return;
      }

      try {
        const map = await fetchVideosMetadata([videoId]);
        const meta = map.get(videoId);
        if (!meta || !meta.snippet?.channelId) {
          res.status(404).json({ error: 'YouTube video not found or is private' });
          return;
        }

        const channel = await fetchChannelDetails(meta.snippet.channelId);
        const result: YouTubeVideoImportResult = {
          video: {
            videoId,
            title: meta.snippet.title || 'Untitled Masterclass',
            description: meta.snippet.description || '',
            thumbnailUrl:
              meta.snippet.thumbnails?.maxres?.url ||
              meta.snippet.thumbnails?.high?.url ||
              meta.snippet.thumbnails?.medium?.url ||
              '',
            durationSeconds: parseIso8601Duration(meta.contentDetails?.duration),
            publishedAt: meta.snippet.publishedAt,
            viewCount: meta.statistics?.viewCount ? Number(meta.statistics.viewCount) : null,
            likeCount: meta.statistics?.likeCount ? Number(meta.statistics.likeCount) : null,
            commentCount: meta.statistics?.commentCount ? Number(meta.statistics.commentCount) : null,
          },
          channel,
        };

        setCached(cacheKey, result);
        res.json(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : '';
        if (message === 'YOUTUBE_API_KEY_MISSING') {
          res.status(503).json({
            error: 'YOUTUBE_API_KEY is not configured on the server.',
            code: 'YOUTUBE_API_KEY_MISSING',
          });
          return;
        }
        const safeMessage =
          message.startsWith('YouTube API request failed') || message === 'YouTube channel not found'
            ? message
            : 'Failed to fetch YouTube video metadata';
        res.status(502).json({ error: safeMessage });
      }
    }
  );

  // Public cached YouTube statistics lookup (playlists, videos, and creator channels)
  // Batches cleanly, paginates large playlists (up to 200 videos), falls back to Firestore,
  // and persists fresh numbers back to Firestore asynchronously.
  app.post(
    '/api/youtube/public-stats',
    rateLimit(60, 60_000),
    async (req: Request, res: Response) => {
      const body = req.body as {
        videoIds?: unknown;
        playlistIds?: unknown;
        channelIds?: unknown;
      };
      const rawVideoIds = Array.from(
        new Set(
          Array.isArray(body?.videoIds)
            ? body.videoIds
                .filter((v): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(v))
                .slice(0, 40)
            : []
        )
      );
      const rawPlaylistIds = Array.from(
        new Set(
          Array.isArray(body?.playlistIds)
            ? body.playlistIds
                .filter(
                  (p): p is string => typeof p === 'string' && /^[a-zA-Z0-9_-]{10,64}$/.test(p)
                )
                .slice(0, 40)
            : []
        )
      );
      const rawChannelIds = Array.from(
        new Set(
          Array.isArray(body?.channelIds)
            ? body.channelIds
                .filter(
                  (c): c is string => typeof c === 'string' && /^[a-zA-Z0-9_-]{10,64}$/.test(c)
                )
                .slice(0, 40)
            : []
        )
      );

      const response: YouTubePublicStatsResponse = {
        videos: {},
        playlists: {},
        channels: {},
      };

      if (rawVideoIds.length === 0 && rawPlaylistIds.length === 0 && rawChannelIds.length === 0) {
        res.json(response);
        return;
      }

      const freshPlaylists: Record<string, YouTubePublicStatsItem> = {};
      const freshVideos: Record<string, YouTubePublicStatsItem> = {};
      const freshChannels: Record<string, CreatorChannel> = {};

      try {
        if (getYouTubeApiKey()) {
          // 1. Videos
          const uncachedVideoIds: string[] = [];
          for (const vid of rawVideoIds) {
            const cached = getCached<YouTubePublicStatsItem>(`pubstats:v:${vid}`);
            if (cached) {
              response.videos[vid] = cached;
            } else {
              uncachedVideoIds.push(vid);
            }
          }

          if (uncachedVideoIds.length > 0) {
            try {
              const vMap = await fetchVideosMetadata(uncachedVideoIds);
              for (const vid of uncachedVideoIds) {
                const meta = vMap.get(vid);
                if (!meta) continue;
                const item: YouTubePublicStatsItem = {
                  viewCount: parseStatCount(meta.statistics?.viewCount),
                  likeCount: parseStatCount(meta.statistics?.likeCount),
                  commentCount: parseStatCount(meta.statistics?.commentCount),
                };
                setCached(`pubstats:v:${vid}`, item);
                response.videos[vid] = item;
                freshVideos[vid] = item;
              }
            } catch {
              // Fall back to Firestore below
            }
          }

          // 2. Playlists (paginated up to 200 items so large courses/projects are accurate!)
          const uncachedPlaylists: string[] = [];
          for (const pid of rawPlaylistIds) {
            const cached = getCached<YouTubePublicStatsItem>(`pubstats:p:${pid}`);
            if (cached) {
              response.playlists[pid] = cached;
            } else {
              uncachedPlaylists.push(pid);
            }
          }

          if (uncachedPlaylists.length > 0) {
            const playlistVideoMap = new Map<string, string[]>();
            const allPlVideoIds = new Set<string>();

            // Concurrency-capped fetch (batches of 3) to avoid upstream throttling / 500 spikes
            for (let i = 0; i < uncachedPlaylists.length; i += 3) {
              const batchIds = uncachedPlaylists.slice(i, i + 3);
              await Promise.all(
                batchIds.map(async (pid) => {
                  try {
                    const items = await fetchPlaylistItemsAllPages(pid, 4, {
                      allowPartialOnUpstreamError: true,
                    });
                    const vids = items.map((entry) => entry.videoId).filter(Boolean);
                    playlistVideoMap.set(pid, vids);
                    vids.forEach((v) => allPlVideoIds.add(v));
                  } catch {
                    playlistVideoMap.set(pid, []);
                  }
                })
              );
            }

            if (allPlVideoIds.size > 0) {
              try {
                const metaMap = await fetchVideosMetadata(Array.from(allPlVideoIds));
                for (const pid of uncachedPlaylists) {
                  const vids = playlistVideoMap.get(pid) || [];
                  if (vids.length === 0) continue;
                  const item = aggregateVideoStats(vids, metaMap);
                  if (
                    item.viewCount !== null ||
                    item.likeCount !== null ||
                    item.commentCount !== null
                  ) {
                    setCached(`pubstats:p:${pid}`, item);
                    response.playlists[pid] = item;
                    freshPlaylists[pid] = item;
                  }
                }
              } catch {
                // Fall back to Firestore below
              }
            }
          }

          // 3. Creator channels (subscribers, avatars, video counts)
          const uncachedChannels: string[] = [];
          for (const cid of rawChannelIds) {
            const cached = getCached<CreatorChannel>(`channel:${cid}`);
            if (cached) {
              response.channels![cid] = cached;
            } else {
              uncachedChannels.push(cid);
            }
          }

          if (uncachedChannels.length > 0) {
            try {
              const channelMap = await fetchChannelsBatch(uncachedChannels);
              for (const [cid, ch] of channelMap.entries()) {
                response.channels![cid] = ch;
                freshChannels[cid] = ch;
              }
            } catch {
              // Fall back to Firestore below
            }
          }
        }

        // Firestore fallback for any missing items (e.g., no API key, quota limit, transient error)
        if (adminDb) {
          const missingPlaylists = rawPlaylistIds.filter((pid) => !response.playlists[pid]);
          const missingVideos = rawVideoIds.filter((vid) => !response.videos[vid]);
          const missingChannels = rawChannelIds.filter((cid) => !response.channels?.[cid]);

          if (missingPlaylists.length > 0 || missingVideos.length > 0 || missingChannels.length > 0) {
            const fsHealth = await probeFirestoreHealth().catch(() => ({ state: 'down' as const }));
            if (fsHealth.state === 'ready') {
              await Promise.all([
                ...missingPlaylists.slice(0, 25).map(async (pid) => {
                  try {
                    const snap = await adminDb!
                      .collection('courses')
                      .where('playlistId', '==', pid)
                      .limit(1)
                      .get();
                    const d = snap.docs[0]?.data() as Record<string, unknown> | undefined;
                    if (!d) return;
                    const viewCount = parseStatCount(d.viewCount as number | null);
                    const likeCount = parseStatCount(d.likeCount as number | null);
                    const commentCount = parseStatCount(d.commentCount as number | null);
                    if (viewCount !== null || likeCount !== null || commentCount !== null) {
                      response.playlists[pid] = {
                        viewCount,
                        likeCount,
                        commentCount,
                        lessonCount: parseStatCount(d.lessonCount as number | null),
                      };
                    }
                  } catch {
                    // ignore individual fallback errors
                  }
                }),
                ...missingVideos.slice(0, 25).map(async (vid) => {
                  try {
                    const snap = await adminDb!
                      .collection('masterclasses')
                      .where('videoId', '==', vid)
                      .limit(1)
                      .get();
                    const d = snap.docs[0]?.data() as Record<string, unknown> | undefined;
                    if (!d) return;
                    const viewCount = parseStatCount(d.viewCount as number | null);
                    const likeCount = parseStatCount(d.likeCount as number | null);
                    const commentCount = parseStatCount(d.commentCount as number | null);
                    if (viewCount !== null || likeCount !== null || commentCount !== null) {
                      response.videos[vid] = { viewCount, likeCount, commentCount };
                    }
                  } catch {
                    // ignore individual fallback errors
                  }
                }),
                ...missingChannels.slice(0, 25).map(async (cid) => {
                  try {
                    const snap = await adminDb!.collection('creators').doc(cid).get();
                    if (!snap.exists) return;
                    const ch = snap.data() as CreatorChannel;
                    if (ch?.channelId) {
                      response.channels![cid] = ch;
                    }
                  } catch {
                    // ignore individual fallback errors
                  }
                }),
              ]);
            }
          }
        }

        // Write fresh YouTube numbers back to Firestore in the background (non-blocking)
        if (
          Object.keys(freshPlaylists).length > 0 ||
          Object.keys(freshVideos).length > 0 ||
          Object.keys(freshChannels).length > 0
        ) {
          void persistPublicStatsToFirestore({
            playlists: freshPlaylists,
            videos: freshVideos,
            channels: freshChannels,
          });
        }

        res.json(response);
      } catch {
        res.json(response);
      }
    }
  );

  // Automatic on-visit creator sync (name, handle, avatar, banner, description, subscribers)
  app.post(
    '/api/youtube/sync-creator/:channelId',
    rateLimit(25, 60_000),
    async (req: Request, res: Response) => {
      const channelId = req.params.channelId?.trim();
      if (!channelId || !/^[a-zA-Z0-9_-]{10,64}$/.test(channelId)) {
        res.status(400).json({ error: 'Invalid channelId' });
        return;
      }
      if (!getYouTubeApiKey()) {
        res.json({ updated: false, skipped: true, channel: null });
        return;
      }
      try {
        const result = await syncCreatorFromYouTube(channelId, { force: false });
        res.json(result);
      } catch (err) {
        if (isFirestorePermissionOrAuthError(err)) {
          recordFirestoreError(err);
        } else {
          console.warn(
            `[yt-sync-creator] ${channelId} failed:`,
            err instanceof Error ? err.message : 'unknown'
          );
        }
        res.json({ updated: false, skipped: true, channel: null });
      }
    }
  );

  // Automatic on-visit playlist sync (rate-limited + strict 5-min server cooldown per course)
  app.post(
    '/api/youtube/sync-course/:courseId',
    rateLimit(20, 60_000),
    async (req: Request, res: Response) => {
      const courseId = req.params.courseId?.trim();
      if (!courseId || !/^[a-zA-Z0-9_-]{2,160}$/.test(courseId)) {
        res.status(400).json({ error: 'Invalid courseId' });
        return;
      }
      if (!getYouTubeApiKey() || !adminDb) {
        res.json({ updated: false, skipped: true });
        return;
      }
      try {
        const result = await syncCourseFromYouTube(courseId, { force: false });
        res.json(result);
      } catch (err) {
        if (isFirestorePermissionOrAuthError(err)) {
          recordFirestoreError(err);
        } else {
          console.warn(
            `[yt-sync-course] ${courseId} failed:`,
            err instanceof Error ? err.message : 'unknown'
          );
        }
        res.json({ updated: false, skipped: true });
      }
    }
  );

  // Full catalog YouTube sync (Admin/Staff Bearer token OR CRON_SECRET Bearer token)
  app.post(
    '/api/youtube/sync-all',
    rateLimit(6, 60_000),
    async (req: AuthedRequest, res: Response) => {
      const cronSecret = process.env.CRON_SECRET?.trim();
      const authHeader = req.headers.authorization || '';
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

      let authorized = false;
      if (cronSecret && cronSecret.length >= 16 && bearer) {
        const a = Buffer.from(cronSecret);
        const b = Buffer.from(bearer);
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          authorized = true;
        }
      }

      if (!authorized) {
        await new Promise<void>((resolve) => {
          void requireAuth(req, res, () => {
            requireStaff(req, res, () => {
              authorized = true;
              resolve();
            });
          });
        });
        if (!authorized) return;
      }

      const force = Boolean((req.body as { force?: unknown } | undefined)?.force);
      const summary = await runAutomaticYouTubeCatalogSync({ force });
      res.json({ ok: true, ...summary });
    }
  );

  // Cached per-video stats, channel metadata, and top plain-text comments for Learning Player
  app.get(
    '/api/youtube/video-details/:videoId',
    rateLimit(40, 60_000),
    async (req: Request, res: Response) => {
      const videoId = req.params.videoId?.trim();
      if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
        res.status(400).json({ error: 'Invalid YouTube video ID' });
        return;
      }

      const emptyPayload: YouTubeVideoDetailsResponse = {
        stats: { viewCount: null, likeCount: null, commentCount: null },
        channel: null,
        comments: [],
      };

      if (!getYouTubeApiKey()) {
        res.json(emptyPayload);
        return;
      }

      const cacheKey = `videodetails:${videoId}`;
      const cached = getCached<YouTubeVideoDetailsResponse>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      try {
        const metaMap = await fetchVideosMetadata([videoId]);
        const meta = metaMap.get(videoId);
        const stats: YouTubePublicStatsItem = {
          viewCount: meta?.statistics?.viewCount ? Number(meta.statistics.viewCount) : null,
          likeCount: meta?.statistics?.likeCount ? Number(meta.statistics.likeCount) : null,
          commentCount: meta?.statistics?.commentCount ? Number(meta.statistics.commentCount) : null,
        };

        let channel: YouTubeVideoDetailsResponse['channel'] = null;
        if (meta?.snippet?.channelId) {
          try {
            channel = await fetchChannelDetails(meta.snippet.channelId);
          } catch {
            channel = null;
          }
        }

        let comments: YouTubeCommentItem[] = [];
        try {
          interface CommentThreadsResponse {
            items?: Array<{
              id: string;
              snippet?: {
                topLevelComment?: {
                  snippet?: {
                    authorDisplayName?: string;
                    authorProfileImageUrl?: string;
                    textDisplay?: string;
                    likeCount?: number;
                    publishedAt?: string;
                  };
                };
              };
            }>;
          }
          const threads = await fetchYouTubeJson<CommentThreadsResponse>('commentThreads', {
            part: 'snippet',
            videoId,
            order: 'relevance',
            maxResults: '15',
            textFormat: 'plainText',
          });
          comments = (threads.items || [])
            .map((item): YouTubeCommentItem | null => {
              const s = item.snippet?.topLevelComment?.snippet;
              if (!s?.textDisplay) return null;
              return {
                id: item.id,
                authorName: s.authorDisplayName || 'YouTube Learner',
                authorAvatarUrl: s.authorProfileImageUrl || '',
                text: s.textDisplay.slice(0, 1200),
                likeCount: Number(s.likeCount || 0),
                publishedAt: s.publishedAt || new Date().toISOString(),
              };
            })
            .filter((c): c is YouTubeCommentItem => Boolean(c));
        } catch {
          comments = [];
        }

        const liveTitle = meta?.snippet?.title?.slice(0, 200);
        const liveDescription =
          typeof meta?.snippet?.description === 'string'
            ? meta.snippet.description.slice(0, 5000)
            : undefined;
        const liveThumb =
          meta?.snippet?.thumbnails?.maxres?.url ||
          meta?.snippet?.thumbnails?.high?.url ||
          meta?.snippet?.thumbnails?.medium?.url;
        const liveDurationSeconds = meta?.contentDetails?.duration
          ? parseIso8601Duration(meta.contentDetails.duration)
          : undefined;

        const payload: YouTubeVideoDetailsResponse = {
          stats,
          channel,
          comments,
          ...(liveTitle ? { title: liveTitle } : {}),
          ...(liveDescription !== undefined ? { description: liveDescription } : {}),
          ...(liveThumb ? { thumbnailUrl: liveThumb } : {}),
          ...(liveDurationSeconds ? { durationSeconds: liveDurationSeconds } : {}),
        };
        setCached(cacheKey, payload);
        void persistVideoDetailsToFirestore(videoId, payload);
        res.json(payload);
      } catch {
        res.json(emptyPayload);
      }
    }
  );

  // Authenticated Student: Submit broken video / link issue report for admin review
  app.post(
    '/api/reports',
    rateLimit(15, 60_000),
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      const uid = req.user!.uid;
      const body = (req.body || {}) as Record<string, unknown>;
      if (body.itemType !== undefined && body.itemType !== 'course' && body.itemType !== 'masterclass') {
        res.status(400).json({ error: 'Invalid itemType in report payload' });
        return;
      }
      const itemType = body.itemType === 'masterclass' ? 'masterclass' : 'course';
      const allowedIssues = ['broken_video', 'broken_link', 'audio_subtitles', 'wrong_order', 'other'];
      if (body.issueType !== undefined && (typeof body.issueType !== 'string' || !allowedIssues.includes(body.issueType))) {
        res.status(400).json({ error: 'Invalid issueType in report payload' });
        return;
      }
      const issueType =
        typeof body.issueType === 'string' && allowedIssues.includes(body.issueType)
          ? (body.issueType as 'broken_video' | 'broken_link' | 'audio_subtitles' | 'wrong_order' | 'other')
          : 'broken_video';

      const courseTitle =
        typeof body.courseTitle === 'string' ? body.courseTitle.trim().slice(0, 220) : '';
      const lessonTitle =
        typeof body.lessonTitle === 'string' ? body.lessonTitle.trim().slice(0, 220) : '';
      const videoId =
        typeof body.videoId === 'string' ? body.videoId.trim().slice(0, 64) : '';
      const description =
        typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : '';

      if (!courseTitle || !lessonTitle || !/^[a-zA-Z0-9_-]{3,64}$/.test(videoId)) {
        res.status(400).json({ error: 'Missing or invalid required report metadata' });
        return;
      }

      const validDocIdRe = /^[a-zA-Z0-9_-]{1,128}$/;
      const courseId = typeof body.courseId === 'string' ? body.courseId.trim() : '';
      const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : '';
      const channelId = typeof body.channelId === 'string' ? body.channelId.trim() : '';
      if (
        (courseId && !validDocIdRe.test(courseId)) ||
        (lessonId && !validDocIdRe.test(lessonId)) ||
        (channelId && !validDocIdRe.test(channelId))
      ) {
        res.status(400).json({ error: 'Invalid identifier format in report payload' });
        return;
      }

      const now = new Date().toISOString();
      const reportId = `rep_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const reporterName =
        (typeof body.reporterName === 'string' && body.reporterName.trim().slice(0, 120)) ||
        req.user!.name ||
        req.user!.email ||
        'SKILLIQ Student';

      const report = {
        id: reportId,
        reporterUid: uid,
        reporterName,
        ...(req.user!.email ? { reporterEmail: String(req.user!.email).slice(0, 254) } : {}),
        itemType,
        ...(courseId ? { courseId } : {}),
        courseTitle,
        ...(lessonId ? { lessonId } : {}),
        lessonTitle,
        videoId,
        ...(channelId ? { channelId } : {}),
        ...(typeof body.channelName === 'string' && body.channelName.trim()
          ? { channelName: body.channelName.trim().slice(0, 160) }
          : {}),
        issueType,
        description,
        status: 'open' as const,
        createdAt: now,
        updatedAt: now,
      };

      let persistedByServer = false;
      try {
        if (!adminDb) {
          throw new Error('FIRESTORE_UNAVAILABLE');
        }
        await adminDb.collection('videoReports').doc(reportId).set(report);
        persistedByServer = true;
      } catch {
        persistedByServer = false;
      }

      res.json({ persistedByServer, report });
    }
  );

  // Public / Authenticated: Submit Contact Us message to Admin Console
  app.post(
    '/api/contact-messages',
    rateLimit(10, 60_000),
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const senderName =
        typeof body.senderName === 'string' ? body.senderName.trim().slice(0, 120) : '';
      const senderEmail =
        typeof body.senderEmail === 'string' ? body.senderEmail.trim().slice(0, 254) : '';
      const message =
        typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : '';
      const allowedTopics = ['general', 'creator', 'copyright', 'technical'];
      if (body.topic !== undefined && (typeof body.topic !== 'string' || !allowedTopics.includes(body.topic))) {
        res.status(400).json({ error: 'Invalid contact topic' });
        return;
      }
      const topic =
        typeof body.topic === 'string' && allowedTopics.includes(body.topic)
          ? (body.topic as 'general' | 'creator' | 'copyright' | 'technical')
          : 'general';

      if (
        senderName.length < 1 ||
        senderEmail.length < 5 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(senderEmail) ||
        message.length < 2
      ) {
        res.status(400).json({ error: 'Invalid contact message payload' });
        return;
      }

      const now = new Date().toISOString();
      const id = `cmsg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const contactMessage = {
        id,
        senderName,
        senderEmail,
        topic,
        message,
        status: 'new' as const,
        createdAt: now,
        updatedAt: now,
      };

      let persistedByServer = false;
      if (adminDb) {
        const fsHealth = await probeFirestoreHealth();
        if (fsHealth.state === 'ready') {
          try {
            await adminDb.collection('contactMessages').doc(id).set(contactMessage);
            persistedByServer = true;
          } catch (err) {
            if (isFirestorePermissionOrAuthError(err)) {
              recordFirestoreError(err);
            }
            persistedByServer = false;
          }
        }
      }

      res.json({ persistedByServer, contactMessage });
    }
  );

  // Authenticated Student: Backend validation of lesson playback & XP/Certificate calculation
  app.post(
    '/api/learning/complete-lesson',
    rateLimit(40, 60_000),
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      const uid = req.user!.uid;
      const {
        itemType,
        certificateType,
        courseId,
        courseTitle,
        creatorName,
        studentName: requestedStudentName,
        lessonId,
        durationSeconds,
        watchedIntervals,
        requiredWatchPercent,
        orderedLessons,
        alreadyCompletedLessonIds,
        xpPerLesson,
        xpPerCourse,
      } = req.body as {
        itemType?: 'course' | 'masterclass';
        certificateType?: 'course' | 'project';
        courseId?: string;
        courseTitle?: string;
        creatorName?: string;
        studentName?: string;
        lessonId?: string;
        durationSeconds?: number;
        watchedIntervals?: WatchedInterval[];
        requiredWatchPercent?: number;
        orderedLessons?: VideoLesson[];
        alreadyCompletedLessonIds?: string[];
        xpPerLesson?: number;
        xpPerCourse?: number;
      };
      const studentName =
        (typeof requestedStudentName === 'string' && requestedStudentName.trim().slice(0, 120)) ||
        req.user!.name ||
        req.user!.email ||
        'SKILLIQ Student';

      if (itemType !== 'course') {
        res.status(400).json({ error: 'Certificates and sequential completion apply only to Courses, never Masterclasses.' });
        return;
      }

      const validDocIdRe = /^[a-zA-Z0-9_-]{1,128}$/;
      const safeCourseId = typeof courseId === 'string' ? courseId.trim() : '';
      const safeLessonId = typeof lessonId === 'string' ? lessonId.trim() : '';
      if (
        !validDocIdRe.test(safeCourseId) ||
        !validDocIdRe.test(safeLessonId) ||
        typeof durationSeconds !== 'number' ||
        !Number.isFinite(durationSeconds) ||
        durationSeconds <= 0 ||
        durationSeconds > 86_400 ||
        !Array.isArray(watchedIntervals) ||
        !Array.isArray(orderedLessons)
      ) {
        res.status(400).json({ error: 'Invalid lesson completion payload' });
        return;
      }

      // 1. Preliminary sequential prerequisite check on submitted syllabus
      let effectiveSorted = [...orderedLessons].sort((a, b) => a.orderIndex - b.orderIndex);
      const initialTargetIndex = effectiveSorted.findIndex((l) => l.id === safeLessonId);
      if (initialTargetIndex === -1) {
        res.status(404).json({ error: 'Lesson not found in course syllabus' });
        return;
      }

      let completedSet = new Set(Array.isArray(alreadyCompletedLessonIds) ? alreadyCompletedLessonIds : []);
      const priorIncomplete = effectiveSorted
        .slice(0, initialTargetIndex)
        .find((l) => l.isAvailable && !completedSet.has(l.id));
      if (priorIncomplete) {
        res.status(409).json({
          error: `Sequential lock active: complete "${priorIncomplete.title}" first.`,
        });
        return;
      }

      // 2. Preliminary watched interval check against requiredWatchPercent
      let effectiveDurationSeconds = durationSeconds;
      let effectiveRequiredPercent = Math.max(10, Math.min(100, Number(requiredWatchPercent || 100)));
      let watchedSeconds = calculateWatchedSeconds(watchedIntervals, effectiveDurationSeconds);
      let watchedPercent = calculateWatchedPercentage(watchedIntervals, effectiveDurationSeconds);

      if (!canCompleteLesson(watchedPercent, effectiveRequiredPercent)) {
        res.status(422).json({
          error: `Watch at least ${effectiveRequiredPercent}% of the lesson before completing (${watchedPercent}% verified).`,
          watchedPercent,
          requiredWatchPercent: effectiveRequiredPercent,
        });
        return;
      }

      let isDuplicate = completedSet.has(safeLessonId);
      let updatedCompletedIds = Array.from(new Set([...completedSet, safeLessonId]));
      let courseCompleted = isEligibleForCourseCertificate(
        'course',
        { status: 'published' },
        effectiveSorted,
        updatedCompletedIds
      );

      let lessonXp = isDuplicate ? 0 : Math.min(200, Math.max(10, Number(xpPerLesson || 50)));
      let courseBonusXp =
        courseCompleted && !isDuplicate ? Math.min(1000, Math.max(50, Number(xpPerCourse || 250))) : 0;
      let totalAwardedXp = lessonXp + courseBonusXp;

      const resolvedCertificateType: 'course' | 'project' =
        certificateType === 'project' || safeCourseId.startsWith('proj_') ? 'project' : 'course';
      let certificateId = courseCompleted ? generateCertificateId(safeCourseId, uid) : null;
      let resolvedCourseTitle =
        courseTitle ||
        (resolvedCertificateType === 'project' ? 'SKILLIQ Practice Project' : 'SKILLIQ Course');
      let resolvedCreatorName = creatorName || 'YouTube Creator';
      const issuedAt = new Date().toISOString();

      // Authoritative Admin SDK validation & persistence (requires Firestore Admin / roles/datastore.user)
      let persistedByServer = false;
      const fsHealth = await probeFirestoreHealth();
      if (adminDb && fsHealth.state === 'ready') {
        const videosColl = adminDb.collection('videos') as unknown as {
          doc: (id: string) => { get: () => Promise<{ exists: boolean; data: () => unknown }> };
          where?: (
            field: string,
            op: string,
            val: string
          ) => { get: () => Promise<{ empty?: boolean; docs: Array<{ data: () => unknown }> }> };
        };

        const [
          authCourseSnap,
          authLessonSnap,
          authLessonProgSnap,
          authSettingsSnap,
          authCourseProgSnap,
          authCourseVideosSnap,
        ] = await Promise.all([
          adminDb.collection('courses').doc(safeCourseId).get().catch(() => null),
          adminDb.collection('videos').doc(safeLessonId).get().catch(() => null),
          adminDb.collection('lessonProgress').doc(`${uid}_${safeLessonId}`).get().catch(() => null),
          adminDb.collection('platformSettings').doc('global').get().catch(() => null),
          adminDb.collection('courseProgress').doc(`${uid}_${safeCourseId}`).get().catch(() => null),
          typeof videosColl.where === 'function'
            ? videosColl.where('courseId', '==', safeCourseId).get().catch(() => null)
            : Promise.resolve(null),
        ]);

        if (!authCourseSnap?.exists) {
          res.status(404).json({ error: 'Course not found.' });
          return;
        }
        const authCourseData = (authCourseSnap.data() || {}) as Record<string, unknown>;
        if (authCourseData.status !== 'published') {
          res.status(403).json({ error: 'Course is not published for completion.' });
          return;
        }

        if (!authLessonSnap?.exists) {
          res.status(404).json({ error: 'Lesson not found.' });
          return;
        }
        const authLessonData = (authLessonSnap.data() || {}) as Record<string, unknown>;
        if (authLessonData.courseId !== safeCourseId) {
          res.status(400).json({ error: 'Lesson does not belong to the specified course.' });
          return;
        }
        if (authLessonData.isAvailable === false) {
          res.status(400).json({ error: 'Lesson is currently unavailable.' });
          return;
        }

        const authSettingsData = authSettingsSnap?.exists
          ? (authSettingsSnap.data() as Record<string, unknown>)
          : null;

        if (typeof authCourseData.title === 'string' && authCourseData.title.trim()) {
          resolvedCourseTitle = authCourseData.title.trim().slice(0, 220);
        }
        if (typeof authCourseData.channelName === 'string' && authCourseData.channelName.trim()) {
          resolvedCreatorName = authCourseData.channelName.trim().slice(0, 160);
        }
        const courseReqPct = Number(
          authCourseData.requiredWatchPercent || authSettingsData?.requiredWatchPercent || 0
        );
        if (Number.isFinite(courseReqPct) && courseReqPct >= 10) {
          effectiveRequiredPercent = Math.max(10, Math.min(100, courseReqPct));
        }

        const persistedWatchedSeconds =
          authLessonProgSnap?.exists && Number.isFinite(Number(authLessonProgSnap.data()?.watchedSeconds))
            ? Number(authLessonProgSnap.data()!.watchedSeconds)
            : 0;
        const authDur = Number(authLessonData.durationSeconds || 0);
        if (Number.isFinite(authDur) && authDur > 0) {
          effectiveDurationSeconds = authDur;
        }
        const smartProgress = calculateSmartWatchedPercentage(
          watchedIntervals,
          effectiveDurationSeconds,
          { persistedWatchedSeconds }
        );
        watchedSeconds = smartProgress.watchedSeconds;
        watchedPercent = smartProgress.watchedPercent;

        if (!canCompleteLesson(watchedPercent, effectiveRequiredPercent)) {
          res.status(422).json({
            error: `Watch at least ${effectiveRequiredPercent}% of the lesson before completing (${watchedPercent}% verified).`,
            watchedPercent,
            requiredWatchPercent: effectiveRequiredPercent,
          });
          return;
        }

        // Re-verify sequential syllabus & completion state from authoritative Firestore records
        if (authCourseVideosSnap && !authCourseVideosSnap.empty && authCourseVideosSnap.docs.length > 0) {
          effectiveSorted = authCourseVideosSnap.docs
            .map((d) => d.data() as VideoLesson)
            .sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0));
        }

        const authTargetIndex = effectiveSorted.findIndex((l) => l.id === safeLessonId);
        if (authTargetIndex === -1) {
          res.status(404).json({ error: 'Lesson not found in authoritative course syllabus.' });
          return;
        }

        const serverCompletedIds =
          authCourseProgSnap?.exists && Array.isArray(authCourseProgSnap.data()?.completedLessonIds)
            ? (authCourseProgSnap.data()!.completedLessonIds as unknown[]).filter(
                (id): id is string => typeof id === 'string' && validDocIdRe.test(id)
              )
            : [];
        completedSet = new Set(serverCompletedIds);

        const authPriorIncomplete = effectiveSorted
          .slice(0, authTargetIndex)
          .find((l) => isPlayableLesson(l) && !completedSet.has(l.id));
        if (authPriorIncomplete) {
          res.status(409).json({
            error: `Sequential lock active: complete "${authPriorIncomplete.title}" first.`,
          });
          return;
        }

        isDuplicate = completedSet.has(safeLessonId);
        updatedCompletedIds = Array.from(new Set([...completedSet, safeLessonId]));
        courseCompleted = isEligibleForCourseCertificate(
          'course',
          { status: 'published' },
          effectiveSorted,
          updatedCompletedIds
        );

        const settingsLessonXp = Number(authSettingsData?.xpPerLesson || 50);
        const settingsCourseXp = Number(authSettingsData?.xpPerCourse || 250);
        lessonXp = isDuplicate
          ? 0
          : Math.min(200, Math.max(10, Number.isFinite(settingsLessonXp) ? settingsLessonXp : 50));
        courseBonusXp =
          courseCompleted && !isDuplicate
            ? Math.min(1000, Math.max(50, Number.isFinite(settingsCourseXp) ? settingsCourseXp : 250))
            : 0;
        totalAwardedXp = lessonXp + courseBonusXp;

        certificateId = courseCompleted ? generateCertificateId(safeCourseId, uid) : null;
        if (
          resolvedCertificateType === 'project' &&
          authSettingsData?.enableProjectsCertificates === false
        ) {
          certificateId = null;
        }

        try {
          const progressRef = adminDb.collection('lessonProgress').doc(`${uid}_${safeLessonId}`);
          await progressRef.set(
            {
              id: `${uid}_${safeLessonId}`,
              userId: uid,
              courseId: safeCourseId,
              lessonId: safeLessonId,
              lastPositionSeconds: effectiveDurationSeconds,
              watchedSeconds,
              watchedPercent,
              completed: true,
              completedAt: issuedAt,
              updatedAt: issuedAt,
            },
            { merge: true }
          );

          if (totalAwardedXp > 0) {
            const txId = `${uid}_${safeCourseId}_${safeLessonId}_xp`;
            const txRef = adminDb.collection('xpTransactions').doc(txId);
            const profileRef = adminDb.collection('userProfiles').doc(uid);
            const courseProgressRef = adminDb.collection('courseProgress').doc(`${uid}_${safeCourseId}`);
            const certRef = certificateId
              ? adminDb.collection('certificates').doc(certificateId)
              : null;
            await adminDb.runTransaction(async (tx) => {
              // Firestore requires every transaction read to execute before any transaction write.
              const existingTx = await tx.get(txRef);
              if (existingTx.exists) {
                return;
              }
              const [profileSnap, existingCourseSnap, existingCertSnap] = await Promise.all([
                tx.get(profileRef),
                tx.get(courseProgressRef),
                certRef ? tx.get(certRef) : Promise.resolve(null),
              ]);
              const wasCourseAlreadyCompleted = Boolean(existingCourseSnap.data()?.completed);
              const didCertAlreadyExist = Boolean(existingCertSnap?.exists);

              tx.set(txRef, {
                id: txId,
                userId: uid,
                amount: totalAwardedXp,
                reason: courseCompleted ? 'course_completed' : 'lesson_completed',
                sourceId: `${safeCourseId}:${safeLessonId}`,
                createdAt: issuedAt,
              });
              const currentXp = Number(profileSnap.data()?.totalXp || 0);
              const nextXp = currentXp + totalAwardedXp;
              const levelInfo = calculateLevelFromXp(nextXp);
              tx.set(
                profileRef,
                {
                  totalXp: nextXp,
                  level: levelInfo.level,
                  completedCoursesCount:
                    Number(profileSnap.data()?.completedCoursesCount || 0) +
                    (courseCompleted && !wasCourseAlreadyCompleted ? 1 : 0),
                  certificatesCount:
                    Number(profileSnap.data()?.certificatesCount || 0) +
                    (certificateId && !didCertAlreadyExist ? 1 : 0),
                  updatedAt: issuedAt,
                },
                { merge: true }
              );
            });
          }

          const playableLessons = filterPlayableLessons(effectiveSorted);
          const playableIdSet = new Set(playableLessons.map((l) => l.id));
          const completedPlayableCount = updatedCompletedIds.filter((id) => playableIdSet.has(id)).length;
          const availableCount = playableLessons.length || 1;
          const courseProgressPct = Math.min(
            100,
            Math.round((completedPlayableCount / availableCount) * 100)
          );
          await adminDb.collection('courseProgress').doc(`${uid}_${safeCourseId}`).set(
            {
              id: `${uid}_${safeCourseId}`,
              userId: uid,
              courseId: safeCourseId,
              completedLessonIds: updatedCompletedIds,
              totalLessons: availableCount,
              progressPercent: courseProgressPct,
              completed: Boolean(courseCompleted),
              ...(courseCompleted ? { completedAt: issuedAt } : {}),
              updatedAt: issuedAt,
            },
            { merge: true }
          );

          if (certificateId) {
            await adminDb.collection('certificates').doc(certificateId).set(
              {
                certificateId,
                userId: uid,
                studentName,
                courseId: safeCourseId,
                courseTitle: resolvedCourseTitle,
                creatorName: resolvedCreatorName,
                certificateType: resolvedCertificateType,
                issuedAt,
                revoked: false,
              },
              { merge: true }
            );
          }
          persistedByServer = true;
        } catch (err) {
          console.error(
            '[complete-lesson] Firestore Admin persistence failed:',
            err instanceof Error ? err.message : 'unknown error'
          );
          persistedByServer = false;
        }
      }

      const signature = crypto
        .createHmac('sha256', RECEIPT_SECRET)
        .update(`${uid}:${safeCourseId}:${safeLessonId}:${watchedPercent}:${totalAwardedXp}`)
        .digest('hex');

      res.json({
        verified: true,
        persistedByServer,
        watchedSeconds,
        watchedPercent,
        awardedXp: totalAwardedXp,
        courseCompleted,
        certificate: certificateId
          ? {
              certificateId,
              userId: uid,
              studentName,
              courseId: safeCourseId,
              courseTitle: resolvedCourseTitle,
              creatorName: resolvedCreatorName,
              certificateType: resolvedCertificateType,
              issuedAt,
              revoked: false,
            }
          : null,
        signature,
      });
    }
  );

  // Authenticated Student: Server-side validation & monotonic sync for queued playback progress
  app.post(
    '/api/learning/sync-progress',
    rateLimit(60, 60_000),
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      const uid = req.user!.uid;
      const body = (req.body || {}) as Record<string, unknown>;

      if (typeof body.userId === 'string' && body.userId.trim() !== uid) {
        res.status(403).json({
          error: 'Progress synchronization rejected: authenticated account mismatch.',
          code: 'ACCOUNT_MISMATCH',
        });
        return;
      }

      const courseId = typeof body.courseId === 'string' ? body.courseId.trim() : '';
      const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : '';
      if (
        !courseId ||
        courseId.length > 128 ||
        !/^[a-zA-Z0-9_-]+$/.test(courseId) ||
        !lessonId ||
        lessonId.length > 128 ||
        !/^[a-zA-Z0-9_-]+$/.test(lessonId)
      ) {
        res.status(400).json({ error: 'Invalid courseId or lessonId for progress sync' });
        return;
      }

      const docId = `${uid}_${lessonId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
      const lastPositionSeconds = Math.max(
        0,
        Math.min(86_400, Math.floor(Number(body.lastPositionSeconds) || 0))
      );
      const watchedSeconds = Math.max(
        0,
        Math.min(86_400, Math.floor(Number(body.watchedSeconds) || 0))
      );
      const watchedPercent = Math.max(0, Math.min(100, Number(body.watchedPercent) || 0));
      const updatedAt =
        typeof body.updatedAt === 'string' && Number.isFinite(Date.parse(body.updatedAt))
          ? body.updatedAt
          : new Date().toISOString();

      const normalizedProgress = {
        id: docId,
        userId: uid,
        courseId,
        lessonId,
        lastPositionSeconds,
        watchedSeconds,
        watchedPercent,
        completed: false as const,
        updatedAt,
      };

      let persistedByServer = false;
      const fsHealth = await probeFirestoreHealth();
      if (adminDb && fsHealth.state === 'ready') {
        try {
          const db = adminDb;
          const ref = db.collection('lessonProgress').doc(docId);
          await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists) {
              tx.set(ref, normalizedProgress);
            } else {
              const prev = snap.data() as Record<string, unknown>;
              tx.set(
                ref,
                {
                  id: docId,
                  userId: uid,
                  courseId,
                  lessonId,
                  lastPositionSeconds,
                  watchedSeconds: Math.max(Number(prev.watchedSeconds) || 0, watchedSeconds),
                  watchedPercent: Math.max(Number(prev.watchedPercent) || 0, watchedPercent),
                  completed: Boolean(prev.completed),
                  updatedAt,
                },
                { merge: true }
              );
            }
          });
          persistedByServer = true;
        } catch {
          persistedByServer = false;
        }
      }

      res.json({
        validated: true,
        persistedByServer,
        normalizedProgress,
      });
    }
  );

  // Authenticated Student: Ensure certificate exists when all available lessons in a playlist are completed
  app.post(
    '/api/learning/ensure-course-certificate',
    rateLimit(30, 60_000),
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      const uid = req.user!.uid;
      const {
        courseId,
        courseTitle,
        creatorName,
        certificateType,
        studentName: requestedStudentName,
        orderedLessons,
        completedLessonIds,
      } = req.body as {
        courseId?: string;
        courseTitle?: string;
        creatorName?: string;
        certificateType?: 'course' | 'project';
        studentName?: string;
        orderedLessons?: VideoLesson[];
        completedLessonIds?: string[];
      };

      const validDocIdRe = /^[a-zA-Z0-9_-]{1,128}$/;
      const safeCourseId = typeof courseId === 'string' ? courseId.trim() : '';
      if (
        !validDocIdRe.test(safeCourseId) ||
        !Array.isArray(orderedLessons) ||
        !Array.isArray(completedLessonIds)
      ) {
        res.status(400).json({ error: 'Invalid certificate issuance payload' });
        return;
      }

      const eligible = isEligibleForCourseCertificate(
        'course',
        { status: 'published' },
        orderedLessons,
        completedLessonIds
      );
      if (!eligible) {
        res.status(422).json({ error: 'Course playlist is not fully completed yet' });
        return;
      }

      const studentName =
        (typeof requestedStudentName === 'string' && requestedStudentName.trim().slice(0, 120)) ||
        req.user!.name ||
        req.user!.email ||
        'SKILLIQ Student';
      const certificateId = generateCertificateId(safeCourseId, uid);
      const resolvedCertificateType: 'course' | 'project' =
        certificateType === 'project' || safeCourseId.startsWith('proj_') ? 'project' : 'course';
      const issuedAt = new Date().toISOString();
      const certificate = {
        certificateId,
        userId: uid,
        studentName,
        courseId: safeCourseId,
        courseTitle:
          courseTitle ||
          (resolvedCertificateType === 'project' ? 'SKILLIQ Practice Project' : 'SKILLIQ Course'),
        creatorName: creatorName || 'YouTube Creator',
        certificateType: resolvedCertificateType,
        issuedAt,
        revoked: false,
      };

      let persistedByServer = false;
      const fsHealth = await probeFirestoreHealth();
      if (adminDb && fsHealth.state === 'ready') {
        const videosColl = adminDb.collection('videos') as unknown as {
          where?: (
            field: string,
            op: string,
            val: string
          ) => { get: () => Promise<{ empty?: boolean; docs: Array<{ data: () => unknown }> }> };
        };
        const [authCourseSnap, authSettingsSnap, authCourseProgSnap, authCourseVideosSnap] =
          await Promise.all([
            adminDb.collection('courses').doc(safeCourseId).get().catch(() => null),
            adminDb.collection('platformSettings').doc('global').get().catch(() => null),
            adminDb.collection('courseProgress').doc(`${uid}_${safeCourseId}`).get().catch(() => null),
            typeof videosColl.where === 'function'
              ? videosColl.where('courseId', '==', safeCourseId).get().catch(() => null)
              : Promise.resolve(null),
          ]);

        if (!authCourseSnap?.exists) {
          res.status(404).json({ error: 'Course not found.' });
          return;
        }
        const authCourseData = (authCourseSnap.data() || {}) as Record<string, unknown>;
        if (authCourseData.status !== 'published') {
          res.status(403).json({ error: 'Certificates cannot be issued for unpublished courses.' });
          return;
        }
        if (
          resolvedCertificateType === 'project' &&
          authSettingsSnap?.exists &&
          (authSettingsSnap.data() as Record<string, unknown> | undefined)?.enableProjectsCertificates === false
        ) {
          res.status(403).json({ error: 'Practice project certificates are currently disabled.' });
          return;
        }
        if (typeof authCourseData.title === 'string' && authCourseData.title.trim()) {
          certificate.courseTitle = authCourseData.title.trim().slice(0, 220);
        }
        if (typeof authCourseData.channelName === 'string' && authCourseData.channelName.trim()) {
          certificate.creatorName = authCourseData.channelName.trim().slice(0, 160);
        }

        if (!authCourseProgSnap?.exists || !authCourseProgSnap.data()?.completed) {
          res.status(422).json({ error: 'Server records show this course is not yet completed.' });
          return;
        }

        if (authCourseVideosSnap && !authCourseVideosSnap.empty && authCourseVideosSnap.docs.length > 0) {
          const authLessons = authCourseVideosSnap.docs
            .map((d) => d.data() as VideoLesson)
            .sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0));
          const serverCompletedIds = Array.isArray(authCourseProgSnap.data()?.completedLessonIds)
            ? (authCourseProgSnap.data()!.completedLessonIds as unknown[]).filter(
                (id): id is string => typeof id === 'string' && validDocIdRe.test(id)
              )
            : [];
          if (
            !isEligibleForCourseCertificate(
              'course',
              { status: 'published' },
              authLessons,
              serverCompletedIds
            )
          ) {
            res.status(422).json({ error: 'Server records show all required lessons are not yet completed.' });
            return;
          }
        }

        try {
          await adminDb.collection('certificates').doc(certificateId).set(certificate, { merge: true });
          persistedByServer = true;
        } catch (err) {
          console.error(
            '[ensure-course-certificate] Firestore Admin persistence failed:',
            err instanceof Error ? err.message : 'unknown error'
          );
          persistedByServer = false;
        }
      }

      res.json({ verified: true, persistedByServer, certificate });
    }
  );

  // Authenticated Learner/Staff: Runtime auto-cleanup when YouTube reports a private, deleted, paid, or non-embeddable video
  app.post(
    '/api/learning/report-unavailable-video',
    rateLimit(25, 60_000),
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      const uid = req.user!.uid;
      const isStaffUser =
        req.user!.email?.toLowerCase() === INITIAL_ADMIN_EMAIL ||
        req.user!.admin === true ||
        req.user!.role === 'admin' ||
        req.user!.role === 'partner';

      const { courseId, lessonId, videoId, errorCode } = req.body as {
        courseId?: unknown;
        lessonId?: unknown;
        videoId?: unknown;
        errorCode?: unknown;
      };

      const validDocIdRe = /^[a-zA-Z0-9_-]{1,128}$/;
      const safeCourseId = typeof courseId === 'string' ? courseId.trim() : '';
      const safeLessonId = typeof lessonId === 'string' ? lessonId.trim() : '';
      const safeVideoId = typeof videoId === 'string' ? videoId.trim() : '';
      const numericCode = Number(errorCode);
      const allowedErrorCodes = new Set([100, 101, 150, 152, 153]);

      if (
        !validDocIdRe.test(safeCourseId) ||
        !validDocIdRe.test(safeLessonId) ||
        !safeVideoId ||
        !allowedErrorCodes.has(numericCode)
      ) {
        res.status(400).json({ removed: false, error: 'Invalid unavailable-video report payload.' });
        return;
      }

      if (!adminDb) {
        res.json({ removed: false, reason: 'firestore_unavailable' });
        return;
      }

      const fsHealth = await probeFirestoreHealth();
      if (fsHealth.state !== 'ready') {
        res.json({ removed: false, reason: 'firestore_not_ready' });
        return;
      }

      const lessonRef = adminDb.collection('videos').doc(safeLessonId);
      const lessonSnap = await lessonRef.get().catch(() => null);
      if (!lessonSnap?.exists) {
        res.json({ removed: true, reason: 'already_removed' });
        return;
      }

      const lessonData = (lessonSnap.data() || {}) as Record<string, unknown>;
      if (lessonData.courseId !== safeCourseId || lessonData.videoId !== safeVideoId) {
        res.status(400).json({ removed: false, error: 'Lesson metadata mismatch.' });
        return;
      }

      let confirmedUnplayable = !isPlayableLesson(lessonData as unknown as VideoLesson);

      // Verify against live YouTube Data API when available
      if (!confirmedUnplayable && getYouTubeApiKey()) {
        try {
          const metaMap = await fetchVideosMetadata([safeVideoId]);
          const meta = metaMap.get(safeVideoId);
          if (!isYouTubeVideoPlayable(meta, String(lessonData.title || ''))) {
            confirmedUnplayable = true;
          }
        } catch {
          // If YouTube API is temporarily rate-limited, fall through to reporter check
        }
      }

      const prevReporters = Array.isArray(lessonData.embedErrorReporters)
        ? (lessonData.embedErrorReporters as unknown[]).filter(
            (x): x is string => typeof x === 'string' && x.length > 0
          )
        : [];
      const reporterSet = new Set(prevReporters);
      reporterSet.add(uid);

      // Auto-remove immediately if confirmed unplayable by YouTube/metadata,
      // OR reported as embed-blocked (101/150/152/153) by staff or 2+ distinct learners.
      const shouldRemove =
        confirmedUnplayable ||
        isStaffUser ||
        reporterSet.size >= 2;

      if (!shouldRemove) {
        await lessonRef.set(
          {
            embedErrorReporters: Array.from(reporterSet).slice(-10),
            lastEmbedErrorCode: numericCode,
            lastEmbedErrorAt: new Date().toISOString(),
          },
          { merge: true }
        );
        res.json({
          removed: false,
          reason: 'recorded_pending_confirmation',
          reporterCount: reporterSet.size,
        });
        return;
      }

      // Permanently delete the unplayable lesson and re-index remaining playable lessons
      await lessonRef.delete();

      const remainingSnap = await adminDb
        .collection('videos')
        .where('courseId', '==', safeCourseId)
        .get();
      const kept = remainingSnap.docs
        .map((d) => ({ ref: d.ref, data: d.data() as Record<string, unknown> }))
        .filter((item) => isPlayableLesson(item.data as unknown as VideoLesson))
        .sort((a, b) => Number(a.data.orderIndex || 0) - Number(b.data.orderIndex || 0));

      const toDelete = remainingSnap.docs.filter(
        (d) => !isPlayableLesson(d.data() as unknown as VideoLesson)
      );

      let totalDurationSeconds = 0;
      const nowIso = new Date().toISOString();
      const batch = adminDb.batch();
      for (const badDoc of toDelete) {
        batch.delete(badDoc.ref);
      }
      kept.forEach((item, idx) => {
        totalDurationSeconds += Math.max(0, Number(item.data.durationSeconds || 0));
        if (Number(item.data.orderIndex || 0) !== idx || item.data.isAvailable !== true) {
          batch.set(item.ref, { orderIndex: idx, isAvailable: true }, { merge: true });
        }
      });
      batch.set(
        adminDb.collection('courses').doc(safeCourseId),
        {
          lessonCount: kept.length,
          totalDurationSeconds,
          updatedAt: nowIso,
        },
        { merge: true }
      );
      await batch.commit();

      res.json({
        removed: true,
        reason: confirmedUnplayable ? 'confirmed_unplayable' : 'embed_blocked_removed',
        remainingLessonCount: kept.length,
        removedCount: 1 + toDelete.length,
      });
    }
  );

  // Admin: One-click cleanup of private, deleted, 0:00, or non-embeddable videos across one or all courses
  app.post(
    '/api/admin/courses/:courseId/clean-unavailable',
    rateLimit(15, 60_000),
    requireAuth,
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      if (!adminDb) {
        res.status(503).json({ error: 'Firestore Admin SDK is unavailable.' });
        return;
      }
      const fsHealth = await probeFirestoreHealth();
      if (fsHealth.state !== 'ready') {
        res.status(503).json({ error: 'Firestore Admin is not ready.' });
        return;
      }
      const rawId = String(req.params.courseId || '').trim();
      const targetCourseIds: string[] = [];
      if (rawId === 'all') {
        const allCourses = await adminDb.collection('courses').get();
        for (const docSnap of allCourses.docs) {
          targetCourseIds.push(docSnap.id);
        }
      } else {
        const safeId = sanitizeDocId(rawId);
        if (!safeId) {
          res.status(400).json({ error: 'Invalid courseId.' });
          return;
        }
        targetCourseIds.push(safeId);
      }

      let totalRemoved = 0;
      let coursesCleaned = 0;
      const nowIso = new Date().toISOString();
      const hasYtKey = Boolean(getYouTubeApiKey());

      for (const cid of targetCourseIds) {
        const videosSnap = await adminDb.collection('videos').where('courseId', '==', cid).get();
        if (videosSnap.empty) continue;

        const ytMetaMap = new Map<string, YouTubeVideoMetaItem>();
        if (hasYtKey) {
          const vids = videosSnap.docs
            .map((d) => String(d.data().videoId || ''))
            .filter(Boolean);
          try {
            const fetched = await fetchVideosMetadata(vids);
            for (const [k, v] of fetched.entries()) ytMetaMap.set(k, v);
          } catch {
            // Fall back to local metadata check if YouTube API errors
          }
        }

        const good: Array<{ ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }> = [];
        const bad: Array<FirebaseFirestore.DocumentReference> = [];

        for (const d of videosSnap.docs) {
          const data = d.data() as Record<string, unknown>;
          const vid = String(data.videoId || '');
          const locallyPlayable = isPlayableLesson(data as unknown as VideoLesson);
          const ytOk = !hasYtKey || ytMetaMap.size === 0 || isYouTubeVideoPlayable(ytMetaMap.get(vid), String(data.title || ''));
          if (locallyPlayable && ytOk) {
            good.push({ ref: d.ref, data });
          } else {
            bad.push(d.ref);
          }
        }

        if (bad.length === 0) continue;

        good.sort((a, b) => Number(a.data.orderIndex || 0) - Number(b.data.orderIndex || 0));
        let totalDurationSeconds = 0;
        const ops: Array<
          | { type: 'delete'; ref: FirebaseFirestore.DocumentReference }
          | { type: 'set'; ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }
        > = [];
        for (const ref of bad) {
          ops.push({ type: 'delete', ref });
        }
        good.forEach((item, idx) => {
          totalDurationSeconds += Math.max(0, Number(item.data.durationSeconds || 0));
          ops.push({ type: 'set', ref: item.ref, data: { orderIndex: idx, isAvailable: true } });
        });
        ops.push({
          type: 'set',
          ref: adminDb.collection('courses').doc(cid),
          data: { lessonCount: good.length, totalDurationSeconds, updatedAt: nowIso },
        });

        for (let i = 0; i < ops.length; i += 400) {
          const batch = adminDb.batch();
          for (const op of ops.slice(i, i + 400)) {
            if (op.type === 'delete') batch.delete(op.ref);
            else batch.set(op.ref, op.data, { merge: true });
          }
          await batch.commit();
        }
        totalRemoved += bad.length;
        coursesCleaned += 1;
      }

      res.json({
        success: true,
        coursesScanned: targetCourseIds.length,
        coursesCleaned,
        totalRemoved,
      });
    }
  );

  // Admin: Live Certificate Health Diagnostics for BOTH Courses and Projects
  app.get(
    '/api/admin/certificates/health',
    rateLimit(30, 60_000),
    requireAuth,
    requireAdmin,
    async (_req: AuthedRequest, res: Response) => {
      if (!adminDb) {
        res.status(503).json({ error: 'Firestore Admin SDK is unavailable.' });
        return;
      }
      const fsHealth = await probeFirestoreHealth();
      if (fsHealth.state !== 'ready') {
        res.status(503).json({ error: 'Firestore Admin is not ready.' });
        return;
      }

      const [coursesSnap, videosSnap, certsSnap, settingsSnap] = await Promise.all([
        adminDb.collection('courses').get(),
        adminDb.collection('videos').get(),
        adminDb.collection('certificates').get(),
        adminDb.collection('platformSettings').doc('global').get().catch(() => null),
      ]);

      const settingsData = (settingsSnap?.exists ? settingsSnap.data() : {}) as Record<string, unknown>;
      const projectsCertificatesEnabled = settingsData.enableProjectsCertificates !== false;
      const requiredWatchPercent = Math.max(
        10,
        Math.min(100, Number(settingsData.requiredWatchPercent || 100))
      );

      const videosByCourse = new Map<string, VideoLesson[]>();
      for (const v of videosSnap.docs) {
        const data = v.data() as VideoLesson;
        if (!data.courseId) continue;
        const arr = videosByCourse.get(data.courseId) || [];
        arr.push(data);
        videosByCourse.set(data.courseId, arr);
      }

      const certsByCourse = new Map<string, number>();
      let courseCertificatesIssued = 0;
      let projectCertificatesIssued = 0;
      let revokedCertificates = 0;
      for (const c of certsSnap.docs) {
        const data = c.data() as Record<string, unknown>;
        if (data.revoked) {
          revokedCertificates += 1;
          continue;
        }
        const cid = String(data.courseId || '');
        if (cid) certsByCourse.set(cid, (certsByCourse.get(cid) || 0) + 1);
        if (data.certificateType === 'project' || cid.startsWith('proj_')) {
          projectCertificatesIssued += 1;
        } else {
          courseCertificatesIssued += 1;
        }
      }

      let totalCourses = 0;
      let totalProjects = 0;
      let coursesReady = 0;
      let projectsReady = 0;
      let coursesWithBlockedVideos = 0;
      let projectsWithBlockedVideos = 0;

      const tracks = coursesSnap.docs.map((docSnap) => {
        const c: Record<string, unknown> & { id: string } = {
          ...(docSnap.data() as Record<string, unknown>),
          id: docSnap.id,
        };
        const isProj = isProjectCourse(c as { id: string; courseType?: 'course' | 'project' });
        const trackLessons = videosByCourse.get(c.id) || [];
        const playable = filterPlayableLessons(trackLessons);
        const unavailable = trackLessons.filter((l) => !isPlayableLesson(l));
        const issued = certsByCourse.get(c.id) || 0;
        const enabledForTrack = isProj ? projectsCertificatesEnabled : true;
        const readyForCertificates =
          enabledForTrack && c.status === 'published' && playable.length > 0;

        if (isProj) {
          totalProjects += 1;
          if (readyForCertificates) projectsReady += 1;
          if (unavailable.length > 0) projectsWithBlockedVideos += 1;
        } else {
          totalCourses += 1;
          if (readyForCertificates) coursesReady += 1;
          if (unavailable.length > 0) coursesWithBlockedVideos += 1;
        }

        return {
          id: c.id,
          title: String(c.title || c.id),
          trackType: isProj ? ('project' as const) : ('course' as const),
          status: String(c.status || 'draft'),
          totalLessons: trackLessons.length,
          playableLessons: playable.length,
          unavailableLessons: unavailable.length,
          unavailableSampleTitles: unavailable.slice(0, 3).map((l) => String(l.title || 'Unavailable')),
          certificatesIssued: issued,
          readyForCertificates,
          issues: [
            ...(c.status !== 'published' ? ['not_published'] : []),
            ...(playable.length === 0 ? ['no_playable_lessons'] : []),
            ...(unavailable.length > 0 ? ['has_unavailable_videos'] : []),
            ...(!enabledForTrack ? ['project_certificates_disabled'] : []),
          ],
        };
      });

      res.json({
        checkedAt: new Date().toISOString(),
        firestoreReady: true,
        coursesCertificatesEnabled: true,
        projectsCertificatesEnabled,
        requiredWatchPercent,
        summary: {
          totalCourses,
          totalProjects,
          coursesReady,
          projectsReady,
          coursesWithBlockedVideos,
          projectsWithBlockedVideos,
          totalCertificatesIssued: courseCertificatesIssued + projectCertificatesIssued,
          courseCertificatesIssued,
          projectCertificatesIssued,
          revokedCertificates,
        },
        tracks,
      });
    }
  );

  // Admin: End-to-end self-test verifying Course & Project certificate generation + Firestore round-trip
  app.post(
    '/api/admin/certificates/test',
    rateLimit(10, 60_000),
    requireAuth,
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      if (!adminDb) {
        res.status(503).json({ ok: false, error: 'Firestore Admin SDK is unavailable.' });
        return;
      }
      const fsHealth = await probeFirestoreHealth();
      if (fsHealth.state !== 'ready') {
        res.status(503).json({ ok: false, error: 'Firestore Admin is not ready.' });
        return;
      }

      const [coursesSnap, videosSnap, settingsSnap] = await Promise.all([
        adminDb.collection('courses').get(),
        adminDb.collection('videos').get(),
        adminDb.collection('platformSettings').doc('global').get().catch(() => null),
      ]);
      const settingsData = (settingsSnap?.exists ? settingsSnap.data() : {}) as Record<string, unknown>;
      const projectsCertificatesEnabled = settingsData.enableProjectsCertificates !== false;

      const videosByCourse = new Map<string, VideoLesson[]>();
      for (const v of videosSnap.docs) {
        const data = v.data() as VideoLesson;
        if (!data.courseId) continue;
        const arr = videosByCourse.get(data.courseId) || [];
        arr.push(data);
        videosByCourse.set(data.courseId, arr);
      }

      const published = coursesSnap.docs
        .map(
          (d): Record<string, unknown> & { id: string } => ({
            ...(d.data() as Record<string, unknown>),
            id: d.id,
          })
        )
        .filter((c) => c.status === 'published');

      const sampleCourse = published.find(
        (c) => !isProjectCourse(c as { id: string; courseType?: 'course' | 'project' })
      );
      const sampleProject = published.find((c) =>
        isProjectCourse(c as { id: string; courseType?: 'course' | 'project' })
      );

      const testEligibility = (
        track: (Record<string, unknown> & { id: string }) | undefined,
        trackType: 'course' | 'project'
      ) => {
        if (!track) {
          return {
            passed: false,
            trackType,
            reason: `No published ${trackType} found in catalog.`,
          };
        }
        const trackLessons = videosByCourse.get(track.id) || [];
        const playable = filterPlayableLessons(trackLessons);
        const blocked = trackLessons.length - playable.length;
        if (playable.length === 0) {
          return {
            passed: false,
            trackType,
            trackId: track.id,
            title: String(track.title || track.id),
            reason: `Published ${trackType} has 0 playable lessons.`,
          };
        }
        if (trackType === 'project' && !projectsCertificatesEnabled) {
          return {
            passed: false,
            trackType,
            trackId: track.id,
            title: String(track.title || track.id),
            reason: 'Project certificates are disabled in Platform Settings.',
          };
        }
        const eligible = isEligibleForCourseCertificate(
          'course',
          { status: 'published' },
          trackLessons,
          playable.map((l) => l.id)
        );
        const previewCertId = generateCertificateId(track.id, req.user!.uid);
        return {
          passed: eligible,
          trackType,
          trackId: track.id,
          title: String(track.title || track.id),
          playableLessons: playable.length,
          blockedLessons: blocked,
          previewCertificateId: previewCertId,
          reason: eligible
            ? blocked > 0
              ? `Eligible (auto-ignoring ${blocked} unavailable video(s)).`
              : 'Ready and verified.'
            : 'Eligibility check returned false.',
        };
      };

      const courseCheck = testEligibility(sampleCourse, 'course');
      const projectCheck = testEligibility(sampleProject, 'project');

      // Real Firestore write -> read -> delete round-trip check
      const diagId = `SKQ-DIAG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      let roundTripPassed = false;
      let roundTripError: string | null = null;
      try {
        const ref = adminDb.collection('certificates').doc(diagId);
        await ref.set({
          certificateId: diagId,
          userId: req.user!.uid,
          studentName: 'SKILLIQ Admin Diagnostic',
          courseId: 'diagnostic_check',
          courseTitle: 'Certificate System Self-Test',
          creatorName: 'SKILLIQ',
          certificateType: 'course',
          issuedAt: new Date().toISOString(),
          revoked: true,
          diagnostic: true,
        });
        const snap = await ref.get();
        roundTripPassed = snap.exists && snap.data()?.certificateId === diagId;
        await ref.delete();
      } catch (err) {
        roundTripError = err instanceof Error ? err.message : 'Firestore write/read failed';
      }

      const ok = courseCheck.passed && projectCheck.passed && roundTripPassed;
      res.json({
        ok,
        testedAt: new Date().toISOString(),
        courseCheck,
        projectCheck,
        firestoreRoundTrip: {
          passed: roundTripPassed,
          error: roundTripError,
        },
      });
    }
  );

  // Admin: Set Firebase Custom Claims for RBAC (Partner or Student only; Admin is locked to skilliq1337@gmail.com)
  app.post(
    '/api/admin/set-role',
    rateLimit(15, 60_000),
    requireAuth,
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const { targetUid, role } = req.body as { targetUid?: unknown; role?: unknown };
      if (
        typeof targetUid !== 'string' ||
        !/^[a-zA-Z0-9_-]{6,128}$/.test(targetUid) ||
        (role !== 'partner' && role !== 'student')
      ) {
        res.status(400).json({
          error: `Only '${INITIAL_ADMIN_EMAIL}' can hold the Admin role. Assignable roles are 'partner' or 'student'.`,
        });
        return;
      }
      if (targetUid === req.user!.uid) {
        res.status(403).json({ error: 'Primary Admin role cannot be modified.' });
        return;
      }
      try {
        if (!adminAuth || !adminDb) {
          throw new Error('Firebase Admin SDK is unavailable');
        }
        const targetRecord = await adminAuth.getUser(targetUid);
        if (targetRecord.email?.toLowerCase() === INITIAL_ADMIN_EMAIL) {
          res.status(403).json({ error: 'Primary Admin role cannot be modified.' });
          return;
        }
        await adminAuth.setCustomUserClaims(targetUid, {
          admin: false,
          role,
        });
        await adminDb.collection('roles').doc(targetUid).set({
          uid: targetUid,
          role,
          grantedBy: req.user!.uid,
          updatedAt: new Date().toISOString(),
        });
        await adminDb.collection('users').doc(targetUid).set(
          {
            role,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        res.json({ success: true, targetUid, role });
      } catch (err) {
        console.error(
          '[set-role] Admin SDK role update failed:',
          err instanceof Error ? err.message : 'unknown error'
        );
        res.status(503).json({
          error: 'Server-side role claim update requires IAM permissions (roles/firebaseauth.admin & roles/datastore.user).',
        });
      }
    }
  );

  // Public Certificate Verification
  app.get('/api/certificates/verify/:certificateId', rateLimit(60, 60_000), async (req, res) => {
    const certificateId = req.params.certificateId?.trim();
    if (!certificateId || !/^[a-zA-Z0-9_-]{6,64}$/.test(certificateId)) {
      res.status(400).json({ error: 'Invalid certificate ID format' });
      return;
    }
    try {
      if (!adminDb) {
        throw new Error('FIRESTORE_UNAVAILABLE');
      }
      const fsHealth = await probeFirestoreHealth();
      if (fsHealth.state !== 'ready') {
        res.status(503).json({
          valid: false,
          error: 'Server lookup unavailable without Firestore IAM; client verification will check Firestore directly.',
        });
        return;
      }
      const snap = await adminDb.collection('certificates').doc(certificateId).get();
      if (!snap.exists) {
        res.status(404).json({ valid: false, error: 'Certificate not found' });
        return;
      }
      const data = snap.data() as Record<string, unknown> | undefined;
      const publicCertificate = data
        ? {
            certificateId: typeof data.certificateId === 'string' ? data.certificateId : certificateId,
            studentName: typeof data.studentName === 'string' ? data.studentName : '',
            courseId: typeof data.courseId === 'string' ? data.courseId : '',
            courseTitle: typeof data.courseTitle === 'string' ? data.courseTitle : '',
            creatorName: typeof data.creatorName === 'string' ? data.creatorName : '',
            certificateType: data.certificateType === 'project' ? 'project' : 'course',
            issuedAt: typeof data.issuedAt === 'string' ? data.issuedAt : '',
            revoked: Boolean(data.revoked),
          }
        : null;
      res.json({ valid: !data?.revoked, certificate: publicCertificate });
    } catch (err) {
      if (isFirestorePermissionOrAuthError(err)) {
        recordFirestoreError(err);
      }
      res.status(503).json({
        valid: false,
        error: 'Server lookup unavailable without Firestore IAM; client verification will check Firestore directly.',
      });
    }
  });

  // Permanent Release Alias Manifest & Download Redirects (/downloads/<channel>/<platform>-<arch>)
  app.get('/downloads/:channel/manifest.json', rateLimit(60, 60_000), async (req, res) => {
    const channel = typeof req.params.channel === 'string' ? req.params.channel.trim().toLowerCase() : '';
    if (!isReleaseAliasChannel(channel)) {
      res.status(400).json({ error: 'Invalid release channel. Expected latest, beta, or alpha.' });
      return;
    }
    const repository =
      process.env.GITHUB_OWNER && process.env.GITHUB_REPO
        ? `${process.env.GITHUB_OWNER}/${process.env.GITHUB_REPO}`
        : undefined;
    const manifest = await loadChannelReleaseManifest(channel, {
      repository,
      localManifestDir: process.env.SKILLIQ_CHANNEL_MANIFEST_DIR,
    });
    if (!manifest) {
      res.status(404).json({
        available: false,
        channel,
        error: `No published release manifest found for channel "${channel}".`,
      });
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.json(manifest);
  });

  app.get('/downloads/:channel/:target', rateLimit(60, 60_000), async (req, res) => {
    const repository =
      process.env.GITHUB_OWNER && process.env.GITHUB_REPO
        ? `${process.env.GITHUB_OWNER}/${process.env.GITHUB_REPO}`
        : undefined;
    const resolution = await resolvePermanentDownloadRequest(req.params.channel, req.params.target, {
      repository,
      localManifestDir: process.env.SKILLIQ_CHANNEL_MANIFEST_DIR,
    });
    if (!resolution.ok) {
      res.status(resolution.status).json({
        available: false,
        error: resolution.error,
      });
      return;
    }
    if (req.query.format === 'json') {
      res.setHeader('Cache-Control', 'no-cache');
      res.json({ available: true, ...resolution.entry });
      return;
    }
    if (!isTrustedReleaseDownloadUrl(resolution.entry.downloadUrl)) {
      res.status(502).json({
        available: false,
        error: 'Blocked untrusted release download redirect URL.',
      });
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.redirect(302, resolution.entry.downloadUrl);
  });

  // Mount Vite middleware in local dev only, static Web App if enabled+built, or clean API-only/serverless fallback
  if (isServerless || process.env.NODE_ENV === 'production') {
    if (serveWebApp) {
      app.use(
        express.static(distPath, {
          setHeaders: (res, filePath) => {
            const normalized = filePath.replace(/\\/g, '/');
            if (normalized.includes('/assets/')) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (normalized.includes('/img/') || normalized.includes('/src/assets/')) {
              res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
            } else if (
              normalized.endsWith('/index.html') ||
              normalized.endsWith('/sw.js') ||
              normalized.endsWith('/version.json')
            ) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distPath, 'index.html'));
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({
          service: 'SKILLIQ API',
          status: 'ok',
          mode: isServerless ? 'vercel-serverless' : 'api-only',
          health: '/api/health',
        });
      });
      app.use((_req, res) => {
        res.status(404).json({ error: 'Not found' });
      });
    }
  } else {
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.APP_URL) ||
      Boolean(process.env.K_SERVICE);
    const viteModuleName = 'vite';
    const { createServer: createViteServer } = (await import(viteModuleName)) as typeof import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : options.httpServer ? { server: options.httpServer } : true,
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });

    if (disableHmr) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) {
            next();
            return;
          }
          const patched = result.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            'void 0;'
          );
          res.type('application/javascript').send(patched);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  }

  // Global production JSON error handler so malformed payloads or unexpected exceptions never leak stack traces
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const typedErr = err as { type?: string; status?: number; message?: string } | null;
    if (typedErr?.type === 'entity.too.large' || typedErr?.status === 413) {
      res.status(413).json({ error: 'Request payload too large' });
      return;
    }
    if (err instanceof SyntaxError && typedErr?.status === 400) {
      res.status(400).json({ error: 'Invalid JSON request body' });
      return;
    }
    console.error(
      '[server] Unhandled request error:',
      err instanceof Error ? err.message : 'unknown error'
    );
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return app;
}

export async function startStandaloneServer(): Promise<{
  app: express.Express;
  httpServer: http.Server;
}> {
  const httpServer = http.createServer();
  const app = await createBackendApp({ serverless: false, httpServer });
  httpServer.on('request', app);

  // Tune HTTP keep-alive above load-balancer idle timeouts to avoid 502 connection reset races
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;

  let startupSyncTimeout: NodeJS.Timeout | null = null;
  let periodicSyncInterval: NodeJS.Timeout | null = null;

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}; shutting down SKILLIQ server gracefully...`);
    if (startupSyncTimeout) clearTimeout(startupSyncTimeout);
    if (periodicSyncInterval) clearInterval(periodicSyncInterval);
    httpServer.close(() => {
      process.exit(0);
    });
    (setTimeout(() => process.exit(1), 8000) as unknown as NodeJS.Timeout).unref?.();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  const distPath = path.resolve(__dirname, 'dist');
  const serveWebApp =
    process.env.NODE_ENV === 'production'
      ? process.env.SERVE_WEB_APP !== 'false' && fs.existsSync(path.join(distPath, 'index.html'))
      : true;

  httpServer.listen(PORT, '0.0.0.0', () => {
    if (process.env.NODE_ENV === 'production' && !HAS_PERSISTENT_SESSION_SECRET) {
      console.warn(
        '[server] SESSION_SECRET is unset or shorter than 32 characters; using an ephemeral per-instance receipt key.'
      );
    }
    console.log(
      `SKILLIQ API server listening on port ${PORT} (env=${process.env.NODE_ENV || 'development'}, mode=${serveWebApp ? 'web+api' : 'api-only'}, project=${FIREBASE_PROJECT_ID}, credentials=${adminCredentialSource}, youtube=${Boolean(getYouTubeApiKey())}, desktopOAuth=${isGoogleDesktopOAuthConfigured()}, sessionSecret=${HAS_PERSISTENT_SESSION_SECRET})`
    );

    // Automatic background YouTube catalog sync (playlists, lessons, views, likes, comments, creators)
    if (getYouTubeApiKey() && adminDb && process.env.DISABLE_AUTO_YT_SYNC !== 'true') {
      const syncTimeout = setTimeout(() => {
        void runAutomaticYouTubeCatalogSync({ force: false });
      }, 30_000) as unknown as NodeJS.Timeout;
      syncTimeout.unref?.();
      startupSyncTimeout = syncTimeout;
      const syncInterval = setInterval(() => {
        void runAutomaticYouTubeCatalogSync({ force: false });
      }, AUTO_SYNC_INTERVAL_MS) as unknown as NodeJS.Timeout;
      syncInterval.unref?.();
      periodicSyncInterval = syncInterval;
    }
  });

  return { app, httpServer };
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectServerRun =
  !process.env.VERCEL &&
  !process.env.VITEST &&
  Boolean(invokedPath) &&
  (path.resolve(__filename) === invokedPath ||
    path.basename(invokedPath) === 'server.ts' ||
    path.basename(invokedPath) === 'server.mjs' ||
    path.basename(invokedPath) === 'server.js');

if (isDirectServerRun) {
  void startStandaloneServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
