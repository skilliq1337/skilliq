import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Bookmark,
  BookOpen,
  Clock,
  Compass,
  History,
  Play,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { formatDuration } from '../../shared/youtube.ts';
import { isProjectCourse, matchesContentLanguages } from '../../shared/learning.ts';
import {
  computeRecentCourseSummaries,
  formatFocusDuration,
} from '../../shared/studyMetrics.ts';
import { PaginationControls } from '../common/PaginationControls.tsx';
import type { AppRoute } from '../../shared/types.ts';

interface RecentCoursesSectionProps {
  onNavigate: (route: AppRoute) => void;
  onOpenCourse: (courseId: string) => void;
  onStartLearning: (courseId: string, lessonId?: string) => void;
  onOpenCreator: (channelId: string) => void;
  pageSize?: number;
}

type RecentTab = 'studied' | 'newly-added';

export function RecentCoursesSection({
  onNavigate,
  onOpenCourse,
  onStartLearning,
  onOpenCreator,
  pageSize = 3,
}: RecentCoursesSectionProps) {
  const { t, language } = useI18n();
  const { firebaseUser, contentLanguages, setContentLanguages } = useAuth();
  const {
    courses,
    enrollments,
    lessonProgress,
    courseProgress,
    dailyStudyLog,
    lessonsByCourseId,
    ensureCourseLessons,
    bookmarks,
    toggleBookmark,
  } = usePlatform();

  const [activeTab, setActiveTab] = useState<RecentTab>('studied');
  const userSwitchedTabRef = useRef(false);
  const [page, setPage] = useState(1);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const fetchedCourseLessonsRef = useRef<Set<string>>(new Set());

  const activeContentLangs = contentLanguages;

  const recentSummaries = useMemo(
    () =>
      computeRecentCourseSummaries({
        courses,
        enrollments,
        lessonProgress,
        courseProgress,
        dailyStudyLog,
        lessonsByCourseId,
      }).filter((summary) => matchesContentLanguages(summary.course.language, activeContentLangs)),
    [
      activeContentLangs,
      courses,
      enrollments,
      lessonProgress,
      courseProgress,
      dailyStudyLog,
      lessonsByCourseId,
    ]
  );

  const newlyAddedCourses = useMemo(
    () =>
      courses
        .filter(
          (c) =>
            c.status === 'published' && matchesContentLanguages(c.language, activeContentLangs)
        )
        .slice()
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        ),
    [activeContentLangs, courses]
  );

  // If the student hasn't studied a course yet and hasn't manually switched tabs, show newly added tracks cleanly
  useEffect(() => {
    if (!userSwitchedTabRef.current) {
      if (recentSummaries.length > 0) {
        setActiveTab('studied');
      } else if (newlyAddedCourses.length > 0) {
        setActiveTab('newly-added');
      }
    }
  }, [newlyAddedCourses.length, recentSummaries.length]);

  // Lazily resolve lesson titles for recent courses on screen
  useEffect(() => {
    for (const summary of recentSummaries) {
      const cid = summary.course.id;
      if (!lessonsByCourseId[cid] && !fetchedCourseLessonsRef.current.has(cid)) {
        fetchedCourseLessonsRef.current.add(cid);
        void ensureCourseLessons(cid).catch(() => {
          // non-fatal
        });
      }
    }
  }, [ensureCourseLessons, lessonsByCourseId, recentSummaries]);

  const activeItemsCount =
    activeTab === 'studied' ? recentSummaries.length : newlyAddedCourses.length;
  const totalPages = Math.max(1, Math.ceil(activeItemsCount / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  useEffect(() => {
    if (page !== safePage) {
      setPage(safePage);
    }
  }, [page, safePage]);

  const pagedStudied = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return recentSummaries.slice(start, start + pageSize);
  }, [pageSize, recentSummaries, safePage]);

  const pagedNewCourses = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return newlyAddedCourses.slice(start, start + pageSize);
  }, [newlyAddedCourses, pageSize, safePage]);

  const locale = language === 'ar' ? 'ar-MA' : language;
  const dateFmt = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric',
      }),
    [locale]
  );

  const getDifficultyLabel = (diff: 'beginner' | 'intermediate' | 'advanced') => {
    if (diff === 'beginner') return t.learning.difficultyBeginner;
    if (diff === 'intermediate') return t.learning.difficultyIntermediate;
    return t.learning.difficultyAdvanced;
  };

  return (
    <section
      aria-labelledby="recent-courses-title"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-xs"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
            <History className="w-4 h-4" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="recent-courses-title"
                className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100"
              >
                {t.gamification.recentCoursesTitle}
              </h2>
              <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                ({activeItemsCount})
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t.gamification.recentCoursesSubtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <div
            role="tablist"
            aria-label={t.gamification.recentCoursesTitle}
            className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/70 max-w-full overflow-x-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'studied'}
              onClick={() => {
                userSwitchedTabRef.current = true;
                setActiveTab('studied');
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                activeTab === 'studied'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.gamification.recentlyStudiedTab} ({recentSummaries.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'newly-added'}
              onClick={() => {
                userSwitchedTabRef.current = true;
                setActiveTab('newly-added');
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                activeTab === 'newly-added'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.gamification.newlyAddedTab} ({newlyAddedCourses.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('my-learning')}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 px-2 py-1 whitespace-nowrap"
          >
            <span>{t.nav.myLearning}</span>
            <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>
        </div>
      </div>

      {/* Body */}
      {activeTab === 'studied' && recentSummaries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-8 text-center space-y-4">
          <div className="w-11 h-11 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto text-slate-400">
            <BookOpen className="w-5 h-5" />
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            {t.gamification.recentCoursesEmpty}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {newlyAddedCourses.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  userSwitchedTabRef.current = true;
                  setActiveTab('newly-added');
                  setPage(1);
                }}
                className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{t.gamification.newlyAddedTab}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{t.nav.explore}</span>
            </button>
          </div>
        </div>
      ) : activeTab === 'newly-added' && newlyAddedCourses.length === 0 ? (
        <div className="py-8 text-center space-y-2 text-sm text-slate-500 dark:text-slate-400">
          <p>{t.common.noResults}</p>
          {activeContentLangs.length > 0 && (
            <button
              type="button"
              onClick={() => void setContentLanguages([])}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              {t.settingsExt.contentLanguageReset}
            </button>
          )}
        </div>
      ) : activeTab === 'studied' ? (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {pagedStudied.map((summary) => {
              const { course } = summary;
              const thumbKey = `recent:${course.id}`;
              const thumbBroken = failedThumbs[thumbKey] || !course.thumbnailUrl;
              const isBookmarked = bookmarks.some(
                (b) => b.itemType === 'course' && b.itemId === course.id
              );

              return (
                <article
                  key={course.id}
                  className="group bg-slate-50/50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col hover:border-blue-300 dark:hover:border-blue-800 transition-colors"
                >
                  <div className="relative aspect-video bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onStartLearning(course.id, summary.lastLessonId)}
                      className="w-full h-full block text-start"
                    >
                      {!thumbBroken ? (
                        <img
                          src={course.thumbnailUrl}
                          alt={course.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedThumbs((prev) => ({ ...prev, [thumbKey]: true }))
                          }
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-4 text-slate-500">
                          <BookOpen className="w-7 h-7 mb-1.5 text-slate-400" />
                          <span className="text-xs font-medium line-clamp-2 text-center">
                            {course.title}
                          </span>
                        </div>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void toggleBookmark('course', course.id)}
                      aria-label={t.nav.bookmarks}
                      className={`absolute top-2.5 end-2.5 w-8 h-8 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 flex items-center justify-center transition-colors ${
                        isBookmarked
                          ? 'text-blue-600'
                          : 'text-slate-500 hover:text-blue-600'
                      }`}
                    >
                      <Bookmark
                        className={`w-4 h-4 ${isBookmarked ? 'fill-current' : ''}`}
                      />
                    </button>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {isProjectCourse(course) && (
                          <>
                            <span className="font-semibold text-amber-600 dark:text-amber-400">
                              {t.projects.badgeLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="truncate">{course.categoryName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{getDifficultyLabel(course.difficulty)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase font-mono">{course.language}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenCourse(course.id)}
                        className="text-start block w-full"
                      >
                        <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                          {course.title}
                        </h3>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenCreator(course.channelId)}
                        className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 truncate max-w-full"
                      >
                        <span className="truncate">{course.channelName}</span>
                        <BadgeCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      </button>

                      {summary.lastLessonTitle && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 pt-0.5">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {t.gamification.lastStudiedLabel}:
                          </span>{' '}
                          {summary.lastLessonTitle}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2.5 pt-2.5 border-t border-slate-200/80 dark:border-slate-800">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          <span>
                            {summary.completedLessons} / {summary.totalLessons}{' '}
                            {isProjectCourse(course) ? t.projects.practiceVideosLabel : t.common.lessons}
                          </span>
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {summary.progressPercent}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              summary.completed ? 'bg-emerald-500' : 'bg-blue-600'
                            }`}
                            style={{ width: `${Math.min(100, summary.progressPercent)}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 truncate">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {summary.watchedSeconds > 0
                              ? formatFocusDuration(summary.watchedSeconds)
                              : dateFmt.format(new Date(summary.lastStudiedAt))}
                          </span>
                        </span>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onStartLearning(course.id, summary.lastLessonId)
                            }
                            className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" />
                            <span>
                              {summary.progressPercent > 0
                                ? t.learning.resumeLesson
                                : t.learning.startCourse}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <PaginationControls
            currentPage={safePage}
            totalItems={recentSummaries.length}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {pagedNewCourses.map((course) => {
              const thumbKey = `new:${course.id}`;
              const thumbBroken = failedThumbs[thumbKey] || !course.thumbnailUrl;
              const isBookmarked = bookmarks.some(
                (b) => b.itemType === 'course' && b.itemId === course.id
              );
              const cp = courseProgress.find((p) => p.courseId === course.id);

              return (
                <article
                  key={course.id}
                  className="group bg-slate-50/50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col hover:border-blue-300 dark:hover:border-blue-800 transition-colors"
                >
                  <div className="relative aspect-video bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onOpenCourse(course.id)}
                      className="w-full h-full block text-start"
                    >
                      {!thumbBroken ? (
                        <img
                          src={course.thumbnailUrl}
                          alt={course.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedThumbs((prev) => ({ ...prev, [thumbKey]: true }))
                          }
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-4 text-slate-500">
                          <BookOpen className="w-7 h-7 mb-1.5 text-slate-400" />
                          <span className="text-xs font-medium line-clamp-2 text-center">
                            {course.title}
                          </span>
                        </div>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void toggleBookmark('course', course.id)}
                      aria-label={t.nav.bookmarks}
                      className={`absolute top-2.5 end-2.5 w-8 h-8 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 flex items-center justify-center transition-colors ${
                        isBookmarked
                          ? 'text-blue-600'
                          : 'text-slate-500 hover:text-blue-600'
                      }`}
                    >
                      <Bookmark
                        className={`w-4 h-4 ${isBookmarked ? 'fill-current' : ''}`}
                      />
                    </button>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {isProjectCourse(course) && (
                          <>
                            <span className="font-semibold text-amber-600 dark:text-amber-400">
                              {t.projects.badgeLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="truncate">{course.categoryName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{getDifficultyLabel(course.difficulty)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase font-mono">{course.language}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenCourse(course.id)}
                        className="text-start block w-full"
                      >
                        <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                          {course.title}
                        </h3>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenCreator(course.channelId)}
                        className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 truncate max-w-full"
                      >
                        <span className="truncate">{course.channelName}</span>
                        <BadgeCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      </button>
                    </div>

                    <div className="space-y-2.5 pt-2.5 border-t border-slate-200/80 dark:border-slate-800">
                      {cp && cp.progressPercent > 0 && (
                        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-blue-600"
                            style={{ width: `${Math.min(100, cp.progressPercent)}%` }}
                          />
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>
                            {course.lessonCount}{' '}
                            {isProjectCourse(course) ? t.projects.practiceVideosLabel : t.common.lessons} ·{' '}
                            {formatDuration(course.totalDurationSeconds)}
                          </span>
                        </span>

                        <button
                          type="button"
                          onClick={() => onOpenCourse(course.id)}
                          className="font-sans text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Play className="w-3 h-3" />
                          <span>
                            {isProjectCourse(course) ? t.projects.startProject : t.learning.startCourse}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <PaginationControls
            currentPage={safePage}
            totalItems={newlyAddedCourses.length}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </>
      )}
    </section>
  );
}
