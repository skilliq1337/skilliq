import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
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

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const FIREBASE_PROJECT_ID = process.env.VITE_FIREBASE_PROJECT_ID || 'skilliq1337school';
const INITIAL_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'skilliq1337@gmail.com').toLowerCase();
const RECEIPT_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// Initialize Firebase Admin once (verifyIdToken works without IAM; Firestore/setCustomUserClaims require IAM)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: FIREBASE_PROJECT_ID,
    });
const adminAuth = getAuth(adminApp);
const adminDb = getFirestore(adminApp);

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

// Sliding-window rate limiter per IP
const rateBuckets = new Map<string, number[]>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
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
  });
  if (!response.ok) {
    const bodyText = await response.text();
    throw new Error(`YouTube API error (${response.status}): ${bodyText.slice(0, 200)}`);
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
    throw new Error(`YouTube channel not found: ${channelId}`);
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

async function createApp(): Promise<express.Express> {
  const app = express();

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use('/api', (req, res, next) => {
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
      isDev: process.env.NODE_ENV !== 'production',
      appUrl: process.env.APP_URL,
      extraAllowedOrigins: process.env.CORS_ALLOWED_ORIGINS,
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

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      projectId: FIREBASE_PROJECT_ID,
      youtubeConfigured: Boolean(getYouTubeApiKey()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/youtube/status', (_req, res) => {
    res.json({
      configured: Boolean(getYouTubeApiKey()),
    });
  });

  // Electron Desktop: Server-assisted Google OAuth PKCE code exchange (keeps client_secret server-side)
  app.post(
    '/api/auth/google/desktop-exchange',
    rateLimit(15, 60_000),
    async (req: Request, res: Response) => {
      const clientId = (
        process.env.GOOGLE_OAUTH_CLIENT_ID ||
        process.env.VITE_GOOGLE_OAUTH_CLIENT_ID ||
        ''
      ).trim();
      const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();

      if (!isValidGoogleClientId(clientId) || !clientSecret) {
        res.status(503).json({
          error:
            'Google Desktop OAuth is not configured on the server (set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET).',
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
        });

        const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
          id_token?: string;
          access_token?: string;
          expires_in?: number;
          error?: string;
          error_description?: string;
        };

        if (!tokenRes.ok || !tokenJson.id_token) {
          res.status(401).json({
            error: tokenJson.error_description || tokenJson.error || 'Google OAuth exchange failed',
          });
          return;
        }

        // Verify Google ID token signature & audience against Google's tokeninfo endpoint
        const infoUrl = new URL('https://oauth2.googleapis.com/tokeninfo');
        infoUrl.searchParams.set('id_token', tokenJson.id_token);
        const infoRes = await fetch(infoUrl.toString(), {
          headers: { Accept: 'application/json' },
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
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to complete Google OAuth exchange',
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
        const message = err instanceof Error ? err.message : 'Failed to fetch YouTube playlist';
        if (message === 'YOUTUBE_API_KEY_MISSING') {
          res.status(503).json({
            error: 'YOUTUBE_API_KEY is not configured on the server. Add it to your environment secrets.',
            code: 'YOUTUBE_API_KEY_MISSING',
          });
          return;
        }
        res.status(502).json({ error: message });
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
        const message = err instanceof Error ? err.message : 'Failed to fetch YouTube video';
        if (message === 'YOUTUBE_API_KEY_MISSING') {
          res.status(503).json({
            error: 'YOUTUBE_API_KEY is not configured on the server.',
            code: 'YOUTUBE_API_KEY_MISSING',
          });
          return;
        }
        res.status(502).json({ error: message });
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
      const body = req.body as Record<string, unknown>;
      const itemType = body.itemType === 'masterclass' ? 'masterclass' : 'course';
      const allowedIssues = ['broken_video', 'broken_link', 'audio_subtitles', 'wrong_order', 'other'];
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

      if (!courseTitle || !lessonTitle || !videoId) {
        res.status(400).json({ error: 'Missing required report metadata' });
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
        ...(typeof body.courseId === 'string' && body.courseId ? { courseId: body.courseId.slice(0, 128) } : {}),
        courseTitle,
        ...(typeof body.lessonId === 'string' && body.lessonId ? { lessonId: body.lessonId.slice(0, 128) } : {}),
        lessonTitle,
        videoId,
        ...(typeof body.channelId === 'string' && body.channelId ? { channelId: body.channelId.slice(0, 128) } : {}),
        ...(typeof body.channelName === 'string' && body.channelName ? { channelName: body.channelName.slice(0, 160) } : {}),
        issueType,
        description,
        status: 'open' as const,
        createdAt: now,
        updatedAt: now,
      };

      let persistedByServer = false;
      try {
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
      const body = req.body as Record<string, unknown>;
      const senderName =
        typeof body.senderName === 'string' ? body.senderName.trim().slice(0, 120) : '';
      const senderEmail =
        typeof body.senderEmail === 'string' ? body.senderEmail.trim().slice(0, 254) : '';
      const message =
        typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : '';
      const allowedTopics = ['general', 'creator', 'copyright', 'technical'];
      const topic =
        typeof body.topic === 'string' && allowedTopics.includes(body.topic)
          ? (body.topic as 'general' | 'creator' | 'copyright' | 'technical')
          : 'general';

      if (senderName.length < 1 || senderEmail.length < 3 || !senderEmail.includes('@') || message.length < 2) {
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

      if (
        typeof courseId !== 'string' ||
        typeof lessonId !== 'string' ||
        typeof durationSeconds !== 'number' ||
        !Array.isArray(watchedIntervals) ||
        !Array.isArray(orderedLessons)
      ) {
        res.status(400).json({ error: 'Invalid lesson completion payload' });
        return;
      }

      // 1. Validate sequential prerequisite on server
      const sorted = [...orderedLessons].sort((a, b) => a.orderIndex - b.orderIndex);
      const targetIndex = sorted.findIndex((l) => l.id === lessonId);
      if (targetIndex === -1) {
        res.status(404).json({ error: 'Lesson not found in course syllabus' });
        return;
      }

      const completedSet = new Set(Array.isArray(alreadyCompletedLessonIds) ? alreadyCompletedLessonIds : []);
      const priorIncomplete = sorted
        .slice(0, targetIndex)
        .find((l) => l.isAvailable && !completedSet.has(l.id));
      if (priorIncomplete) {
        res.status(409).json({
          error: `Sequential lock active: complete "${priorIncomplete.title}" first.`,
        });
        return;
      }

      // 2. Validate watched intervals against requiredWatchPercent
      const safeRequired = Math.max(10, Math.min(100, Number(requiredWatchPercent || 100)));
      const watchedSeconds = calculateWatchedSeconds(watchedIntervals, durationSeconds);
      const watchedPercent = calculateWatchedPercentage(watchedIntervals, durationSeconds);

      if (!canCompleteLesson(watchedPercent, safeRequired)) {
        res.status(422).json({
          error: `Watch at least ${safeRequired}% of the lesson before completing (${watchedPercent}% verified).`,
          watchedPercent,
          requiredWatchPercent: safeRequired,
        });
        return;
      }

      const isDuplicate = completedSet.has(lessonId);
      const updatedCompletedIds = Array.from(new Set([...completedSet, lessonId]));
      const courseCompleted = isEligibleForCourseCertificate(
        'course',
        { status: 'published' },
        sorted,
        updatedCompletedIds
      );

      const lessonXp = isDuplicate ? 0 : Math.min(200, Math.max(10, Number(xpPerLesson || 50)));
      const courseBonusXp = courseCompleted && !isDuplicate ? Math.min(1000, Math.max(50, Number(xpPerCourse || 250))) : 0;
      const totalAwardedXp = lessonXp + courseBonusXp;

      const certificateId = courseCompleted ? generateCertificateId(courseId, uid) : null;
      const resolvedCertificateType: 'course' | 'project' =
        certificateType === 'project' || courseId.startsWith('proj_') ? 'project' : 'course';
      const issuedAt = new Date().toISOString();

      const signature = crypto
        .createHmac('sha256', RECEIPT_SECRET)
        .update(`${uid}:${courseId}:${lessonId}:${watchedPercent}:${totalAwardedXp}`)
        .digest('hex');

      // Attempt authoritative Admin SDK persistence (succeeds when IAM roles are granted)
      let persistedByServer = false;
      try {
        const progressRef = adminDb.collection('lessonProgress').doc(`${uid}_${lessonId}`);
        await progressRef.set(
          {
            id: `${uid}_${lessonId}`,
            userId: uid,
            courseId,
            lessonId,
            lastPositionSeconds: durationSeconds,
            watchedSeconds,
            watchedPercent,
            completed: true,
            completedAt: issuedAt,
            updatedAt: issuedAt,
          },
          { merge: true }
        );

        if (totalAwardedXp > 0) {
          const txId = `${uid}_${courseId}_${lessonId}_xp`;
          const txRef = adminDb.collection('xpTransactions').doc(txId);
          await adminDb.runTransaction(async (tx) => {
            const existingTx = await tx.get(txRef);
            if (!existingTx.exists) {
              tx.set(txRef, {
                id: txId,
                userId: uid,
                amount: lessonXp,
                reason: 'lesson_completed',
                sourceId: `${courseId}:${lessonId}`,
                createdAt: issuedAt,
              });
              const profileRef = adminDb.collection('userProfiles').doc(uid);
              const profileSnap = await tx.get(profileRef);
              const currentXp = Number(profileSnap.data()?.totalXp || 0);
              const nextXp = currentXp + totalAwardedXp;
              const levelInfo = calculateLevelFromXp(nextXp);
              tx.set(
                profileRef,
                {
                  totalXp: nextXp,
                  level: levelInfo.level,
                  completedCoursesCount:
                    Number(profileSnap.data()?.completedCoursesCount || 0) + (courseCompleted ? 1 : 0),
                  certificatesCount:
                    Number(profileSnap.data()?.certificatesCount || 0) + (certificateId ? 1 : 0),
                  updatedAt: issuedAt,
                },
                { merge: true }
              );
            }
          });
        }

        const availableCount = sorted.filter((l) => l.isAvailable).length || 1;
        const courseProgressPct = Math.min(
          100,
          Math.round((updatedCompletedIds.length / availableCount) * 100)
        );
        await adminDb.collection('courseProgress').doc(`${uid}_${courseId}`).set(
          {
            id: `${uid}_${courseId}`,
            userId: uid,
            courseId,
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
              courseId,
              courseTitle:
                courseTitle ||
                (resolvedCertificateType === 'project' ? 'SKILLIQ Practice Project' : 'SKILLIQ Course'),
              creatorName: creatorName || 'YouTube Creator',
              certificateType: resolvedCertificateType,
              issuedAt,
              revoked: false,
            },
            { merge: true }
          );
        }
        persistedByServer = true;
      } catch {
        // IAM may not be granted on preview container; return verified receipt to caller
        persistedByServer = false;
      }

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
              courseId,
              courseTitle:
                courseTitle ||
                (resolvedCertificateType === 'project' ? 'SKILLIQ Practice Project' : 'SKILLIQ Course'),
              creatorName: creatorName || 'YouTube Creator',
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
      try {
        const ref = adminDb.collection('lessonProgress').doc(docId);
        await adminDb.runTransaction(async (tx) => {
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

      if (
        typeof courseId !== 'string' ||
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
      const certificateId = generateCertificateId(courseId, uid);
      const resolvedCertificateType: 'course' | 'project' =
        certificateType === 'project' || courseId.startsWith('proj_') ? 'project' : 'course';
      const issuedAt = new Date().toISOString();
      const certificate = {
        certificateId,
        userId: uid,
        studentName,
        courseId,
        courseTitle:
          courseTitle ||
          (resolvedCertificateType === 'project' ? 'SKILLIQ Practice Project' : 'SKILLIQ Course'),
        creatorName: creatorName || 'YouTube Creator',
        certificateType: resolvedCertificateType,
        issuedAt,
        revoked: false,
      };

      let persistedByServer = false;
      try {
        await adminDb.collection('certificates').doc(certificateId).set(certificate, { merge: true });
        persistedByServer = true;
      } catch {
        persistedByServer = false;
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
        const msg = err instanceof Error ? err.message : 'Unable to update custom claims';
        res.status(503).json({
          error: `Server-side role claim update requires IAM permissions (roles/firebaseauth.admin & roles/datastore.user): ${msg}`,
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
      const snap = await adminDb.collection('certificates').doc(certificateId).get();
      if (!snap.exists) {
        res.status(404).json({ valid: false, error: 'Certificate not found' });
        return;
      }
      const data = snap.data();
      res.json({ valid: !data?.revoked, certificate: data });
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

  const httpServer = http.createServer(app);

  // Mount Vite middleware in development or static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.APP_URL) ||
      Boolean(process.env.K_SERVICE);
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SKILLIQ Desktop server listening on http://localhost:${PORT}`);
  });

  return app;
}

void createApp();
