import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  Eye,
  EyeOff,
  FileText,
  Flame,
  GraduationCap,
  Lock,
  Play,
  PlayCircle,
  Search,
  Share2,
  Sliders,
  Sparkles,
  StickyNote,
  Trophy,
  Users,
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
import { CourseCard } from './CourseCard.tsx';
import { CertificateTemplateMockup } from './CertificateTemplateMockup.tsx';
import { SavedLibrarySection } from './SavedLibrarySection.tsx';
import { SettingsView } from './SettingsView.tsx';
import { PaginationControls } from '../common/PaginationControls.tsx';
import { CountryFlag, LANGUAGE_OPTIONS } from '../common/LanguageFlag.tsx';
import { LearnerProfileShowcase } from '../common/LearnerProfileShowcase.tsx';
import { isProjectCourse, resolveCertificateType } from '../../shared/learning.ts';
import type { AppLanguage, AppRoute, Certificate, CertificateDesignType } from '../../shared/types.ts';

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
    toggleBookmark,
    markNotificationRead,
    acknowledgeNotifications,
  } = usePlatform();

  // My Learning state
  const [learningTab, setLearningTab] = useState<'all' | 'in-progress' | 'completed'>('all');
  const [learningPage, setLearningPage] = useState(1);

  // Certificates state
  const [certsPage, setCertsPage] = useState(1);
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
  const [historySearch, setHistorySearch] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const requestedLessonsRef = useRef<Set<string>>(new Set());

  // Achievements / Notifications pagination state
  const [xpPage, setXpPage] = useState(1);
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
    const inProgressCount = courseSummaries.filter((c) => !c.completed).length;
    const completedCount = courseSummaries.filter((c) => c.completed).length;
    const filteredLearning = courseSummaries.filter((c) => {
      if (learningTab === 'completed') return c.completed;
      if (learningTab === 'in-progress') return !c.completed;
      return true;
    });
    const totalPages = Math.max(1, Math.ceil(filteredLearning.length / pageSize));
    const safePage = Math.min(Math.max(1, learningPage), totalPages);
    const pagedLearning = filteredLearning.slice(
      (safePage - 1) * pageSize,
      safePage * pageSize
    );

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h1 className="font-display text-2xl font-bold">{t.nav.myLearning}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {metrics.enrolledCoursesCount} {t.gamification.enrolledCourses} ·{' '}
              {metrics.completedLessonsCount} {t.common.lessons} ·{' '}
              {formatFocusDuration(metrics.totalFocusSeconds)}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
            {(
              [
                { id: 'all', label: `${t.common.all} (${courseSummaries.length})` },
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
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  learningTab === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredLearning.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-4">
            <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
              <GraduationCap className="w-5 h-5" />
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
              {t.gamification.recentCoursesEmpty}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{t.nav.explore}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {pagedLearning.map(({ course, progressPercent, lastLessonId }) => (
                <div key={course.id} className="flex flex-col gap-2">
                  <CourseCard
                    course={course}
                    progressPercent={progressPercent}
                    isBookmarked={bookmarks.some(
                      (b) => b.itemType === 'course' && b.itemId === course.id
                    )}
                    onOpenCourse={onOpenCourse}
                    onOpenCreator={onOpenCreator}
                    onToggleBookmark={(id) => void toggleBookmark('course', id)}
                  />
                  <button
                    type="button"
                    onClick={() => onStartLearning(course.id, lastLessonId)}
                    className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>
                      {progressPercent > 0 ? t.learning.resumeLesson : t.learning.startCourse}
                    </span>
                  </button>
                </div>
              ))}
            </div>
            <PaginationControls
              currentPage={safePage}
              totalItems={filteredLearning.length}
              pageSize={pageSize}
              onPageChange={setLearningPage}
            />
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
    const certPageSize = 4;
    const safeCertPage = Math.min(
      Math.max(1, certsPage),
      Math.max(1, Math.ceil(orderedCertificates.length / certPageSize))
    );
    const pagedCertificates = orderedCertificates.slice(
      (safeCertPage - 1) * certPageSize,
      safeCertPage * certPageSize
    );

    const handleVerify = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!verifyInput.trim()) return;
      try {
        const data = await apiRequestJson<{ certificate?: Certificate }>(
          `/api/certificates/verify/${encodeURIComponent(verifyInput.trim())}`
        );
        setVerifyResult({ checked: true, certificate: data.certificate || null });
        return;
      } catch {
        // Fallback to Firestore client check
      }
      const found = await verifyCertificateById(verifyInput.trim());
      setVerifyResult({ checked: true, certificate: found });
    };

    const handleTogglePreview = () => {
      userToggledPreviewRef.current = true;
      setShowMockupPreview((prev) => !prev);
    };

    return (
      <div className="space-y-8">
        {/* Header + Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-slate-200/80 dark:border-slate-800">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                {t.certificates.title}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/80 text-xs font-semibold text-blue-700 dark:text-blue-300 tabular-nums">
                <Award className="w-3.5 h-3.5" />
                <span>
                  {orderedCertificates.length} {t.certificates.earnedCountLabel}
                </span>
              </span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">{t.certificates.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            {/* Certificate Language Switcher */}
            <div
              role="group"
              aria-label={t.certificates.certificateLanguage}
              className="inline-flex items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 max-w-full overflow-x-auto"
            >
              <span className="hidden sm:inline-block px-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t.certificates.certificateLanguage}:
              </span>
              {LANGUAGE_OPTIONS.map((opt) => {
                const active = certLanguage === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setCertLanguage(opt.code)}
                    title={opt.label}
                    aria-pressed={active}
                    className={`h-7 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0 ${
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <CountryFlag code={opt.code} />
                    <span>{opt.short}</span>
                  </button>
                );
              })}
            </div>

            {/* Always-available Show / Hide Mockup Preview Toggle */}
            <button
              type="button"
              onClick={handleTogglePreview}
              aria-expanded={showMockupPreview}
              className={`h-9 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors w-full sm:w-auto ${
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

        {/* Toggleable Certificate Preview Mockup */}
        {showMockupPreview && (
          <section className="rounded-2xl border border-blue-200/70 dark:border-blue-900/60 bg-gradient-to-br from-slate-50 via-white to-blue-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-blue-950/20 p-3.5 sm:p-7 space-y-4 sm:space-y-5 shadow-sm">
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
                  className="inline-flex p-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-800/80"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewDesignType === 'course'}
                    onClick={() => setPreviewDesignType('course')}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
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
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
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
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1.5 transition-colors"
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

        {/* Earned Certificates from Completed Playlists */}
        {orderedCertificates.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-200">{t.certificates.empty}</p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid xl:grid-cols-2 gap-6">
              {pagedCertificates.map((cert) => {
                const verificationResult = resolvePublicCertificateVerificationUrl(cert.certificateId);
                const pdfVerificationTarget = verificationResult.ok
                  ? verificationResult.url
                  : `Certificate ID: ${cert.certificateId}`;
                const matchedCourse = courses.find((c) => c.id === cert.courseId);
                const certDesignType = resolveCertificateType(cert, courses);
                return (
                  <div
                    key={cert.certificateId}
                    className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-3 sm:p-5 space-y-4 shadow-sm hover:shadow-md transition-shadow"
                  >
                    <CertificateTemplateMockup
                      certificateType={certDesignType}
                      studentName={cert.studentName}
                      courseTitle={cert.courseTitle}
                      creatorName={cert.creatorName}
                      issuedAt={cert.issuedAt}
                      certificateId={cert.certificateId}
                      lessonCount={matchedCourse?.lessonCount}
                      revoked={cert.revoked}
                      certLanguage={certLanguage}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1 px-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {cert.certificateId}
                        </span>
                        <span className="text-xs font-semibold text-[#D97706] dark:text-[#F59E0B]">
                          {certDesignType === 'project'
                            ? t.certificates.projectCertificateBadge
                            : t.certificates.courseCertificateBadge}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                            cert.revoked
                              ? 'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400'
                              : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {cert.revoked ? t.certificates.revokedBadge : t.certificates.validBadge}
                          </span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() =>
                            void downloadCertificatePdf(
                              { ...cert, certificateType: certDesignType },
                              pdfVerificationTarget,
                              certLanguage,
                              matchedCourse?.lessonCount
                            )
                          }
                          className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm flex-1 sm:flex-initial"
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
                          className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>
                            {shareCopied === cert.certificateId ? '✓' : t.common.share}
                          </span>
                        </button>
                      </div>
                    </div>

                    {!verificationResult.ok && (
                      <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/70 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{verificationResult.error}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <PaginationControls
              currentPage={safeCertPage}
              totalItems={orderedCertificates.length}
              pageSize={certPageSize}
              onPageChange={setCertsPage}
            />
          </div>
        )}

        {/* Certificate Verification Lookup */}
        <section
          id="verify-certificate"
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-bold">{t.certificates.verifyHeading}</h2>
          <form onSubmit={handleVerify} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={verifyInput}
                onChange={(e) => setVerifyInput(e.target.value)}
                placeholder={t.certificates.verifyPlaceholder}
                className="w-full h-10 ps-9 pe-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <button
              type="submit"
              className="h-10 px-5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:opacity-95 transition-opacity"
            >
              {t.certificates.verifyButton}
            </button>
          </form>
          {verifyResult.checked && (
            <div className="pt-2 text-sm">
              {verifyResult.certificate ? (
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {verifyResult.certificate.studentName} — {verifyResult.certificate.courseTitle} (
                    {verifyResult.certificate.certificateId})
                  </span>
                </div>
              ) : (
                <span className="text-slate-500">{t.certificates.invalidBadge}</span>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  if (section === 'bookmarks') {
    return (
      <div className="space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold">{t.nav.bookmarks}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.gamification.savedLibrarySubtitle}
          </p>
        </div>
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
    const filteredHistory = historyEntries.filter((entry) => {
      if (historyFilter !== 'all' && entry.itemType !== historyFilter) return false;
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

    return (
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h1 className="font-display text-2xl font-bold">{t.nav.history}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {historyEntries.length} {t.learning.matchingResults} ·{' '}
              {formatFocusDuration(metrics.totalFocusSeconds)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
            <div className="relative flex-1 sm:flex-initial min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => {
                  setHistorySearch(e.target.value);
                  setHistoryPage(1);
                }}
                placeholder={t.common.searchPlaceholder}
                className="h-9 ps-8 pe-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-full sm:w-56"
              />
            </div>

            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 max-w-full overflow-x-auto">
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
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    historyFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {filteredHistory.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Clock className="w-7 h-7 mx-auto text-slate-400" />
              <p className="text-sm text-slate-500">{t.common.noResults}</p>
            </div>
          ) : (
            <div className="p-4 sm:p-5 space-y-4">
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
                {pagedHistory.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      item.itemType === 'course'
                        ? onOpenCourse(item.itemId)
                        : onOpenMasterclass(item.itemId)
                    }
                    className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                        {item.itemType === 'course' ? (
                          <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        ) : (
                          <PlayCircle className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {item.subtitle ? `${item.subtitle} · ` : ''}
                          <span className="font-mono tabular-nums">
                            {item.watchedPercent}% · {formatFocusDuration(item.watchedSeconds)} ·{' '}
                            {item.completed
                              ? t.learning.completedLesson
                              : t.gamification.inProgressCourses}
                          </span>
                        </p>
                      </div>
                    </div>

                    <span className="font-mono tabular-nums text-xs text-slate-400 shrink-0">
                      {new Date(item.timestamp).toLocaleDateString()}
                    </span>
                  </button>
                ))}
              </div>

              <PaginationControls
                currentPage={safeHistoryPage}
                totalItems={filteredHistory.length}
                pageSize={historyPageSize}
                onPageChange={setHistoryPage}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  if (section === 'achievements') {
    const focusMinutes = Math.floor(metrics.totalFocusSeconds / 60);
    const catalogBadges = [
      {
        code: 'first_lesson',
        title: t.gamification.badgeFirstStepTitle,
        description: t.gamification.badgeFirstStepDesc,
        current: Math.min(1, metrics.completedLessonsCount),
        target: 1,
        unlocked: metrics.completedLessonsCount >= 1,
        icon: <CheckCircle2 className="w-5 h-5" />,
      },
      {
        code: 'five_lessons',
        title: t.gamification.badgeScholarTitle,
        description: t.gamification.badgeScholarDesc,
        current: Math.min(5, metrics.completedLessonsCount),
        target: 5,
        unlocked: metrics.completedLessonsCount >= 5,
        icon: <BookOpen className="w-5 h-5" />,
      },
      {
        code: 'first_course',
        title: t.gamification.badgeGraduateTitle,
        description: t.gamification.badgeGraduateDesc,
        current: Math.min(
          1,
          Math.max(metrics.completedCoursesCount, metrics.certificatesCount)
        ),
        target: 1,
        unlocked: metrics.completedCoursesCount >= 1 || metrics.certificatesCount >= 1,
        icon: <Award className="w-5 h-5" />,
      },
      {
        code: 'streak_7',
        title: t.gamification.badgeStreakTitle,
        description: t.gamification.badgeStreakDesc,
        current: Math.min(7, metrics.bestStreak),
        target: 7,
        unlocked: metrics.bestStreak >= 7,
        icon: <Flame className="w-5 h-5" />,
      },
      {
        code: 'focus_60',
        title: t.gamification.badgeFocusTitle,
        description: t.gamification.badgeFocusDesc,
        current: Math.min(60, focusMinutes),
        target: 60,
        unlocked: focusMinutes >= 60,
        icon: <Clock className="w-5 h-5" />,
      },
      {
        code: 'notes_3',
        title: t.gamification.badgeNotesTitle,
        description: t.gamification.badgeNotesDesc,
        current: Math.min(3, metrics.smartNotesCount),
        target: 3,
        unlocked: metrics.smartNotesCount >= 3,
        icon: <StickyNote className="w-5 h-5" />,
      },
    ];

    const unlockedCount = catalogBadges.filter((b) => b.unlocked).length;
    const sortedXp = [...xpTransactions].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const xpPageSize = 8;
    const safeXpPage = Math.min(
      Math.max(1, xpPage),
      Math.max(1, Math.ceil(sortedXp.length / xpPageSize))
    );
    const pagedXp = sortedXp.slice(
      (safeXpPage - 1) * xpPageSize,
      safeXpPage * xpPageSize
    );

    return (
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold">{t.gamification.achievementsTitle}</h1>
            <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {unlockedCount} / {catalogBadges.length} {t.gamification.unlockedBadge} ·{' '}
              {t.common.level} {metrics.levelInfo.level} · {metrics.totalXp} {t.common.xp}
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {catalogBadges.map((b) => {
            const pct = Math.min(100, Math.round((b.current / b.target) * 100));
            return (
              <div
                key={b.code}
                className={`border rounded-xl p-5 flex flex-col justify-between gap-3 ${
                  b.unlocked
                    ? 'bg-white dark:bg-slate-900 border-blue-200 dark:border-blue-900'
                    : 'bg-slate-50/80 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className={b.unlocked ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}>
                      {b.icon}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                      {b.current} / {b.target}
                    </span>
                  </div>
                  <h2 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                    {b.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{b.description}</p>
                </div>

                <div className="space-y-1.5 pt-2">
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        b.unlocked ? 'bg-emerald-500' : 'bg-blue-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p
                    className={`text-[11px] font-semibold flex items-center gap-1 ${
                      b.unlocked
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  >
                    <Trophy className="w-3 h-3" />
                    <span>
                      {b.unlocked ? t.gamification.unlockedBadge : t.gamification.lockedBadge}
                    </span>
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-bold">{t.gamification.xpHistory}</h2>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {sortedXp.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">{t.common.noResults}</div>
            ) : (
              <div className="p-4 sm:p-5 space-y-4">
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
                  {pagedXp.map((tx) => (
                    <div key={tx.id} className="px-3.5 sm:px-5 py-3 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {tx.description || tx.reason}
                        </p>
                        <p className="font-mono text-slate-400 truncate">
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
