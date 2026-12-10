import { calculateLevelFromXp } from './learning.ts';
import type {
  Bookmark,
  Certificate,
  Course,
  CourseProgress,
  DailyStudyLogEntry,
  Enrollment,
  LessonNote,
  LessonProgress,
  Masterclass,
  PlatformSettings,
  UserProfile,
  VideoLesson,
  XpTransaction,
} from './types.ts';

export function toLocalDayKey(input: Date | string | undefined): string | null {
  if (!input) return null;
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addLocalDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function formatFocusDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe === 0) return '0m';
  if (safe < 60) return `${safe}s`;
  const mins = Math.round(safe / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}

export function readAllUserLessonNotes(
  uid: string | undefined,
  remoteNotes: LessonNote[]
): LessonNote[] {
  const byId = new Map<string, LessonNote>();
  if (uid && typeof localStorage !== 'undefined') {
    try {
      const prefix = `skilliq_notes_${uid}_`;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(prefix)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as LessonNote[];
        if (Array.isArray(parsed)) {
          for (const note of parsed) {
            if (note?.id) byId.set(note.id, note);
          }
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  for (const note of remoteNotes) {
    if (note?.id) byId.set(note.id, note);
  }
  return Array.from(byId.values());
}

export interface SmartStudentMetricsInput {
  uid?: string;
  profile: UserProfile | null;
  courses: Course[];
  enrollments: Enrollment[];
  lessonProgress: LessonProgress[];
  courseProgress: CourseProgress[];
  certificates: Certificate[];
  xpTransactions: XpTransaction[];
  bookmarks: Bookmark[];
  lessonNotes: LessonNote[];
  dailyStudyLog: Record<string, DailyStudyLogEntry>;
  platformSettings?: Pick<PlatformSettings, 'xpPerLesson' | 'xpPerCourse'>;
  now?: Date;
}

export interface SmartStudentMetrics {
  totalXp: number;
  levelInfo: ReturnType<typeof calculateLevelFromXp>;
  currentStreak: number;
  bestStreak: number;
  activeDaysCount: number;
  enrolledCoursesCount: number;
  completedCoursesCount: number;
  inProgressCoursesCount: number;
  completedLessonsCount: number;
  certificatesCount: number;
  todayFocusSeconds: number;
  totalFocusSeconds: number;
  dailyGoalMinutes: number;
  dailyGoalPercent: number;
  smartNotesCount: number;
  bookmarksCount: number;
}

export const DAILY_FOCUS_GOAL_MINUTES = 30;

export function computeSmartStudentMetrics(
  input: SmartStudentMetricsInput
): SmartStudentMetrics {
  const {
    uid,
    profile,
    courses,
    enrollments,
    lessonProgress,
    courseProgress,
    certificates,
    xpTransactions,
    bookmarks,
    lessonNotes,
    dailyStudyLog,
    platformSettings,
    now = new Date(),
  } = input;

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = toLocalDayKey(today)!;

  const mergedNotes = readAllUserLessonNotes(uid, lessonNotes);

  // Completed lessons across lessonProgress and courseProgress
  const completedLessonIdSet = new Set<string>();
  for (const lp of lessonProgress) {
    if (lp.completed && lp.lessonId) {
      completedLessonIdSet.add(lp.lessonId);
    }
  }
  for (const cp of courseProgress) {
    for (const lid of cp.completedLessonIds || []) {
      completedLessonIdSet.add(lid);
    }
  }
  const completedLessonsCount = completedLessonIdSet.size;

  // Completed courses across courseProgress & valid certificates
  const completedCourseIdSet = new Set<string>();
  for (const cp of courseProgress) {
    if (cp.completed || cp.progressPercent >= 100) {
      completedCourseIdSet.add(cp.courseId);
    }
  }
  for (const cert of certificates) {
    if (!cert.revoked && cert.courseId) {
      completedCourseIdSet.add(cert.courseId);
    }
  }
  const completedCoursesCount = completedCourseIdSet.size;

  // Enrolled / actively studied courses
  const knownCourseIds = new Set(courses.map((c) => c.id));
  const activeCourseIdSet = new Set<string>();
  for (const en of enrollments) {
    if (en.courseId && (knownCourseIds.size === 0 || knownCourseIds.has(en.courseId))) {
      activeCourseIdSet.add(en.courseId);
    }
  }
  for (const cp of courseProgress) {
    if (cp.courseId && (knownCourseIds.size === 0 || knownCourseIds.has(cp.courseId))) {
      activeCourseIdSet.add(cp.courseId);
    }
  }
  for (const lp of lessonProgress) {
    if (lp.courseId && (knownCourseIds.size === 0 || knownCourseIds.has(lp.courseId))) {
      activeCourseIdSet.add(lp.courseId);
    }
  }
  const enrolledCoursesCount = Math.max(activeCourseIdSet.size, completedCoursesCount);
  const inProgressCoursesCount = Math.max(0, enrolledCoursesCount - completedCoursesCount);

  // XP reconciliation: max of profile.totalXp, verified xpTransactions sum, and milestone floor
  const xpFromTransactions = xpTransactions.reduce(
    (sum, tx) => sum + Math.max(0, tx.amount || 0),
    0
  );
  const xpPerLesson = platformSettings?.xpPerLesson ?? 50;
  const xpPerCourse = platformSettings?.xpPerCourse ?? 200;
  const milestoneFloorXp =
    completedLessonsCount * xpPerLesson + completedCoursesCount * xpPerCourse;

  const totalXp = Math.max(
    profile?.totalXp || 0,
    xpFromTransactions,
    milestoneFloorXp
  );
  const levelInfo = calculateLevelFromXp(totalXp);

  // Build daily focus & activity set from all authentic student activity records
  const lpSecondsByDay = new Map<string, number>();
  const activeDayKeys = new Set<string>();

  for (const [k, entry] of Object.entries(dailyStudyLog)) {
    if (entry && (entry.seconds > 0 || Object.keys(entry.items || {}).length > 0)) {
      activeDayKeys.add(k);
    }
  }

  for (const lp of lessonProgress) {
    const k = toLocalDayKey(lp.completed && lp.completedAt ? lp.completedAt : lp.updatedAt);
    if (k) {
      activeDayKeys.add(k);
      lpSecondsByDay.set(k, (lpSecondsByDay.get(k) || 0) + Math.max(0, lp.watchedSeconds || 0));
    }
  }

  for (const tx of xpTransactions) {
    const k = toLocalDayKey(tx.createdAt);
    if (k) activeDayKeys.add(k);
  }
  for (const en of enrollments) {
    const k = toLocalDayKey(en.enrolledAt);
    if (k) activeDayKeys.add(k);
  }
  for (const cert of certificates) {
    const k = toLocalDayKey(cert.issuedAt);
    if (k) activeDayKeys.add(k);
  }
  for (const note of mergedNotes) {
    const k = toLocalDayKey(note.createdAt);
    if (k) activeDayKeys.add(k);
  }
  for (const bm of bookmarks) {
    const k = toLocalDayKey(bm.createdAt);
    if (k) activeDayKeys.add(k);
  }

  const allDayKeys = new Set<string>([
    ...Object.keys(dailyStudyLog),
    ...lpSecondsByDay.keys(),
  ]);
  let totalFocusSeconds = 0;
  for (const k of allDayKeys) {
    const logSec = dailyStudyLog[k]?.seconds || 0;
    const lpSec = lpSecondsByDay.get(k) || 0;
    totalFocusSeconds += Math.max(logSec, lpSec);
  }
  const todayFocusSeconds = Math.max(
    dailyStudyLog[todayKey]?.seconds || 0,
    lpSecondsByDay.get(todayKey) || 0
  );

  // Trailing streak ending today or yesterday
  let trailingStreak = 0;
  let cursor = activeDayKeys.has(todayKey) ? today : addLocalDays(today, -1);
  while (true) {
    const k = toLocalDayKey(cursor)!;
    if (!activeDayKeys.has(k)) break;
    trailingStreak += 1;
    cursor = addLocalDays(cursor, -1);
  }

  // Best consecutive run across all recorded active days
  const sortedActiveDates = Array.from(activeDayKeys)
    .sort()
    .map((k) => {
      const [y, m, d] = k.split('-').map(Number);
      return new Date(y, m - 1, d).getTime();
    });
  let bestRun = 0;
  let run = 0;
  let prevMs: number | null = null;
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  for (const ms of sortedActiveDates) {
    if (prevMs !== null && Math.round((ms - prevMs) / ONE_DAY_MS) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > bestRun) bestRun = run;
    prevMs = ms;
  }

  const currentStreak = Math.max(trailingStreak, profile?.streakDays || 0);
  const bestStreak = Math.max(bestRun, currentStreak);
  const configuredGoal = profile?.studyPreferences?.dailyGoalMinutes;
  const dailyGoalMinutes =
    typeof configuredGoal === 'number' &&
    Number.isFinite(configuredGoal) &&
    configuredGoal >= 5 &&
    configuredGoal <= 480
      ? Math.round(configuredGoal)
      : DAILY_FOCUS_GOAL_MINUTES;
  const dailyGoalSeconds = dailyGoalMinutes * 60;
  const dailyGoalPercent = Math.min(
    100,
    Math.round((todayFocusSeconds / dailyGoalSeconds) * 100)
  );

  return {
    totalXp,
    levelInfo,
    currentStreak,
    bestStreak,
    activeDaysCount: activeDayKeys.size,
    enrolledCoursesCount,
    completedCoursesCount,
    inProgressCoursesCount,
    completedLessonsCount,
    certificatesCount: certificates.length,
    todayFocusSeconds,
    totalFocusSeconds,
    dailyGoalMinutes,
    dailyGoalPercent,
    smartNotesCount: mergedNotes.length,
    bookmarksCount: bookmarks.length,
  };
}

export interface RecentCourseSummary {
  course: Course;
  progressPercent: number;
  completedLessons: number;
  totalLessons: number;
  completed: boolean;
  watchedSeconds: number;
  lastStudiedAt: string;
  lastLessonId?: string;
  lastLessonTitle?: string;
}

export function computeRecentCourseSummaries(params: {
  courses: Course[];
  enrollments: Enrollment[];
  lessonProgress: LessonProgress[];
  courseProgress: CourseProgress[];
  dailyStudyLog: Record<string, DailyStudyLogEntry>;
  lessonsByCourseId: Record<string, VideoLesson[]>;
}): RecentCourseSummary[] {
  const {
    courses,
    enrollments,
    lessonProgress,
    courseProgress,
    dailyStudyLog,
    lessonsByCourseId,
  } = params;

  const courseById = new Map(
    courses.filter((c) => c.status === 'published').map((c) => [c.id, c])
  );
  const enrollmentByCourse = new Map(enrollments.map((e) => [e.courseId, e]));
  const cpByCourse = new Map(courseProgress.map((p) => [p.courseId, p]));

  const candidateCourseIds = new Set<string>();
  for (const en of enrollments) {
    if (courseById.has(en.courseId)) candidateCourseIds.add(en.courseId);
  }
  for (const cp of courseProgress) {
    if (courseById.has(cp.courseId)) candidateCourseIds.add(cp.courseId);
  }
  for (const lp of lessonProgress) {
    if (courseById.has(lp.courseId)) candidateCourseIds.add(lp.courseId);
  }
  for (const dayEntry of Object.values(dailyStudyLog)) {
    for (const item of Object.values(dayEntry?.items || {})) {
      if (item.itemType === 'course' && courseById.has(item.itemId)) {
        candidateCourseIds.add(item.itemId);
      }
    }
  }

  const summaries: RecentCourseSummary[] = [];

  for (const cid of candidateCourseIds) {
    const course = courseById.get(cid);
    if (!course) continue;

    const enrollment = enrollmentByCourse.get(cid);
    const cp = cpByCourse.get(cid);
    const courseLps = lessonProgress
      .filter((lp) => lp.courseId === cid)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    const lessons = lessonsByCourseId[cid] || [];
    const totalLessons = Math.max(
      1,
      cp?.totalLessons || lessons.filter((l) => l.isAvailable).length || course.lessonCount || 1
    );

    const completedSet = new Set<string>(cp?.completedLessonIds || []);
    for (const lp of courseLps) {
      if (lp.completed) completedSet.add(lp.lessonId);
    }

    const lpWatchedSum = courseLps.reduce(
      (sum, lp) => sum + Math.max(0, lp.watchedSeconds || 0),
      0
    );

    let logWatchedSum = 0;
    let latestLogTs = 0;
    let latestLogLessonId: string | undefined;

    for (const dayEntry of Object.values(dailyStudyLog)) {
      const item = dayEntry?.items?.[`course:${cid}`];
      if (item) {
        logWatchedSum += Math.max(0, item.seconds || 0);
        const ts = new Date(item.lastUpdatedAt).getTime();
        if (!Number.isNaN(ts) && ts > latestLogTs) {
          latestLogTs = ts;
          latestLogLessonId = item.lessonIds?.[item.lessonIds.length - 1];
        }
      }
    }

    const completedLessons = completedSet.size;
    const computedPct =
      cp && cp.progressPercent > 0
        ? cp.progressPercent
        : completedLessons > 0
        ? Math.min(100, Math.round((completedLessons / totalLessons) * 100))
        : courseLps.length > 0 && totalLessons === 1
        ? courseLps[0].watchedPercent
        : courseLps.length > 0
        ? Math.min(
            99,
            Math.round(
              courseLps.reduce((sum, lp) => sum + Math.min(100, lp.watchedPercent || 0), 0) /
                totalLessons
            )
          )
        : 0;

    const timestamps: Array<{ iso: string; ms: number }> = [];
    const pushIso = (iso?: string) => {
      if (!iso) return;
      const ms = new Date(iso).getTime();
      if (!Number.isNaN(ms)) timestamps.push({ iso, ms });
    };
    pushIso(enrollment?.lastAccessedAt);
    pushIso(enrollment?.enrolledAt);
    pushIso(cp?.updatedAt);
    pushIso(courseLps[0]?.updatedAt);
    if (latestLogTs > 0) {
      timestamps.push({ iso: new Date(latestLogTs).toISOString(), ms: latestLogTs });
    }
    timestamps.sort((a, b) => b.ms - a.ms);
    const lastStudiedAt = timestamps[0]?.iso || course.createdAt;

    const lastLessonId =
      courseLps[0]?.lessonId || enrollment?.currentLessonId || latestLogLessonId || lessons[0]?.id;
    const matchedLesson = lastLessonId
      ? lessons.find((l) => l.id === lastLessonId)
      : undefined;

    summaries.push({
      course,
      progressPercent: computedPct,
      completedLessons,
      totalLessons,
      completed: Boolean(cp?.completed || computedPct >= 100),
      watchedSeconds: Math.max(lpWatchedSum, logWatchedSum),
      lastStudiedAt,
      lastLessonId,
      lastLessonTitle: matchedLesson?.title,
    });
  }

  return summaries.sort(
    (a, b) => new Date(b.lastStudiedAt).getTime() - new Date(a.lastStudiedAt).getTime()
  );
}

export interface LearningHistoryItem {
  id: string;
  itemType: 'course' | 'masterclass';
  itemId: string;
  title: string;
  subtitle?: string;
  watchedSeconds: number;
  watchedPercent: number;
  completed: boolean;
  timestamp: string;
}

export function computeLearningHistoryEntries(params: {
  courses: Course[];
  masterclasses: Masterclass[];
  lessonProgress: LessonProgress[];
  dailyStudyLog: Record<string, DailyStudyLogEntry>;
  lessonsByCourseId: Record<string, VideoLesson[]>;
}): LearningHistoryItem[] {
  const { courses, masterclasses, lessonProgress, dailyStudyLog, lessonsByCourseId } = params;

  const courseById = new Map(courses.map((c) => [c.id, c]));
  const mcById = new Map(masterclasses.map((m) => [m.id, m]));
  const items: LearningHistoryItem[] = [];

  for (const lp of lessonProgress) {
    const course = courseById.get(lp.courseId);
    const lessons = lessonsByCourseId[lp.courseId] || [];
    const lesson = lessons.find((l) => l.id === lp.lessonId);
    items.push({
      id: `lp:${lp.id}`,
      itemType: 'course',
      itemId: lp.courseId,
      title: lesson?.title || course?.title || lp.courseId,
      subtitle: lesson?.title ? course?.title : undefined,
      watchedSeconds: Math.max(0, lp.watchedSeconds || 0),
      watchedPercent: Math.min(100, Math.max(0, lp.watchedPercent || 0)),
      completed: Boolean(lp.completed),
      timestamp: lp.completed && lp.completedAt ? lp.completedAt : lp.updatedAt,
    });
  }

  // Merge MasterClass watch logs so MasterClass study also appears cleanly in Learning History
  for (const dayEntry of Object.values(dailyStudyLog)) {
    for (const entry of Object.values(dayEntry?.items || {})) {
      if (entry.itemType !== 'masterclass') continue;
      const mc = mcById.get(entry.itemId);
      const duration = mc?.durationSeconds || 0;
      const pct =
        duration > 0
          ? Math.min(100, Math.round((entry.seconds / duration) * 100))
          : entry.seconds > 0
          ? 100
          : 0;
      items.push({
        id: `mc:${dayEntry.dateKey}:${entry.itemId}`,
        itemType: 'masterclass',
        itemId: entry.itemId,
        title: mc?.title || entry.title,
        subtitle: mc?.channelName,
        watchedSeconds: Math.max(0, entry.seconds || 0),
        watchedPercent: pct,
        completed: pct >= 90,
        timestamp: entry.lastUpdatedAt || `${dayEntry.dateKey}T12:00:00Z`,
      });
    }
  }

  return items.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}
