import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  BadgeCheck,
  Bookmark,
  CheckCircle2,
  Clock,
  Eye,
  Flag,
  ListVideo,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  MonitorSmartphone,
  Play,
  PlayCircle,
  RotateCcw,
  StickyNote,
  ThumbsUp,
  Users,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import {
  computeLessonStates,
  filterPlayableLessons,
  isProjectCourse,
  matchesContentLanguages,
} from '../../shared/learning.ts';
import {
  categorySupportsSection,
  getCategoryBreadcrumb,
  getCategoryWithDescendantIds,
} from '../../shared/telemetry.ts';
import { formatDuration } from '../../shared/youtube.ts';
import {
  enterDesktopFullscreen,
  exitDesktopFullscreen,
  openSafeExternalUrl,
} from '../../lib/desktopBridge.ts';
import { apiRequestJson } from '../../lib/apiClient.ts';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import { validateDesktopRuntimeConfig } from '../../lib/runtimeConfig.ts';
import { YouTubeLearningPlayer } from '../player/YouTubeLearningPlayer.tsx';
import { SmartNotesPanel } from '../player/SmartNotesPanel.tsx';
import { ReportIssueModal } from '../player/ReportIssueModal.tsx';
import { CategoryFilterSidebar } from './CategoryFilterSidebar.tsx';
import { PaginationControls } from '../common/PaginationControls.tsx';
import { ContentLanguageSelector } from '../common/ContentLanguageSelector.tsx';
import { usePublicYouTubeStats } from '../../hooks/usePublicYouTubeStats.ts';
import type {
  AppLanguage,
  AppRoute,
  Course,
  Masterclass,
  VideoLesson,
  YouTubeVideoDetailsResponse,
} from '../../shared/types.ts';

function YouTubePlayIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#FF0000"
        d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"
      />
      <path fill="#FFFFFF" d="m9.545 15.568 6.273-3.568-6.273-3.568v7.136z" />
    </svg>
  );
}

function formatCompactMetric(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value
  );
}

interface CourseDetailsViewProps {
  courseId: string;
  onBack: () => void;
  onStartLearning: (courseId: string, lessonId?: string) => void;
  onOpenCreator: (channelId: string) => void;
  onRequireLogin?: (courseId: string) => void;
}

export function CourseDetailsView({
  courseId,
  onBack,
  onStartLearning,
  onOpenCreator,
  onRequireLogin,
}: CourseDetailsViewProps) {
  const { t } = useI18n();
  const { firebaseUser } = useAuth();
  const {
    courses,
    creators,
    enrollments,
    lessonProgress,
    bookmarks,
    platformSettings,
    ensureCourseLessons,
    enrollInCourse,
    toggleBookmark,
  } = usePlatform();

  const [lessons, setLessons] = useState<VideoLesson[]>([]);
  const [enrolling, setEnrolling] = useState(false);

  const course = courses.find((c) => c.id === courseId);
  const creator = creators.find((cr) => cr.channelId === course?.channelId);
  const enrollment = enrollments.find((e) => e.courseId === courseId);
  const isBookmarked = bookmarks.some((b) => b.itemType === 'course' && b.itemId === courseId);

  useEffect(() => {
    void ensureCourseLessons(courseId)
      .then(setLessons)
      .catch(() => setLessons([]));
  }, [courseId, ensureCourseLessons]);

  // Automatic background playlist sync when opening a course (server enforces 5-min cooldown)
  useEffect(() => {
    if (!courseId || !course || course.isFixture || !course.playlistId) return;
    let cancelled = false;
    void apiRequestJson<{
      updated?: boolean;
      addedCount?: number;
      updatedCount?: number;
      removedCount?: number;
    }>(`/api/youtube/sync-course/${encodeURIComponent(courseId)}`, { method: 'POST' })
      .then((res) => {
        if (cancelled || !res?.updated) return;
        if (
          (res.addedCount || 0) > 0 ||
          (res.updatedCount || 0) > 0 ||
          (res.removedCount || 0) > 0
        ) {
          void ensureCourseLessons(courseId, { force: true })
            .then((fresh) => {
              if (!cancelled) setLessons(fresh);
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        // Non-blocking: falls back to current Firestore syllabus
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, course?.id, course?.isFixture, course?.playlistId, ensureCourseLessons]);

  const detailStats = usePublicYouTubeStats({
    playlistIds: course && !course.isFixture && course.playlistId ? [course.playlistId] : [],
    channelIds: course && !course.isFixture && course.channelId ? [course.channelId] : [],
    enabled: Boolean(course && !course.isFixture),
  });
  const liveCreator =
    (course?.channelId ? detailStats.channels?.[course.channelId] : undefined) || creator;

  const progressMap = useMemo(() => {
    const map: Record<string, (typeof lessonProgress)[number]> = {};
    for (const lp of lessonProgress) {
      if (lp.courseId === courseId) map[lp.lessonId] = lp;
    }
    return map;
  }, [courseId, lessonProgress]);

  const lessonStates = useMemo(
    () => computeLessonStates(filterPlayableLessons(lessons), progressMap),
    [lessons, progressMap]
  );

  if (!course) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 hover:text-slate-900"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{t.common.back}</span>
        </button>
        <p className="text-sm text-slate-500">{t.common.noResults}</p>
      </div>
    );
  }

  const handleEnrollOrStart = async () => {
    if (!firebaseUser) {
      onRequireLogin?.(course.id);
      return;
    }
    setEnrolling(true);
    try {
      if (!enrollment) {
        await enrollInCourse(course.id);
      }
      onStartLearning(course.id, enrollment?.currentLessonId || lessons[0]?.id);
    } finally {
      setEnrolling(false);
    }
  };

  const isProject = isProjectCourse(course);
  const certificatesEnabled = !isProject || platformSettings?.enableProjectsCertificates !== false;

  return (
    <div className="space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
      >
        <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        <span>{t.common.back}</span>
      </button>

      <div className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        <div className="lg:col-span-8 space-y-5 sm:space-y-6 min-w-0">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center flex-wrap gap-2 text-xs text-slate-500 dark:text-slate-400">
              {isProject && (
                <>
                  <span className="font-semibold text-[#D97706] dark:text-[#F59E0B]">
                    {t.projects.badgeLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{course.categoryName}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{course.difficulty}</span>
              <span aria-hidden="true">·</span>
              <span className="uppercase font-mono">{course.language}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {lessons.length || detailStats.playlists[course.playlistId]?.lessonCount || course.lessonCount}{' '}
                {isProject ? t.projects.practiceVideosLabel : t.common.lessons}
              </span>
            </div>

            <h1 className="font-display text-xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 break-words">
              {course.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5" title={t.learning.views}>
                <Eye className="w-4 h-4 text-slate-400 shrink-0" />
                <span>
                  {formatCompactMetric(
                    detailStats.playlists[course.playlistId]?.viewCount ?? course.viewCount
                  )}{' '}
                  {t.learning.views}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5" title={t.learning.likes}>
                <ThumbsUp className="w-4 h-4 text-slate-400 shrink-0" />
                <span>
                  {formatCompactMetric(
                    detailStats.playlists[course.playlistId]?.likeCount ?? course.likeCount
                  )}{' '}
                  {t.learning.likes}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5" title={t.learning.comments}>
                <MessageSquare className="w-4 h-4 text-slate-400 shrink-0" />
                <span>
                  {formatCompactMetric(
                    detailStats.playlists[course.playlistId]?.commentCount ?? course.commentCount
                  )}{' '}
                  {t.learning.comments}
                </span>
              </span>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {course.description}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                disabled={enrolling}
                onClick={() => void handleEnrollOrStart()}
                className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                {firebaseUser ? <Play className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                <span>
                  {!firebaseUser
                    ? t.learning.signInToLearn
                    : enrollment
                    ? t.learning.resumeLesson
                    : isProject
                    ? t.projects.startProject
                    : t.learning.enrollNow}
                </span>
              </button>

              {firebaseUser && (
                <button
                  type="button"
                  onClick={() => void toggleBookmark('course', course.id)}
                  className="h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-blue-600 text-blue-600' : ''}`} />
                  <span>{t.nav.bookmarks}</span>
                </button>
              )}
            </div>
          </div>

          {/* Sequential Syllabus Preview */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 space-y-1">
              <h2 className="font-display text-lg font-bold">{t.learning.syllabus}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.learning.sequentialNote}
              </p>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {lessonStates.map(({ lesson, state }, idx) => {
                const isLastLesson = certificatesEnabled && idx === lessonStates.length - 1;
                return (
                  <div
                    key={lesson.id}
                    className={`px-3.5 sm:px-5 py-3.5 flex items-center justify-between gap-3 sm:gap-4 transition-colors ${
                      isLastLesson
                        ? state === 'completed'
                          ? 'bg-emerald-50/50 dark:bg-emerald-950/20 hover:bg-emerald-50/80 dark:hover:bg-emerald-950/30'
                          : 'bg-amber-50/40 dark:bg-amber-950/15 hover:bg-amber-50/70 dark:hover:bg-amber-950/25'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <span className="font-mono tabular-nums text-xs text-slate-400 w-6 pt-0.5 shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="pt-0.5 shrink-0">
                        {!firebaseUser ? (
                          <Lock className="w-4 h-4 text-slate-400" />
                        ) : state === 'completed' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : state === 'unlocked' ? (
                          <PlayCircle className="w-4 h-4 text-blue-600" />
                        ) : state === 'unavailable' ? (
                          <AlertCircle className="w-4 h-4 text-amber-500" />
                        ) : (
                          <Lock className="w-4 h-4 text-slate-400" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={!firebaseUser || state === 'locked' || state === 'unavailable'}
                            onClick={() => onStartLearning(course.id, lesson.id)}
                            className="text-sm font-medium text-start truncate max-w-full disabled:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                          >
                            {lesson.title}
                          </button>
                          {isLastLesson && (
                            <span
                              title={t.learning.finalLessonCertHint}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${
                                state === 'completed'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                              }`}
                            >
                              <Award className="w-3 h-3 shrink-0" />
                              <span>{t.learning.certificateBadge}</span>
                            </span>
                          )}
                        </div>
                        {isLastLesson && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            {t.learning.finalLessonCertHint}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">
                      {formatDuration(lesson.durationSeconds)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Creator Attribution Card */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t.learning.originalCreator}
            </p>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0">
                <img
                  src={liveCreator?.thumbnailUrl || course.thumbnailUrl}
                  alt={liveCreator?.channelName || course.channelName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5 truncate">
                  <span className="truncate">{liveCreator?.channelName || course.channelName}</span>
                  <BadgeCheck className="w-4 h-4 text-blue-500 shrink-0" aria-label={t.learning.verifiedCreator} />
                </h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {liveCreator
                    ? liveCreator.subscriberCountHidden || liveCreator.subscriberCount === null
                      ? t.common.hiddenByCreator
                      : `${formatCompactMetric(liveCreator.subscriberCount)} ${t.learning.subscribersLabel}`
                    : t.learning.originalCreator}
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {t.learning.creatorVsStaffNote}
            </p>
            <button
              type="button"
              onClick={() => onOpenCreator(course.channelId)}
              className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {t.common.viewProfile}
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
              {isProject ? t.learning.projectIncludesTitle : t.learning.courseIncludesTitle}
            </h3>
            <ul className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex items-center gap-2.5">
                <MonitorSmartphone className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{t.learning.includesCrossPlatform}</span>
              </li>
              {certificatesEnabled && (
                <li className="flex items-center gap-2.5">
                  <Award className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                  <span>{t.learning.includesCertificate}</span>
                </li>
              )}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

interface LearningPlayerViewProps {
  courseId: string;
  initialLessonId?: string;
  onBackToCourse: (courseId: string) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenCreator: (channelId: string) => void;
}

export function LearningPlayerView({
  courseId,
  initialLessonId,
  onBackToCourse,
  onNavigate,
  onOpenCreator,
}: LearningPlayerViewProps) {
  const { t } = useI18n();
  const { firebaseUser, profile } = useAuth();
  const {
    courses,
    creators,
    masterclasses,
    lessonProgress,
    platformSettings,
    ensureCourseLessons,
    recordPlaybackPosition,
    completeLesson,
  } = usePlatform();

  const [lessons, setLessons] = useState<VideoLesson[]>([]);
  const [lessonsLoaded, setLessonsLoaded] = useState(false);
  const [selectedLessonId, setSelectedLessonId] = useState<string | undefined>(initialLessonId);
  const [sidebarTab, setSidebarTab] = useState<'syllabus' | 'notes'>('syllabus');
  const [focusMode, setFocusMode] = useState(false);
  const [focusNotesOpen, setFocusNotesOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [currentVideoTime, setCurrentVideoTime] = useState(0);
  const [videoDetails, setVideoDetails] = useState<YouTubeVideoDetailsResponse | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [completionBanner, setCompletionBanner] = useState<{
    awardedXp: number;
    courseCompleted: boolean;
  } | null>(null);

  const enteredFullscreenForFocusRef = useRef(false);
  const fullscreenActiveByFocusRef = useRef(false);

  const course: Course | undefined = courses.find((c) => c.id === courseId);

  const setCourseFocusState = (next: boolean) => {
    setFocusMode(next);
    if (!next) {
      setFocusNotesOpen(false);
    }
    if (next) {
      if (!document.fullscreenElement) {
        enteredFullscreenForFocusRef.current = true;
        fullscreenActiveByFocusRef.current = false;
      }
      void enterDesktopFullscreen();
    } else if (enteredFullscreenForFocusRef.current) {
      enteredFullscreenForFocusRef.current = false;
      fullscreenActiveByFocusRef.current = false;
      void exitDesktopFullscreen();
    }
  };

  const toggleCourseFocusMode = () => {
    setCourseFocusState(!focusMode);
  };

  useEffect(() => {
    return () => {
      if (enteredFullscreenForFocusRef.current) {
        enteredFullscreenForFocusRef.current = false;
        fullscreenActiveByFocusRef.current = false;
        void exitDesktopFullscreen();
      }
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLessonsLoaded(false);
    void ensureCourseLessons(courseId)
      .then((loaded) => {
        if (!active) return;
        setLessons(loaded);
        if (!selectedLessonId && loaded.length > 0) {
          setSelectedLessonId(loaded[0].id);
        }
      })
      .catch(() => {
        if (active) setLessons([]);
      })
      .finally(() => {
        if (active) setLessonsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [courseId, ensureCourseLessons, selectedLessonId]);

  useEffect(() => {
    if (!courseId) return;
    let cancelled = false;
    void apiRequestJson<{
      updated?: boolean;
      addedCount?: number;
      updatedCount?: number;
      removedCount?: number;
    }>(`/api/youtube/sync-course/${encodeURIComponent(courseId)}`, { method: 'POST' })
      .then((res) => {
        if (cancelled || !res?.updated) return;
        if (
          (res.addedCount || 0) > 0 ||
          (res.updatedCount || 0) > 0 ||
          (res.removedCount || 0) > 0
        ) {
          void ensureCourseLessons(courseId, { force: true })
            .then((fresh) => {
              if (!cancelled) setLessons(fresh);
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, [courseId, ensureCourseLessons]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && focusMode) {
        setCourseFocusState(false);
      }
    };
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        if (enteredFullscreenForFocusRef.current) {
          fullscreenActiveByFocusRef.current = true;
        }
      } else if (
        focusMode &&
        enteredFullscreenForFocusRef.current &&
        fullscreenActiveByFocusRef.current
      ) {
        enteredFullscreenForFocusRef.current = false;
        fullscreenActiveByFocusRef.current = false;
        setFocusMode(false);
        setFocusNotesOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [focusMode]);

  const progressMap = useMemo(() => {
    const map: Record<string, (typeof lessonProgress)[number]> = {};
    for (const lp of lessonProgress) {
      if (lp.courseId === courseId) map[lp.lessonId] = lp;
    }
    return map;
  }, [courseId, lessonProgress]);

  const lessonStates = useMemo(
    () =>
      computeLessonStates(
        filterPlayableLessons(lessons),
        progressMap,
        platformSettings.strictSequentialUnlock !== false
      ),
    [lessons, platformSettings.strictSequentialUnlock, progressMap]
  );

  const activeEntry =
    lessonStates.find((s) => s.lesson.id === selectedLessonId) ||
    lessonStates.find((s) => s.state === 'unlocked') ||
    lessonStates[0];

  const activeVideoId = activeEntry?.lesson.videoId;

  useEffect(() => {
    setCurrentVideoTime(activeEntry?.progress?.lastPositionSeconds || 0);
  }, [activeEntry?.lesson.id]);

  useEffect(() => {
    if (!activeVideoId) return;
    let active = true;
    setDetailsLoading(true);
    setVideoDetails(null);

    void apiRequestJson<YouTubeVideoDetailsResponse>(
      `/api/youtube/video-details/${encodeURIComponent(activeVideoId)}`
    )
      .then((data) => {
        if (active && data) {
          setVideoDetails(data);
        }
      })
      .catch(() => {
        // Fallback to stored metadata quietly
      })
      .finally(() => {
        if (active) setDetailsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeVideoId]);

  const activeIndex = activeEntry
    ? lessonStates.findIndex((s) => s.lesson.id === activeEntry.lesson.id)
    : -1;
  const prevEntry =
    activeIndex > 0
      ? [...lessonStates.slice(0, activeIndex)].reverse().find((s) => s.state !== 'unavailable') ||
        null
      : null;
  const nextEntry =
    activeIndex >= 0
      ? lessonStates.slice(activeIndex + 1).find((s) => s.state !== 'unavailable') || null
      : null;

  const completedCount = lessonStates.filter((s) => s.state === 'completed').length;
  const availableCount = lessonStates.filter((s) => s.state !== 'unavailable').length || 1;
  const coursePct = Math.min(100, Math.round((completedCount / availableCount) * 100));

  const storedCreator = creators.find((cr) => cr.channelId === course?.channelId);
  const resolvedCreator = videoDetails?.channel || storedCreator || null;

  const moreTeacherCourses = useMemo(
    () =>
      course
        ? courses
            .filter(
              (c) => c.channelId === course.channelId && c.id !== course.id && c.status === 'published'
            )
            .slice(0, 3)
        : [],
    [course, courses]
  );

  const teacherMasterclasses = useMemo(
    () =>
      course
        ? masterclasses
            .filter((m) => m.channelId === course.channelId && m.status === 'published')
            .slice(0, 2)
        : [],
    [course, masterclasses]
  );

  if (!course || !activeEntry) {
    if (!lessonsLoaded) {
      return (
        <div className="p-8 text-sm text-slate-500">
          {t.common.loading}
        </div>
      );
    }
    return (
      <div className="p-6 sm:p-8 max-w-xl mx-auto space-y-4">
        <button
          type="button"
          onClick={() => onBackToCourse(courseId)}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{t.common.back}</span>
        </button>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-2">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {t.common.noResults}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.learning.offlineCourseUnavailable}
          </p>
        </div>
      </div>
    );
  }

  const displayViews = videoDetails?.stats.viewCount ?? activeEntry.lesson.viewCount;
  const displayLikes = videoDetails?.stats.likeCount ?? activeEntry.lesson.likeCount;
  const displayCommentsCount =
    videoDetails?.stats.commentCount ??
    activeEntry.lesson.commentCount ??
    (videoDetails?.comments.length ? videoDetails.comments.length : null);
  const comments = videoDetails?.comments || [];

  const handleSubscribe = () => {
    const channelId = resolvedCreator?.channelId || course.channelId;
    const subUrl = `https://www.youtube.com/channel/${encodeURIComponent(channelId)}?sub_confirmation=1`;
    void openSafeExternalUrl(subUrl);
  };

  const isProject = isProjectCourse(course);
  const certificatesEnabled = !isProject || platformSettings?.enableProjectsCertificates !== false;

  return (
    <div
      className={
        focusMode
          ? 'fixed inset-0 z-50 overflow-y-auto bg-slate-50 dark:bg-[#0B1120] px-3.5 sm:px-6 lg:px-10 py-4 sm:py-6 space-y-5'
          : 'space-y-6'
      }
    >
      {/* Top Course Progress & Quick Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              if (focusMode) setCourseFocusState(false);
              onBackToCourse(course.id);
            }}
            className="h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            <span>{t.common.back}</span>
          </button>
          <div className="min-w-0">
            <h1 className="font-display font-bold text-sm sm:text-lg truncate">
              {course.title}
            </h1>
            <button
              type="button"
              onClick={() => onOpenCreator(course.channelId)}
              className="text-xs text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center gap-1 max-w-full"
            >
              <span className="truncate">{resolvedCreator?.channelName || course.channelName}</span>
              <BadgeCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto justify-between sm:justify-end">
          <div className="flex flex-wrap items-center gap-2">
            {focusMode && (
              <button
                type="button"
                onClick={() => setFocusNotesOpen((v) => !v)}
                className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  focusNotesOpen
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <StickyNote className="w-3.5 h-3.5" />
                <span>{t.learning.smartNotes}</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleCourseFocusMode}
              className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                focusMode
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {focusMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{focusMode ? t.learning.exitFocusMode : t.learning.focusMode}</span>
            </button>

            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-700 dark:hover:bg-amber-950/40 dark:hover:text-amber-300 inline-flex items-center gap-1.5 transition-colors"
            >
              <Flag className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.learning.reportIssue}</span>
            </button>
          </div>

          <div className="text-end">
            <p className="font-mono tabular-nums text-[11px] sm:text-xs font-semibold">
              {completedCount} / {availableCount}{' '}
              {isProject ? t.projects.practiceVideosLabel : t.common.lessons} ({coursePct}%)
            </p>
            <div className="w-28 sm:w-36 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 mt-1 overflow-hidden">
              <div className="h-full bg-emerald-600 transition-all" style={{ width: `${coursePct}%` }} />
            </div>
          </div>
        </div>
      </div>

      {completionBanner?.courseCompleted && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Award className="w-5 h-5 text-emerald-600 shrink-0" />
            <p className="text-sm font-medium text-emerald-900 dark:text-emerald-200">
              {isProject ? t.projects.projectCompletedBanner : t.learning.courseCompletedBanner} (+
              {completionBanner.awardedXp} {t.common.xp})
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('certificates')}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
          >
            {t.learning.viewCertificate}
          </button>
        </div>
      )}

      {/* Main Learning Grid (switches cleanly into distraction-free Focus Mode) */}
      <div className={focusMode ? 'max-w-7xl mx-auto grid lg:grid-cols-12 gap-6 items-start' : 'grid lg:grid-cols-12 gap-6 items-start'}>
        <div className={focusMode && !focusNotesOpen ? 'lg:col-span-12 min-w-0 space-y-5' : 'lg:col-span-8 min-w-0 space-y-5'}>
          {activeEntry.state === 'locked' ? (
            <div className="aspect-video w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 text-white flex flex-col items-center justify-center p-8 text-center space-y-3">
              <Lock className="w-10 h-10 text-slate-400" />
              <h2 className="font-display text-lg font-semibold">{t.learning.lockedLesson}</h2>
              <p className="text-sm text-slate-300 max-w-md">{t.learning.sequentialNote}</p>
            </div>
          ) : activeEntry.state === 'unavailable' ? (
            <div className="aspect-video w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 text-white flex flex-col items-center justify-center p-8 text-center space-y-3">
              <AlertCircle className="w-10 h-10 text-amber-400" />
              <h2 className="font-display text-lg font-semibold">{t.learning.unavailableLesson}</h2>
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{t.learning.reportIssue}</span>
              </button>
            </div>
          ) : !validateDesktopRuntimeConfig().readyForLearningSession ? (
            <div className="aspect-video w-full rounded-2xl border border-red-200 dark:border-red-900/70 bg-slate-950 text-white flex flex-col items-center justify-center p-8 text-center space-y-3">
              <AlertCircle className="w-10 h-10 text-red-400" />
              <h2 className="font-display text-lg font-semibold">Desktop Configuration Error</h2>
              <p className="text-sm text-slate-300 max-w-lg">
                {validateDesktopRuntimeConfig().blockingError}
              </p>
              <button
                type="button"
                onClick={() => onBackToCourse(course.id)}
                className="h-9 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
              >
                {t.common.back}
              </button>
            </div>
          ) : (
            <YouTubeLearningPlayer
              key={activeEntry.lesson.id}
              videoId={activeEntry.lesson.videoId}
              durationSeconds={activeEntry.lesson.durationSeconds}
              initialPositionSeconds={activeEntry.progress?.lastPositionSeconds || 0}
              initialWatchedSeconds={activeEntry.progress?.watchedSeconds || 0}
              requiredWatchPercent={course.requiredWatchPercent || platformSettings.requiredWatchPercent || 100}
              isCompleted={activeEntry.state === 'completed'}
              allowCompletion
              isFocusMode={focusMode}
              onToggleFocusMode={toggleCourseFocusMode}
              onReportIssue={() => setReportOpen(true)}
              onVideoUnplayable={(code) => {
                const deadLessonId = activeEntry.lesson.id;
                const deadVideoId = activeEntry.lesson.videoId;
                const fallbackNext = nextEntry?.lesson.id || prevEntry?.lesson.id || '';
                void (async () => {
                  try {
                    const token = await firebaseUser?.getIdToken().catch(() => null);
                    if (!token) return;
                    const res = await apiRequestJson<{ removed?: boolean }>(
                      '/api/learning/report-unavailable-video',
                      {
                        method: 'POST',
                        token,
                        body: {
                          courseId: course.id,
                          lessonId: deadLessonId,
                          videoId: deadVideoId,
                          errorCode: code,
                        },
                      }
                    );
                    if (res?.removed) {
                      setLessons((prev) => prev.filter((l) => l.id !== deadLessonId));
                      if (fallbackNext) {
                        setSelectedLessonId(fallbackNext);
                      }
                    }
                  } catch {
                    // Non-blocking fallback: player shows Report Issue button
                  }
                })();
              }}
              onTimeUpdate={(sec) => setCurrentVideoTime(sec)}
              onProgressTick={(pos, sec, pct) => {
                void recordPlaybackPosition(course.id, activeEntry.lesson.id, pos, sec, pct);
              }}
              onCompleteLesson={async (intervals) => {
                const res = await completeLesson(course, activeEntry.lesson, intervals);
                setCompletionBanner({
                  awardedXp: res.awardedXp,
                  courseCompleted: res.courseCompleted,
                });
                if (!res.courseCompleted && nextEntry?.lesson.id) {
                  window.setTimeout(() => {
                    setSelectedLessonId(nextEntry.lesson.id);
                  }, 850);
                }
              }}
            />
          )}

          {/* Lesson Header + Views / Likes / Comments + Prev / Next */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
              <div className="space-y-2 min-w-0 flex-1">
                <h2 className="font-display text-base sm:text-xl font-bold text-slate-900 dark:text-slate-100 break-words">
                  {activeEntry.lesson.title}
                </h2>
                <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      {formatCompactMetric(displayViews)} {t.learning.views}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <ThumbsUp className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      {formatCompactMetric(displayLikes)} {t.learning.likes}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      {formatCompactMetric(displayCommentsCount)} {t.learning.comments}
                    </span>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  disabled={!prevEntry}
                  onClick={() => prevEntry && setSelectedLessonId(prevEntry.lesson.id)}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 flex-1 sm:flex-initial justify-center"
                >
                  <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                  <span>{t.common.previous}</span>
                </button>
                <button
                  type="button"
                  disabled={!nextEntry || nextEntry.state === 'locked'}
                  onClick={() => nextEntry && setSelectedLessonId(nextEntry.lesson.id)}
                  className="h-9 px-3 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40 flex-1 sm:flex-initial justify-center"
                >
                  <span>{t.common.next}</span>
                  <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </button>
              </div>
            </div>

            {!focusMode && (
              <>
                {/* Original Creator Bar */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => onOpenCreator(course.channelId)}
                    className="flex items-center gap-3 text-start group min-w-0"
                  >
                    <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden ring-2 ring-slate-200/70 dark:ring-slate-700 shrink-0">
                      <img
                        src={resolvedCreator?.thumbnailUrl || course.thumbnailUrl}
                        alt={resolvedCreator?.channelName || course.channelName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate">
                          {resolvedCreator?.channelName || course.channelName}
                        </span>
                        <BadgeCheck
                          className="w-4 h-4 text-blue-500 shrink-0"
                          aria-label={t.learning.verifiedCreator}
                        />
                      </div>
                      <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {resolvedCreator
                          ? resolvedCreator.subscriberCountHidden ||
                            resolvedCreator.subscriberCount === null
                            ? t.common.hiddenByCreator
                            : `${formatCompactMetric(resolvedCreator.subscriberCount)} ${t.learning.subscribersLabel}`
                          : t.learning.originalCreator}
                      </p>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenCreator(course.channelId)}
                      className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ListVideo className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{t.learning.seeMoreLessons}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSubscribe}
                      className="h-9 px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-2 shadow-xs transition-colors"
                    >
                      <YouTubePlayIcon className="w-4 h-4 shrink-0" />
                      <span>{t.learning.subscribeOnYouTube}</span>
                    </button>
                  </div>
                </div>

                {/* This Course / Project Includes */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <span className="font-display font-bold text-xs text-slate-900 dark:text-slate-100">
                    {isProject ? t.learning.projectIncludesTitle : t.learning.courseIncludesTitle}
                  </span>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-2">
                      <MonitorSmartphone className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>{t.learning.includesCrossPlatform}</span>
                    </span>
                    {certificatesEnabled && (
                      <span className="inline-flex items-center gap-2">
                        <Award className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                        <span>{t.learning.includesCertificate}</span>
                      </span>
                    )}
                  </div>
                </div>

                {activeEntry.lesson.description && (
                  <p className="pt-3 border-t border-slate-100 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {activeEntry.lesson.description}
                  </p>
                )}
              </>
            )}
          </div>

          {/* More Lessons of Same Teacher */}
          {!focusMode && (moreTeacherCourses.length > 0 || teacherMasterclasses.length > 0) && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                    {t.learning.moreFromTeacher}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 truncate">
                    <span className="truncate">· {resolvedCreator?.channelName || course.channelName}</span>
                    <BadgeCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenCreator(course.channelId)}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 shrink-0"
                >
                  <span>{t.common.viewProfile}</span>
                  <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                </button>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {moreTeacherCourses.map((other) => (
                  <button
                    key={other.id}
                    type="button"
                    onClick={() => onBackToCourse(other.id)}
                    className="group text-start rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden hover:border-blue-500/60 transition-colors bg-slate-50/50 dark:bg-slate-800/30"
                  >
                    <div className="aspect-video bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <img
                        src={other.thumbnailUrl}
                        alt={other.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                      />
                    </div>
                    <div className="p-3 space-y-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                        {other.title}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {other.lessonCount} {t.common.lessons} · {formatDuration(other.totalDurationSeconds)}
                      </p>
                    </div>
                  </button>
                ))}

                {teacherMasterclasses.map((mc) => (
                  <button
                    key={mc.id}
                    type="button"
                    onClick={() => onNavigate('masterclasses')}
                    className="group text-start rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden hover:border-blue-500/60 transition-colors bg-slate-50/50 dark:bg-slate-800/30"
                  >
                    <div className="aspect-video bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <img
                        src={mc.thumbnailUrl}
                        alt={mc.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                      />
                    </div>
                    <div className="p-3 space-y-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                        {mc.title}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {t.nav.masterclasses} · {formatDuration(mc.durationSeconds)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Video Comments Section */}
          {!focusMode && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{t.learning.commentsHeading}</span>
                </h3>
                <span className="font-mono tabular-nums text-xs text-slate-500">
                  {formatCompactMetric(displayCommentsCount)}
                </span>
              </div>

              {detailsLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
                  ))}
                </div>
              ) : comments.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  {t.learning.noCommentsYet}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {comments.map((comment) => (
                    <div key={comment.id} className="py-3.5 first:pt-0 last:pb-0 flex items-start gap-3">
                      {comment.authorAvatarUrl ? (
                        <img
                          src={comment.authorAvatarUrl}
                          alt={comment.authorName}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover bg-slate-100 dark:bg-slate-800 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0">
                          {comment.authorName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {comment.authorName}
                          </span>
                          <span className="text-slate-400 font-mono text-[11px]">
                            {new Date(comment.publishedAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
                          {comment.text}
                        </p>
                        {comment.likeCount > 0 && (
                          <div className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500">
                            <ThumbsUp className="w-3 h-3" />
                            <span>{formatCompactMetric(comment.likeCount)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right Sidebar: Sequential Syllabus & Smart Notes (or Smart Notes drawer in Focus Mode) */}
        {(!focusMode || focusNotesOpen) && (
          <aside className="lg:col-span-4 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {focusMode ? (
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-display font-bold text-sm flex items-center gap-2">
                  <StickyNote className="w-4 h-4 text-blue-600" />
                  <span>{t.learning.smartNotes}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setFocusNotesOpen(false)}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  {t.common.close}
                </button>
              </div>
            ) : (
              <div className="p-2 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-1.5 bg-slate-50/70 dark:bg-slate-950/30">
                <button
                  type="button"
                  onClick={() => setSidebarTab('syllabus')}
                  className={`h-9 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    sidebarTab === 'syllabus'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-800'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <ListVideo className="w-3.5 h-3.5" />
                  <span>{t.learning.syllabus}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('notes')}
                  className={`h-9 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    sidebarTab === 'notes'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-800'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <StickyNote className="w-3.5 h-3.5" />
                  <span>{t.learning.smartNotes}</span>
                </button>
              </div>
            )}

            {focusMode || sidebarTab === 'notes' ? (
              <SmartNotesPanel
                userId={firebaseUser?.uid}
                courseId={course.id}
                courseTitle={course.title}
                lessonId={activeEntry.lesson.id}
                lessonTitle={activeEntry.lesson.title}
                videoId={activeEntry.lesson.videoId}
                currentSeconds={currentVideoTime}
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[620px] overflow-y-auto">
                {lessonStates.map(({ lesson, state }, idx) => {
                  const isSelected = lesson.id === activeEntry.lesson.id;
                  const isLastLesson = certificatesEnabled && idx === lessonStates.length - 1;
                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      disabled={state === 'locked'}
                      title={isLastLesson ? t.learning.finalLessonCertHint : undefined}
                      onClick={() => setSelectedLessonId(lesson.id)}
                      className={`w-full px-4 py-3 text-start flex items-start gap-3 transition-colors ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-blue-950/50'
                          : isLastLesson
                          ? state === 'completed'
                            ? 'bg-emerald-50/45 dark:bg-emerald-950/20 hover:bg-emerald-50/75 dark:hover:bg-emerald-950/30'
                            : 'bg-amber-50/40 dark:bg-amber-950/15 hover:bg-amber-50/70 dark:hover:bg-amber-950/25'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      } disabled:opacity-50 disabled:cursor-not-allowed`}
                    >
                      <span className="font-mono tabular-nums text-xs text-slate-400 pt-0.5 shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                          {lesson.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                          <span>{formatDuration(lesson.durationSeconds)}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {state === 'completed'
                              ? t.learning.completedLesson
                              : state === 'locked'
                              ? t.learning.lockedLesson
                              : state === 'unavailable'
                              ? t.learning.unavailableLesson
                              : t.learning.unlockedLesson}
                          </span>
                          {isLastLesson && (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-sans font-semibold border shrink-0 ${
                                state === 'completed'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                              }`}
                            >
                              <Award className="w-2.5 h-2.5 shrink-0" />
                              <span>{t.learning.certificateBadge}</span>
                            </span>
                          )}
                        </div>
                        {isLastLesson && (
                          <p className="text-[11px] font-sans text-slate-500 dark:text-slate-400 leading-snug">
                            {t.learning.finalLessonCertHint}
                          </p>
                        )}
                      </div>
                      <span className="pt-0.5 shrink-0">
                        {state === 'completed' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : state === 'locked' ? (
                          <Lock className="w-4 h-4 text-slate-400" />
                        ) : (
                          <PlayCircle className="w-4 h-4 text-blue-600" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>
        )}
      </div>

      <ReportIssueModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        itemType="course"
        courseId={course.id}
        courseTitle={course.title}
        lessonId={activeEntry.lesson.id}
        lessonTitle={activeEntry.lesson.title}
        videoId={activeEntry.lesson.videoId}
        channelId={course.channelId}
        channelName={resolvedCreator?.channelName || course.channelName}
      />
    </div>
  );
}

interface MasterclassesViewProps {
  onOpenMasterclass: (masterclassId: string) => void;
  onOpenCreator: (channelId: string) => void;
  initialCategoryFilter?: { categoryId: string; nonce: number } | null;
}

const MASTERCLASSES_PAGE_SIZE = 12;

export function MasterclassesView({
  onOpenMasterclass,
  onOpenCreator,
  initialCategoryFilter,
}: MasterclassesViewProps) {
  const { t } = useI18n();
  const { firebaseUser, contentLanguages, setContentLanguages } = useAuth();
  const {
    masterclasses,
    categories,
    creators,
    bookmarks,
    toggleBookmark,
    isLoadingCatalog,
  } = usePlatform();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedLanguage, setSelectedLanguage] = useState<'all' | AppLanguage>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'popular' | 'duration'>('recent');
  const [currentPage, setCurrentPage] = useState(1);
  const [failedAvatarIds, setFailedAvatarIds] = useState<Record<string, boolean>>({});
  const gridTopRef = useRef<HTMLDivElement | null>(null);

  const creatorById = useMemo(
    () => new Map(creators.map((c) => [c.channelId, c])),
    [creators]
  );

  const activeContentLangs = contentLanguages;

  useEffect(() => {
    setSelectedCategory(initialCategoryFilter?.categoryId || 'all');
  }, [initialCategoryFilter?.categoryId, initialCategoryFilter?.nonce]);

  useEffect(() => {
    if (
      selectedLanguage !== 'all' &&
      activeContentLangs.length > 0 &&
      !activeContentLangs.includes(selectedLanguage)
    ) {
      setSelectedLanguage('all');
    }
  }, [activeContentLangs, selectedLanguage]);

  const published = useMemo(
    () =>
      masterclasses.filter(
        (m) =>
          m.status === 'published' && matchesContentLanguages(m.language, activeContentLangs)
      ),
    [activeContentLangs, masterclasses]
  );

  const matchesSearch = (mc: Masterclass) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const hay = `${mc.title} ${mc.categoryName} ${mc.channelName} ${mc.channelId} ${mc.description}`.toLowerCase();
    return hay.includes(q);
  };

  const selectedCategoryIds = useMemo(
    () =>
      selectedCategory === 'all'
        ? null
        : new Set(getCategoryWithDescendantIds(categories, selectedCategory)),
    [categories, selectedCategory]
  );

  const categoryOptions = useMemo(() => {
    const base = published.filter((mc) => {
      if (selectedLanguage !== 'all' && mc.language !== selectedLanguage) return false;
      return matchesSearch(mc);
    });
    return categories
      .filter((cat) => categorySupportsSection(cat, 'masterclasses'))
      .map((cat) => {
        const ids = new Set(getCategoryWithDescendantIds(categories, cat.id));
        return {
          id: cat.id,
          name: cat.name,
          parentId: cat.parentId,
          orderIndex: cat.orderIndex,
          count: base.filter((m) => ids.has(m.categoryId)).length,
        };
      })
      .filter((opt) => opt.count > 0);
  }, [published, categories, selectedLanguage, searchQuery]);

  const totalMatchingAllCategories = useMemo(
    () =>
      published.filter((mc) => {
        if (selectedLanguage !== 'all' && mc.language !== selectedLanguage) return false;
        return matchesSearch(mc);
      }).length,
    [published, selectedLanguage, searchQuery]
  );

  const languageCounts = useMemo(() => {
    const base = published.filter((mc) => {
      if (selectedCategoryIds && !selectedCategoryIds.has(mc.categoryId)) return false;
      return matchesSearch(mc);
    });
    return {
      en: base.filter((m) => m.language === 'en').length,
      fr: base.filter((m) => m.language === 'fr').length,
      es: base.filter((m) => m.language === 'es').length,
      ar: base.filter((m) => m.language === 'ar').length,
    };
  }, [published, selectedCategoryIds, searchQuery]);

  const filtered = useMemo(() => {
    const list = published.filter((mc) => {
      if (selectedCategoryIds && !selectedCategoryIds.has(mc.categoryId)) return false;
      if (selectedLanguage !== 'all' && mc.language !== selectedLanguage) return false;
      return matchesSearch(mc);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'popular') return (b.viewCount || 0) - (a.viewCount || 0);
      if (sortBy === 'duration') return (b.durationSeconds || 0) - (a.durationSeconds || 0);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [published, searchQuery, selectedCategoryIds, selectedLanguage, sortBy]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    selectedCategory !== 'all' ||
    selectedLanguage !== 'all' ||
    sortBy !== 'recent';

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedCategory, selectedLanguage, sortBy]);

  // Safety guard: never stay trapped on an empty stale category filter
  useEffect(() => {
    if (
      !isLoadingCatalog &&
      selectedCategory !== 'all' &&
      published.length > 0 &&
      categoryOptions.length > 0 &&
      !categoryOptions.some((o) => o.id === selectedCategory)
    ) {
      setSelectedCategory('all');
    }
  }, [isLoadingCatalog, selectedCategory, published.length, categoryOptions]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / MASTERCLASSES_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const paginatedMasterclasses = useMemo(
    () =>
      filtered.slice(
        (safePage - 1) * MASTERCLASSES_PAGE_SIZE,
        safePage * MASTERCLASSES_PAGE_SIZE
      ),
    [filtered, safePage]
  );

  const visibleVideoIds = useMemo(
    () => paginatedMasterclasses.filter((m) => !m.isFixture && m.videoId).map((m) => m.videoId),
    [paginatedMasterclasses]
  );
  const visibleChannelIds = useMemo(
    () => paginatedMasterclasses.filter((m) => !m.isFixture && m.channelId).map((m) => m.channelId),
    [paginatedMasterclasses]
  );
  const publicStats = usePublicYouTubeStats({
    videoIds: visibleVideoIds,
    channelIds: visibleChannelIds,
    enabled: visibleVideoIds.length > 0 || visibleChannelIds.length > 0,
  });

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(nextPage);
    gridTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedLanguage('all');
    setSortBy('recent');
    setCurrentPage(1);
  };

  const activeBreadcrumb = useMemo(
    () => (selectedCategory !== 'all' ? getCategoryBreadcrumb(categories, selectedCategory) : []),
    [categories, selectedCategory]
  );

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="space-y-1.5 min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            {t.nav.masterclasses}
          </h1>
          {activeBreadcrumb.length > 0 && (
            <nav
              aria-label={t.learning.taxonomyMenuTitle}
              className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"
            >
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
              >
                {t.common.all}
              </button>
              {activeBreadcrumb.map((crumb, idx) => {
                const isLast = idx === activeBreadcrumb.length - 1;
                return (
                  <React.Fragment key={crumb.id}>
                    <span aria-hidden="true">→</span>
                    <button
                      type="button"
                      onClick={() => setSelectedCategory(crumb.id)}
                      className={`transition-colors cursor-pointer ${
                        isLast
                          ? 'font-semibold text-blue-600 dark:text-blue-400'
                          : 'hover:text-blue-600 dark:hover:text-blue-400'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                );
              })}
            </nav>
          )}
        </div>
        <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {filtered.length} / {published.length} {t.learning.matchingResults}
        </span>
      </div>

      <ContentLanguageSelector variant="compact" />

      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start">
        <CategoryFilterSidebar
          categories={categoryOptions}
          totalMatchingAllCategories={totalMatchingAllCategories}
          filteredCount={filtered.length}
          totalCount={published.length}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          selectedLanguage={selectedLanguage}
          onSelectLanguage={setSelectedLanguage}
          languageCounts={languageCounts}
          sortBy={sortBy}
          sortOptions={[
            { value: 'recent', label: t.learning.sortRecent },
            { value: 'popular', label: t.learning.sortPopular },
            { value: 'duration', label: t.learning.sortDuration },
          ]}
          onSortChange={(val) => setSortBy(val as 'recent' | 'popular' | 'duration')}
          hasActiveFilters={hasActiveFilters}
          onResetFilters={resetFilters}
        />

        <div ref={gridTopRef} className="flex-1 min-w-0 w-full space-y-6">
          {isLoadingCatalog ? (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-72 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-16 text-center space-y-3 border-t border-slate-200/80 dark:border-slate-800/80">
              <p className="text-sm text-slate-500 dark:text-slate-400">{t.common.noResults}</p>
              <div className="flex flex-wrap items-center justify-center gap-4">
                {activeContentLangs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void setContentLanguages([])}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    <span>{t.settingsExt.contentLanguageReset}</span>
                  </button>
                )}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t.learning.clearFilters}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="grid sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
                {paginatedMasterclasses.map((mc) => {
                  const isBookmarked = bookmarks.some(
                    (b) => b.itemType === 'masterclass' && b.itemId === mc.id
                  );
                  const creator =
                    publicStats.channels?.[mc.channelId] || creatorById.get(mc.channelId);
                  const stats = publicStats.videos[mc.videoId];
                  const views = stats?.viewCount ?? mc.viewCount;
                  const likes = stats?.likeCount ?? mc.likeCount;
                  const comments = stats?.commentCount ?? mc.commentCount;
                  const subscriberLabel = creator
                    ? creator.subscriberCountHidden || creator.subscriberCount === null
                      ? null
                      : formatCompactMetric(creator.subscriberCount)
                    : null;
                  const avatarBroken =
                    failedAvatarIds[`creator:${mc.channelId}`] || !creator?.thumbnailUrl;

                  return (
                    <article
                      key={mc.id}
                      className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col transition-all duration-200 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-sm"
                    >
                      <div className="relative aspect-video bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => onOpenMasterclass(mc.id)}
                          aria-label={mc.title}
                          className="block w-full h-full cursor-pointer text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                        >
                          <img
                            src={resolveAssetUrl(
                              mc.thumbnailUrl ||
                                '/src/assets/images/masterclass_cover_architecture_1796138655318.jpg'
                            )}
                            alt={mc.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        </button>

                        <div className="pointer-events-none absolute bottom-2 end-2 px-2 py-0.5 rounded-md bg-slate-950/75 text-white text-[11px] font-mono tabular-nums inline-flex items-center gap-1 backdrop-blur-xs">
                          <Clock className="w-3 h-3 opacity-80" />
                          <span>{formatDuration(mc.durationSeconds)}</span>
                        </div>

                        {firebaseUser && (
                          <button
                            type="button"
                            onClick={() => void toggleBookmark('masterclass', mc.id)}
                            aria-label={t.nav.bookmarks}
                            className="absolute top-2.5 end-2.5 w-8 h-8 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:text-blue-600 transition-colors cursor-pointer"
                          >
                            <Bookmark
                              className={`w-4 h-4 ${isBookmarked ? 'fill-blue-600 text-blue-600' : ''}`}
                            />
                          </button>
                        )}
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-2">
                          <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="truncate max-w-[160px]">{mc.categoryName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="uppercase font-mono">{mc.language}</span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenMasterclass(mc.id)}
                            className="text-start block w-full cursor-pointer"
                          >
                            <h3 className="font-display text-[15px] font-semibold text-slate-900 dark:text-slate-100 leading-snug group-hover:text-blue-600 dark:group-hover:text-blue-400 line-clamp-2 transition-colors">
                              {mc.title}
                            </h3>
                          </button>

                          {/* Creator row with avatar, verified badge & real subscriber count */}
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => onOpenCreator(mc.channelId)}
                              className="flex items-center gap-2 min-w-0 text-start group/creator cursor-pointer"
                            >
                              <span className="w-6 h-6 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                                {!avatarBroken ? (
                                  <img
                                    src={resolveAssetUrl(creator!.thumbnailUrl)}
                                    alt={mc.channelName}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setFailedAvatarIds((prev) => ({
                                        ...prev,
                                        [`creator:${mc.channelId}`]: true,
                                      }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  mc.channelName.charAt(0).toUpperCase()
                                )}
                              </span>
                              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 group-hover/creator:text-blue-600 dark:group-hover/creator:text-blue-400 truncate">
                                {mc.channelName}
                              </span>
                              <BadgeCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                            </button>

                            {subscriberLabel && (
                              <span
                                className="ms-auto inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0"
                                title={t.learning.subscribersLabel}
                              >
                                <Users className="w-3 h-3 text-slate-400 shrink-0" />
                                <span>{subscriberLabel}</span>
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Engagement Metrics Row + Watch CTA */}
                        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
                          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            <span
                              className="inline-flex items-center gap-1 truncate"
                              title={t.learning.views}
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatCompactMetric(views)}</span>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 truncate"
                              title={t.learning.likes}
                            >
                              <ThumbsUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatCompactMetric(likes)}</span>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 truncate"
                              title={t.learning.comments}
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatCompactMetric(comments)}</span>
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenMasterclass(mc.id)}
                            className="w-full h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            {firebaseUser ? (
                              <Play className="w-3.5 h-3.5" />
                            ) : (
                              <Lock className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {firebaseUser ? t.learning.startCourse : t.learning.signInToLearn}
                            </span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <PaginationControls
                currentPage={safePage}
                totalItems={filtered.length}
                pageSize={MASTERCLASSES_PAGE_SIZE}
                onPageChange={handlePageChange}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
