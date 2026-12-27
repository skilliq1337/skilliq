import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Crown,
  Download,
  Eye,
  EyeOff,
  FileText,
  Flame,
  GraduationCap,
  Lock,
  MessageSquare,
  Play,
  PlayCircle,
  Search,
  Share2,
  ShieldCheck,
  Sliders,
  Sparkles,
  StickyNote,
  Trash2,
  Trophy,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { downloadCertificatePdf } from '../../lib/certificatePdf.ts';
import { verifyCertificateById } from '../../lib/firestoreService.ts';
import { apiRequestJson } from '../../lib/apiClient.ts';
import { resolvePublicCertificateVerificationUrl } from '../../lib/runtimeConfig.ts';
import {
  computeLearningHistoryEntries,
  computeRecentCourseSummaries,
  computeSmartStudentMetrics,
  formatFocusDuration,
} from '../../shared/studyMetrics.ts';
import { CertificateTemplateMockup } from './CertificateTemplateMockup.tsx';
import { SavedLibrarySection } from './SavedLibrarySection.tsx';
import { SettingsView } from './SettingsView.tsx';
import { PaginationControls } from '../common/PaginationControls.tsx';
import { CountryFlag, LANGUAGE_OPTIONS } from '../common/LanguageFlag.tsx';
import { LearnerProfileShowcase } from '../common/LearnerProfileShowcase.tsx';
import { TrustpilotBadge } from '../common/TrustpilotBadge.tsx';
import { isProjectCourse, resolveCertificateType } from '../../shared/learning.ts';
import { getLearnerRankKey, type FeatureUnlockSource } from '../../shared/unlocks.ts';
import type { AppLanguage, AppRoute, Certificate, CertificateDesignType, Course } from '../../shared/types.ts';

const REMOVE_COURSE_COPY: Record<
  AppLanguage,
  {
    btnAria: string;
    modalTitle: string;
    modalBody: string;
    cancel: string;
    confirm: string;
    removing: string;
    error: string;
  }
> = {
  en: {
    btnAria: 'Remove from My Learning',
    modalTitle: 'Remove from My Learning?',
    modalBody:
      'will be removed from your My Learning list. You can re-enroll anytime, and any earned certificates remain safe in your profile.',
    cancel: 'Cancel',
    confirm: 'Remove course',
    removing: 'Removing...',
    error: 'Could not remove course. Please try again.',
  },
  fr: {
    btnAria: 'Retirer de Mon apprentissage',
    modalTitle: 'Retirer de Mon apprentissage ?',
    modalBody:
      'sera retiré de votre liste Mon apprentissage. Vous pourrez vous réinscrire à tout moment, et vos certificats acquis restent en sécurité dans votre profil.',
    cancel: 'Annuler',
    confirm: 'Retirer le cours',
    removing: 'Suppression...',
    error: 'Impossible de retirer le cours. Veuillez réessayer.',
  },
  es: {
    btnAria: 'Quitar de Mi aprendizaje',
    modalTitle: '¿Quitar de Mi aprendizaje?',
    modalBody:
      'se quitará de tu lista Mi aprendizaje. Puedes volver a inscribirte cuando quieras y los certificados obtenidos seguirán seguros en tu perfil.',
    cancel: 'Cancelar',
    confirm: 'Quitar curso',
    removing: 'Quitando...',
    error: 'No se pudo quitar el curso. Inténtalo de nuevo.',
  },
  ar: {
    btnAria: 'إزالة من تعلمي',
    modalTitle: 'إزالة الدورة من تعلمي؟',
    modalBody:
      'ستتم إزالتها من قائمة تعلمي. يمكنك إعادة التسجيل في أي وقت، وستبقى أي شهادات مكتسبة محفوظة بأمان في ملفك الشخصي.',
    cancel: 'إلغاء',
    confirm: 'إزالة الدورة',
    removing: 'جارٍ الإزالة...',
    error: 'تعذرت إزالة الدورة. يرجى المحاولة مرة أخرى.',
  },
};

interface StudentPersonalViewsProps {
  section:
    | 'my-learning'
    | 'certificates'
    | 'bookmarks'
    | 'history'
    | 'achievements'
    | 'notifications'
    | 'profile'
    | 'settings';
  onNavigate: (route: AppRoute) => void;
  onOpenCourse: (courseId: string) => void;
  onStartLearning: (courseId: string, lessonId?: string) => void;
  onOpenMasterclass: (masterclassId: string) => void;
  onOpenCreator: (channelId: string) => void;
}

export function StudentPersonalViews({
  section,
  onNavigate,
  onOpenCourse,
  onStartLearning,
  onOpenMasterclass,
  onOpenCreator,
}: StudentPersonalViewsProps) {
  const { t, language } = useI18n();
  const {
    firebaseUser,
    account,
    profile,
  } = useAuth();
  const {
    courses,
    masterclasses,
    lessonsByCourseId,
    ensureCourseLessons,
    enrollments,
    lessonProgress,
    courseProgress,
    certificates,
    xpTransactions,
    bookmarks,
    lessonNotes,
    dailyStudyLog,
    platformSettings,
    notifications,
    unlockStatus,
    toggleBookmark,
    unenrollFromCourse,
    removedLearningCourseIds,
    markNotificationRead,
    acknowledgeNotifications,
  } = usePlatform();

  // My Learning state
  const [learningTab, setLearningTab] = useState<'all' | 'in-progress' | 'completed'>('all');
  const [learningSearch, setLearningSearch] = useState('');
  const [learningSort, setLearningSort] = useState<'recent' | 'progress' | 'title'>('recent');
  const [learningPage, setLearningPage] = useState(1);
  const [confirmRemoveCourse, setConfirmRemoveCourse] = useState<Course | null>(null);
  const [removingCourseId, setRemovingCourseId] = useState<string | null>(null);
  const [removeCourseError, setRemoveCourseError] = useState<string | null>(null);

  // Certificates state
  const [certsPage, setCertsPage] = useState(1);
  const [certTypeFilter, setCertTypeFilter] = useState<'all' | 'course' | 'project'>('all');
  const [certSearch, setCertSearch] = useState('');
  const [certSort, setCertSort] = useState<'recent' | 'title'>('recent');
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    checked: boolean;
    certificate: Certificate | null;
  }>({ checked: false, certificate: null });
  const [shareCopied, setShareCopied] = useState<string | null>(null);
  const [certLanguage, setCertLanguage] = useState<AppLanguage>(language);
  const [previewDesignType, setPreviewDesignType] = useState<CertificateDesignType>('course');
  const [showMockupPreview, setShowMockupPreview] = useState(() => certificates.length === 0);
  const userToggledPreviewRef = useRef(false);

  // History state
  const [historyFilter, setHistoryFilter] = useState<'all' | 'course' | 'masterclass'>('all');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | 'completed' | 'in-progress'>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const requestedLessonsRef = useRef<Set<string>>(new Set());

  // Achievements / Notifications pagination state
  const [xpPage, setXpPage] = useState(1);
  const [badgeFilter, setBadgeFilter] = useState<'all' | 'unlocked' | 'locked' | 'milestones'>('all');
  const [xpFilter, setXpFilter] = useState<'all' | 'lessons' | 'courses' | 'streaks'>('all');
  const [notifPage, setNotifPage] = useState(1);

  useEffect(() => {
    if (section === 'notifications') {
      void acknowledgeNotifications();
    }
  }, [section, acknowledgeNotifications]);

  useEffect(() => {
    setCertLanguage(language);
  }, [language]);

  useEffect(() => {
    if (!userToggledPreviewRef.current) {
      setShowMockupPreview(certificates.length === 0);
    }
  }, [certificates.length]);

  // Lazily resolve lesson titles for courses in enrollments/lessonProgress
  useEffect(() => {
    if (section !== 'history' && section !== 'my-learning') return;
    const ids = new Set<string>();
    for (const lp of lessonProgress) {
      if (lp.courseId) ids.add(lp.courseId);
    }
    for (const en of enrollments) {
      if (en.courseId) ids.add(en.courseId);
    }
    for (const cid of ids) {
      if (!lessonsByCourseId[cid] && !requestedLessonsRef.current.has(cid)) {
        requestedLessonsRef.current.add(cid);
        void ensureCourseLessons(cid).catch(() => {
          // non-fatal
        });
      }
    }
  }, [enrollments, ensureCourseLessons, lessonProgress, lessonsByCourseId, section]);

  const publishedCourses = useMemo(
    () => courses.filter((c) => c.status === 'published'),
    [courses]
  );

  const metrics = useMemo(
    () =>
      computeSmartStudentMetrics({
        uid: firebaseUser?.uid,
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
      }),
    [
      bookmarks,
      certificates,
      courseProgress,
      courses,
      dailyStudyLog,
      enrollments,
      firebaseUser?.uid,
      lessonNotes,
      lessonProgress,
      platformSettings,
      profile,
      xpTransactions,
    ]
  );

  const courseSummaries = useMemo(
    () =>
      computeRecentCourseSummaries({
        courses,
        enrollments,
        lessonProgress,
        courseProgress,
        dailyStudyLog,
        lessonsByCourseId,
      }),
    [courses, enrollments, lessonProgress, courseProgress, dailyStudyLog, lessonsByCourseId]
  );

  const historyEntries = useMemo(
    () =>
      computeLearningHistoryEntries({
        courses,
        masterclasses,
        lessonProgress,
        dailyStudyLog,
        lessonsByCourseId,
      }),
    [courses, masterclasses, lessonProgress, dailyStudyLog, lessonsByCourseId]
  );

  if (section === 'my-learning') {
    const pageSize = 6;
    const removeCopy = REMOVE_COURSE_COPY[language] || REMOVE_COURSE_COPY.en;
    const visibleCourseSummaries = courseSummaries.filter(
      (c) => !removedLearningCourseIds.includes(c.course.id)
    );
    const inProgressCount = visibleCourseSummaries.filter((c) => !c.completed).length;
    const completedCount = visibleCourseSummaries.filter((c) => c.completed).length;
    const q = learningSearch.trim().toLowerCase();

    const filteredLearning = visibleCourseSummaries
      .filter((c) => {
        if (learningTab === 'completed') return c.completed;
        if (learningTab === 'in-progress') return !c.completed;
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        return (
          c.course.title.toLowerCase().includes(q) ||
          c.course.categoryName.toLowerCase().includes(q) ||
          c.course.channelName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (learningSort === 'progress') return b.progressPercent - a.progressPercent;
        if (learningSort === 'title') return a.course.title.localeCompare(b.course.title);
        return 0;
      });

    const totalPages = Math.max(1, Math.ceil(filteredLearning.length / pageSize));
    const safePage = Math.min(Math.max(1, learningPage), totalPages);
    const pagedLearning = filteredLearning.slice(
      (safePage - 1) * pageSize,
      safePage * pageSize
    );

    return (
      <div className="space-y-8 pb-6">
        {/* Hero Header + Unboxed KPI Strip */}
        <section className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-24 -end-24 h-60 w-60 rounded-full bg-blue-500/10 blur-3xl dark:bg-blue-500/15" />

          <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.nav.myLearning} · {t.common.level} {metrics.levelInfo.level}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                {t.nav.myLearning}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t.gamification.recentCoursesSubtitle}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-2 shrink-0 self-start lg:self-end cursor-pointer transition-colors"
            >
              <Compass className="w-4 h-4" />
              <span>{t.nav.explore}</span>
            </button>
          </div>

          <div className="relative mt-7 pt-6 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.gamification.enrolledCourses}
              </p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-slate-900 dark:text-white">
                {visibleCourseSummaries.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.gamification.inProgressCourses}
              </p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-blue-600 dark:text-blue-400">
                {inProgressCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.gamification.completedCourses}
              </p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-emerald-600 dark:text-emerald-400">
                {completedCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.common.lessons}
              </p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-slate-900 dark:text-white">
                {metrics.completedLessonsCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.gamification.focusHours}
              </p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-slate-900 dark:text-white">
                {formatFocusDuration(metrics.totalFocusSeconds)}
              </p>
            </div>
          </div>
        </section>

        {/* Filter, Search & Sort Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-w-full overflow-x-auto">
            {(
              [
                { id: 'all', label: `${t.common.all} (${visibleCourseSummaries.length})` },
                { id: 'in-progress', label: `${t.gamification.inProgressCourses} (${inProgressCount})` },
                { id: 'completed', label: `${t.gamification.completedCourses} (${completedCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setLearningTab(tab.id);
                  setLearningPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  learningTab === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {visibleCourseSummaries.length > 0 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={learningSearch}
                  onChange={(e) => {
                    setLearningSearch(e.target.value);
                    setLearningPage(1);
                  }}
                  placeholder={`${t.common.search}...`}
                  className="w-full h-9 ps-8 pe-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              <select
                value={learningSort}
                onChange={(e) => {
                  setLearningSort(e.target.value as 'recent' | 'progress' | 'title');
                  setLearningPage(1);
                }}
                aria-label="Sort courses"
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="recent">{t.gamification.recentlyStudiedTab}</option>
                <option value="progress">{t.learning.watchProgressLabel}</option>
                <option value="title">A–Z</option>
              </select>
            </div>
          )}
        </div>

        {/* Courses Grid + Pagination */}
        {visibleCourseSummaries.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
              <GraduationCap className="w-6 h-6" />
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
              {t.gamification.recentCoursesEmpty}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{t.nav.explore}</span>
            </button>
          </div>
        ) : filteredLearning.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.common.noResults}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {pagedLearning.map(({ course, progressPercent, lastLessonId, completed }) => {
                const isBookmarked = bookmarks.some(
                  (b) => b.itemType === 'course' && b.itemId === course.id
                );
                return (
                  <article
                    key={course.id}
                    className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                  >
                    <div className="flex-1 flex flex-col">
                      <div className="relative aspect-video bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => onOpenCourse(course.id)}
                          className="w-full h-full block cursor-pointer"
                        >
                          {course.thumbnailUrl ? (
                            <img
                              src={course.thumbnailUrl}
                              alt={course.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-400">
                              <BookOpen className="w-7 h-7" />
                            </div>
                          )}
                        </button>
                      </div>

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-2">
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                            <span className={completed ? 'font-medium text-emerald-600 dark:text-emerald-400' : 'font-medium text-blue-600 dark:text-blue-400'}>
                              {completed
                                ? t.gamification.completedCourses
                                : t.gamification.inProgressCourses}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{course.categoryName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="uppercase font-mono">{course.language}</span>
                          </p>

                          <button
                            type="button"
                            onClick={() => onOpenCourse(course.id)}
                            className="text-start block w-full cursor-pointer"
                          >
                            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                              {course.title}
                            </h2>
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenCreator(course.channelId)}
                            className="text-xs text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 truncate max-w-full cursor-pointer"
                          >
                            {course.channelName}
                          </button>
                        </div>

                        <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              <span>
                                {course.lessonCount} {t.common.lessons}
                              </span>
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {progressPercent}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  completed ? 'bg-emerald-500' : 'bg-blue-600'
                                }`}
                                style={{ width: `${Math.min(100, progressPercent)}%` }}
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onStartLearning(course.id, lastLessonId)}
                              className="flex-1 h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5" />
                              <span>
                                {progressPercent > 0 ? t.learning.resumeLesson : t.learning.startCourse}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleBookmark('course', course.id)}
                              title={isBookmarked ? t.gamification.removeBookmark : t.nav.bookmarks}
                              aria-label={isBookmarked ? t.gamification.removeBookmark : t.nav.bookmarks}
                              className={`h-9 w-9 rounded-xl border inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                                isBookmarked
                                  ? 'border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRemoveCourseError(null);
                                setConfirmRemoveCourse(course);
                              }}
                              title={removeCopy.btnAria}
                              aria-label={removeCopy.btnAria}
                              className="h-9 w-9 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 dark:hover:text-rose-400 dark:hover:border-rose-900/70 dark:hover:bg-rose-950/40 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
              totalItems={filteredLearning.length}
              pageSize={pageSize}
              onPageChange={setLearningPage}
            />
          </div>
        )}

        {confirmRemoveCourse && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-learning-course-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => {
              if (!removingCourseId) {
                setConfirmRemoveCourse(null);
                setRemoveCourseError(null);
              }
            }}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <h2
                    id="remove-learning-course-title"
                    className="font-display text-lg font-semibold text-slate-900 dark:text-white"
                  >
                    {removeCopy.modalTitle}
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={Boolean(removingCourseId)}
                  onClick={() => {
                    setConfirmRemoveCourse(null);
                    setRemoveCourseError(null);
                  }}
                  aria-label={removeCopy.cancel}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold text-slate-900 dark:text-white">
                  {confirmRemoveCourse.title}
                </span>{' '}
                {removeCopy.modalBody}
              </p>

              {removeCourseError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{removeCourseError}</span>
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={Boolean(removingCourseId)}
                  onClick={() => {
                    setConfirmRemoveCourse(null);
                    setRemoveCourseError(null);
                  }}
                  className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {removeCopy.cancel}
                </button>
                <button
                  type="button"
                  disabled={Boolean(removingCourseId)}
                  onClick={() => {
                    const targetId = confirmRemoveCourse.id;
                    setRemovingCourseId(targetId);
                    setRemoveCourseError(null);
                    void unenrollFromCourse(targetId)
                      .then(() => {
                        setConfirmRemoveCourse(null);
                      })
                      .catch(() => {
                        setRemoveCourseError(removeCopy.error);
                      })
                      .finally(() => {
                        setRemovingCourseId(null);
                      });
                  }}
                  className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{removingCourseId ? removeCopy.removing : removeCopy.confirm}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (section === 'certificates') {
    const sampleRegularCourse =
      publishedCourses.find((c) => !isProjectCourse(c)) ||
      courses.find((c) => !isProjectCourse(c)) ||
      null;
    const sampleProjectCourse =
      publishedCourses.find((c) => isProjectCourse(c)) ||
      courses.find((c) => isProjectCourse(c)) ||
      null;
    const samplePreviewCourse =
      previewDesignType === 'project' ? sampleProjectCourse : sampleRegularCourse;
    const previewStudentName =
      profile?.fullName?.trim() || account?.displayName?.trim() || 'Alex Morgan';
    const previewCourseTitle =
      samplePreviewCourse?.title ||
      (previewDesignType === 'project'
        ? 'Full-Stack React & TypeScript Practice Build'
        : 'Full-Stack Web Engineering & Architecture');
    const previewCreatorName = samplePreviewCourse?.channelName || 'SKILLIQ Faculty';
    const previewLessonCount =
      samplePreviewCourse?.lessonCount || (previewDesignType === 'project' ? 8 : 18);
    const previewIssuedAt = new Date().toISOString();

    const orderedCertificates = [...certificates].sort(
      (a, b) => new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime()
    );
    const enrichedCertificates = orderedCertificates.map((cert) => ({
      cert,
      designType: resolveCertificateType(cert, courses),
      matchedCourse: courses.find((c) => c.id === cert.courseId),
    }));
    const courseCertCount = enrichedCertificates.filter((x) => x.designType === 'course').length;
    const projectCertCount = enrichedCertificates.filter((x) => x.designType === 'project').length;
    const validCertCount = enrichedCertificates.filter((x) => !x.cert.revoked).length;

    const certQuery = certSearch.trim().toLowerCase();
    const filteredCertificates = enrichedCertificates
      .filter(({ cert, designType }) => {
        if (certTypeFilter !== 'all' && designType !== certTypeFilter) return false;
        if (certQuery) {
          const hay = `${cert.courseTitle} ${cert.certificateId} ${cert.creatorName} ${cert.studentName}`.toLowerCase();
          if (!hay.includes(certQuery)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (certSort === 'title') {
          return a.cert.courseTitle.localeCompare(b.cert.courseTitle);
        }
        return new Date(b.cert.issuedAt).getTime() - new Date(a.cert.issuedAt).getTime();
      });

    const certPageSize = 4;
    const safeCertPage = Math.min(
      Math.max(1, certsPage),
      Math.max(1, Math.ceil(filteredCertificates.length / certPageSize))
    );
    const pagedCertificates = filteredCertificates.slice(
      (safeCertPage - 1) * certPageSize,
      safeCertPage * certPageSize
    );

    const runVerificationLookup = async (rawId: string) => {
      const cleaned = rawId.trim();
      if (!cleaned) return;
      try {
        const data = await apiRequestJson<{ certificate?: Certificate }>(
          `/api/certificates/verify/${encodeURIComponent(cleaned)}`
        );
        setVerifyResult({ checked: true, certificate: data.certificate || null });
        return;
      } catch {
        // Fallback to Firestore client check
      }
      const found = await verifyCertificateById(cleaned);
      setVerifyResult({ checked: true, certificate: found });
    };

    const handleVerify = async (e: React.FormEvent) => {
      e.preventDefault();
      await runVerificationLookup(verifyInput);
    };

    const handleJumpVerify = (certId: string) => {
      setVerifyInput(certId);
      document.getElementById('verify-certificate')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      void runVerificationLookup(certId);
    };

    const handleTogglePreview = () => {
      userToggledPreviewRef.current = true;
      setShowMockupPreview((prev) => !prev);
    };

    return (
      <div className="space-y-8 pb-6">
        {/* Hero Header + Unboxed Metrics Strip */}
        <section className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-24 -end-24 h-60 w-60 rounded-full bg-emerald-500/10 blur-3xl dark:bg-emerald-500/15" />

          <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.nav.certificates} · {orderedCertificates.length} {t.certificates.earnedCountLabel}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                {t.certificates.title}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t.certificates.subtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start lg:self-end w-full sm:w-auto">
              <div
                role="group"
                aria-label={t.certificates.certificateLanguage}
                className="inline-flex items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 max-w-full overflow-x-auto"
              >
                {LANGUAGE_OPTIONS.map((opt) => {
                  const active = certLanguage === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => setCertLanguage(opt.code)}
                      title={opt.label}
                      aria-pressed={active}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <CountryFlag code={opt.code} />
                      <span>{opt.short}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleTogglePreview}
                aria-expanded={showMockupPreview}
                className={`h-9 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  showMockupPreview
                    ? 'border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {showMockupPreview ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                )}
                <span>
                  {showMockupPreview ? t.certificates.hidePreview : t.certificates.showPreview}
                </span>
              </button>
            </div>
          </div>

          <div className="relative mt-7 pt-6 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-6">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.common.all}</p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-slate-900 dark:text-white">
                {orderedCertificates.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.nav.courses}</p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-blue-600 dark:text-blue-400">
                {courseCertCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.nav.projects}</p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-indigo-600 dark:text-indigo-400">
                {projectCertCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.certificates.validBadge}</p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-emerald-600 dark:text-emerald-400">
                {validCertCount}
              </p>
            </div>
          </div>
        </section>

        {/* Toggleable Certificate Preview Studio */}
        {showMockupPreview && (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 p-4 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
                  <Sparkles className="w-4 h-4" />
                  <span>{t.certificates.previewTitle}</span>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {t.certificates.previewSubtitle}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="tablist"
                  aria-label={t.certificates.previewTitle}
                  className="inline-flex p-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewDesignType === 'course'}
                    onClick={() => setPreviewDesignType('course')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      previewDesignType === 'course'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t.certificates.courseDesignTab}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewDesignType === 'project'}
                    onClick={() => setPreviewDesignType('project')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      previewDesignType === 'project'
                        ? 'bg-[#212263] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t.certificates.projectDesignTab}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleTogglePreview}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>{t.certificates.hidePreview}</span>
                </button>
              </div>
            </div>

            <div className="max-w-4xl mx-auto">
              <CertificateTemplateMockup
                certificateType={previewDesignType}
                studentName={previewStudentName}
                courseTitle={previewCourseTitle}
                creatorName={previewCreatorName}
                issuedAt={previewIssuedAt}
                certificateId={
                  previewDesignType === 'project' ? 'SKQ-2026-PRJ7X' : 'SKQ-2026-PREVIEW'
                }
                lessonCount={previewLessonCount}
                isPreview
                previewBadgeLabel={t.certificates.previewBadge}
                certLanguage={certLanguage}
              />
            </div>
          </section>
        )}

        {/* Filter, Search & Sort Bar */}
        {orderedCertificates.length > 0 && (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-w-full overflow-x-auto">
              {(
                [
                  { id: 'all', label: `${t.common.all} (${orderedCertificates.length})` },
                  { id: 'course', label: `${t.nav.courses} (${courseCertCount})` },
                  { id: 'project', label: `${t.nav.projects} (${projectCertCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setCertTypeFilter(tab.id);
                    setCertsPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    certTypeFilter === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={certSearch}
                  onChange={(e) => {
                    setCertSearch(e.target.value);
                    setCertsPage(1);
                  }}
                  placeholder={`${t.common.search}...`}
                  className="w-full h-9 ps-8 pe-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              <select
                value={certSort}
                onChange={(e) => {
                  setCertSort(e.target.value as 'recent' | 'title');
                  setCertsPage(1);
                }}
                aria-label="Sort certificates"
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="recent">{t.gamification.recentlyStudiedTab}</option>
                <option value="title">A–Z</option>
              </select>
            </div>
          </div>
        )}

        {/* Earned Certificates Grid + Pagination */}
        {orderedCertificates.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
              <Award className="w-6 h-6" />
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
              {t.certificates.empty}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{t.nav.explore}</span>
            </button>
          </div>
        ) : filteredCertificates.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.common.noResults}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid xl:grid-cols-2 gap-6">
              {pagedCertificates.map(({ cert, designType, matchedCourse }) => {
                const verificationResult = resolvePublicCertificateVerificationUrl(cert.certificateId);
                const pdfVerificationTarget = verificationResult.ok
                  ? verificationResult.url
                  : `Certificate ID: ${cert.certificateId}`;
                const issuedDateLabel = new Date(cert.issuedAt).toLocaleDateString();

                return (
                  <article
                    key={cert.certificateId}
                    className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 transition-colors hover:border-slate-300 dark:hover:border-slate-700"
                  >
                    <CertificateTemplateMockup
                      certificateType={designType}
                      studentName={cert.studentName}
                      courseTitle={cert.courseTitle}
                      creatorName={cert.creatorName}
                      issuedAt={cert.issuedAt}
                      certificateId={cert.certificateId}
                      lessonCount={matchedCourse?.lessonCount}
                      revoked={cert.revoked}
                      certLanguage={certLanguage}
                    />

                    <div className="space-y-3 pt-1">
                      <div className="space-y-1">
                        <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white leading-snug">
                          {cert.courseTitle}
                        </h3>
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {cert.certificateId}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {designType === 'project'
                              ? t.certificates.projectCertificateBadge
                              : t.certificates.courseCertificateBadge}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{issuedDateLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              cert.revoked
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {cert.revoked ? t.certificates.revokedBadge : t.certificates.validBadge}
                            </span>
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() =>
                            void downloadCertificatePdf(
                              { ...cert, certificateType: designType },
                              pdfVerificationTarget,
                              certLanguage,
                              matchedCourse?.lessonCount
                            )
                          }
                          className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{t.common.downloadPdf}</span>
                        </button>

                        <button
                          type="button"
                          disabled={!verificationResult.ok}
                          title={verificationResult.ok ? verificationResult.url : verificationResult.error}
                          onClick={() => {
                            if (!verificationResult.ok) return;
                            void navigator.clipboard?.writeText(verificationResult.url);
                            setShareCopied(cert.certificateId);
                            setTimeout(() => setShareCopied(null), 2500);
                          }}
                          className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>{shareCopied === cert.certificateId ? '✓' : t.common.share}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleJumpVerify(cert.certificateId)}
                          className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>{t.common.verify}</span>
                        </button>
                      </div>

                      {!verificationResult.ok && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-1.5 pt-1">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{verificationResult.error}</span>
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            <PaginationControls
              currentPage={safeCertPage}
              totalItems={filteredCertificates.length}
              pageSize={certPageSize}
              onPageChange={setCertsPage}
            />
          </div>
        )}

        {/* Certificate Verification Lookup */}
        <section
          id="verify-certificate"
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <span>{t.certificates.verifyHeading}</span>
            </h2>
          </div>

          <form onSubmit={handleVerify} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={verifyInput}
                onChange={(e) => setVerifyInput(e.target.value)}
                placeholder={t.certificates.verifyPlaceholder}
                className="w-full h-10 ps-9 pe-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
            <button
              type="submit"
              className="h-10 px-5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer"
            >
              {t.certificates.verifyButton}
            </button>
          </form>

          {verifyResult.checked && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-sm">
              {verifyResult.certificate ? (
                <div className="flex flex-wrap items-center gap-2 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="font-medium">
                    {verifyResult.certificate.studentName} — {verifyResult.certificate.courseTitle}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                    ·
                  </span>
                  <span className="font-mono text-xs">{verifyResult.certificate.certificateId}</span>
                </div>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">{t.certificates.invalidBadge}</span>
              )}
            </div>
          )}
        </section>

        {/* Support Us on Trustpilot */}
        <TrustpilotBadge variant="banner" />
      </div>
    );
  }

  if (section === 'bookmarks') {
    const savedCourses = bookmarks.filter((b) => b.itemType === 'course').length;
    const savedMasterclasses = bookmarks.filter((b) => b.itemType === 'masterclass').length;

    return (
      <div className="space-y-8 pb-6">
        <section className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-24 -end-24 h-56 w-56 rounded-full bg-indigo-500/10 blur-3xl dark:bg-indigo-500/15" />

          <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.nav.bookmarks} · {bookmarks.length}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                {t.nav.bookmarks}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t.gamification.savedLibrarySubtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-end">
              <button
                type="button"
                onClick={() => onNavigate('explore')}
                className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Compass className="w-4 h-4" />
                <span>{t.nav.explore}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('masterclasses')}
                className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <PlayCircle className="w-4 h-4" />
                <span>{t.nav.masterclasses}</span>
              </button>
            </div>
          </div>

          <div className="relative mt-7 pt-6 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-6 max-w-xl">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.common.all}</p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-slate-900 dark:text-white">
                {bookmarks.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.nav.courses}</p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-blue-600 dark:text-blue-400">
                {savedCourses}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.nav.masterclasses}</p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-indigo-600 dark:text-indigo-400">
                {savedMasterclasses}
              </p>
            </div>
          </div>
        </section>

        <SavedLibrarySection
          showHeader={false}
          pageSize={6}
          onNavigate={onNavigate}
          onOpenCourse={onOpenCourse}
          onOpenMasterclass={onOpenMasterclass}
          onOpenCreator={onOpenCreator}
        />
      </div>
    );
  }

  if (section === 'history') {
    const query = historySearch.trim().toLowerCase();
    const completedHistoryCount = historyEntries.filter((e) => e.completed).length;

    const filteredHistory = historyEntries.filter((entry) => {
      if (historyFilter !== 'all' && entry.itemType !== historyFilter) return false;
      if (historyStatusFilter === 'completed' && !entry.completed) return false;
      if (historyStatusFilter === 'in-progress' && entry.completed) return false;
      if (query) {
        const hay = `${entry.title} ${entry.subtitle || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const historyPageSize = 10;
    const safeHistoryPage = Math.min(
      Math.max(1, historyPage),
      Math.max(1, Math.ceil(filteredHistory.length / historyPageSize))
    );
    const pagedHistory = filteredHistory.slice(
      (safeHistoryPage - 1) * historyPageSize,
      safeHistoryPage * historyPageSize
    );

    const groupedByDate = pagedHistory.reduce<
      Array<{ dateKey: string; label: string; totalSeconds: number; items: typeof pagedHistory }>
    >((groups, item) => {
      const d = new Date(item.timestamp);
      const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      let group = groups.find((g) => g.dateKey === dateKey);
      if (!group) {
        const label = d.toLocaleDateString(undefined, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
        group = { dateKey, label, totalSeconds: 0, items: [] };
        groups.push(group);
      }
      group.items.push(item);
      group.totalSeconds += item.watchedSeconds || 0;
      return groups;
    }, []);

    return (
      <div className="space-y-8 pb-6">
        {/* Hero Header + Unboxed Metrics Strip */}
        <section className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-24 -end-24 h-60 w-60 rounded-full bg-blue-500/10 blur-3xl dark:bg-blue-500/15" />

          <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.nav.history} · {historyEntries.length} {t.learning.matchingResults}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                {t.nav.history}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {formatFocusDuration(metrics.totalFocusSeconds)} · {metrics.currentStreak}{' '}
                {t.common.dayStreak}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-end">
              <button
                type="button"
                onClick={() => onNavigate('my-learning')}
                className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <BookOpen className="w-4 h-4" />
                <span>{t.nav.myLearning}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('explore')}
                className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Compass className="w-4 h-4" />
                <span>{t.nav.explore}</span>
              </button>
            </div>
          </div>

          <div className="relative mt-7 pt-6 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-6">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.common.all}</p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-slate-900 dark:text-white">
                {historyEntries.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.learning.completedLesson}
              </p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-emerald-600 dark:text-emerald-400">
                {completedHistoryCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.gamification.focusHours}
              </p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-blue-600 dark:text-blue-400">
                {formatFocusDuration(metrics.totalFocusSeconds)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.gamification.dayStreakLabel}
              </p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-amber-600 dark:text-amber-400">
                {metrics.currentStreak}d
              </p>
            </div>
          </div>
        </section>

        {/* Filter, Status & Search Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-w-full overflow-x-auto">
            {(
              [
                { id: 'all', label: t.common.all },
                { id: 'course', label: t.nav.courses },
                { id: 'masterclass', label: t.nav.masterclasses },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setHistoryFilter(tab.id);
                  setHistoryPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  historyFilter === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="search"
                value={historySearch}
                onChange={(e) => {
                  setHistorySearch(e.target.value);
                  setHistoryPage(1);
                }}
                placeholder={t.common.searchPlaceholder}
                className="h-9 ps-8 pe-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 w-full"
              />
            </div>

            <select
              value={historyStatusFilter}
              onChange={(e) => {
                setHistoryStatusFilter(e.target.value as 'all' | 'completed' | 'in-progress');
                setHistoryPage(1);
              }}
              aria-label="Filter by completion status"
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <option value="all">{t.common.all}</option>
              <option value="completed">{t.learning.completedLesson}</option>
              <option value="in-progress">{t.gamification.inProgressCourses}</option>
            </select>
          </div>
        </div>

        {/* Date-Grouped Timeline + Pagination */}
        {historyEntries.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
              <Clock className="w-6 h-6" />
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">{t.common.noResults}</p>
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{t.nav.explore}</span>
            </button>
          </div>
        ) : filteredHistory.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.common.noResults}
          </div>
        ) : (
          <div className="space-y-6">
            {groupedByDate.map((group) => (
              <section key={group.dateKey} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {group.label}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {group.items.length} · {formatFocusDuration(group.totalSeconds)}
                  </p>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        item.itemType === 'course'
                          ? onOpenCourse(item.itemId)
                          : onOpenMasterclass(item.itemId)
                      }
                      className="w-full px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                        <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                          {item.itemType === 'course' ? (
                            <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          ) : (
                            <PlayCircle className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </p>
                          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {item.subtitle && (
                              <>
                                <span className="truncate max-w-[260px]">{item.subtitle}</span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span>
                              {item.itemType === 'course' ? t.nav.courses : t.nav.masterclasses}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatFocusDuration(item.watchedSeconds)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                item.completed
                                  ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-600 dark:text-slate-300'
                              }
                            >
                              {item.completed
                                ? t.learning.completedLesson
                                : t.gamification.inProgressCourses}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 sm:shrink-0 ps-12 sm:ps-0">
                        <div className="w-24 sm:w-28 space-y-1">
                          <div className="flex items-center justify-end">
                            <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                              {item.watchedPercent}%
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                item.completed
                                  ? 'bg-emerald-500'
                                  : item.itemType === 'masterclass'
                                  ? 'bg-indigo-500'
                                  : 'bg-blue-600'
                              }`}
                              style={{ width: `${Math.min(100, Math.max(0, item.watchedPercent))}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            ))}

            <PaginationControls
              currentPage={safeHistoryPage}
              totalItems={filteredHistory.length}
              pageSize={historyPageSize}
              onPageChange={setHistoryPage}
            />
          </div>
        )}
      </div>
    );
  }

  if (section === 'achievements') {
    const focusMinutes = Math.floor(metrics.totalFocusSeconds / 60);
    const completedTracks = unlockStatus.completedTracks;
    const rankKey = getLearnerRankKey(metrics.levelInfo.level);
    const rankLabelMap = {
      explorer: t.gamification.rankExplorer,
      apprentice: t.gamification.rankApprentice,
      builder: t.gamification.rankBuilder,
      scholar: t.gamification.rankScholar,
      master: t.gamification.rankMaster,
      architect: t.gamification.rankArchitect,
    };
    const rankLabel = rankLabelMap[rankKey];

    const unlockSourceLabel = (source: FeatureUnlockSource): string => {
      switch (source) {
        case 'vip':
          return t.gamification.unlockSourceVip;
        case 'admin':
        case 'manual':
          return t.gamification.unlockSourceAdmin;
        case 'earned':
          return t.gamification.unlockSourceEarned;
        default:
          return t.gamification.unlockSourceLocked;
      }
    };

    const tierLabelMap = {
      starter: t.gamification.tierStarter,
      silver: t.gamification.tierSilver,
      gold: t.gamification.tierGold,
      platinum: t.gamification.tierPlatinum,
    };

    const catalogBadges = [
      {
        code: 'first_lesson',
        title: t.gamification.badgeFirstStepTitle,
        description: t.gamification.badgeFirstStepDesc,
        current: Math.min(1, metrics.completedLessonsCount),
        target: 1,
        tier: 'starter' as const,
        milestone: false,
        unlocked: metrics.completedLessonsCount >= 1,
        icon: <CheckCircle2 className="w-5 h-5" />,
      },
      {
        code: 'five_lessons',
        title: t.gamification.badgeScholarTitle,
        description: t.gamification.badgeScholarDesc,
        current: Math.min(5, metrics.completedLessonsCount),
        target: 5,
        tier: 'starter' as const,
        milestone: false,
        unlocked: metrics.completedLessonsCount >= 5,
        icon: <BookOpen className="w-5 h-5" />,
      },
      {
        code: 'first_course',
        title: t.gamification.badgeGraduateTitle,
        description: t.gamification.badgeGraduateDesc,
        current: Math.min(1, completedTracks),
        target: 1,
        tier: 'silver' as const,
        milestone: true,
        unlocked: completedTracks >= 1,
        icon: <GraduationCap className="w-5 h-5" />,
      },
      {
        code: 'dual_cert',
        title: t.gamification.badgeDualCertTitle,
        description: t.gamification.badgeDualCertDesc,
        current: Math.min(2, completedTracks),
        target: 2,
        tier: 'silver' as const,
        milestone: true,
        unlocked: completedTracks >= 2 || unlockStatus.canUseDirectMessages,
        icon: <MessageSquare className="w-5 h-5" />,
      },
      {
        code: 'squad_leader',
        title: t.gamification.badgeSquadLeaderTitle,
        description: t.gamification.badgeSquadLeaderDesc,
        current: Math.min(4, completedTracks),
        target: 4,
        tier: 'gold' as const,
        milestone: true,
        unlocked: completedTracks >= 4 || unlockStatus.canCreateGroups,
        icon: <Users className="w-5 h-5" />,
      },
      {
        code: 'grand_master',
        title: t.gamification.badgeGrandMasterTitle,
        description: t.gamification.badgeGrandMasterDesc,
        current: Math.min(6, completedTracks),
        target: 6,
        tier: 'platinum' as const,
        milestone: true,
        unlocked: completedTracks >= 6,
        icon: <Crown className="w-5 h-5" />,
      },
      {
        code: 'streak_7',
        title: t.gamification.badgeStreakTitle,
        description: t.gamification.badgeStreakDesc,
        current: Math.min(7, metrics.bestStreak),
        target: 7,
        tier: 'silver' as const,
        milestone: false,
        unlocked: metrics.bestStreak >= 7,
        icon: <Flame className="w-5 h-5" />,
      },
      {
        code: 'streak_14',
        title: t.gamification.badgeStreak14Title,
        description: t.gamification.badgeStreak14Desc,
        current: Math.min(14, metrics.bestStreak),
        target: 14,
        tier: 'gold' as const,
        milestone: true,
        unlocked: metrics.bestStreak >= 14,
        icon: <Flame className="w-5 h-5" />,
      },
      {
        code: 'focus_60',
        title: t.gamification.badgeFocusTitle,
        description: t.gamification.badgeFocusDesc,
        current: Math.min(60, focusMinutes),
        target: 60,
        tier: 'silver' as const,
        milestone: false,
        unlocked: focusMinutes >= 60,
        icon: <Clock className="w-5 h-5" />,
      },
      {
        code: 'focus_180',
        title: t.gamification.badgeDeepFocusTitle,
        description: t.gamification.badgeDeepFocusDesc,
        current: Math.min(180, focusMinutes),
        target: 180,
        tier: 'gold' as const,
        milestone: true,
        unlocked: focusMinutes >= 180,
        icon: <Clock className="w-5 h-5" />,
      },
      {
        code: 'notes_3',
        title: t.gamification.badgeNotesTitle,
        description: t.gamification.badgeNotesDesc,
        current: Math.min(3, metrics.smartNotesCount),
        target: 3,
        tier: 'starter' as const,
        milestone: false,
        unlocked: metrics.smartNotesCount >= 3,
        icon: <StickyNote className="w-5 h-5" />,
      },
      {
        code: 'notes_10',
        title: t.gamification.badgeKnowledgeVaultTitle,
        description: t.gamification.badgeKnowledgeVaultDesc,
        current: Math.min(10, metrics.smartNotesCount),
        target: 10,
        tier: 'platinum' as const,
        milestone: true,
        unlocked: metrics.smartNotesCount >= 10,
        icon: <Sparkles className="w-5 h-5" />,
      },
    ];

    const unlockedCount = catalogBadges.filter((b) => b.unlocked).length;
    const filteredBadges = catalogBadges.filter((b) => {
      if (badgeFilter === 'unlocked') return b.unlocked;
      if (badgeFilter === 'locked') return !b.unlocked;
      if (badgeFilter === 'milestones') return b.milestone;
      return true;
    });

    const sortedXp = [...xpTransactions]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .filter((tx) => {
        if (xpFilter === 'all') return true;
        const r = (tx.reason || '').toLowerCase();
        if (xpFilter === 'lessons') return r.includes('lesson');
        if (xpFilter === 'courses') return r.includes('course') || r.includes('cert');
        if (xpFilter === 'streaks') return r.includes('streak') || r.includes('daily');
        return true;
      });
    const xpPageSize = 8;
    const safeXpPage = Math.min(
      Math.max(1, xpPage),
      Math.max(1, Math.ceil(sortedXp.length / xpPageSize))
    );
    const pagedXp = sortedXp.slice((safeXpPage - 1) * xpPageSize, safeXpPage * xpPageSize);
    const xpRemaining = Math.max(0, metrics.levelInfo.nextLevelXp - metrics.levelInfo.currentLevelXp);

    const unlockCards = [
      {
        key: 'dm',
        title: t.gamification.unlockDmTitle,
        desc: t.gamification.unlockDmDesc,
        progress: unlockStatus.dmProgress,
        icon: <MessageSquare className="w-5 h-5" />,
      },
      {
        key: 'group',
        title: t.gamification.unlockGroupTitle,
        desc: t.gamification.unlockGroupDesc,
        progress: unlockStatus.groupProgress,
        icon: <Users className="w-5 h-5" />,
      },
    ];

    const tierAccentClass = (tier: 'starter' | 'silver' | 'gold' | 'platinum', unlocked: boolean) => {
      if (!unlocked) return 'text-slate-400 dark:text-slate-500';
      if (tier === 'platinum') return 'text-indigo-600 dark:text-indigo-400';
      if (tier === 'gold') return 'text-amber-600 dark:text-amber-400';
      if (tier === 'silver') return 'text-sky-600 dark:text-sky-400';
      return 'text-emerald-600 dark:text-emerald-400';
    };

    return (
      <div className="space-y-10 pb-6">
        {/* Hero Overview */}
        <section className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-24 -end-24 h-64 w-64 rounded-full bg-blue-500/10 blur-3xl dark:bg-blue-500/15" />
          <div className="pointer-events-none absolute -bottom-24 -start-24 h-56 w-56 rounded-full bg-amber-500/10 blur-3xl dark:bg-amber-500/10" />

          <div className="relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                <span className="text-blue-600 dark:text-blue-400 font-semibold">{rankLabel}</span>
                <span>·</span>
                <span className="font-mono tabular-nums">
                  {t.common.level} {metrics.levelInfo.level}
                </span>
                {unlockStatus.isVip && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                      <Crown className="w-3.5 h-3.5" />
                      <span>{t.gamification.vipAccessNote}</span>
                    </span>
                  </>
                )}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                {t.gamification.achievementsTitle}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t.gamification.achievementsHeroSubtitle}
              </p>
            </div>

            <div className="w-full lg:w-80 space-y-2 shrink-0">
              <div className="flex items-baseline justify-between text-xs font-mono tabular-nums">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {metrics.totalXp.toLocaleString()} {t.common.xp}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {xpRemaining.toLocaleString()} {t.gamification.nextLevelProgressLabel}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 via-indigo-500 to-amber-500 transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(4, metrics.levelInfo.progressPercent))}%` }}
                />
              </div>
              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex justify-between">
                <span>
                  {metrics.levelInfo.currentLevelXp} / {metrics.levelInfo.nextLevelXp} {t.common.xp}
                </span>
                <span>{metrics.levelInfo.progressPercent}%</span>
              </p>
            </div>
          </div>

          <div className="relative mt-8 pt-6 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-6">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.gamification.completedTracksLabel}
              </p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-slate-900 dark:text-white">
                {completedTracks}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.nav.certificates}</p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-slate-900 dark:text-white">
                {metrics.certificatesCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.gamification.unlockedBadge}
              </p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-slate-900 dark:text-white">
                {unlockedCount}
                <span className="text-sm font-normal text-slate-400"> / {catalogBadges.length}</span>
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.gamification.focusHours}
              </p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-slate-900 dark:text-white">
                {formatFocusDuration(metrics.totalFocusSeconds)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.gamification.bestStreakLabel}
              </p>
              <p className="mt-1 font-display font-bold text-2xl tabular-nums text-slate-900 dark:text-white">
                {metrics.bestStreak}d
              </p>
            </div>
          </div>
        </section>

        {/* Smart Feature Unlocks Roadmap */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {t.gamification.unlockRoadmapTitle}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-2xl">
              {t.gamification.unlockRoadmapSubtitle}
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            {unlockCards.map((item) => {
              const sourceText = unlockSourceLabel(item.progress.source);
              return (
                <div
                  key={item.key}
                  className={`rounded-2xl border p-6 flex flex-col justify-between gap-5 transition-colors ${
                    item.progress.unlocked
                      ? 'bg-white dark:bg-slate-900 border-emerald-200 dark:border-emerald-900/70'
                      : 'bg-slate-50/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <span
                        className={`p-2.5 rounded-xl ${
                          item.progress.unlocked
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                            : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {item.icon}
                      </span>
                      <span
                        className={`text-xs font-semibold inline-flex items-center gap-1.5 ${
                          item.progress.unlocked
                            ? item.progress.source === 'vip'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {item.progress.unlocked ? (
                          item.progress.source === 'vip' ? (
                            <Crown className="w-3.5 h-3.5" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5" />
                          )
                        ) : (
                          <Lock className="w-3.5 h-3.5" />
                        )}
                        <span>{sourceText}</span>
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        <span>{t.gamification.completedTracksLabel}</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {item.progress.unlocked && item.progress.source !== 'earned'
                            ? sourceText
                            : `${item.progress.current} / ${item.progress.required}`}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            item.progress.unlocked
                              ? item.progress.source === 'vip'
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                              : 'bg-blue-600'
                          }`}
                          style={{
                            width: `${item.progress.unlocked ? 100 : item.progress.percent}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(item.progress.unlocked ? 'community' : 'explore')
                        }
                        className={`h-9 px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                          item.progress.unlocked
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            : 'bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900'
                        }`}
                      >
                        {item.progress.unlocked
                          ? t.gamification.openCommunityCta
                          : t.gamification.exploreCoursesCta}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Badges Grid */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-500" />
              <span>{t.gamification.achievementsTitle}</span>
            </h2>

            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              {(
                [
                  { id: 'all', label: t.gamification.filterAll },
                  { id: 'unlocked', label: t.gamification.filterUnlocked },
                  { id: 'locked', label: t.gamification.filterLocked },
                  { id: 'milestones', label: t.gamification.filterMilestones },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBadgeFilter(tab.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    badgeFilter === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredBadges.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
              {t.common.noResults}
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredBadges.map((b) => {
                const pct = Math.min(100, Math.round((b.current / b.target) * 100));
                return (
                  <article
                    key={b.code}
                    className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all ${
                      b.unlocked
                        ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                        : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200/80 dark:border-slate-800'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className={tierAccentClass(b.tier, b.unlocked)}>{b.icon}</span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {tierLabelMap[b.tier]} · {b.current} / {b.target}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                          {b.title}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {b.description}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            b.unlocked ? 'bg-emerald-500' : 'bg-blue-500'
                          }`}
                          style={{ width: `${b.unlocked ? 100 : pct}%` }}
                        />
                      </div>
                      <p
                        className={`text-[11px] font-semibold flex items-center justify-between ${
                          b.unlocked
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {b.unlocked ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <Lock className="w-3 h-3" />
                          )}
                          <span>
                            {b.unlocked ? t.gamification.unlockedBadge : t.gamification.lockedBadge}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums">{b.unlocked ? '100%' : `${pct}%`}</span>
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* XP Ledger */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {t.gamification.xpHistory}
            </h2>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              {(
                [
                  { id: 'all', label: t.gamification.filterAll },
                  { id: 'lessons', label: t.gamification.filterLessons },
                  { id: 'courses', label: t.gamification.filterCourses },
                  { id: 'streaks', label: t.gamification.filterStreaks },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setXpFilter(tab.id);
                    setXpPage(1);
                  }}
                  className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    xpFilter === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {sortedXp.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">{t.common.noResults}</div>
            ) : (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedXp.map((tx) => (
                    <div
                      key={tx.id}
                      className="py-3 flex items-center justify-between gap-3 text-xs first:pt-1 last:pb-1"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {tx.description || tx.reason}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {new Date(tx.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                        +{tx.amount} {t.common.xp}
                      </span>
                    </div>
                  ))}
                </div>
                <PaginationControls
                  currentPage={safeXpPage}
                  totalItems={sortedXp.length}
                  pageSize={xpPageSize}
                  onPageChange={setXpPage}
                />
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  if (section === 'notifications') {
    const orderedNotifs = [...notifications].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const notifPageSize = 8;
    const safeNotifPage = Math.min(
      Math.max(1, notifPage),
      Math.max(1, Math.ceil(orderedNotifs.length / notifPageSize))
    );
    const pagedNotifs = orderedNotifs.slice(
      (safeNotifPage - 1) * notifPageSize,
      safeNotifPage * notifPageSize
    );

    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-bold">{t.nav.notifications}</h1>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {orderedNotifs.length === 0 ? (
            <div className="p-10 text-center space-y-2 text-sm text-slate-500">
              <Bell className="w-6 h-6 mx-auto text-slate-400" />
              <p>{t.common.noResults}</p>
            </div>
          ) : (
            <div className="p-4 sm:p-5 space-y-4">
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
                {pagedNotifs.map((n) => (
                  <div
                    key={n.id}
                    className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-semibold">{n.title}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{n.body}</p>
                      <p className="text-[11px] font-mono text-slate-400">
                        {new Date(n.createdAt).toLocaleString()}
                      </p>
                    </div>
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => void markNotificationRead(n.id)}
                        className="text-xs font-medium text-blue-600 hover:underline shrink-0 self-start"
                      >
                        {t.gamification.markAsRead}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <PaginationControls
                currentPage={safeNotifPage}
                totalItems={orderedNotifs.length}
                pageSize={notifPageSize}
                onPageChange={setNotifPage}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (section === 'profile') {
    const scratchpad = profile?.noteSettings?.personalScratchpad;
    const privateNotes = profile?.noteSettings?.personalNotes || [];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-bold">{t.nav.profile}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('community')}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{t.nav.community}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{t.nav.settings}</span>
            </button>
          </div>
        </div>

        {/* Modern Responsive Profile Showcase (Zero Emails Exposed) */}
        <LearnerProfileShowcase
          uid={profile?.uid || firebaseUser?.uid}
          fullName={profile?.fullName || account?.displayName || 'Student'}
          username={profile?.privacy?.username}
          role={account?.role}
          avatarUrl={profile?.avatarUrl}
          bannerUrl={profile?.bannerUrl}
          bio={profile?.bio}
          description={profile?.description}
          joinedAt={profile?.createdAt}
          schoolInfo={profile?.schoolInfo}
          careerInfo={profile?.careerInfo}
          certificatesInfo={profile?.certificatesInfo}
          certificatesCount={metrics.certificatesCount}
          socialLinks={profile?.socialLinks}
          headerSummaryAside={
            <div className="text-start md:text-end font-mono tabular-nums space-y-0.5">
              <p className="text-base sm:text-lg font-bold text-blue-600 dark:text-blue-400">
                {t.common.level} {metrics.levelInfo.level} · {metrics.totalXp} {t.common.xp}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {metrics.currentStreak} {t.common.dayStreak} · {t.gamification.bestStreakLabel}:{' '}
                {metrics.bestStreak}
              </p>
            </div>
          }
        />

        {/* Learning KPI Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.gamification.enrolledCourses}
            </p>
            <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-1">
              {metrics.enrolledCoursesCount}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.gamification.completedCourses}
            </p>
            <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-1">
              {metrics.completedCoursesCount}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.nav.certificates}</p>
            <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-1">
              {metrics.certificatesCount}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.gamification.completedLessonsLabel}
            </p>
            <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-1">
              {metrics.completedLessonsCount}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.gamification.totalFocusTime}
            </p>
            <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-1">
              {formatFocusDuration(metrics.totalFocusSeconds)}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.learning.smartNotes}</p>
            <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-1">
              {metrics.smartNotesCount}
            </p>
          </div>
        </div>

        {/* Private Personal Notes & Scratchpad (Never shared publicly) */}
        {(scratchpad || privateNotes.length > 0) && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h3 className="font-display font-bold text-sm">
                  {t.settingsExt.privateNotesListHeading}
                </h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                  <Lock className="w-3 h-3" />
                  <span>{t.settingsExt.privateBadge}</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                {t.common.edit}
              </button>
            </div>

            {privateNotes.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-3">
                {privateNotes.map((note) => (
                  <div
                    key={note.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1"
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {note.title}
                    </p>
                    {note.content && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                        {note.content}
                      </p>
                    )}
                    <p className="text-[10px] font-mono text-slate-400">
                      {(note.tag || 'concept').toUpperCase()} ·{' '}
                      {new Date(note.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {scratchpad && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                <p className="text-[11px] font-semibold text-slate-500">
                  {t.settingsExt.personalScratchpadLabel}
                </p>
                <p className="text-xs font-mono text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                  {scratchpad}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // Settings View
  return <SettingsView onOpenProfile={() => onNavigate('profile')} />;
}
