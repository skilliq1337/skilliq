import type {
  Certificate,
  LessonProgress,
  VideoLesson,
  WatchedInterval,
  YouTubeVideoDetailsResponse,
} from '../../../../packages/shared-core/src/index.ts';
import {
  getOptionalMobileApiBaseUrl,
  validateMobileApiBaseUrl,
} from '../config/firebaseMobileConfig.ts';

export const DEFAULT_MOBILE_API_BASE_URL = 'https://skilliq-1337.vercel.app';

export class MobileApiError extends Error {
  readonly status?: number;
  readonly code: 'MISSING_BASE_URL' | 'INVALID_PATH' | 'NETWORK' | 'TIMEOUT' | 'HTTP';

  constructor(
    message: string,
    code: MobileApiError['code'],
    status?: number
  ) {
    super(message);
    this.name = 'MobileApiError';
    this.code = code;
    this.status = status;
  }
}

function normalizeEndpointPath(path: string): string {
  const trimmed = path.trim();
  if (
    !trimmed.startsWith('/api/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.includes('@') ||
    /[\u0000-\u001F\u007F]/.test(trimmed) ||
    /%2e|%2f|%5c/i.test(trimmed)
  ) {
    throw new MobileApiError(`Invalid API endpoint path: ${trimmed}`, 'INVALID_PATH');
  }
  return trimmed;
}

export async function mobileApiRequest<T>(
  endpointPath: string,
  options: {
    method?: 'GET' | 'POST';
    token?: string | null;
    body?: unknown;
    timeoutMs?: number;
    baseUrlOverride?: string;
  } = {}
): Promise<T> {
  const cleanPath = normalizeEndpointPath(endpointPath);
  const rawBase =
    options.baseUrlOverride ?? getOptionalMobileApiBaseUrl() ?? DEFAULT_MOBILE_API_BASE_URL;
  const baseUrl = validateMobileApiBaseUrl(rawBase);

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-SKILLIQ-Client': 'skilliq-mobile-android',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 20_000;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetch(`${baseUrl}${cleanPath}`, {
      method: options.method ?? (options.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        parsed = null;
      }
    }

    if (!res.ok) {
      // Automatic fallback if an older APK build still targets skilliq1337.online and receives 404
      if (
        res.status === 404 &&
        !options.baseUrlOverride &&
        baseUrl.includes('skilliq1337.online')
      ) {
        return mobileApiRequest<T>(cleanPath, {
          ...options,
          baseUrlOverride: DEFAULT_MOBILE_API_BASE_URL,
        });
      }
      const errObj =
        parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
      const msg =
        typeof errObj?.error === 'string' && errObj.error.trim()
          ? errObj.error.trim()
          : `Request failed (${res.status})`;
      throw new MobileApiError(msg, 'HTTP', res.status);
    }

    return parsed as T;
  } catch (err) {
    if (err instanceof MobileApiError) throw err;
    if (timedOut) {
      throw new MobileApiError('Request timed out.', 'TIMEOUT');
    }
    throw new MobileApiError(
      err instanceof Error ? err.message : 'Network error',
      'NETWORK'
    );
  } finally {
    clearTimeout(timer);
  }
}

export interface CompleteLessonResponse {
  verified?: boolean;
  validated?: boolean;
  persistedByServer?: boolean;
  isDuplicate?: boolean;
  watchedSeconds: number;
  watchedPercent: number;
  lessonCompleted?: boolean;
  courseCompleted: boolean;
  awardedXp: number;
  certificate?: Certificate | null;
  certificateId?: string | null;
}

export function completeLessonViaApi(params: {
  token: string;
  itemType?: 'course' | 'masterclass';
  courseId: string;
  courseTitle: string;
  creatorName: string;
  studentName: string;
  certificateType?: 'course' | 'project';
  lessonId: string;
  durationSeconds: number;
  watchedIntervals: WatchedInterval[];
  requiredWatchPercent: number;
  orderedLessons: VideoLesson[];
  alreadyCompletedLessonIds: string[];
  xpPerLesson?: number;
  xpPerCourse?: number;
}) {
  const { token, itemType = 'course', ...payload } = params;
  return mobileApiRequest<CompleteLessonResponse>('/api/learning/complete-lesson', {
    method: 'POST',
    token,
    body: {
      itemType,
      ...payload,
    },
  });
}

export function syncOfflineProgressViaApi(token: string, progress: LessonProgress) {
  return mobileApiRequest<{ validated: boolean; persistedByServer?: boolean }>(
    '/api/learning/sync-progress',
    {
      method: 'POST',
      token,
      body: {
        userId: progress.userId,
        courseId: progress.courseId,
        lessonId: progress.lessonId,
        lastPositionSeconds: progress.lastPositionSeconds,
        watchedSeconds: progress.watchedSeconds,
        watchedPercent: progress.watchedPercent,
        updatedAt: progress.updatedAt,
      },
    }
  );
}

export function fetchYouTubeVideoDetailsViaApi(videoId: string) {
  return mobileApiRequest<YouTubeVideoDetailsResponse>(
    `/api/youtube/video-details/${encodeURIComponent(videoId)}`,
    { method: 'GET' }
  );
}

export function verifyCertificateViaApi(certificateId: string) {
  return mobileApiRequest<{ valid: boolean; certificate?: Certificate }>(
    `/api/certificates/verify/${encodeURIComponent(certificateId)}`,
    { method: 'GET' }
  );
}

export function reportUnavailableVideoViaApi(params: {
  token: string;
  courseId: string;
  lessonId: string;
  videoId: string;
  errorCode: number;
}) {
  return mobileApiRequest<{ removed?: boolean; reason?: string; remainingLessonCount?: number }>(
    '/api/learning/report-unavailable-video',
    {
      method: 'POST',
      token: params.token,
      body: {
        courseId: params.courseId,
        lessonId: params.lessonId,
        videoId: params.videoId,
        errorCode: params.errorCode,
      },
    }
  );
}

export function runAdminCertificateSelfTestViaApi(token: string) {
  return mobileApiRequest<{
    ok: boolean;
    testedAt: string;
    courseCheck: { passed: boolean; title?: string; reason: string; previewCertificateId?: string };
    projectCheck: { passed: boolean; title?: string; reason: string; previewCertificateId?: string };
    firestoreRoundTrip: { passed: boolean; error: string | null };
  }>('/api/admin/certificates/test', {
    method: 'POST',
    token,
  });
}

export function cleanUnavailableVideosAdminViaApi(token: string, courseId = 'all') {
  return mobileApiRequest<{
    success: boolean;
    coursesScanned: number;
    coursesCleaned: number;
    totalRemoved: number;
  }>(`/api/admin/courses/${encodeURIComponent(courseId)}/clean-unavailable`, {
    method: 'POST',
    token,
  });
}
