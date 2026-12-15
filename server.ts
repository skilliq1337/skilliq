import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { cert, getApp, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import {
  calculateLevelFromXp,
  calculateWatchedPercentage,
  calculateWatchedSeconds,
  canCompleteLesson,
  generateCertificateId,
  isEligibleForCourseCertificate,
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
import { isReleaseAliasChannel } from './packages/release-contracts/src/index.ts';
import {
  getChangelogEntryForVersion,
  getLatestChangelogEntry,
} from './src/shared/changelog.ts';
import type {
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
        timeoutId = setTimeout(() => reject(new Error('FIRESTORE_HEALTH_TIMEOUT')), 4000);
        timeoutId.unref?.();
      }),
    ]);
    firestoreHealthCache = {
      connected: true,
      state: 'ready',
      checkedAtMs: now,
    };
  } catch (err) {
    const rawMsg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
    let state: FirestoreHealthState = 'unavailable';
    if (
      rawMsg.includes('default credentials') ||
      rawMsg.includes('could not load') ||
      rawMsg.includes('unable to detect')
    ) {
      state = 'credentials_missing';
    } else if (rawMsg.includes('permission_denied') || rawMsg.includes('missing or insufficient permissions')) {
      state = 'permission_denied';
    }
    firestoreHealthCache = {
      connected: false,
      state,
      checkedAtMs: now,
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  return firestoreHealthCache;
}

// In-memory YouTube metadata TTL cache (15 minutes) to conserve API quota
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}
const ytCache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 15 * 60 * 1000;

function getCached<T>(key: string): T | null {
  const entry = ytCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    ytCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T): void {
  if (ytCache.size > 200) {
    const firstKey = ytCache.keys().next().value;
    if (firstKey) ytCache.delete(firstKey);
  }
  ytCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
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

async function fetchYouTubeJson<T>(endpoint: string, params: Record<string, string>): Promise<T> {
  const apiKey = getYouTubeApiKey();
  if (!apiKey) {
    throw new Error('YOUTUBE_API_KEY_MISSING');
  }
  const url = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  url.searchParams.set('key', apiKey);

  const response = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    console.error(`[youtube-api] Upstream error ${response.status} on ${endpoint}:`, bodyText.slice(0, 200));
    throw new Error(`YouTube API request failed (status ${response.status})`);
  }
  return (await response.json()) as T;
}

async function fetchChannelDetails(channelId: string) {
  const cacheKey = `channel:${channelId}`;
  const cached = getCached<YouTubeVideoImportResult['channel']>(cacheKey);
  if (cached) return cached;

  interface ChannelApiResponse {
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        description?: string;
        thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } };
      };
      statistics?: {
        subscriberCount?: string;
        hiddenSubscriberCount?: boolean;
        videoCount?: string;
      };
    }>;
  }

  const data = await fetchYouTubeJson<ChannelApiResponse>('channels', {
    part: 'snippet,statistics',
    id: channelId,
  });

  const item = data.items?.[0];
  if (!item) {
    throw new Error('YouTube channel not found');
  }

  const hiddenSubs = Boolean(item.statistics?.hiddenSubscriberCount) || !item.statistics?.subscriberCount;
  const channel: YouTubeVideoImportResult['channel'] = {
    channelId: item.id,
    channelName: item.snippet?.title || 'YouTube Creator',
    description: item.snippet?.description || '',
    thumbnailUrl:
      item.snippet?.thumbnails?.high?.url ||
      item.snippet?.thumbnails?.medium?.url ||
      item.snippet?.thumbnails?.default?.url ||
      '',
    subscriberCount: hiddenSubs ? null : Number(item.statistics?.subscriberCount || 0),
    subscriberCountHidden: hiddenSubs,
    videoCount: item.statistics?.videoCount ? Number(item.statistics.videoCount) : null,
    channelUrl: `https://www.youtube.com/channel/${encodeURIComponent(item.id)}`,
    syncedAt: new Date().toISOString(),
  };

  setCached(cacheKey, channel);
  return channel;
}

async function fetchVideosMetadata(videoIds: string[]) {
  interface VideosApiResponse {
    items?: Array<{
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
      contentDetails?: { duration?: string };
      statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
      status?: { privacyStatus?: string };
    }>;
  }

  const map = new Map<string, NonNullable<VideosApiResponse['items']>[number]>();
  for (let i = 0; i < videoIds.length; i += 50) {
    const chunk = videoIds.slice(i, i + 50);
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

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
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
        res.json(parsed);
        return;
      }
    } catch {
      // Fall back to package.json + shared changelog
    }
    let pkgVersion = '1.0.2';
    try {
      const pkg = JSON.parse(
        fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')
      ) as { version?: unknown };
      if (typeof pkg.version === 'string' && pkg.version.trim()) {
        pkgVersion = pkg.version.trim();
      }
    } catch {
      // Keep default version fallback
    }
    const buildId = (
      process.env.VERCEL_GIT_COMMIT_SHA ||
      process.env.GITHUB_SHA ||
      pkgVersion
    ).trim();
    res.json({
      version: pkgVersion,
      buildId,
      whatsNew: getChangelogEntryForVersion(pkgVersion) || getLatestChangelogEntry(),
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

        interface PlaylistItemsResponse {
          nextPageToken?: string;
          items?: Array<{
            snippet?: {
              position?: number;
              title?: string;
              description?: string;
              resourceId?: { videoId?: string };
              thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
            };
          }>;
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
          const itemsRes = await fetchYouTubeJson<PlaylistItemsResponse>('playlistItems', params);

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
        } while (pageToken && pageCount < 4);

        const [channel, videoDetailsMap] = await Promise.all([
          fetchChannelDetails(playlistItem.snippet.channelId),
          fetchVideosMetadata(orderedItems.map((i) => i.videoId)),
        ]);

        const videos: YouTubePlaylistImportResult['videos'] = orderedItems.map((entry, idx) => {
          const meta = videoDetailsMap.get(entry.videoId);
          const isAvailable =
            Boolean(meta) &&
            meta?.status?.privacyStatus !== 'private' &&
            entry.title !== 'Deleted video' &&
            entry.title !== 'Private video';

          return {
            videoId: entry.videoId,
            orderIndex: idx,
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
            isAvailable,
          };
        });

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
            itemCount: playlistItem.contentDetails?.itemCount ?? videos.length,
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

  // Public cached YouTube statistics lookup for Home sliders (views, likes, comments)
  app.post(
    '/api/youtube/public-stats',
    rateLimit(30, 60_000),
    async (req: Request, res: Response) => {
      const body = req.body as { videoIds?: unknown; playlistIds?: unknown };
      const rawVideoIds = Array.isArray(body?.videoIds)
        ? body.videoIds
            .filter((v): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(v))
            .slice(0, 15)
        : [];
      const rawPlaylistIds = Array.isArray(body?.playlistIds)
        ? body.playlistIds
            .filter((p): p is string => typeof p === 'string' && /^[a-zA-Z0-9_-]{10,64}$/.test(p))
            .slice(0, 12)
        : [];

      const response: YouTubePublicStatsResponse = {
        videos: {},
        playlists: {},
      };

      if (!getYouTubeApiKey() || (rawVideoIds.length === 0 && rawPlaylistIds.length === 0)) {
        res.json(response);
        return;
      }

      try {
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
          const vMap = await fetchVideosMetadata(uncachedVideoIds);
          for (const vid of uncachedVideoIds) {
            const meta = vMap.get(vid);
            const item: YouTubePublicStatsItem = {
              viewCount: meta?.statistics?.viewCount ? Number(meta.statistics.viewCount) : null,
              likeCount: meta?.statistics?.likeCount ? Number(meta.statistics.likeCount) : null,
              commentCount: meta?.statistics?.commentCount ? Number(meta.statistics.commentCount) : null,
            };
            setCached(`pubstats:v:${vid}`, item);
            response.videos[vid] = item;
          }
        }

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
          interface PlItemsRes {
            items?: Array<{ snippet?: { resourceId?: { videoId?: string } } }>;
          }
          const playlistVideoMap = new Map<string, string[]>();
          const allPlVideoIds = new Set<string>();

          await Promise.all(
            uncachedPlaylists.map(async (pid) => {
              try {
                const itemsRes = await fetchYouTubeJson<PlItemsRes>('playlistItems', {
                  part: 'snippet',
                  playlistId: pid,
                  maxResults: '50',
                });
                const vids = (itemsRes.items || [])
                  .map((i) => i.snippet?.resourceId?.videoId)
                  .filter((id): id is string => Boolean(id));
                playlistVideoMap.set(pid, vids);
                vids.forEach((v) => allPlVideoIds.add(v));
              } catch {
                playlistVideoMap.set(pid, []);
              }
            })
          );

          const metaMap =
            allPlVideoIds.size > 0 ? await fetchVideosMetadata(Array.from(allPlVideoIds)) : new Map();

          for (const pid of uncachedPlaylists) {
            const vids = playlistVideoMap.get(pid) || [];
            let viewsSum = 0;
            let hasViews = false;
            let likesSum = 0;
            let hasLikes = false;
            let commentsSum = 0;
            let hasComments = false;

            for (const vid of vids) {
              const st = metaMap.get(vid)?.statistics;
              if (st?.viewCount !== undefined) {
                viewsSum += Number(st.viewCount);
                hasViews = true;
              }
              if (st?.likeCount !== undefined) {
                likesSum += Number(st.likeCount);
                hasLikes = true;
              }
              if (st?.commentCount !== undefined) {
                commentsSum += Number(st.commentCount);
                hasComments = true;
              }
            }

            const item: YouTubePublicStatsItem = {
              viewCount: hasViews ? viewsSum : null,
              likeCount: hasLikes ? likesSum : null,
              commentCount: hasComments ? commentsSum : null,
            };
            setCached(`pubstats:p:${pid}`, item);
            response.playlists[pid] = item;
          }
        }

        res.json(response);
      } catch {
        res.json(response);
      }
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

        const payload: YouTubeVideoDetailsResponse = { stats, channel, comments };
        setCached(cacheKey, payload);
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
      try {
        if (!adminDb) {
          throw new Error('FIRESTORE_UNAVAILABLE');
        }
        await adminDb.collection('contactMessages').doc(id).set(contactMessage);
        persistedByServer = true;
      } catch {
        persistedByServer = false;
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

        const [authCourseSnap, authLessonSnap, authSettingsSnap, authCourseProgSnap, authCourseVideosSnap] =
          await Promise.all([
            adminDb.collection('courses').doc(safeCourseId).get().catch(() => null),
            adminDb.collection('videos').doc(safeLessonId).get().catch(() => null),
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

        const authDur = Number(authLessonData.durationSeconds || 0);
        if (Number.isFinite(authDur) && authDur > 0) {
          effectiveDurationSeconds = authDur;
          watchedSeconds = calculateWatchedSeconds(watchedIntervals, effectiveDurationSeconds);
          watchedPercent = calculateWatchedPercentage(watchedIntervals, effectiveDurationSeconds);
        }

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
          .find((l) => l.isAvailable !== false && !completedSet.has(l.id));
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

          const availableCount = effectiveSorted.filter((l) => l.isAvailable !== false).length || 1;
          const courseProgressPct = Math.min(
            100,
            Math.round((updatedCompletedIds.length / availableCount) * 100)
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

  // Admin: Set Firebase Custom Claims for RBAC (Partner or Student only; Admin is locked to skilliq1337@gmail.com)
  app.post(
    '/api/admin/set-role',
    rateLimit(15, 60_000),
    requireAuth,
    requireAdmin,
    async (req: AuthedRequest, res: Response) => {
      const { targetUid, role } = req.body as { targetUid?: unknown; role?: unknown };
      if (typeof targetUid !== 'string' || (role !== 'partner' && role !== 'student')) {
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
    } catch {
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
    res.setHeader('Cache-Control', 'no-cache');
    res.redirect(302, resolution.entry.downloadUrl);
  });

  // Mount Vite middleware in local dev only, static Web App if enabled+built, or clean API-only/serverless fallback
  if (isServerless || process.env.NODE_ENV === 'production') {
    if (serveWebApp) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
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

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}; shutting down SKILLIQ server gracefully...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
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
