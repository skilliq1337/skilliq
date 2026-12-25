import type {
  AppLanguage,
  Certificate,
  CertificateDesignType,
  Course,
  CourseTrackType,
  CreatorChannel,
  LessonLockState,
  LessonProgress,
  Masterclass,
  VideoLesson,
  WatchedInterval,
} from './types.ts';

export const SUPPORTED_CONTENT_LANGUAGES: readonly AppLanguage[] = ['en', 'fr', 'es', 'ar'] as const;

export function normalizeContentLanguages(langs?: unknown): AppLanguage[] {
  if (!Array.isArray(langs)) return [];
  const validSet = new Set<AppLanguage>();
  for (const item of langs) {
    if (
      typeof item === 'string' &&
      (SUPPORTED_CONTENT_LANGUAGES as readonly string[]).includes(item)
    ) {
      validSet.add(item as AppLanguage);
    }
  }
  return SUPPORTED_CONTENT_LANGUAGES.filter((code) => validSet.has(code));
}

export function toggleContentLanguageSelection(
  current: AppLanguage[] | undefined,
  lang: AppLanguage
): AppLanguage[] {
  const normalized = normalizeContentLanguages(current);
  if (normalized.length === 0) {
    return [lang];
  }
  if (normalized.includes(lang)) {
    return normalized.filter((code) => code !== lang);
  }
  const next = normalizeContentLanguages([...normalized, lang]);
  return next.length === SUPPORTED_CONTENT_LANGUAGES.length ? [] : next;
}

export function matchesContentLanguages(
  itemLanguage: AppLanguage | string | undefined,
  selectedLanguages: AppLanguage[] | undefined
): boolean {
  const normalized = normalizeContentLanguages(selectedLanguages);
  if (normalized.length === 0) return true;
  if (!itemLanguage) return false;
  return normalized.includes(itemLanguage as AppLanguage);
}

export function isProjectCourse(
  course: Pick<Course, 'id' | 'courseType'> | null | undefined
): boolean {
  if (!course) return false;
  return course.courseType === 'project' || course.id.startsWith('proj_');
}

export function getCourseTrackType(
  course: Pick<Course, 'id' | 'courseType'> | null | undefined
): CourseTrackType {
  return isProjectCourse(course) ? 'project' : 'course';
}

export function resolveCertificateType(
  certificate: Pick<Certificate, 'certificateType' | 'courseId'> | null | undefined,
  courses?: Array<Pick<Course, 'id' | 'courseType'>>
): CertificateDesignType {
  if (!certificate) return 'course';
  if (certificate.certificateType === 'project' || certificate.certificateType === 'course') {
    return certificate.certificateType;
  }
  if (certificate.courseId?.startsWith('proj_')) {
    return 'project';
  }
  const matched = courses?.find((c) => c.id === certificate.courseId);
  if (matched && isProjectCourse(matched)) {
    return 'project';
  }
  return 'course';
}

export interface ComputedLessonState {
  lesson: VideoLesson;
  state: LessonLockState;
  progress: LessonProgress | null;
}

const UNAVAILABLE_LESSON_TITLES = new Set([
  'private video',
  'deleted video',
  'unavailable video',
  'removed video',
  'video unavailable',
]);

/**
 * Returns true only when a lesson is genuinely playable inside SKILLIQ.
 * Excludes videos marked unavailable, private/deleted placeholders, or zero-duration entries.
 */
export function isPlayableLesson(
  lesson:
    | Partial<Pick<VideoLesson, 'isAvailable' | 'title' | 'durationSeconds' | 'videoId'>>
    | null
    | undefined
): boolean {
  if (!lesson) return false;
  if (lesson.isAvailable === false) return false;
  if (
    lesson.durationSeconds !== undefined &&
    (typeof lesson.durationSeconds !== 'number' ||
      !Number.isFinite(lesson.durationSeconds) ||
      lesson.durationSeconds <= 0)
  ) {
    return false;
  }
  const normalizedTitle = typeof lesson.title === 'string' ? lesson.title.trim().toLowerCase() : '';
  if (!normalizedTitle || UNAVAILABLE_LESSON_TITLES.has(normalizedTitle)) {
    return false;
  }
  if (lesson.videoId !== undefined && (typeof lesson.videoId !== 'string' || !lesson.videoId.trim())) {
    return false;
  }
  return true;
}

/**
 * Filters a lesson list down to sorted, genuinely playable lessons.
 */
export function filterPlayableLessons<
  T extends Pick<VideoLesson, 'isAvailable' | 'title' | 'durationSeconds' | 'videoId' | 'orderIndex'>
>(lessons: T[]): T[] {
  return [...lessons]
    .filter((lesson) => isPlayableLesson(lesson))
    .sort((a, b) => Number(a.orderIndex || 0) - Number(b.orderIndex || 0));
}

/**
 * Normalizes and merges overlapping watched intervals [start, end] so seeking forward
 * cannot inflate watch percentage while brief buffering/throttle ticks (<= 2.5s) stay contiguous.
 */
export function mergeWatchedIntervals(
  intervals: WatchedInterval[],
  durationSeconds: number,
  maxGapSeconds = 2.5
): WatchedInterval[] {
  if (!Array.isArray(intervals) || intervals.length === 0 || durationSeconds <= 0) {
    return [];
  }

  const clamped = intervals
    .filter((item) => item && Number.isFinite(item.start) && Number.isFinite(item.end))
    .map((item) => ({
      start: Math.max(0, Math.min(durationSeconds, item.start)),
      end: Math.max(0, Math.min(durationSeconds, item.end)),
    }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start);

  if (clamped.length === 0) return [];

  const merged: WatchedInterval[] = [];
  let currentStart = clamped[0].start;
  let currentEnd = clamped[0].end;

  for (let i = 1; i < clamped.length; i++) {
    const next = clamped[i];
    if (next.start <= currentEnd + maxGapSeconds) {
      currentEnd = Math.max(currentEnd, next.end);
    } else {
      merged.push({ start: currentStart, end: currentEnd });
      currentStart = next.start;
      currentEnd = next.end;
    }
  }
  merged.push({ start: currentStart, end: currentEnd });

  return merged;
}

/**
 * Merges overlapping watched intervals [start, end] so seeking forward cannot inflate watch percentage.
 */
export function calculateWatchedSeconds(intervals: WatchedInterval[], durationSeconds: number): number {
  const merged = mergeWatchedIntervals(intervals, durationSeconds);
  if (merged.length === 0) return 0;
  const total = merged.reduce((sum, item) => sum + (item.end - item.start), 0);
  return Math.min(durationSeconds, Math.round(total));
}

export function calculateWatchedPercentage(intervals: WatchedInterval[], durationSeconds: number): number {
  if (durationSeconds <= 0) return 0;
  const watched = calculateWatchedSeconds(intervals, durationSeconds);
  const rawPct = Math.min(100, Math.round((watched / durationSeconds) * 100));
  // Smart end-of-video rounding tolerance: YouTube Data API vs IFrame player duration
  // often differ by 1-3 seconds, so never strand a learner at 97-99% after finishing.
  const remaining = durationSeconds - watched;
  const toleranceSec = Math.min(4, Math.max(2, Math.round(durationSeconds * 0.03)));
  if (rawPct >= 95 && remaining <= toleranceSec) {
    return 100;
  }
  return rawPct;
}

/**
 * Smart verification helper for lesson completion: combines merged watch intervals,
 * optional previously persisted watched seconds, and trailing rounding tolerance.
 */
export function calculateSmartWatchedPercentage(
  intervals: WatchedInterval[],
  durationSeconds: number,
  options?: { persistedWatchedSeconds?: number }
): { watchedSeconds: number; watchedPercent: number; mergedIntervals: WatchedInterval[] } {
  if (durationSeconds <= 0) {
    return { watchedSeconds: 0, watchedPercent: 0, mergedIntervals: [] };
  }
  const combined: WatchedInterval[] = Array.isArray(intervals) ? [...intervals] : [];
  const persisted = Math.max(0, Math.min(durationSeconds, Math.floor(options?.persistedWatchedSeconds || 0)));
  if (persisted > 0) {
    combined.push({ start: 0, end: persisted });
  }
  const mergedIntervals = mergeWatchedIntervals(combined, durationSeconds);
  const total = mergedIntervals.reduce((sum, item) => sum + (item.end - item.start), 0);
  let watchedSeconds = Math.min(durationSeconds, Math.round(total));
  let watchedPercent = Math.min(100, Math.round((watchedSeconds / durationSeconds) * 100));
  const remaining = durationSeconds - watchedSeconds;
  const toleranceSec = Math.min(4, Math.max(2, Math.round(durationSeconds * 0.03)));
  if (watchedPercent >= 95 && remaining <= toleranceSec) {
    watchedSeconds = durationSeconds;
    watchedPercent = 100;
  }
  return { watchedSeconds, watchedPercent, mergedIntervals };
}

/**
 * Sequential Learning Engine:
 * Lesson 1 is unlocked by default.
 * Lesson N unlocks only after all prior available lessons are completed.
 * Unavailable/deleted videos do not permanently block subsequent lessons.
 */
export function computeLessonStates(
  lessons: VideoLesson[],
  progressByLessonId: Record<string, LessonProgress | undefined>,
  strictSequentialUnlock = true
): ComputedLessonState[] {
  const sorted = [...lessons].sort((a, b) => a.orderIndex - b.orderIndex);
  let previousSatisfied = true;

  return sorted.map((lesson) => {
    const progress = progressByLessonId[lesson.id] || null;
    if (!lesson.isAvailable) {
      return {
        lesson,
        state: 'unavailable',
        progress,
      };
    }

    if (progress?.completed) {
      return {
        lesson,
        state: 'completed',
        progress,
      };
    }

    if (!strictSequentialUnlock) {
      return {
        lesson,
        state: 'unlocked',
        progress,
      };
    }

    const state: LessonLockState = previousSatisfied ? 'unlocked' : 'locked';
    previousSatisfied = false;
    return {
      lesson,
      state,
      progress,
    };
  });
}

export function canCompleteLesson(watchedPercent: number, requiredWatchPercent: number): boolean {
  const safeThreshold = Math.max(10, Math.min(100, requiredWatchPercent));
  return watchedPercent >= safeThreshold;
}

/**
 * Masterclasses NEVER issue certificates.
 * Regular Courses and Practice Projects issue certificates only when every playable lesson is completed.
 */
export function isEligibleForCourseCertificate(
  itemType: 'course' | 'masterclass',
  course: Pick<Course, 'status'> | null | undefined,
  lessons: VideoLesson[],
  completedLessonIds: string[]
): boolean {
  if (itemType !== 'course' || !course || course.status !== 'published') {
    return false;
  }
  const availableLessons = filterPlayableLessons(lessons);
  if (availableLessons.length === 0) {
    return false;
  }
  const completedSet = new Set(completedLessonIds);
  return availableLessons.every((lesson) => completedSet.has(lesson.id));
}

/**
 * Level progression curve:
 * Level 1: 0–199 XP
 * Level 2: 200–499 XP
 * Level 3: 500–899 XP
 * Progressive quadratic curve thereafter.
 */
export function calculateLevelFromXp(totalXp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPercent: number;
} {
  const xp = Math.max(0, Math.floor(totalXp));
  let level = 1;
  let threshold = 0;

  while (true) {
    const nextThreshold = threshold + level * 200;
    if (xp < nextThreshold) {
      const span = nextThreshold - threshold;
      const intoLevel = xp - threshold;
      return {
        level,
        currentLevelXp: intoLevel,
        nextLevelXp: span,
        progressPercent: Math.min(100, Math.round((intoLevel / span) * 100)),
      };
    }
    threshold = nextThreshold;
    level += 1;
  }
}

export function generateCertificateId(courseId: string, userId: string, year = 2026): string {
  const seed = `${courseId}:${userId}:${year}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36).toUpperCase().padStart(7, '0').slice(0, 7);
  return `SKQ-${year}-${suffix}`;
}

export function countPublishedActiveCreators(
  publishedCourses: Array<Pick<Course, 'channelId'>>,
  publishedProjects: Array<Pick<Course, 'channelId'>>,
  publishedMasterclasses: Array<Pick<Masterclass, 'channelId'>>
): number {
  const activeCreatorIds = new Set<string>();
  for (const item of publishedCourses) {
    if (item.channelId) activeCreatorIds.add(item.channelId);
  }
  for (const item of publishedProjects) {
    if (item.channelId) activeCreatorIds.add(item.channelId);
  }
  for (const item of publishedMasterclasses) {
    if (item.channelId) activeCreatorIds.add(item.channelId);
  }
  return activeCreatorIds.size;
}

export function findOrphanCreatorIds(
  creators: Array<Pick<CreatorChannel, 'channelId'>>,
  courses: Array<Pick<Course, 'channelId'>>,
  masterclasses: Array<Pick<Masterclass, 'channelId'>>
): string[] {
  const referenced = new Set<string>();
  for (const course of courses) {
    if (course.channelId) referenced.add(course.channelId);
  }
  for (const mc of masterclasses) {
    if (mc.channelId) referenced.add(mc.channelId);
  }
  return creators
    .map((creator) => creator.channelId)
    .filter((channelId) => Boolean(channelId) && !referenced.has(channelId));
}

export interface CreatorDirectoryEntry {
  creator: CreatorChannel;
  publishedCoursesCount: number;
  publishedProjectsCount: number;
  publishedMasterclassesCount: number;
  totalPublishedCount: number;
  totalLinkedCount: number;
}

export function buildCreatorDirectoryEntries(
  creators: CreatorChannel[],
  courses: Course[],
  masterclasses: Masterclass[]
): CreatorDirectoryEntry[] {
  const stats = new Map<
    string,
    {
      publishedCoursesCount: number;
      publishedProjectsCount: number;
      publishedMasterclassesCount: number;
      totalLinkedCount: number;
    }
  >();

  const ensure = (channelId: string) => {
    let row = stats.get(channelId);
    if (!row) {
      row = {
        publishedCoursesCount: 0,
        publishedProjectsCount: 0,
        publishedMasterclassesCount: 0,
        totalLinkedCount: 0,
      };
      stats.set(channelId, row);
    }
    return row;
  };

  for (const course of courses) {
    if (!course.channelId) continue;
    const row = ensure(course.channelId);
    row.totalLinkedCount += 1;
    if (course.status === 'published') {
      if (isProjectCourse(course)) {
        row.publishedProjectsCount += 1;
      } else {
        row.publishedCoursesCount += 1;
      }
    }
  }

  for (const mc of masterclasses) {
    if (!mc.channelId) continue;
    const row = ensure(mc.channelId);
    row.totalLinkedCount += 1;
    if (mc.status === 'published') {
      row.publishedMasterclassesCount += 1;
    }
  }

  return [...creators]
    .map((creator) => {
      const row = stats.get(creator.channelId) || {
        publishedCoursesCount: 0,
        publishedProjectsCount: 0,
        publishedMasterclassesCount: 0,
        totalLinkedCount: 0,
      };
      const totalPublishedCount =
        row.publishedCoursesCount +
        row.publishedProjectsCount +
        row.publishedMasterclassesCount;
      return {
        creator,
        ...row,
        totalPublishedCount,
      };
    })
    .sort((a, b) => {
      if (b.totalPublishedCount !== a.totalPublishedCount) {
        return b.totalPublishedCount - a.totalPublishedCount;
      }
      return a.creator.channelName.localeCompare(b.creator.channelName);
    });
}


