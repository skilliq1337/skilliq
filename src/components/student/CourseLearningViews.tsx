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
  ExternalLink,
  Eye,
  Flag,
  ListVideo,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Play,
  PlayCircle,
  RotateCcw,
  StickyNote,
  ThumbsUp,
  UserCheck,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import {
  computeLessonStates,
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
import { CourseCard } from './CourseCard.tsx';
import { CategoryFilterSidebar } from './CategoryFilterSidebar.tsx';
import { PaginationControls } from '../common/PaginationControls.tsx';
import { ContentLanguageSelector } from '../common/ContentLanguageSelector.tsx';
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

  const progressMap = useMemo(() => {
    const map: Record<string, (typeof lessonProgress)[number]> = {};
    for (const lp of lessonProgress) {
      if (lp.courseId === courseId) map[lp.lessonId] = lp;
    }
    return map;
  }, [courseId, lessonProgress]);

  const lessonStates = useMemo(
    () => computeLessonStates(lessons, progressMap),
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
                {lessons.length || course.lessonCount}{' '}
                {isProject ? t.projects.practiceVideosLabel : t.common.lessons}
              </span>
            </div>

            <h1 className="font-display text-xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 break-words">
              {course.title}
            </h1>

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
              {lessonStates.map(({ lesson, state }, idx) => (
                <div
                  key={lesson.id}
                  className="px-3.5 sm:px-5 py-3.5 flex items-center justify-between gap-3 sm:gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono tabular-nums text-xs text-slate-400 w-6 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    {!firebaseUser ? (
                      <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : state === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : state === 'unlocked' ? (
                      <PlayCircle className="w-4 h-4 text-blue-600 shrink-0" />
                    ) : state === 'unavailable' ? (
                      <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <button
                      type="button"
                      disabled={!firebaseUser || state === 'locked' || state === 'unavailable'}
                      onClick={() => onStartLearning(course.id, lesson.id)}
                      className="text-sm font-medium text-start truncate disabled:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      {lesson.title}
                    </button>
                  </div>
                  <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">
                    {formatDuration(lesson.durationSeconds)}
                  </span>
                </div>
              ))}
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
                  src={creator?.thumbnailUrl || course.thumbnailUrl}
                  alt={course.channelName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <h3 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5 truncate">
                  <span className="truncate">{creator?.channelName || course.channelName}</span>
                  <BadgeCheck className="w-4 h-4 text-blue-500 shrink-0" aria-label={t.learning.verifiedCreator} />
                </h3>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {creator
                    ? creator.subscriberCountHidden || creator.subscriberCount === null
                      ? t.common.hiddenByCreator
                      : `${formatCompactMetric(creator.subscriberCount)} ${t.learning.subscribersLabel}`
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
        lessons,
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
                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      disabled={state === 'locked'}
                      onClick={() => setSelectedLessonId(lesson.id)}
                      className={`w-full px-4 py-3 text-start flex items-start gap-3 transition-colors ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-blue-950/50'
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
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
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
                        </div>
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
  onOpenCreator: (channelId: string) => void;
  onRequireLogin?: () => void;
  initialMasterclassId?: string | null;
  onClearInitialMasterclass?: () => void;
  initialCategoryFilter?: { categoryId: string; nonce: number } | null;
}

const MASTERCLASSES_PAGE_SIZE = 12;

export function MasterclassesView({
  onOpenCreator,
  onRequireLogin,
  initialMasterclassId,
  onClearInitialMasterclass,
  initialCategoryFilter,
}: MasterclassesViewProps) {
  const { t } = useI18n();
  const { firebaseUser, profile, contentLanguages, setContentLanguages } = useAuth();
  const {
    masterclasses,
    categories,
    creators,
    bookmarks,
    toggleBookmark,
    recordMasterclassStudyTick,
    isLoadingCatalog,
  } = usePlatform();
  const [activeMasterclass, setActiveMasterclass] = useState<Masterclass | null>(null);
  const [mcDetails, setMcDetails] = useState<YouTubeVideoDetailsResponse | null>(null);
  const [mcFocusMode, setMcFocusMode] = useState(false);
  const [mcReportOpen, setMcReportOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedLanguage, setSelectedLanguage] = useState<'all' | AppLanguage>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'popular' | 'duration'>('recent');
  const [currentPage, setCurrentPage] = useState(1);
  const gridTopRef = useRef<HTMLDivElement | null>(null);
  const lastMcWatchedRef = useRef<{ id: string; seconds: number }>({ id: '', seconds: 0 });
  const enteredMcFullscreenRef = useRef(false);
  const mcFullscreenActiveRef = useRef(false);

  const setMcFocusState = (next: boolean) => {
    setMcFocusMode(next);
    if (next) {
      if (!document.fullscreenElement) {
        enteredMcFullscreenRef.current = true;
        mcFullscreenActiveRef.current = false;
      }
      void enterDesktopFullscreen();
    } else if (enteredMcFullscreenRef.current) {
      enteredMcFullscreenRef.current = false;
      mcFullscreenActiveRef.current = false;
      void exitDesktopFullscreen();
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mcFocusMode) {
        setMcFocusState(false);
      }
    };
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        if (enteredMcFullscreenRef.current) {
          mcFullscreenActiveRef.current = true;
        }
      } else if (
        mcFocusMode &&
        enteredMcFullscreenRef.current &&
        mcFullscreenActiveRef.current
      ) {
        enteredMcFullscreenRef.current = false;
        mcFullscreenActiveRef.current = false;
        setMcFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [mcFocusMode]);

  useEffect(() => {
    return () => {
      if (enteredMcFullscreenRef.current) {
        enteredMcFullscreenRef.current = false;
        mcFullscreenActiveRef.current = false;
        void exitDesktopFullscreen();
      }
    };
  }, []);

  useEffect(() => {
    if (!initialMasterclassId) return;
    const found = masterclasses.find(
      (m) => m.id === initialMasterclassId && m.status === 'published'
    );
    if (found) {
      setActiveMasterclass(found);
      lastMcWatchedRef.current = { id: found.id, seconds: 0 };
      onClearInitialMasterclass?.();
    }
  }, [initialMasterclassId, masterclasses, onClearInitialMasterclass]);

  useEffect(() => {
    if (!activeMasterclass?.videoId) {
      setMcDetails(null);
      return;
    }
    let active = true;
    void apiRequestJson<YouTubeVideoDetailsResponse>(
      `/api/youtube/video-details/${encodeURIComponent(activeMasterclass.videoId)}`
    )
      .then((data) => {
        if (active && data) setMcDetails(data);
      })
      .catch(() => {
        // fallback cleanly
      });
    return () => {
      active = false;
    };
  }, [activeMasterclass?.videoId]);

  const activeContentLangs = contentLanguages;

  useEffect(() => {
    if (initialCategoryFilter) {
      setSelectedCategory(initialCategoryFilter.categoryId || 'all');
    }
  }, [initialCategoryFilter?.nonce]);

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

  const handleOpenMasterclass = (mc: Masterclass) => {
    if (!firebaseUser) {
      onRequireLogin?.();
      return;
    }
    setActiveMasterclass(mc);
  };

  const activeMcCreator = activeMasterclass
    ? mcDetails?.channel || creators.find((c) => c.channelId === activeMasterclass.channelId) || null
    : null;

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
                className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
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
                      className={`transition-colors ${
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
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t.learning.masterclassNoCertNote}
          </p>
        </div>
        <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {filtered.length} / {published.length} {t.learning.matchingResults}
        </span>
      </div>

      <ContentLanguageSelector variant="compact" />

      {activeMasterclass && (
        <div
          className={
            mcFocusMode
              ? 'fixed inset-0 z-50 overflow-y-auto bg-slate-50 dark:bg-[#0B1120] px-3.5 sm:px-6 lg:px-10 py-4 sm:py-6'
              : ''
          }
        >
        <div
          className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 ${
            mcFocusMode ? 'max-w-7xl mx-auto' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base sm:text-lg font-bold min-w-0 break-words">
              {activeMasterclass.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {firebaseUser && (
                <button
                  type="button"
                  onClick={() => void toggleBookmark('masterclass', activeMasterclass.id)}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:text-blue-600"
                >
                  <Bookmark
                    className={`w-3.5 h-3.5 ${
                      bookmarks.some(
                        (b) => b.itemType === 'masterclass' && b.itemId === activeMasterclass.id
                      )
                        ? 'fill-blue-600 text-blue-600'
                        : ''
                    }`}
                  />
                  <span>{t.nav.bookmarks}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setMcFocusState(!mcFocusMode)}
                className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  mcFocusMode
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {mcFocusMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span>{mcFocusMode ? t.learning.exitFocusMode : t.learning.focusMode}</span>
              </button>
              <button
                type="button"
                onClick={() => setMcReportOpen(true)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:text-amber-600"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{t.learning.reportIssue}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (mcFocusMode) {
                    setMcFocusState(false);
                  }
                  setActiveMasterclass(null);
                }}
                className="h-8 px-3 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                {t.common.close}
              </button>
            </div>
          </div>

          {!validateDesktopRuntimeConfig().readyForLearningSession ? (
            <div className="aspect-video w-full rounded-2xl border border-red-200 dark:border-red-900/70 bg-slate-950 text-white flex flex-col items-center justify-center p-8 text-center space-y-3">
              <AlertCircle className="w-10 h-10 text-red-400" />
              <h2 className="font-display text-lg font-semibold">Desktop Configuration Error</h2>
              <p className="text-sm text-slate-300 max-w-lg">
                {validateDesktopRuntimeConfig().blockingError}
              </p>
            </div>
          ) : (
            <YouTubeLearningPlayer
              key={activeMasterclass.id}
              videoId={activeMasterclass.videoId}
            durationSeconds={activeMasterclass.durationSeconds}
            initialPositionSeconds={0}
            requiredWatchPercent={100}
            isCompleted={false}
            allowCompletion={false}
            isFocusMode={mcFocusMode}
            onToggleFocusMode={() => setMcFocusState(!mcFocusMode)}
            onReportIssue={() => setMcReportOpen(true)}
            onProgressTick={(_pos, watchedSeconds) => {
              const prev =
                lastMcWatchedRef.current.id === activeMasterclass.id
                  ? lastMcWatchedRef.current.seconds
                  : 0;
              const delta = Math.max(0, Math.floor(watchedSeconds) - prev);
              if (delta > 0) {
                lastMcWatchedRef.current = {
                  id: activeMasterclass.id,
                  seconds: Math.floor(watchedSeconds),
                };
                recordMasterclassStudyTick(activeMasterclass, delta);
              }
            }}
          />
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <button
              type="button"
              onClick={() => onOpenCreator(activeMasterclass.channelId)}
              className="flex items-center gap-3 text-start group"
            >
              <img
                src={activeMcCreator?.thumbnailUrl || activeMasterclass.thumbnailUrl}
                alt={activeMcCreator?.channelName || activeMasterclass.channelName}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover bg-slate-100 dark:bg-slate-800"
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-display font-bold text-sm group-hover:text-blue-600">
                    {activeMcCreator?.channelName || activeMasterclass.channelName}
                  </span>
                  <BadgeCheck className="w-4 h-4 text-blue-500" />
                </div>
                <p className="text-xs font-mono tabular-nums text-slate-500">
                  {activeMcCreator
                    ? activeMcCreator.subscriberCountHidden || activeMcCreator.subscriberCount === null
                      ? t.common.hiddenByCreator
                      : `${formatCompactMetric(activeMcCreator.subscriberCount)} ${t.learning.subscribersLabel}`
                    : t.learning.originalCreator}
                </p>
              </div>
            </button>

            <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  {formatCompactMetric(mcDetails?.stats.viewCount ?? activeMasterclass.viewCount)}{' '}
                  {t.learning.views}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ThumbsUp className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  {formatCompactMetric(mcDetails?.stats.likeCount ?? activeMasterclass.likeCount)}{' '}
                  {t.learning.likes}
                </span>
              </span>
              <button
                type="button"
                onClick={() =>
                  void openSafeExternalUrl(
                    `https://www.youtube.com/channel/${encodeURIComponent(
                      activeMasterclass.channelId
                    )}?sub_confirmation=1`
                  )
                }
                className="h-9 px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-sans text-xs font-semibold inline-flex items-center gap-2"
              >
                <YouTubePlayIcon className="w-4 h-4" />
                <span>{t.learning.subscribeOnYouTube}</span>
              </button>
            </div>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {activeMasterclass.description}
          </p>

          <ReportIssueModal
            open={mcReportOpen}
            onClose={() => setMcReportOpen(false)}
            itemType="masterclass"
            courseTitle={activeMasterclass.title}
            lessonTitle={activeMasterclass.title}
            videoId={activeMasterclass.videoId}
            channelId={activeMasterclass.channelId}
            channelName={activeMcCreator?.channelName || activeMasterclass.channelName}
          />
        </div>
        </div>
      )}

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
                  className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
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
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <span>{t.settingsExt.contentLanguageReset}</span>
                  </button>
                )}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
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
                  return (
                    <article
                      key={mc.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col"
                    >
                      <div className="relative aspect-video bg-slate-100 dark:bg-slate-800 overflow-hidden group">
                        <button
                          type="button"
                          onClick={() => handleOpenMasterclass(mc)}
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
                        {firebaseUser && (
                          <button
                            type="button"
                            onClick={() => void toggleBookmark('masterclass', mc.id)}
                            aria-label={t.nav.bookmarks}
                            className="absolute top-2.5 end-2.5 w-8 h-8 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 flex items-center justify-center"
                          >
                            <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-blue-600 text-blue-600' : ''}`} />
                          </button>
                        )}
                      </div>
                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                            <span>{mc.categoryName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatDuration(mc.durationSeconds)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleOpenMasterclass(mc)}
                            className="text-start font-display text-base font-semibold hover:text-blue-600 dark:hover:text-blue-400 line-clamp-2"
                          >
                            {mc.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenCreator(mc.channelId)}
                            className="text-xs text-slate-500 hover:text-blue-600 inline-flex items-center gap-1"
                          >
                            <span>{mc.channelName}</span>
                            <BadgeCheck className="w-3.5 h-3.5 text-blue-500" />
                          </button>
                        </div>
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                          <span>{t.learning.masterclassNoCertNote.split('.')[0]}</span>
                          <button
                            type="button"
                            onClick={() => handleOpenMasterclass(mc)}
                            className="font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 shrink-0"
                          >
                            {firebaseUser ? <Play className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                            <span>{firebaseUser ? t.learning.startCourse : t.learning.signInToLearn}</span>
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

interface CreatorProfileViewProps {
  channelId: string;
  onBack: () => void;
  onOpenCourse: (courseId: string) => void;
}

export function CreatorProfileView({
  channelId,
  onBack,
  onOpenCourse,
}: CreatorProfileViewProps) {
  const { t } = useI18n();
  const { creators, courses, masterclasses } = usePlatform();

  const creator = creators.find((c) => c.channelId === channelId);
  const creatorCourses = courses.filter(
    (c) => c.channelId === channelId && c.status === 'published'
  );
  const creatorMasterclasses = masterclasses.filter(
    (m) => m.channelId === channelId && m.status === 'published'
  );

  return (
    <div className="space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900"
      >
        <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        <span>{t.common.back}</span>
      </button>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-6">
        <div className="flex items-start gap-3.5 sm:gap-4 min-w-0">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0">
            <img
              src={resolveAssetUrl(creator?.thumbnailUrl || '/src/assets/images/course_cover_systems_1796138655640.jpg')}
              alt={creator?.channelName || channelId}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>{t.learning.originalCreator}</span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold flex items-center gap-2 flex-wrap">
              <span className="break-words">{creator?.channelName || creatorCourses[0]?.channelName || channelId}</span>
              <BadgeCheck className="w-5 h-5 text-blue-500 shrink-0" />
            </h1>
            <p className="text-xs font-mono tabular-nums text-slate-500 break-all">
              Channel ID: {channelId} ·{' '}
              {creator
                ? creator.subscriberCountHidden || creator.subscriberCount === null
                  ? t.common.hiddenByCreator
                  : `${formatCompactMetric(creator.subscriberCount)} ${t.learning.subscribersLabel}`
                : t.common.unavailable}
            </p>
            {creator?.description && (
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl pt-1">
                {creator.description}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              void openSafeExternalUrl(
                `https://www.youtube.com/channel/${encodeURIComponent(channelId)}?sub_confirmation=1`
              )
            }
            className="h-10 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-2 shrink-0"
          >
            <YouTubePlayIcon className="w-4 h-4" />
            <span>{t.learning.subscribeOnYouTube}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              void openSafeExternalUrl(
                creator?.channelUrl || `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`
              )
            }
            className="h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
          >
            <span>{t.common.openInYouTube}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {(() => {
        const creatorRegularCourses = creatorCourses.filter((c) => !isProjectCourse(c));
        const creatorProjectCourses = creatorCourses.filter((c) => isProjectCourse(c));
        return (
          <>
            {creatorRegularCourses.length > 0 && (
              <section className="space-y-4">
                <h2 className="font-display text-lg font-bold">
                  {t.nav.explore} ({creatorRegularCourses.length})
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {creatorRegularCourses.map((c) => (
                    <CourseCard key={c.id} course={c} onOpenCourse={onOpenCourse} />
                  ))}
                </div>
              </section>
            )}

            {creatorProjectCourses.length > 0 && (
              <section className="space-y-4">
                <h2 className="font-display text-lg font-bold">
                  {t.nav.projects} ({creatorProjectCourses.length})
                </h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {creatorProjectCourses.map((c) => (
                    <CourseCard key={c.id} course={c} onOpenCourse={onOpenCourse} />
                  ))}
                </div>
              </section>
            )}
          </>
        );
      })()}

      {creatorMasterclasses.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-lg font-bold">
            {t.nav.masterclasses} ({creatorMasterclasses.length})
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {creatorMasterclasses.map((mc) => (
              <div
                key={mc.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5"
              >
                <p className="text-xs text-slate-500">{mc.categoryName}</p>
                <h3 className="font-display font-semibold text-sm">{mc.title}</h3>
                <p className="text-xs font-mono tabular-nums text-slate-500">
                  <Clock className="w-3 h-3 inline me-1" />
                  {formatDuration(mc.durationSeconds)}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
