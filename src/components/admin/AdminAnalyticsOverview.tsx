import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  Bell,
  CheckCircle2,
  Clock,
  FolderGit2,
  Globe,
  Laptop,
  Layers,
  LifeBuoy,
  Loader2,
  Mail,
  Monitor,
  PlaySquare,
  Search,
  Send,
  ShieldAlert,
  Smartphone,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { APP_VERSION } from '../../lib/desktopBridge.ts';
import { sendAdminPushNotification } from '../../lib/firestoreService.ts';
import { isProjectCourse } from '../../shared/learning.ts';
import { STABLE_ANDROID_MANIFEST_URL } from '../../shared/platforms.ts';
import {
  buildSmartAnalytics,
  formatStudySecondsCompact,
} from '../../shared/telemetry.ts';
import type {
  AppNotification,
  Category,
  Certificate,
  ContactMessage,
  Course,
  CreatorChannel,
  Enrollment,
  Masterclass,
  PlatformSettings,
  SupportTicket,
  UserAccount,
  UserProfile,
  UserTelemetry,
  VideoIssueReport,
} from '../../shared/types.ts';

type UserFilter = 'all' | 'web' | 'desktop' | 'android' | 'all3' | 'outdated' | 'active7d';
type PushAudience =
  | 'custom'
  | 'outdated_desktop'
  | 'outdated_android'
  | 'outdated_any'
  | 'all3'
  | 'all';

export interface AdminAnalyticsOverviewProps {
  isAdmin: boolean;
  currentUid: string;
  courses: Course[];
  masterclasses: Masterclass[];
  categories: Category[];
  creators: CreatorChannel[];
  students: UserAccount[];
  profiles?: UserProfile[];
  certificates: Certificate[];
  enrollments?: Enrollment[];
  telemetries: UserTelemetry[];
  reports: VideoIssueReport[];
  tickets: SupportTicket[];
  contactMessages?: ContactMessage[];
  platformSettings?: PlatformSettings;
  busy: boolean;
  onNavigateTab: (
    tab: 'courses' | 'projects' | 'masterclass' | 'reports' | 'tickets' | 'messages' | 'students'
  ) => void;
  onLoadFixtures: () => Promise<void>;
}

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso || '');
  if (!Number.isFinite(ts) || ts <= 0) return 'Never';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function AdminAnalyticsOverview({
  isAdmin,
  currentUid,
  courses,
  masterclasses,
  categories,
  creators,
  students,
  profiles = [],
  certificates,
  enrollments = [],
  telemetries,
  reports,
  tickets,
  contactMessages = [],
  platformSettings,
  busy,
  onNavigateTab,
  onLoadFixtures,
}: AdminAnalyticsOverviewProps) {
  const { t } = useI18n();

  const [latestDesktopTarget, setLatestDesktopTarget] = useState(
    platformSettings?.minAppVersionDesktop?.trim() || APP_VERSION
  );
  const [latestAndroidTarget, setLatestAndroidTarget] = useState(
    platformSettings?.minAppVersionAndroid?.trim() || ''
  );

  useEffect(() => {
    const pinned = platformSettings?.minAppVersionAndroid?.trim();
    if (pinned) {
      setLatestAndroidTarget(pinned);
      return;
    }
    let cancelled = false;
    fetch(STABLE_ANDROID_MANIFEST_URL, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { version?: unknown } | null) => {
        const fetchedVersion = typeof data?.version === 'string' ? data.version.trim() : '';
        if (!cancelled && fetchedVersion) {
          setLatestAndroidTarget((prev) => prev.trim() || fetchedVersion);
        }
      })
      .catch(() => {
        // Keep empty safe value when remote manifest is unreachable
      });
    return () => {
      cancelled = true;
    };
  }, [platformSettings?.minAppVersionAndroid]);
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);

  // Push Notification Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerAudience, setComposerAudience] = useState<PushAudience>('outdated_any');
  const [composerCustomUids, setComposerCustomUids] = useState<string[]>([]);
  const [composerTitle, setComposerTitle] = useState('');
  const [composerBody, setComposerBody] = useState('');
  const [composerKind, setComposerKind] = useState<NonNullable<AppNotification['kind']>>('update');
  const [sendingPush, setSendingPush] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const {
    regularCourses,
    projectCourses,
    pendingCoursesCount,
    pendingProjectsCount,
    pendingMcCount,
    totalPendingApprovals,
  } = useMemo(() => {
    const regular = courses.filter((c) => !isProjectCourse(c));
    const projects = courses.filter((c) => isProjectCourse(c));
    const pCourses = regular.filter((c) => c.status === 'pending_review').length;
    const pProjects = projects.filter((c) => c.status === 'pending_review').length;
    const pMc = masterclasses.filter((m) => m.status === 'pending_review').length;
    return {
      regularCourses: regular,
      projectCourses: projects,
      pendingCoursesCount: pCourses,
      pendingProjectsCount: pProjects,
      pendingMcCount: pMc,
      totalPendingApprovals: pCourses + pProjects + pMc,
    };
  }, [courses, masterclasses]);

  const openReportsCount = useMemo(
    () => reports.filter((r) => r.status === 'open' || r.status === 'in_review').length,
    [reports]
  );
  const openTicketsCount = useMemo(
    () => tickets.filter((tk) => tk.status === 'open' || tk.status === 'in_progress').length,
    [tickets]
  );
  const newMessagesCount = useMemo(
    () => contactMessages.filter((m) => m.status === 'new').length,
    [contactMessages]
  );

  const analytics = useMemo(
    () =>
      buildSmartAnalytics({
        students,
        profiles,
        telemetries,
        certificates,
        enrollments,
        latestDesktopVersion: latestDesktopTarget.trim() || APP_VERSION,
        latestAndroidVersion: latestAndroidTarget.trim(),
      }),
    [
      students,
      profiles,
      telemetries,
      certificates,
      enrollments,
      latestDesktopTarget,
      latestAndroidTarget,
    ]
  );

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return analytics.userRows.filter((row) => {
      if (userFilter === 'web' && !row.platforms.web) return false;
      if (userFilter === 'desktop' && !row.platforms.desktop) return false;
      if (userFilter === 'android' && !row.platforms.android) return false;
      if (userFilter === 'all3' && !row.isAllThree) return false;
      if (userFilter === 'outdated' && !row.isOutdated) return false;
      if (userFilter === 'active7d' && !row.isActive7d) return false;
      if (!q) return true;
      const versionText = [
        row.platforms.web?.version,
        row.platforms.desktop?.version,
        row.platforms.android?.version,
      ]
        .filter(Boolean)
        .join(' ');
      return `${row.displayName} ${row.email} ${versionText} ${row.language}`
        .toLowerCase()
        .includes(q);
    });
  }, [analytics.userRows, userFilter, searchQuery]);

  const audienceUids = useMemo(() => {
    if (composerAudience === 'custom') return composerCustomUids;
    if (composerAudience === 'outdated_desktop') {
      return analytics.userRows.filter((u) => u.isOutdatedDesktop).map((u) => u.uid);
    }
    if (composerAudience === 'outdated_android') {
      return analytics.userRows.filter((u) => u.isOutdatedAndroid).map((u) => u.uid);
    }
    if (composerAudience === 'outdated_any') {
      return analytics.userRows.filter((u) => u.isOutdated).map((u) => u.uid);
    }
    if (composerAudience === 'all3') {
      return analytics.userRows.filter((u) => u.isAllThree).map((u) => u.uid);
    }
    return analytics.userRows.map((u) => u.uid);
  }, [composerAudience, composerCustomUids, analytics.userRows]);

  const openComposer = (opts: {
    audience: PushAudience;
    customUids?: string[];
    title?: string;
    body?: string;
    kind?: NonNullable<AppNotification['kind']>;
  }) => {
    setComposerAudience(opts.audience);
    setComposerCustomUids(opts.customUids || []);
    setComposerTitle(opts.title || '');
    setComposerBody(opts.body || '');
    setComposerKind(opts.kind || 'update');
    setPushFeedback(null);
    setComposerOpen(true);
  };

  const handleSendPush = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingPush) return;
    setSendingPush(true);
    setPushFeedback(null);
    try {
      const targetPlatform: AppNotification['targetPlatform'] =
        composerAudience === 'outdated_desktop'
          ? 'desktop'
          : composerAudience === 'outdated_android'
          ? 'android'
          : 'all';
      const res = await sendAdminPushNotification({
        recipientUids: audienceUids,
        title: composerTitle,
        body: composerBody,
        kind: composerKind,
        targetPlatform,
      });
      setPushFeedback({
        type: 'ok',
        text: `Delivered notification to ${res.sentCount} user${res.sentCount === 1 ? '' : 's'}.`,
      });
      setComposerTitle('');
      setComposerBody('');
      if (composerAudience === 'custom') setSelectedUids([]);
    } catch (err) {
      setPushFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to send notification.',
      });
    } finally {
      setSendingPush(false);
    }
  };

  const toggleSelectUid = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const toggleSelectVisible = () => {
    const visibleIds = filteredUsers.map((u) => u.uid);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedUids.includes(id));
    if (allSelected) {
      setSelectedUids((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedUids((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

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

  const totalTracked = Math.max(
    1,
    analytics.platformCounts.onePlatform +
      analytics.platformCounts.twoPlatforms +
      analytics.platformCounts.allThree
  );
  const webPct = Math.round((analytics.platformCounts.web / totalTracked) * 100);
  const desktopPct = Math.round((analytics.platformCounts.desktop / totalTracked) * 100);
  const androidPct = Math.round((analytics.platformCounts.android / totalTracked) * 100);
  const allThreePct = Math.round((analytics.platformCounts.allThree / totalTracked) * 100);

  const osRows = [
    { key: 'windows', label: t.admin.osWindows, count: analytics.osCounts.windows, color: 'bg-blue-600' },
    { key: 'android', label: 'Android', count: analytics.osCounts.android, color: 'bg-emerald-500' },
    { key: 'linux', label: t.admin.osLinux, count: analytics.osCounts.linux, color: 'bg-amber-500' },
    { key: 'macos', label: t.admin.osMacos, count: analytics.osCounts.macos, color: 'bg-slate-700 dark:bg-slate-300' },
    { key: 'ios', label: 'iOS', count: analytics.osCounts.ios, color: 'bg-indigo-500' },
    { key: 'other', label: 'Other', count: analytics.osCounts.other, color: 'bg-slate-400' },
  ].filter((r) => r.count > 0 || ['windows', 'android', 'linux', 'macos'].includes(r.key));

  const languageEntries = Object.entries(analytics.languageCounts).sort((a, b) => b[1] - a[1]);
  const totalLangCount = Math.max(
    1,
    languageEntries.reduce((sum, [, count]) => sum + count, 0)
  );
  const langLabel = (code: string) =>
    code === 'ar'
      ? 'Arabic (AR)'
      : code === 'fr'
      ? 'French (FR)'
      : code === 'es'
      ? 'Spanish (ES)'
      : code === 'en'
      ? 'English (EN)'
      : code.toUpperCase();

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
          <p className="font-mono tabular-nums text-2xl font-bold mt-1.5">
            {analytics.funnel.totalAccounts}
          </p>
          <p className="text-[11px] font-mono text-slate-500 mt-1 tabular-nums">
            {students.filter((s) => s.role === 'partner').length} {t.admin.rolePartner} ·{' '}
            {analytics.funnel.activeCertificates} certs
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
                {t.admin.tabCourses}: {pendingCoursesCount} · {t.admin.tabProjects}:{' '}
                {pendingProjectsCount} · {t.admin.tabMasterclass}: {pendingMcCount}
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

      {/* Smart Multi-Platform Reach: Web, Desktop, Android, and All 3 Platforms */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600" />
              <span>Multi-Platform Adoption & Update Center</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live user counts across Web, Desktop App, and Android App — including learners active on all 3 platforms.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              openComposer({
                audience: analytics.versionCompliance.outdatedAnyCount > 0 ? 'outdated_any' : 'all',
                title:
                  analytics.versionCompliance.outdatedAnyCount > 0
                    ? 'New SKILLIQ Update Available'
                    : '',
                body:
                  analytics.versionCompliance.outdatedAnyCount > 0
                    ? `Please update SKILLIQ to the latest release (Desktop v${latestDesktopTarget}, Android v${latestAndroidTarget}) for the newest fixes and features.`
                    : '',
                kind: analytics.versionCompliance.outdatedAnyCount > 0 ? 'update' : 'announcement',
              })
            }
            className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Push Notification</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <div className="rounded-xl p-4 border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Web Browser</span>
              <Globe className="w-4 h-4 text-blue-600" />
            </div>
            <p className="font-mono tabular-nums text-2xl font-bold">{analytics.platformCounts.web}</p>
            <p className="text-[11px] font-mono text-slate-500 tabular-nums">
              {webPct}% of tracked users · Always latest
            </p>
          </div>

          <div className="rounded-xl p-4 border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Desktop App</span>
              <Laptop className="w-4 h-4 text-indigo-500" />
            </div>
            <p className="font-mono tabular-nums text-2xl font-bold">
              {analytics.platformCounts.desktop}
            </p>
            <p className="text-[11px] font-mono text-slate-500 tabular-nums">
              {desktopPct}% reach ·{' '}
              <span
                className={
                  analytics.versionCompliance.desktopOutdated > 0
                    ? 'text-amber-600 dark:text-amber-400 font-semibold'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {analytics.versionCompliance.desktopOutdated} outdated
              </span>
            </p>
          </div>

          <div className="rounded-xl p-4 border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Android App</span>
              <Smartphone className="w-4 h-4 text-emerald-500" />
            </div>
            <p className="font-mono tabular-nums text-2xl font-bold">
              {analytics.platformCounts.android}
            </p>
            <p className="text-[11px] font-mono text-slate-500 tabular-nums">
              {androidPct}% reach ·{' '}
              <span
                className={
                  analytics.versionCompliance.androidOutdated > 0
                    ? 'text-amber-600 dark:text-amber-400 font-semibold'
                    : 'text-emerald-600 dark:text-emerald-400'
                }
              >
                {analytics.versionCompliance.androidOutdated} outdated
              </span>
            </p>
          </div>

          <div className="rounded-xl p-4 border border-violet-200 dark:border-violet-800/70 bg-violet-50/60 dark:bg-violet-950/30 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-violet-700 dark:text-violet-300 font-medium">
              <span>All 3 Platforms</span>
              <Layers className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            </div>
            <p className="font-mono tabular-nums text-2xl font-bold text-violet-900 dark:text-violet-100">
              {analytics.platformCounts.allThree}
            </p>
            <p className="text-[11px] font-mono text-violet-700/80 dark:text-violet-300/80 tabular-nums">
              {allThreePct}% power users · {analytics.platformCounts.twoPlatforms} on 2 ·{' '}
              {analytics.platformCounts.onePlatform} on 1
            </p>
          </div>
        </div>

        {/* Version Compliance & Update Reminder Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          {/* Desktop Versions */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Laptop className="w-4 h-4 text-indigo-500" />
                <span className="text-xs font-bold">Desktop Version Compliance</span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <span>Latest:</span>
                <input
                  type="text"
                  value={latestDesktopTarget}
                  onChange={(e) => setLatestDesktopTarget(e.target.value)}
                  className="w-20 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                />
              </label>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all"
                style={{ width: `${analytics.versionCompliance.desktopCompliancePct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
              <span>{analytics.versionCompliance.desktopCompliancePct}% up to date</span>
              <span>
                {analytics.versionCompliance.desktopUpToDate} latest ·{' '}
                {analytics.versionCompliance.desktopOutdated} outdated
              </span>
            </div>
            {analytics.versionBuckets.desktop.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {analytics.versionBuckets.desktop.map((b) => (
                  <span
                    key={`desk-${b.version}`}
                    className={`px-2 py-1 rounded-md text-[11px] font-mono tabular-nums border ${
                      b.outdated
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                        : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    v{b.version}: {b.count}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">No desktop sessions tracked yet.</p>
            )}
            <button
              type="button"
              disabled={analytics.versionCompliance.desktopOutdated === 0}
              onClick={() =>
                openComposer({
                  audience: 'outdated_desktop',
                  title: `Update SKILLIQ Desktop to v${latestDesktopTarget}`,
                  body: `A newer version of SKILLIQ Desktop (v${latestDesktopTarget}) is ready. Open Settings → Check for Updates to stay synced and enjoy the latest fixes.`,
                  kind: 'update',
                })
              }
              className="h-8 px-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-amber-100 disabled:opacity-40"
            >
              <Bell className="w-3 h-3" />
              <span>
                Notify Outdated Desktop ({analytics.versionCompliance.desktopOutdated})
              </span>
            </button>
          </div>

          {/* Android Versions */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-500" />
                <span className="text-xs font-bold">Android Version Compliance</span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <span>Latest:</span>
                <input
                  type="text"
                  value={latestAndroidTarget}
                  onChange={(e) => setLatestAndroidTarget(e.target.value)}
                  className="w-20 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px]"
                />
              </label>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all"
                style={{ width: `${analytics.versionCompliance.androidCompliancePct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
              <span>{analytics.versionCompliance.androidCompliancePct}% up to date</span>
              <span>
                {analytics.versionCompliance.androidUpToDate} latest ·{' '}
                {analytics.versionCompliance.androidOutdated} outdated
              </span>
            </div>
            {analytics.versionBuckets.android.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {analytics.versionBuckets.android.map((b) => (
                  <span
                    key={`and-${b.version}`}
                    className={`px-2 py-1 rounded-md text-[11px] font-mono tabular-nums border ${
                      b.outdated
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                        : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    v{b.version}: {b.count}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">
                Android versions appear automatically as students open the mobile app.
              </p>
            )}
            <button
              type="button"
              disabled={analytics.versionCompliance.androidOutdated === 0}
              onClick={() =>
                openComposer({
                  audience: 'outdated_android',
                  title: `Update SKILLIQ Android to v${latestAndroidTarget}`,
                  body: `A new SKILLIQ Android release (v${latestAndroidTarget}) is available with player and certificate improvements. Please install the latest update.`,
                  kind: 'update',
                })
              }
              className="h-8 px-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-amber-100 disabled:opacity-40"
            >
              <Bell className="w-3 h-3" />
              <span>
                Notify Outdated Android ({analytics.versionCompliance.androidOutdated})
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Activity & Operations Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active 24h / 7d</span>
            <Activity className="w-4 h-4 text-blue-600" />
          </div>
          <p className="font-mono tabular-nums text-xl font-bold mt-1">
            {analytics.engagement.active24h}{' '}
            <span className="text-sm font-normal text-slate-400">/ {analytics.engagement.active7d}</span>
          </p>
          <p className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
            {analytics.engagement.active30d} in 30d · {analytics.engagement.dormantUsers} dormant
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{t.admin.totalStudyTime}</span>
            <Clock className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-mono tabular-nums text-xl font-bold mt-1">
            {formatStudySecondsCompact(analytics.engagement.totalStudySeconds)}
          </p>
          <p className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
            {analytics.engagement.avgStudyMinutesPerActive}m avg / active user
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
          className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 hover:border-emerald-400 transition-colors col-span-2 lg:col-span-1"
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

      {/* Future-Development Insights: Funnel, OS/Language Mix, Most Studied Tracks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <h3 className="font-display font-bold text-sm flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-500" />
            <span>Learning Funnel & Certificates</span>
          </h3>
          <div className="space-y-3">
            {[
              {
                label: 'Enrolled Learners',
                value: `${analytics.funnel.enrolledLearners} / ${analytics.funnel.totalAccounts}`,
                pct: analytics.funnel.enrollmentRatePct,
                color: 'bg-blue-600',
              },
              {
                label: 'Certified Learners',
                value: `${analytics.funnel.certifiedLearners} (${analytics.funnel.certificationRatePct}%)`,
                pct: analytics.funnel.certificationRatePct,
                color: 'bg-emerald-500',
              },
            ].map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">{item.label}</span>
                  <span className="font-mono tabular-nums font-semibold">{item.value}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${item.color}`}
                    style={{ width: `${Math.min(100, item.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1 text-xs font-mono tabular-nums">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
              <p className="text-[10px] text-slate-500 uppercase">Course Certs</p>
              <p className="text-base font-bold">{analytics.funnel.courseCertificates}</p>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50">
              <p className="text-[10px] text-slate-500 uppercase">Project Certs</p>
              <p className="text-base font-bold">{analytics.funnel.projectCertificates}</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <h3 className="font-display font-bold text-sm flex items-center gap-2">
            <Monitor className="w-4 h-4 text-blue-600" />
            <span>OS & Language Mix</span>
          </h3>
          <div className="space-y-2">
            {osRows.map((row) => {
              const pct = Math.round((row.count / Math.max(1, telemetries.length)) * 100);
              return (
                <div key={row.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {row.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${row.color}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
            {languageEntries.map(([code, count]) => (
              <span
                key={code}
                className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-mono tabular-nums"
              >
                {langLabel(code)}: {count} ({Math.round((count / totalLangCount) * 100)}%)
              </span>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-3">
          <h3 className="font-display font-bold text-sm flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-500" />
            <span>Most Studied Tracks</span>
          </h3>
          {analytics.topTracks.length === 0 ? (
            <p className="text-xs text-slate-400">
              Study-time breakdown appears as learners progress through courses and projects.
            </p>
          ) : (
            <div className="space-y-2.5">
              {analytics.topTracks.map((track) => (
                <div
                  key={track.id}
                  className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{track.title}</p>
                    <p className="text-[10px] font-mono text-slate-500">
                      {track.isProject ? 'Project' : 'Course'} · {track.learners} learner
                      {track.learners === 1 ? '' : 's'}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums text-xs font-bold text-blue-600 dark:text-blue-400 shrink-0">
                    {formatStudySecondsCompact(track.seconds)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Interactive User Platform & Version Explorer */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base">
                Users by Platform & Version ({filteredUsers.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Inspect every learner&apos;s Web, Desktop, and Android versions and push targeted updates or alerts.
              </p>
            </div>
            {selectedUids.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  openComposer({
                    audience: 'custom',
                    customUids: selectedUids,
                    title: 'Update SKILLIQ',
                    body: `A new update is available. Please update your app to the latest version for improved performance.`,
                    kind: 'update',
                  })
                }
                className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Notify Selected ({selectedUids.length})</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search user, email, or version..."
                className="w-full h-9 ps-9 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
            </div>
            {(
              [
                ['all', `All (${analytics.userRows.length})`],
                ['web', `Web (${analytics.platformCounts.web})`],
                ['desktop', `Desktop (${analytics.platformCounts.desktop})`],
                ['android', `Android (${analytics.platformCounts.android})`],
                ['all3', `All 3 (${analytics.platformCounts.allThree})`],
                ['outdated', `Outdated (${analytics.versionCompliance.outdatedAnyCount})`],
                ['active7d', `Active 7d (${analytics.engagement.active7d})`],
              ] as Array<[UserFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setUserFilter(key)}
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors ${
                  userFilter === key
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500">
              <tr>
                <th className="px-4 py-3 w-10 text-start">
                  <input
                    type="checkbox"
                    aria-label="Select all visible users"
                    checked={
                      filteredUsers.length > 0 &&
                      filteredUsers.every((u) => selectedUids.includes(u.uid))
                    }
                    onChange={toggleSelectVisible}
                  />
                </th>
                <th className="px-4 py-3 text-start font-semibold">Learner</th>
                <th className="px-4 py-3 text-start font-semibold">Platforms & Versions</th>
                <th className="px-4 py-3 text-start font-semibold">Study</th>
                <th className="px-4 py-3 text-start font-semibold">Certs</th>
                <th className="px-4 py-3 text-start font-semibold">Last Seen</th>
                <th className="px-4 py-3 text-end font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredUsers.slice(0, 60).map((row) => (
                <tr key={row.uid} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${row.displayName}`}
                      checked={selectedUids.includes(row.uid)}
                      onChange={() => toggleSelectUid(row.uid)}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <span>{row.displayName}</span>
                      {row.isAllThree && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 font-mono text-[10px]">
                          3/3
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono truncate max-w-[220px]">
                      {row.email || row.uid} · {row.language.toUpperCase()}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {row.platforms.web && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-mono text-[10px]">
                          <Globe className="w-3 h-3" /> Web v{row.platforms.web.version}
                        </span>
                      )}
                      {row.platforms.desktop && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[10px] ${
                            row.isOutdatedDesktop
                              ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 font-semibold'
                              : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                          }`}
                        >
                          <Laptop className="w-3 h-3" /> Desktop v{row.platforms.desktop.version}
                          {row.isOutdatedDesktop ? ' · outdated' : ''}
                        </span>
                      )}
                      {row.platforms.android && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[10px] ${
                            row.isOutdatedAndroid
                              ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 font-semibold'
                              : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          <Smartphone className="w-3 h-3" /> Android v{row.platforms.android.version}
                          {row.isOutdatedAndroid ? ' · outdated' : ''}
                        </span>
                      )}
                      {row.platformCount === 0 && (
                        <span className="text-[11px] text-slate-400">No session yet</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {formatStudySecondsCompact(row.totalStudySeconds)}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums">{row.certificatesCount}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                    {formatRelativeTime(row.lastSeenAt)}
                  </td>
                  <td className="px-4 py-3 text-end">
                    <button
                      type="button"
                      onClick={() =>
                        openComposer({
                          audience: 'custom',
                          customUids: [row.uid],
                          title: row.isOutdated ? 'SKILLIQ Update Available' : '',
                          body: row.isOutdatedDesktop
                            ? `Hi ${row.displayName}, please update SKILLIQ Desktop to v${latestDesktopTarget} for the latest improvements.`
                            : row.isOutdatedAndroid
                            ? `Hi ${row.displayName}, please update SKILLIQ Android to v${latestAndroidTarget} for the latest improvements.`
                            : '',
                          kind: row.isOutdated ? 'update' : 'info',
                        })
                      }
                      className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:border-blue-400 text-[11px] font-medium inline-flex items-center gap-1"
                    >
                      <Bell className="w-3 h-3 text-blue-600" />
                      <span>Notify</span>
                    </button>
                  </td>
                </tr>
              ))}
              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No learners match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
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
            {analytics.funnel.activeCertificates} active certificates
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

      {/* Admin Push Notification Composer Modal */}
      {composerOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleSendPush}
            className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-lg flex items-center gap-2">
                  <Bell className="w-5 h-5 text-blue-600" />
                  <span>Send Push Notification</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Delivered live inside SKILLIQ Web, Desktop App, and Android App.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Target Audience</span>
                <select
                  value={composerAudience}
                  onChange={(e) => setComposerAudience(e.target.value as PushAudience)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                >
                  {composerCustomUids.length > 0 && (
                    <option value="custom">
                      Selected Users ({composerCustomUids.length})
                    </option>
                  )}
                  <option value="outdated_any">
                    All Outdated ({analytics.versionCompliance.outdatedAnyCount})
                  </option>
                  <option value="outdated_desktop">
                    Outdated Desktop ({analytics.versionCompliance.desktopOutdated})
                  </option>
                  <option value="outdated_android">
                    Outdated Android ({analytics.versionCompliance.androidOutdated})
                  </option>
                  <option value="all3">
                    All 3 Platforms ({analytics.platformCounts.allThree})
                  </option>
                  <option value="all">All Users ({analytics.userRows.length})</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Type</span>
                <select
                  value={composerKind}
                  onChange={(e) =>
                    setComposerKind(e.target.value as NonNullable<AppNotification['kind']>)
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                >
                  <option value="update">App Update</option>
                  <option value="announcement">Announcement</option>
                  <option value="course">New Course / Project</option>
                  <option value="info">Info / Reminder</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                {
                  label: 'Desktop Update',
                  title: `Update SKILLIQ Desktop to v${latestDesktopTarget}`,
                  body: `A new Desktop update (v${latestDesktopTarget}) is ready. Open Settings → Check for Updates for the latest fixes.`,
                  kind: 'update' as const,
                },
                {
                  label: 'Android Update',
                  title: `Update SKILLIQ Android to v${latestAndroidTarget}`,
                  body: `Install SKILLIQ Android v${latestAndroidTarget} for smoother playback and certificate improvements.`,
                  kind: 'update' as const,
                },
                {
                  label: 'New Track Launch',
                  title: 'New Courses & Projects Live',
                  body: 'Fresh structured courses and certificate projects are now available in SKILLIQ.',
                  kind: 'course' as const,
                },
              ].map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => {
                    setComposerTitle(tpl.title);
                    setComposerBody(tpl.body);
                    setComposerKind(tpl.kind);
                  }}
                  className="h-7 px-2.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-medium"
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Title</span>
              <input
                type="text"
                required
                maxLength={120}
                value={composerTitle}
                onChange={(e) => setComposerTitle(e.target.value)}
                placeholder="Notification headline"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              />
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">Message</span>
              <textarea
                required
                maxLength={600}
                rows={4}
                value={composerBody}
                onChange={(e) => setComposerBody(e.target.value)}
                placeholder="Write a clear message for your learners..."
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs resize-none"
              />
            </label>

            {pushFeedback && (
              <div
                className={`p-3 rounded-lg text-xs border ${
                  pushFeedback.type === 'ok'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                }`}
              >
                {pushFeedback.text}
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] font-mono text-slate-500">
                Recipients: {audienceUids.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingPush || audienceUids.length === 0}
                  className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {sendingPush ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Send Now</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
