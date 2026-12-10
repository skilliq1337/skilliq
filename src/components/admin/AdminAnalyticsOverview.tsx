import React from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  FolderGit2,
  Globe,
  Laptop,
  LifeBuoy,
  Mail,
  Monitor,
  PlaySquare,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { isProjectCourse } from '../../shared/learning.ts';
import {
  formatStudySecondsCompact,
  summarizePlatformTelemetry,
} from '../../shared/telemetry.ts';
import type {
  Category,
  Certificate,
  ContactMessage,
  Course,
  CreatorChannel,
  Masterclass,
  SupportTicket,
  UserAccount,
  UserTelemetry,
  VideoIssueReport,
} from '../../shared/types.ts';

export interface AdminAnalyticsOverviewProps {
  isAdmin: boolean;
  currentUid: string;
  courses: Course[];
  masterclasses: Masterclass[];
  categories: Category[];
  creators: CreatorChannel[];
  students: UserAccount[];
  certificates: Certificate[];
  telemetries: UserTelemetry[];
  reports: VideoIssueReport[];
  tickets: SupportTicket[];
  contactMessages?: ContactMessage[];
  busy: boolean;
  onNavigateTab: (
    tab: 'courses' | 'projects' | 'masterclass' | 'reports' | 'tickets' | 'messages' | 'students'
  ) => void;
  onLoadFixtures: () => Promise<void>;
}

export function AdminAnalyticsOverview({
  isAdmin,
  currentUid,
  courses,
  masterclasses,
  categories,
  creators,
  students,
  certificates,
  telemetries,
  reports,
  tickets,
  contactMessages = [],
  busy,
  onNavigateTab,
  onLoadFixtures,
}: AdminAnalyticsOverviewProps) {
  const { t } = useI18n();

  const regularCourses = courses.filter((c) => !isProjectCourse(c));
  const projectCourses = courses.filter((c) => isProjectCourse(c));

  const pendingCoursesCount = regularCourses.filter((c) => c.status === 'pending_review').length;
  const pendingProjectsCount = projectCourses.filter((c) => c.status === 'pending_review').length;
  const pendingMcCount = masterclasses.filter((m) => m.status === 'pending_review').length;
  const totalPendingApprovals = pendingCoursesCount + pendingProjectsCount + pendingMcCount;

  const openReportsCount = reports.filter(
    (r) => r.status === 'open' || r.status === 'in_review'
  ).length;
  const openTicketsCount = tickets.filter(
    (tk) => tk.status === 'open' || tk.status === 'in_progress'
  ).length;
  const newMessagesCount = contactMessages.filter((m) => m.status === 'new').length;

  const telemetrySummary = summarizePlatformTelemetry(telemetries, students);
  const trackedDenominator = Math.max(1, telemetrySummary.totalTrackedUsers);
  const mobileOtherCount =
    telemetrySummary.osCounts.android +
    telemetrySummary.osCounts.ios +
    telemetrySummary.osCounts.other;

  // Partner Studio Overview
  if (!isAdmin) {
    const myCourses = regularCourses.filter((c) => c.submittedByUid === currentUid);
    const myProjects = projectCourses.filter((c) => c.submittedByUid === currentUid);
    const myMasterclasses = masterclasses.filter((m) => m.submittedByUid === currentUid);
    const allMine = [...myCourses, ...myProjects, ...myMasterclasses];
    const myPublished = allMine.filter((x) => x.status === 'published').length;
    const myPending = allMine.filter((x) => x.status === 'pending_review').length;
    const myRejected = allMine.filter((x) => x.status === 'rejected').length;

    return (
      <div className="space-y-6">
        <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 flex items-start gap-3 text-xs sm:text-sm text-amber-800 dark:text-amber-200">
          <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
          <p>{t.admin.partnerPendingNotice}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          <button
            type="button"
            onClick={() => onNavigateTab('courses')}
            className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 hover:border-blue-400 dark:hover:border-blue-700 transition-colors"
          >
            <p className="text-xs text-slate-500">{t.admin.tabCourses}</p>
            <p className="font-mono tabular-nums text-2xl font-bold mt-1">{myCourses.length}</p>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('projects')}
            className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 hover:border-amber-400 dark:hover:border-amber-700 transition-colors"
          >
            <p className="text-xs text-slate-500">{t.admin.tabProjects}</p>
            <p className="font-mono tabular-nums text-2xl font-bold mt-1">{myProjects.length}</p>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('masterclass')}
            className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 hover:border-blue-400 dark:hover:border-blue-700 transition-colors"
          >
            <p className="text-xs text-slate-500">{t.admin.tabMasterclass}</p>
            <p className="font-mono tabular-nums text-2xl font-bold mt-1">{myMasterclasses.length}</p>
          </button>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5">
            <p className="text-xs text-slate-500">{t.admin.pendingApprovals}</p>
            <p className="font-mono tabular-nums text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400">
              {myPending}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
              {myPublished} {t.common.publish} · {myRejected} {t.admin.rejectedBadge}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const osRows = [
    {
      key: 'windows',
      label: t.admin.osWindows,
      count: telemetrySummary.osCounts.windows,
      barColor: 'bg-blue-600',
    },
    {
      key: 'linux',
      label: t.admin.osLinux,
      count: telemetrySummary.osCounts.linux,
      barColor: 'bg-amber-500',
    },
    {
      key: 'macos',
      label: t.admin.osMacos,
      count: telemetrySummary.osCounts.macos,
      barColor: 'bg-slate-800 dark:bg-slate-300',
    },
    {
      key: 'mobile_other',
      label: t.admin.osMobileOther,
      count: mobileOtherCount,
      barColor: 'bg-emerald-600',
    },
  ];

  const desktopPct = Math.round((telemetrySummary.clientCounts.desktop / trackedDenominator) * 100);
  const webPct = Math.round((telemetrySummary.clientCounts.web / trackedDenominator) * 100);

  return (
    <div className="space-y-6">
      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('courses')}
          className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 hover:border-blue-400 dark:hover:border-blue-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.admin.tabCourses}</span>
            <PlaySquare className="w-4 h-4 text-blue-600" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold mt-1.5">{regularCourses.length}</p>
          <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
            {regularCourses.filter((c) => c.status === 'published').length} published ·{' '}
            {pendingCoursesCount} pending
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('projects')}
          className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 hover:border-amber-400 dark:hover:border-amber-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.admin.tabProjects}</span>
            <FolderGit2 className="w-4 h-4 text-[#F39224]" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold mt-1.5">{projectCourses.length}</p>
          <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
            {projectCourses.filter((c) => c.status === 'published').length} published ·{' '}
            {pendingProjectsCount} pending
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('masterclass')}
          className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 hover:border-indigo-400 dark:hover:border-indigo-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.admin.tabMasterclass}</span>
            <Sparkles className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold mt-1.5">{masterclasses.length}</p>
          <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
            {masterclasses.filter((m) => m.status === 'published').length} published ·{' '}
            {pendingMcCount} pending
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('students')}
          className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 hover:border-emerald-400 dark:hover:border-emerald-700 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.admin.tabStudentsRoles}</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold mt-1.5">{students.length}</p>
          <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
            {students.filter((s) => s.role === 'partner').length} {t.admin.rolePartner} ·{' '}
            {certificates.filter((c) => !c.revoked).length} certs
          </p>
        </button>
      </div>

      {/* Activity & Operations Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.admin.active24h} / {t.admin.active7d}</span>
            <Activity className="w-4 h-4 text-blue-600" />
          </div>
          <p className="font-mono tabular-nums text-xl font-bold mt-1">
            {telemetrySummary.activeLast24h}{' '}
            <span className="text-sm font-normal text-slate-400">/ {telemetrySummary.activeLast7d}</span>
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.admin.totalStudyTime}</span>
            <Clock className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-mono tabular-nums text-xl font-bold mt-1">
            {formatStudySecondsCompact(telemetrySummary.totalStudySeconds)}
          </p>
          <p className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
            {t.admin.projectStudyTime}: {formatStudySecondsCompact(telemetrySummary.totalProjectStudySeconds)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('reports')}
          className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 hover:border-amber-400 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.admin.tabReports}</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <p className="font-mono tabular-nums text-xl font-bold mt-1">
            {openReportsCount}{' '}
            <span className="text-xs font-normal text-slate-400">/ {reports.length}</span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('tickets')}
          className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 hover:border-blue-400 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.admin.tabTickets}</span>
            <LifeBuoy className="w-4 h-4 text-blue-600" />
          </div>
          <p className="font-mono tabular-nums text-xl font-bold mt-1">
            {openTicketsCount}{' '}
            <span className="text-xs font-normal text-slate-400">/ {tickets.length}</span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('messages')}
          className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 hover:border-emerald-400 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.admin.tabContactMessages}</span>
            <Mail className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-mono tabular-nums text-xl font-bold mt-1">
            {newMessagesCount}{' '}
            <span className="text-xs font-normal text-slate-400">/ {contactMessages.length}</span>
          </p>
        </button>
      </div>

      {/* Pending Partner Approvals Callout */}
      {totalPendingApprovals > 0 && (
        <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display font-bold text-sm text-amber-950 dark:text-amber-100">
                {t.admin.pendingApprovalTitle} ({totalPendingApprovals})
              </h3>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5 font-mono tabular-nums">
                {t.admin.tabCourses}: {pendingCoursesCount} · {t.admin.tabProjects}: {pendingProjectsCount} ·{' '}
                {t.admin.tabMasterclass}: {pendingMcCount}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pendingCoursesCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigateTab('courses')}
                className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                {t.admin.tabCourses} ({pendingCoursesCount})
              </button>
            )}
            {pendingProjectsCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigateTab('projects')}
                className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                {t.admin.tabProjects} ({pendingProjectsCount})
              </button>
            )}
            {pendingMcCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigateTab('masterclass')}
                className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
              >
                {t.admin.tabMasterclass} ({pendingMcCount})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Cross-Platform Telemetry: Windows, Linux, macOS, Web vs Desktop App + Versions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-base flex items-center gap-2">
                <Monitor className="w-4 h-4 text-blue-600" />
                <span>{t.admin.crossPlatformTitle}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{t.admin.crossPlatformSubtitle}</p>
            </div>
            <span className="font-mono tabular-nums text-xs text-slate-500">
              {telemetrySummary.totalTrackedUsers} tracked
            </span>
          </div>

          <div className="space-y-3 pt-1">
            {osRows.map((row) => {
              const pct =
                telemetrySummary.totalTrackedUsers > 0
                  ? Math.round((row.count / telemetrySummary.totalTrackedUsers) * 100)
                  : 0;
              return (
                <div key={row.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">{row.label}</span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {row.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${row.barColor}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
          <h2 className="font-display font-bold text-base">
            {t.admin.clientWeb} vs {t.admin.clientDesktopApp}
          </h2>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <Globe className="w-3.5 h-3.5 text-blue-600" />
                <span>{t.admin.clientWeb}</span>
              </div>
              <p className="font-mono tabular-nums text-xl font-bold mt-1">
                {telemetrySummary.clientCounts.web}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-slate-400">
                {telemetrySummary.totalTrackedUsers > 0 ? `${webPct}%` : '0%'}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <Laptop className="w-3.5 h-3.5 text-emerald-600" />
                <span>{t.admin.clientDesktopApp}</span>
              </div>
              <p className="font-mono tabular-nums text-xl font-bold mt-1">
                {telemetrySummary.clientCounts.desktop}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-slate-400">
                {telemetrySummary.totalTrackedUsers > 0 ? `${desktopPct}%` : '0%'}
              </p>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {t.admin.appVersionsLabel}
            </p>
            {telemetrySummary.versionBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400">{t.admin.noTelemetryYet}</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-lg">
                {telemetrySummary.versionBreakdown.slice(0, 5).map((ver) => (
                  <div
                    key={ver.key}
                    className="px-3 py-2 flex items-center justify-between text-xs font-mono tabular-nums"
                  >
                    <span className="truncate">
                      {ver.clientType === 'desktop' ? t.admin.clientDesktopApp : t.admin.clientWeb} · v
                      {ver.appVersion}
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {ver.count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Creator Directory & Dev Fixtures */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="font-display font-bold text-base flex items-center gap-2">
            <Award className="w-4 h-4 text-blue-600" />
            <span>YouTube Creator Directory & Catalog Health</span>
          </h2>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {creators.length} synced channels · {categories.length} categories ·{' '}
            {certificates.filter((c) => !c.revoked).length} active certificates
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void onLoadFixtures()}
          className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>{t.admin.loadTestFixtures}</span>
        </button>
      </div>
    </div>
  );
}
