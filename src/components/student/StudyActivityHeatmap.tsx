import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bookmark,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  PlayCircle,
  Sparkles,
  StickyNote,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { useViewport } from '../../hooks/useViewport.ts';
import type { LessonNote } from '../../shared/types.ts';

interface StudyActivityHeatmapProps {
  onOpenCourse?: (courseId: string) => void;
  onOpenMasterclass?: (masterclassId: string) => void;
}

type HeatmapMode = 'all' | 'focus' | 'xp';

type TimelineEventKind =
  | 'completed_lesson'
  | 'studied_course'
  | 'studied_masterclass'
  | 'certificate'
  | 'note'
  | 'enrollment'
  | 'bookmark';

interface TimelineEvent {
  id: string;
  kind: TimelineEventKind;
  title: string;
  subtitle?: string;
  metric?: string;
  courseId?: string;
  masterclassId?: string;
}

interface DaySummary {
  key: string;
  date: Date;
  seconds: number;
  completedModules: number;
  xpEarned: number;
  notesCount: number;
  certificatesCount: number;
  enrollmentsCount: number;
  bookmarksCount: number;
  active: boolean;
  events: TimelineEvent[];
}

function toLocalDayKey(input: Date | string | undefined): string | null {
  if (!input) return null;
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function readLocalLessonNotes(uid?: string): LessonNote[] {
  if (!uid) return [];
  const collected: LessonNote[] = [];
  try {
    const prefix = `skilliq_notes_${uid}_`;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as LessonNote[];
      if (Array.isArray(parsed)) {
        collected.push(...parsed);
      }
    }
  } catch {
    // ignore storage errors
  }
  return collected;
}

function formatFocusDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe === 0) return '0m';
  if (safe < 60) return `${safe}s`;
  const mins = Math.round(safe / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}

function formatChipFocus(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 3600) {
    return `${Math.round(safe / 60)}m`;
  }
  return `${(safe / 3600).toFixed(1)}h`;
}

function getIntensityLevel(day: DaySummary, mode: HeatmapMode): 0 | 1 | 2 | 3 | 4 {
  const minutes = day.seconds / 60;
  if (mode === 'focus') {
    if (day.seconds <= 0) return 0;
    if (minutes >= 90) return 4;
    if (minutes >= 45) return 3;
    if (minutes >= 15) return 2;
    return 1;
  }
  if (mode === 'xp') {
    const score = day.completedModules * 50 + day.xpEarned;
    if (score <= 0) return 0;
    if (score >= 250 || day.completedModules >= 3) return 4;
    if (score >= 150 || day.completedModules >= 2) return 3;
    if (score >= 50 || day.completedModules >= 1) return 2;
    return 1;
  }
  // Combined smart activity score
  if (!day.active) return 0;
  const smartScore =
    minutes +
    day.completedModules * 25 +
    day.certificatesCount * 40 +
    day.notesCount * 8 +
    day.enrollmentsCount * 10;
  if (smartScore >= 95 || day.completedModules >= 3 || day.certificatesCount >= 1) return 4;
  if (smartScore >= 50 || day.completedModules >= 2) return 3;
  if (smartScore >= 20 || day.completedModules >= 1 || day.notesCount >= 2) return 2;
  return 1;
}

const LEVEL_STYLES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-slate-100 dark:bg-slate-800/80 border-slate-200/70 dark:border-slate-700/60',
  1: 'bg-emerald-200 dark:bg-emerald-900/75 border-emerald-300/70 dark:border-emerald-700/60',
  2: 'bg-emerald-400 dark:bg-emerald-700 border-emerald-500/60 dark:border-emerald-600',
  3: 'bg-emerald-500 dark:bg-emerald-500 border-emerald-600/60 dark:border-emerald-400',
  4: 'bg-emerald-600 dark:bg-emerald-400 border-emerald-700/60 dark:border-emerald-300',
};

export function StudyActivityHeatmap({
  onOpenCourse,
  onOpenMasterclass,
}: StudyActivityHeatmapProps) {
  const { t, language } = useI18n();
  const { firebaseUser, profile } = useAuth();
  const {
    courses,
    masterclasses,
    lessonsByCourseId,
    ensureCourseLessons,
    lessonProgress,
    xpTransactions,
    enrollments,
    certificates,
    bookmarks,
    lessonNotes,
    dailyStudyLog,
  } = usePlatform();

  const [mode, setMode] = useState<HeatmapMode>('all');
  const [hoveredDay, setHoveredDay] = useState<DaySummary | null>(null);
  const [pinnedDayKey, setPinnedDayKey] = useState<string | null>(null);
  const requestedLessonsRef = useRef<Set<string>>(new Set());

  const locale = language === 'ar' ? 'ar-MA' : language;

  // Lazily resolve lesson titles for courses the student actually progressed in
  useEffect(() => {
    const courseIds = new Set<string>();
    for (const lp of lessonProgress) {
      if (lp.courseId) courseIds.add(lp.courseId);
    }
    for (const cid of courseIds) {
      if (!lessonsByCourseId[cid] && !requestedLessonsRef.current.has(cid)) {
        requestedLessonsRef.current.add(cid);
        void ensureCourseLessons(cid).catch(() => {
          // non-fatal
        });
      }
    }
  }, [ensureCourseLessons, lessonProgress, lessonsByCourseId]);

  const mergedNotes = useMemo(() => {
    const localNotes = readLocalLessonNotes(firebaseUser?.uid);
    const byId = new Map<string, LessonNote>();
    for (const n of localNotes) {
      byId.set(n.id, n);
    }
    for (const n of lessonNotes) {
      byId.set(n.id, n);
    }
    return Array.from(byId.values());
  }, [firebaseUser?.uid, lessonNotes]);

  const courseById = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);
  const mcById = useMemo(() => new Map(masterclasses.map((m) => [m.id, m])), [masterclasses]);

  const {
    weeks,
    monthLabels,
    weekdayLabels,
    activeDaysCount,
    streakCount,
    bestStreak,
    totalFocusSeconds,
    todaySeconds,
    weeklyDeltaPercent,
    peakWeekdayLabel,
    weeklyAverageSeconds,
    dayMap,
    todayKey,
    latestActiveKey,
  } = useMemo(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayIsoKey = toLocalDayKey(today)!;
    const todayWeekdayIndex = (today.getDay() + 6) % 7; // Monday = 0 ... Sunday = 6
    const currentWeekMonday = addDays(today, -todayWeekdayIndex);
    const startMonday = addDays(currentWeekMonday, -15 * 7);

    // Pre-bucket Firestore sources by local YYYY-MM-DD day key
    const lpByDay = new Map<string, typeof lessonProgress>();
    for (const lp of lessonProgress) {
      const k = toLocalDayKey(lp.completed && lp.completedAt ? lp.completedAt : lp.updatedAt);
      if (k) {
        const list = lpByDay.get(k) || [];
        list.push(lp);
        lpByDay.set(k, list);
      }
    }

    const xpByDay = new Map<string, number>();
    for (const tx of xpTransactions) {
      const k = toLocalDayKey(tx.createdAt);
      if (k) {
        xpByDay.set(k, (xpByDay.get(k) || 0) + Math.max(0, tx.amount || 0));
      }
    }

    const enrollmentsByDay = new Map<string, typeof enrollments>();
    for (const enr of enrollments) {
      const k = toLocalDayKey(enr.enrolledAt);
      if (k) {
        const list = enrollmentsByDay.get(k) || [];
        list.push(enr);
        enrollmentsByDay.set(k, list);
      }
    }

    const certsByDay = new Map<string, typeof certificates>();
    for (const cert of certificates) {
      const k = toLocalDayKey(cert.issuedAt);
      if (k) {
        const list = certsByDay.get(k) || [];
        list.push(cert);
        certsByDay.set(k, list);
      }
    }

    const notesByDay = new Map<string, LessonNote[]>();
    for (const note of mergedNotes) {
      const k = toLocalDayKey(note.createdAt);
      if (k) {
        const list = notesByDay.get(k) || [];
        list.push(note);
        notesByDay.set(k, list);
      }
    }

    const bookmarksByDay = new Map<string, typeof bookmarks>();
    for (const bm of bookmarks) {
      const k = toLocalDayKey(bm.createdAt);
      if (k) {
        const list = bookmarksByDay.get(k) || [];
        list.push(bm);
        bookmarksByDay.set(k, list);
      }
    }

    const weeksGrid: Array<Array<DaySummary | null>> = [];
    const builtDayMap = new Map<string, DaySummary>();
    const weekdaySeconds = [0, 0, 0, 0, 0, 0, 0];

    for (let w = 0; w < 16; w++) {
      const col: Array<DaySummary | null> = [];
      for (let r = 0; r < 7; r++) {
        const cellDate = addDays(startMonday, w * 7 + r);
        if (cellDate.getTime() > today.getTime()) {
          col.push(null);
          continue;
        }
        const key = toLocalDayKey(cellDate)!;
        const dailyEntry = dailyStudyLog[key];
        const dayLp = lpByDay.get(key) || [];
        const dayEnrollments = enrollmentsByDay.get(key) || [];
        const dayCerts = certsByDay.get(key) || [];
        const dayNotes = notesByDay.get(key) || [];
        const dayBookmarks = bookmarksByDay.get(key) || [];
        const xpEarned = xpByDay.get(key) || 0;

        // Calculate watch seconds: prefer granular dailyStudyLog seconds, fallback to lessonProgress sums
        const lpSecondsSum = dayLp.reduce(
          (sum, lp) => sum + Math.max(0, lp.watchedSeconds || 0),
          0
        );
        const seconds = Math.max(dailyEntry?.seconds || 0, lpSecondsSum);
        const completedLp = dayLp.filter((lp) => lp.completed);
        const completedModules = completedLp.length;

        // Build chronological, deduplicated "What Happened" event timeline
        const events: TimelineEvent[] = [];

        // 1. Certificates earned
        for (const cert of dayCerts) {
          events.push({
            id: `cert:${cert.certificateId}`,
            kind: 'certificate',
            title: cert.courseTitle,
            subtitle: t.gamification.eventEarnedCert,
            metric: cert.certificateId,
            courseId: cert.courseId,
          });
        }

        // 2. Completed lessons with real titles
        for (const lp of completedLp) {
          const course = courseById.get(lp.courseId);
          const lessons = lessonsByCourseId[lp.courseId] || [];
          const lesson = lessons.find((l) => l.id === lp.lessonId);
          events.push({
            id: `completed:${lp.id}`,
            kind: 'completed_lesson',
            title: lesson?.title || course?.title || lp.courseId,
            subtitle: course?.title ? `${t.gamification.eventCompletedLesson} · ${course.title}` : t.gamification.eventCompletedLesson,
            metric: lp.watchedSeconds > 0 ? formatFocusDuration(lp.watchedSeconds) : undefined,
            courseId: lp.courseId,
          });
        }

        // 3. Studied courses & masterclasses from structured daily log (and fallback from lessonProgress)
        const recordedCourseIds = new Set<string>();
        if (dailyEntry?.items) {
          for (const item of Object.values(dailyEntry.items)) {
            if (item.itemType === 'course') {
              recordedCourseIds.add(item.itemId);
              const course = courseById.get(item.itemId);
              events.push({
                id: `study:course:${item.itemId}`,
                kind: 'studied_course',
                title: course?.title || item.title,
                subtitle: t.gamification.eventWatchedCourse,
                metric: item.seconds > 0 ? formatFocusDuration(item.seconds) : undefined,
                courseId: item.itemId,
              });
            } else if (item.itemType === 'masterclass') {
              const mc = mcById.get(item.itemId);
              events.push({
                id: `study:mc:${item.itemId}`,
                kind: 'studied_masterclass',
                title: mc?.title || item.title,
                subtitle: t.gamification.eventWatchedMasterclass,
                metric: item.seconds > 0 ? formatFocusDuration(item.seconds) : undefined,
                masterclassId: item.itemId,
              });
            }
          }
        }

        // Add any course from dayLp that wasn't already covered in dailyEntry.items or completedLp
        const lpGroupedByCourse = new Map<string, number>();
        for (const lp of dayLp) {
          if (!recordedCourseIds.has(lp.courseId)) {
            lpGroupedByCourse.set(
              lp.courseId,
              (lpGroupedByCourse.get(lp.courseId) || 0) + Math.max(0, lp.watchedSeconds || 0)
            );
          }
        }
        for (const [cid, sec] of lpGroupedByCourse.entries()) {
          const course = courseById.get(cid);
          events.push({
            id: `lp_course:${cid}`,
            kind: 'studied_course',
            title: course?.title || cid,
            subtitle: t.gamification.eventWatchedCourse,
            metric: sec > 0 ? formatFocusDuration(sec) : undefined,
            courseId: cid,
          });
        }

        // 4. Smart Notes grouped by course
        if (dayNotes.length > 0) {
          const notesByCourse = new Map<string, LessonNote[]>();
          for (const note of dayNotes) {
            const list = notesByCourse.get(note.courseId) || [];
            list.push(note);
            notesByCourse.set(note.courseId, list);
          }
          for (const [cid, list] of notesByCourse.entries()) {
            const course = courseById.get(cid);
            events.push({
              id: `notes:${cid}`,
              kind: 'note',
              title: course?.title || list[0].lessonTitle || cid,
              subtitle: t.gamification.eventTookNotes,
              metric: `${list.length} ${t.gamification.smartNotesTaken}`,
              courseId: cid,
            });
          }
        }

        // 5. Enrollments started
        for (const enr of dayEnrollments) {
          const course = courseById.get(enr.courseId);
          events.push({
            id: `enroll:${enr.id}`,
            kind: 'enrollment',
            title: course?.title || enr.courseId,
            subtitle: t.gamification.eventEnrolledCourse,
            courseId: enr.courseId,
          });
        }

        // 6. Bookmarks saved
        for (const bm of dayBookmarks) {
          if (bm.itemType === 'course') {
            const course = courseById.get(bm.itemId);
            if (course) {
              events.push({
                id: `bm:${bm.id}`,
                kind: 'bookmark',
                title: course.title,
                subtitle: t.gamification.eventBookmarkedItem,
                courseId: course.id,
              });
            }
          } else {
            const mc = mcById.get(bm.itemId);
            if (mc) {
              events.push({
                id: `bm:${bm.id}`,
                kind: 'bookmark',
                title: mc.title,
                subtitle: t.gamification.eventBookmarkedItem,
                masterclassId: mc.id,
              });
            }
          }
        }

        const active =
          seconds > 0 ||
          completedModules > 0 ||
          xpEarned > 0 ||
          dayNotes.length > 0 ||
          dayCerts.length > 0 ||
          dayEnrollments.length > 0 ||
          dayBookmarks.length > 0 ||
          dayLp.length > 0;

        if (active) {
          weekdaySeconds[r] += Math.max(seconds, completedModules * 600);
        }

        const summary: DaySummary = {
          key,
          date: cellDate,
          seconds,
          completedModules,
          xpEarned,
          notesCount: dayNotes.length,
          certificatesCount: dayCerts.length,
          enrollmentsCount: dayEnrollments.length,
          bookmarksCount: dayBookmarks.length,
          active,
          events,
        };
        col.push(summary);
        builtDayMap.set(key, summary);
      }
      weeksGrid.push(col);
    }

    // Month header anchors
    const monthFormatter = new Intl.DateTimeFormat(locale, { month: 'short' });
    const labels: Array<{ weekIndex: number; label: string }> = [];
    let prevMonth = -1;
    for (let w = 0; w < 16; w++) {
      const firstReal = weeksGrid[w].find((d): d is DaySummary => d !== null);
      if (!firstReal) continue;
      const firstOfMonthCell = weeksGrid[w].find((d) => d && d.date.getDate() === 1);
      const anchorDate = firstOfMonthCell ? firstOfMonthCell.date : firstReal.date;
      const m = anchorDate.getMonth();
      if (m !== prevMonth) {
        const lastLabel = labels[labels.length - 1];
        if (lastLabel && w - lastLabel.weekIndex <= 1 && lastLabel.weekIndex === 0) {
          labels.pop();
        }
        labels.push({ weekIndex: w, label: monthFormatter.format(anchorDate) });
        prevMonth = m;
      }
    }

    // Localized weekday labels
    const weekdayFormatter = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    const refMonday = new Date(2026, 10, 30);
    const wdNames = Array.from({ length: 7 }, (_, idx) =>
      weekdayFormatter.format(addDays(refMonday, idx))
    );

    // Overall aggregates + current & best streak across the 16-week window
    let activeDays = 0;
    let totalSec = 0;
    let bestRun = 0;
    let currentRun = 0;
    let mostRecentActive: string | null = null;

    const orderedDays = Array.from(builtDayMap.values()).sort(
      (a, b) => a.date.getTime() - b.date.getTime()
    );
    for (const day of orderedDays) {
      totalSec += day.seconds;
      if (day.active) {
        activeDays += 1;
        mostRecentActive = day.key;
        currentRun += 1;
        if (currentRun > bestRun) bestRun = currentRun;
      } else {
        currentRun = 0;
      }
    }

    let trailingStreak = 0;
    let cursor = builtDayMap.get(todayIsoKey)?.active ? today : addDays(today, -1);
    while (true) {
      const k = toLocalDayKey(cursor)!;
      if (!builtDayMap.get(k)?.active) break;
      trailingStreak += 1;
      cursor = addDays(cursor, -1);
    }

    const finalStreak = Math.max(trailingStreak, profile?.streakDays || 0);
    const finalBestStreak = Math.max(bestRun, finalStreak);
    if (finalStreak > 0 && activeDays === 0) {
      activeDays = 1;
    }

    // Week-over-week focus comparison (this week col 15 vs last week col 14)
    const thisWeekSec = (weeksGrid[15] || []).reduce((s, d) => s + (d?.seconds || 0), 0);
    const lastWeekSec = (weeksGrid[14] || []).reduce((s, d) => s + (d?.seconds || 0), 0);
    let deltaPct: number | null = null;
    if (lastWeekSec > 0) {
      deltaPct = Math.round(((thisWeekSec - lastWeekSec) / lastWeekSec) * 100);
    } else if (thisWeekSec > 0) {
      deltaPct = 100;
    }

    // Peak weekday across the 16 weeks
    let peakIdx = -1;
    let peakVal = 0;
    weekdaySeconds.forEach((val, idx) => {
      if (val > peakVal) {
        peakVal = val;
        peakIdx = idx;
      }
    });

    const activeWeeksCount = Math.max(
      1,
      weeksGrid.filter((col) => col.some((d) => d?.active)).length
    );

    return {
      weeks: weeksGrid,
      monthLabels: labels,
      weekdayLabels: {
        mon: wdNames[0],
        wed: wdNames[2],
        fri: wdNames[4],
      },
      activeDaysCount: activeDays,
      streakCount: finalStreak,
      bestStreak: finalBestStreak,
      totalFocusSeconds: totalSec,
      todaySeconds: builtDayMap.get(todayIsoKey)?.seconds || 0,
      weeklyDeltaPercent: deltaPct,
      peakWeekdayLabel: peakIdx >= 0 ? wdNames[peakIdx] : '—',
      weeklyAverageSeconds: Math.round(totalSec / activeWeeksCount),
      dayMap: builtDayMap,
      todayKey: todayIsoKey,
      latestActiveKey: mostRecentActive,
    };
  }, [
    bookmarks,
    certificates,
    courseById,
    dailyStudyLog,
    enrollments,
    lessonProgress,
    lessonsByCourseId,
    locale,
    mcById,
    mergedNotes,
    profile?.streakDays,
    t.gamification.eventBookmarkedItem,
    t.gamification.eventCompletedLesson,
    t.gamification.eventEarnedCert,
    t.gamification.eventEnrolledCourse,
    t.gamification.eventTookNotes,
    t.gamification.eventWatchedCourse,
    t.gamification.eventWatchedMasterclass,
    t.gamification.smartNotesTaken,
    xpTransactions,
  ]);

  // Smart default inspection: hovered day -> pinned day -> today (if active) -> latest active day -> today
  const effectivePinnedKey = useMemo(() => {
    if (pinnedDayKey && dayMap.has(pinnedDayKey)) return pinnedDayKey;
    if (dayMap.get(todayKey)?.active) return todayKey;
    if (latestActiveKey && dayMap.has(latestActiveKey)) return latestActiveKey;
    return todayKey;
  }, [dayMap, latestActiveKey, pinnedDayKey, todayKey]);

  const inspectedDay = hoveredDay || dayMap.get(effectivePinnedKey) || null;

  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    [locale]
  );

  const getIntensityLabel = (lvl: 0 | 1 | 2 | 3 | 4): string => {
    switch (lvl) {
      case 0:
        return t.gamification.intensityRest;
      case 1:
        return t.gamification.intensityLight;
      case 2:
        return t.gamification.intensitySteady;
      case 3:
        return t.gamification.intensityDeep;
      case 4:
        return t.gamification.intensityPeak;
    }
  };

  const renderEventIcon = (kind: TimelineEventKind) => {
    switch (kind) {
      case 'completed_lesson':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
      case 'studied_course':
        return <PlayCircle className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />;
      case 'studied_masterclass':
        return <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />;
      case 'certificate':
        return <Award className="w-4 h-4 text-amber-500 shrink-0" />;
      case 'note':
        return <StickyNote className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />;
      case 'enrollment':
        return <GraduationCap className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />;
      case 'bookmark':
        return <Bookmark className="w-4 h-4 text-rose-500 shrink-0" />;
    }
  };

  const viewport = useViewport();
  const gridScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = gridScrollRef.current;
    if (!el || !viewport.isMobile) return;
    el.scrollLeft = el.scrollWidth;
  }, [viewport.isMobile, viewport.width]);

  const inspectedLevel = inspectedDay ? getIntensityLevel(inspectedDay, mode) : 0;

  return (
    <section
      aria-labelledby="study-activity-heatmap-title"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-xs"
    >
      {/* Header Row */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
            <Calendar className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <h2
              id="study-activity-heatmap-title"
              className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100"
            >
              {t.gamification.heatmapTitle}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t.gamification.heatmapSubtitle}
            </p>
          </div>
        </div>

        {/* Summary Metric Chips */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="h-9 px-3.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/80 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 font-mono tabular-nums">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              {activeDaysCount} {t.gamification.activeDays}
            </span>
          </div>

          <div
            title={`${t.gamification.bestStreakLabel}: ${bestStreak}`}
            className="h-9 px-3.5 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/80 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 font-mono tabular-nums"
          >
            <Flame className="w-3.5 h-3.5 fill-current shrink-0" />
            <span>
              {streakCount} {t.gamification.dayStreakLabel}
            </span>
          </div>

          <div className="h-9 px-3.5 rounded-full bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/80 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center gap-1.5 font-mono tabular-nums">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>
              {formatChipFocus(totalFocusSeconds)} {t.gamification.focusHours}
            </span>
          </div>
        </div>
      </div>

      {/* Smart Controls + Micro Insights Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800/80">
        <div
          role="tablist"
          aria-label={t.gamification.heatmapTitle}
          className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/70 max-w-full overflow-x-auto"
        >
          {(
            [
              { id: 'all', label: t.gamification.heatmapViewAll },
              { id: 'focus', label: t.gamification.heatmapViewFocus },
              { id: 'xp', label: t.gamification.heatmapViewXp },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={mode === tab.id}
              onClick={() => setMode(tab.id)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                mode === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
            <span className="text-slate-400">{t.gamification.todayFocus}:</span>
            <strong className="text-slate-800 dark:text-slate-200">
              {formatFocusDuration(todaySeconds)}
            </strong>
          </span>

          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
            <span className="text-slate-400">{t.gamification.weeklyAvgLabel}:</span>
            <strong className="text-slate-800 dark:text-slate-200">
              {formatFocusDuration(weeklyAverageSeconds)}
            </strong>
          </span>

          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
            <span className="text-slate-400">{t.gamification.peakWeekdayLabel}:</span>
            <strong className="text-slate-800 dark:text-slate-200">{peakWeekdayLabel}</strong>
          </span>

          {weeklyDeltaPercent !== null && (
            <span
              className={`inline-flex items-center gap-1 font-mono tabular-nums font-semibold ${
                weeklyDeltaPercent >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {weeklyDeltaPercent >= 0 ? (
                <TrendingUp className="w-3.5 h-3.5" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5" />
              )}
              <span>
                {weeklyDeltaPercent >= 0 ? `+${weeklyDeltaPercent}%` : `${weeklyDeltaPercent}%`}{' '}
                {t.gamification.weeklyTrendLabel}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Heatmap Grid */}
      <div ref={gridScrollRef} className="overflow-x-auto -mx-1 px-1">
        <div className="min-w-[500px] sm:min-w-[540px] max-w-3xl space-y-2 pb-1">
          {/* Month Row */}
          <div className="grid grid-cols-[38px_repeat(16,minmax(0,1fr))] gap-1.5 items-end text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span aria-hidden="true" />
            {Array.from({ length: 16 }).map((_, wIdx) => {
              const found = monthLabels.find((m) => m.weekIndex === wIdx);
              return (
                <div key={wIdx} className="truncate leading-none pb-0.5">
                  {found ? found.label : ''}
                </div>
              );
            })}
          </div>

          {/* 7 Weekday Rows x 16 Week Columns */}
          <div className="grid grid-cols-[38px_repeat(16,minmax(0,1fr))] gap-1.5">
            {/* Weekday Y-axis Labels */}
            <div className="grid grid-rows-7 gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 select-none">
              <span className="flex items-center">{weekdayLabels.mon}</span>
              <span aria-hidden="true" />
              <span className="flex items-center">{weekdayLabels.wed}</span>
              <span aria-hidden="true" />
              <span className="flex items-center">{weekdayLabels.fri}</span>
              <span aria-hidden="true" />
              <span aria-hidden="true" />
            </div>

            {/* 16 Week Columns */}
            {weeks.map((weekCol, wIdx) => (
              <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                {weekCol.map((day, rIdx) => {
                  if (!day) {
                    return (
                      <div
                        key={rIdx}
                        className="aspect-square w-full max-w-[20px]"
                        aria-hidden="true"
                      />
                    );
                  }
                  const level = getIntensityLevel(day, mode);
                  const isSelected = inspectedDay?.key === day.key;
                  const isToday = day.key === todayKey;
                  const formattedDate = dateFormatter.format(day.date);
                  const tooltipLabel = day.active
                    ? `${formattedDate}: ${formatFocusDuration(day.seconds)} · ${day.completedModules} ${t.gamification.modulesCompleted}${
                        day.xpEarned > 0 ? ` · +${day.xpEarned} ${t.common.xp}` : ''
                      }`
                    : `${formattedDate}: ${t.gamification.noActivityRecorded}`;

                  return (
                    <button
                      key={day.key}
                      type="button"
                      title={tooltipLabel}
                      aria-label={tooltipLabel}
                      onMouseEnter={() => setHoveredDay(day)}
                      onMouseLeave={() => setHoveredDay(null)}
                      onFocus={() => setHoveredDay(day)}
                      onBlur={() => setHoveredDay(null)}
                      onClick={() => setPinnedDayKey(day.key)}
                      className={`aspect-square w-full max-w-[20px] rounded-[5px] border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                        LEVEL_STYLES[level]
                      } ${
                        isSelected
                          ? 'ring-2 ring-slate-900 dark:ring-white scale-110 z-10'
                          : isToday
                          ? 'ring-1 ring-blue-500/70 hover:scale-105'
                          : 'hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive "What Happened" Day Inspector */}
      {inspectedDay && (
        <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                {t.gamification.whatHappenedTitle}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                ·
              </span>
              <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {dateFormatter.format(inspectedDay.date)}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                  inspectedLevel === 0
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                    : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/80'
                }`}
              >
                {getIntensityLabel(inspectedLevel)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPinnedDayKey(todayKey)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  inspectedDay.key === todayKey
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                {t.gamification.jumpToToday}
              </button>
              {latestActiveKey && latestActiveKey !== todayKey && (
                <button
                  type="button"
                  onClick={() => setPinnedDayKey(latestActiveKey)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    inspectedDay.key === latestActiveKey
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                  }`}
                >
                  {t.gamification.jumpToLatest}
                </button>
              )}
            </div>
          </div>

          {/* 4-Metric Daily Breakdown Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3 py-2">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.gamification.focusHours}
              </p>
              <p className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {formatFocusDuration(inspectedDay.seconds)}
              </p>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3 py-2">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.gamification.modulesCompleted}
              </p>
              <p className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {inspectedDay.completedModules}
              </p>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3 py-2">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.common.xp}</p>
              <p className="font-mono tabular-nums text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                +{inspectedDay.xpEarned}
              </p>
            </div>
            <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3 py-2">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.learning.smartNotes}
              </p>
              <p className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {inspectedDay.notesCount}
              </p>
            </div>
          </div>

          {/* Real Event Timeline for Selected Day */}
          {inspectedDay.events.length > 0 ? (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
              {inspectedDay.events.map((ev) => {
                const clickable = Boolean(
                  (ev.courseId && onOpenCourse) || (ev.masterclassId && onOpenMasterclass)
                );
                return (
                  <button
                    key={ev.id}
                    type="button"
                    disabled={!clickable}
                    onClick={() => {
                      if (ev.courseId) onOpenCourse?.(ev.courseId);
                      else if (ev.masterclassId) onOpenMasterclass?.(ev.masterclassId);
                    }}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-start transition-colors ${
                      clickable
                        ? 'hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer'
                        : 'cursor-default'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {renderEventIcon(ev.kind)}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {ev.title}
                        </p>
                        {ev.subtitle && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {ev.subtitle}
                          </p>
                        )}
                      </div>
                    </div>
                    {ev.metric && (
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                        {ev.metric}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-1">
              {t.gamification.noActivityRecorded}
            </p>
          )}
        </div>
      )}

      {/* Footer Hint & Intensity Legend */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="text-slate-500 dark:text-slate-400">
          {t.gamification.heatmapHoverHint}
        </span>

        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
          <span>{t.gamification.heatmapLess}</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              aria-hidden="true"
              className={`w-3.5 h-3.5 rounded-[4px] border ${LEVEL_STYLES[lvl]}`}
            />
          ))}
          <span>{t.gamification.heatmapMore}</span>
        </div>
      </div>
    </section>
  );
}
