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

/**
 * Merges overlapping watched intervals [start, end] so seeking forward cannot inflate watch percentage.
 */
export function calculateWatchedSeconds(intervals: WatchedInterval[], durationSeconds: number): number {
  if (!Array.isArray(intervals) || intervals.length === 0 || durationSeconds <= 0) {
    return 0;
  }

  const clamped = intervals
    .map((item) => ({
      start: Math.max(0, Math.min(durationSeconds, item.start)),
      end: Math.max(0, Math.min(durationSeconds, item.end)),
    }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start);

  if (clamped.length === 0) return 0;

  let mergedSeconds = 0;
  let currentStart = clamped[0].start;
  let currentEnd = clamped[0].end;

  for (let i = 1; i < clamped.length; i++) {
    const next = clamped[i];
    if (next.start <= currentEnd + 1) {
      currentEnd = Math.max(currentEnd, next.end);
    } else {
      mergedSeconds += currentEnd - currentStart;
      currentStart = next.start;
      currentEnd = next.end;
    }
  }
  mergedSeconds += currentEnd - currentStart;

  return Math.min(durationSeconds, Math.round(mergedSeconds));
}

export function calculateWatchedPercentage(intervals: WatchedInterval[], durationSeconds: number): number {
  if (durationSeconds <= 0) return 0;
  const watched = calculateWatchedSeconds(intervals, durationSeconds);
  return Math.min(100, Math.round((watched / durationSeconds) * 100));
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
 * Regular Courses issue certificates only when every available lesson is completed.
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
  const availableLessons = lessons.filter((l) => l.isAvailable);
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


