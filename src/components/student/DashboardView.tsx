import React, { useMemo } from 'react';
import {
  ArrowRight,
  Award,
  Clock,
  Flame,
  GraduationCap,
  LifeBuoy,
  MessageSquare,
  Sparkles,
  Users,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import {
  computeSmartStudentMetrics,
  formatFocusDuration,
} from '../../shared/studyMetrics.ts';
import { StudyActivityHeatmap } from './StudyActivityHeatmap.tsx';
import { RecentCoursesSection } from './RecentCoursesSection.tsx';
import { SavedLibrarySection } from './SavedLibrarySection.tsx';
import { ContentLanguageSelector } from '../common/ContentLanguageSelector.tsx';
import { formatUnreadBadge } from '../../shared/chatUnread.ts';
import type { AppRoute } from '../../shared/types.ts';

interface DashboardViewProps {
  onNavigate: (route: AppRoute) => void;
  onOpenCourse: (courseId: string) => void;
  onStartLearning: (courseId: string, lessonId?: string) => void;
  onOpenMasterclass: (masterclassId: string) => void;
  onOpenCreator: (channelId: string) => void;
}

export function DashboardView({
  onNavigate,
  onOpenCourse,
  onStartLearning,
  onOpenMasterclass,
  onOpenCreator,
}: DashboardViewProps) {
  const { t } = useI18n();
  const { firebaseUser, profile } = useAuth();
  const {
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
    publicProfiles,
    chatRooms,
    unreadChatRoomsCount,
    supportTickets,
  } = usePlatform();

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

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Top Smart KPI Summary & Daily Tracker Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
        {/* XP & Level Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{t.gamification.totalXp}</span>
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100">
              {metrics.totalXp} {t.common.xp}
            </p>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>
                  {t.common.level} {metrics.levelInfo.level}
                </span>
                <span>
                  {metrics.levelInfo.currentLevelXp} / {metrics.levelInfo.nextLevelXp}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all"
                  style={{ width: `${metrics.levelInfo.progressPercent}%` }}
                />
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('achievements')}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 self-start"
          >
            <span>{t.nav.achievements}</span>
            <ArrowRight className="w-3 h-3 rtl:rotate-180" />
          </button>
        </div>

        {/* Streak & Daily Focus Goal Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{t.gamification.streak}</span>
              <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100">
                {metrics.currentStreak} {t.common.dayStreak}
              </p>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {t.gamification.bestStreakLabel}: {metrics.bestStreak}
              </span>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>{t.gamification.dailyGoalTitle}</span>
                <span>
                  {formatFocusDuration(metrics.todayFocusSeconds)} / {metrics.dailyGoalMinutes}m
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all"
                  style={{ width: `${metrics.dailyGoalPercent}%` }}
                />
              </div>
            </div>
          </div>
          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {metrics.activeDaysCount} {t.gamification.activeDays}
          </p>
        </div>

        {/* Courses & Total Focus Time Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{t.gamification.enrolledCourses}</span>
              <GraduationCap className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100">
              {metrics.enrolledCoursesCount}
            </p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>
                {metrics.completedCoursesCount} {t.gamification.completedCourses}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {metrics.completedLessonsCount} {t.common.lessons}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>
                {t.gamification.totalFocusTime}: {formatFocusDuration(metrics.totalFocusSeconds)}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              onClick={() => onNavigate('my-learning')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              <span>{t.nav.myLearning}</span>
              <ArrowRight className="w-3 h-3 rtl:rotate-180" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:underline"
            >
              {t.nav.history}
            </button>
          </div>
        </div>

        {/* Certificates & Library Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{t.nav.certificates}</span>
              <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-100">
              {metrics.certificatesCount}
            </p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>
                {metrics.smartNotesCount} {t.gamification.smartNotesTaken}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {metrics.bookmarksCount} {t.nav.bookmarks}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              onClick={() => onNavigate('certificates')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              <span>{t.learning.viewCertificate}</span>
              <ArrowRight className="w-3 h-3 rtl:rotate-180" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('certificates')}
              className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:underline"
            >
              {t.auth.verifyCertCta}
            </button>
          </div>
        </div>
      </section>

      {/* 16-Week Smart Study Activity Heatmap */}
      <StudyActivityHeatmap
        onOpenCourse={onOpenCourse}
        onOpenMasterclass={onOpenMasterclass}
      />

      {/* Course & Video Content Language Filter (Independent of Website UI Language) */}
      <ContentLanguageSelector variant="compact" />

      {/* Recent Courses (Recently Studied & Newly Added with Next/Previous Pages) */}
      <RecentCoursesSection
        onNavigate={onNavigate}
        onOpenCourse={onOpenCourse}
        onStartLearning={onStartLearning}
        onOpenCreator={onOpenCreator}
        pageSize={3}
      />

      {/* Saved Library (Bookmarked Courses & MasterClasses with Next/Previous Pages) */}
      <SavedLibrarySection
        onNavigate={onNavigate}
        onOpenCourse={onOpenCourse}
        onOpenMasterclass={onOpenMasterclass}
        onOpenCreator={onOpenCreator}
        pageSize={3}
      />

      {/* Community, Group Chats & Admin Support Hub */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Users className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2 className="font-display font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">
              {t.community.dashboardHubTitle}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t.community.dashboardHubSubtitle}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>
                {publicProfiles.length} {t.community.peersCountLabel}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>
                {chatRooms.length} {t.community.chatsTab}
              </span>
              {unreadChatRoomsCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold inline-flex items-center justify-center leading-none">
                  {formatUnreadBadge(unreadChatRoomsCount)}
                </span>
              )}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <LifeBuoy className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>
                {supportTickets.length} {t.nav.support}
              </span>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('community')}
            className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Users className="w-3.5 h-3.5" />
            <span>{t.community.openCommunityCta}</span>
            {unreadChatRoomsCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold inline-flex items-center justify-center leading-none">
                {formatUnreadBadge(unreadChatRoomsCount)}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('support')}
            className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <LifeBuoy className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>{t.community.openSupportCta}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
