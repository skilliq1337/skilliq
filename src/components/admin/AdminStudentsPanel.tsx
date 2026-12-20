import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  FolderGit2,
  Globe,
  Laptop,
  Lock,
  MessageSquare,
  Monitor,
  Route,
  Search,
  ShieldCheck,
  Unlock,
  Users,
} from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase.ts';
import { useI18n } from '../../i18n/index.tsx';
import { resolveCertificateType } from '../../shared/learning.ts';
import { computeUserUnlockStatus } from '../../shared/unlocks.ts';
import {
  formatStudySecondsCompact,
  isPrimaryAdminEmail,
} from '../../shared/telemetry.ts';
import type {
  Certificate,
  ClientOs,
  Course,
  CourseProgress,
  Enrollment,
  UserAccount,
  UserFeatureUnlocks,
  UserProfile,
  UserRole,
  UserTelemetry,
} from '../../shared/types.ts';

export interface AdminStudentsPanelProps {
  students: UserAccount[];
  profiles: UserProfile[];
  certificates: Certificate[];
  telemetries: UserTelemetry[];
  enrollments: Enrollment[];
  courseProgress: CourseProgress[];
  courses: Course[];
  unlocksByUid: Record<string, UserFeatureUnlocks>;
  busy: boolean;
  onSetUserRole: (uid: string, nextRole: UserRole) => Promise<void>;
  onUpdateUserUnlocks: (
    uid: string,
    patch: { vip?: boolean; directMessages?: boolean; groupChats?: boolean }
  ) => Promise<void>;
  onRefreshRecords: () => Promise<void>;
}

function osDisplayLabel(os: ClientOs, t: ReturnType<typeof useI18n>['t']): string {
  switch (os) {
    case 'windows':
      return t.admin.osWindows;
    case 'linux':
      return t.admin.osLinux;
    case 'macos':
      return t.admin.osMacos;
    default:
      return t.admin.osMobileOther;
  }
}

function getEffectiveAccountRole(stu: UserAccount): UserRole {
  if (isPrimaryAdminEmail(stu.email)) return 'admin';
  return stu.role === 'partner' ? 'partner' : 'student';
}

export function AdminStudentsPanel({
  students,
  profiles,
  certificates,
  telemetries,
  enrollments,
  courseProgress,
  courses,
  unlocksByUid,
  busy,
  onSetUserRole,
  onUpdateUserUnlocks,
  onRefreshRecords,
}: AdminStudentsPanelProps) {
  const { t } = useI18n();
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [expandedUid, setExpandedUid] = useState<string | null>(null);

  const profileByUid = useMemo(
    () => new Map(profiles.map((p) => [p.uid, p])),
    [profiles]
  );
  const telemetryByUid = useMemo(
    () => new Map(telemetries.map((tm) => [tm.uid, tm])),
    [telemetries]
  );
  const courseById = useMemo(
    () => new Map(courses.map((c) => [c.id, c])),
    [courses]
  );

  const roleCounts = useMemo(
    () => ({
      total: students.length,
      partners: students.filter((s) => getEffectiveAccountRole(s) === 'partner').length,
      vipUsers: students.filter((s) => Boolean(unlocksByUid[s.uid]?.vip)).length,
      activeTracked: telemetries.length,
    }),
    [students, telemetries.length, unlocksByUid]
  );

  const filteredStudents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return students.filter((stu) => {
      const effectiveRole = getEffectiveAccountRole(stu);
      if (roleFilter !== 'all' && effectiveRole !== roleFilter) return false;
      if (!q) return true;
      const prof = profileByUid.get(stu.uid);
      const handle = prof?.privacy?.username || '';
      return (
        stu.displayName.toLowerCase().includes(q) ||
        stu.email.toLowerCase().includes(q) ||
        handle.toLowerCase().includes(q) ||
        (prof?.fullName || '').toLowerCase().includes(q)
      );
    });
  }, [students, roleFilter, searchTerm, profileByUid]);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* KPI Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4">
          <p className="text-[11px] sm:text-xs text-slate-500">{t.admin.tabStudentsRoles}</p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-0.5">
            {roleCounts.total}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4">
          <p className="text-[11px] sm:text-xs text-amber-600 dark:text-amber-400">
            {t.admin.rolePartner}
          </p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-0.5">
            {roleCounts.partners}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4">
          <p className="text-[11px] sm:text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
            <Crown className="w-3.5 h-3.5" />
            <span>{t.admin.vipUsersLabel}</span>
          </p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-0.5">
            {roleCounts.vipUsers}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4">
          <p className="text-[11px] sm:text-xs text-emerald-600 dark:text-emerald-400">
            {t.admin.deviceOsLabel}
          </p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold mt-0.5">
            {roleCounts.activeTracked}
          </p>
        </div>
      </div>

      {/* Single-Admin Lock Notice */}
      <div className="p-3.5 sm:p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/70 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
        <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <span>{t.admin.singleAdminLockedNotice}</span>
      </div>

      {/* Students & Roles + Deep Activity Inspector */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="font-display font-bold text-sm flex items-center gap-2 shrink-0">
            <Users className="w-4 h-4 text-blue-600" />
            <span>
              {t.admin.tabStudentsRoles} ({filteredStudents.length})
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t.admin.searchStudentsPlaceholder}
                className="w-full h-9 ps-8 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <div className="relative shrink-0">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
                className="w-full sm:w-auto h-9 ps-3 pe-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs appearance-none"
              >
                <option value="all">{t.common.all}</option>
                <option value="student">{t.admin.roleStudent}</option>
                <option value="partner">{t.admin.rolePartner}</option>
                <option value="admin">{t.admin.roleAdmin}</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2" />
            </div>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filteredStudents.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">{t.common.noResults}</div>
          ) : (
            filteredStudents.map((stu) => {
              const prof = profileByUid.get(stu.uid);
              const tm = telemetryByUid.get(stu.uid);
              const isExpanded = expandedUid === stu.uid;
              const isOwnerAdmin = isPrimaryAdminEmail(stu.email);
              const effectiveRole = getEffectiveAccountRole(stu);

              const studentCerts = certificates.filter(
                (c) => c.userId === stu.uid && !c.revoked
              );
              const studentCourseProgress = courseProgress.filter((cp) => cp.userId === stu.uid);
              const studentEnrollments = enrollments.filter((en) => en.userId === stu.uid);
              const studentUnlocks = unlocksByUid[stu.uid] || null;
              const unlockStatus = computeUserUnlockStatus({
                isAdmin: isOwnerAdmin,
                completedTracks: Math.max(
                  studentCourseProgress.filter((cp) => cp.completed).length,
                  studentCerts.length
                ),
                unlocks: studentUnlocks,
              });

              const projectEntries = tm?.projectStudySeconds
                ? Object.entries(tm.projectStudySeconds).sort((a, b) => b[1].seconds - a[1].seconds)
                : [];

              return (
                <div key={stu.uid} className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 text-xs">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-sm truncate">
                          {prof?.fullName || stu.displayName}
                        </p>
                        {prof?.privacy?.username && (
                          <span className="font-mono text-slate-400">@{prof.privacy.username}</span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${
                            effectiveRole === 'admin'
                              ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                              : effectiveRole === 'partner'
                              ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {effectiveRole === 'admin'
                            ? t.admin.roleAdmin
                            : effectiveRole === 'partner'
                            ? t.admin.rolePartner
                            : t.admin.roleStudent}
                        </span>
                        {unlockStatus.isVip && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                            <Crown className="w-3 h-3" />
                            <span>{t.admin.vipBadge}</span>
                          </span>
                        )}
                      </div>
                      <p className="font-mono tabular-nums text-slate-500 break-all">
                        {stu.email} · {prof?.totalXp || 0} XP · {studentCerts.length} certs
                        {tm
                          ? ` · ${osDisplayLabel(tm.os, t)} (${
                              tm.clientType === 'desktop'
                                ? t.admin.clientDesktopApp
                                : t.admin.clientWeb
                            } v${tm.appVersion}) · ${formatStudySecondsCompact(tm.totalStudySeconds)}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                      <button
                        type="button"
                        onClick={() => setExpandedUid(isExpanded ? null : stu.uid)}
                        className="h-9 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Activity className="w-3.5 h-3.5 text-blue-600" />
                        <span>{isExpanded ? t.admin.hideDetails : t.admin.inspectStudent}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {isOwnerAdmin ? (
                        <span className="h-9 px-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5" />
                          <span>{t.admin.primaryAdminBadge}</span>
                        </span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onUpdateUserUnlocks(stu.uid, {
                                vip: !unlockStatus.isVip,
                              })
                            }
                            className={`h-9 px-3 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                              unlockStatus.isVip
                                ? 'bg-amber-500 border-amber-500 text-slate-950 hover:bg-amber-400'
                                : 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                            }`}
                          >
                            <Crown className="w-3.5 h-3.5" />
                            <span>
                              {unlockStatus.isVip ? t.admin.vipRevokeBtn : t.admin.vipUnlockBtn}
                            </span>
                          </button>
                          {(['student', 'partner'] as const).map((r) => (
                            <button
                              key={r}
                              type="button"
                              disabled={busy || effectiveRole === r}
                              onClick={() => void onSetUserRole(stu.uid, r)}
                              className={`h-9 px-3 rounded-lg text-xs font-medium border transition-colors ${
                                effectiveRole === r
                                  ? r === 'partner'
                                    ? 'bg-amber-600 border-amber-600 text-white'
                                    : 'bg-blue-600 border-blue-600 text-white'
                                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              {r === 'partner' ? t.admin.rolePartner : t.admin.roleStudent}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Expanded Inspector: Movement, Project Time, Device/OS, Progress, Certificates */}
                  {isExpanded && (
                    <div className="p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-950/50 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display font-bold text-xs uppercase tracking-wide text-slate-600 dark:text-slate-300">
                          {t.admin.studentMovementTitle}
                        </h3>
                        {tm && (
                          <span className="font-mono text-[11px] text-slate-500">
                            {t.admin.lastSeenLabel}: {new Date(tm.lastSeenAt).toLocaleString()}
                          </span>
                        )}
                      </div>

                      {/* Admin Feature Unlocks Control Bar */}
                      {!isOwnerAdmin && (
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                              <Unlock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              <span>{t.admin.featureUnlocksTitle}</span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {t.admin.featureUnlocksHint}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void onUpdateUserUnlocks(stu.uid, {
                                  vip: !unlockStatus.isVip,
                                })
                              }
                              className={`h-8 px-3 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                unlockStatus.isVip
                                  ? 'bg-amber-500 border-amber-500 text-slate-950'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              <Crown className="w-3 h-3" />
                              <span>{t.admin.vipBadge}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy || unlockStatus.isVip}
                              onClick={() =>
                                void onUpdateUserUnlocks(stu.uid, {
                                  directMessages: !studentUnlocks?.directMessages,
                                })
                              }
                              className={`h-8 px-3 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                                unlockStatus.canUseDirectMessages
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>{t.admin.unlockMessagesBtn}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy || unlockStatus.isVip}
                              onClick={() =>
                                void onUpdateUserUnlocks(stu.uid, {
                                  groupChats: !studentUnlocks?.groupChats,
                                })
                              }
                              className={`h-8 px-3 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                                unlockStatus.canCreateGroups
                                  ? 'bg-blue-600 border-blue-600 text-white'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              <Users className="w-3 h-3" />
                              <span>{t.admin.unlockGroupsBtn}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {!tm && studentCourseProgress.length === 0 && studentEnrollments.length === 0 ? (
                        <p className="text-xs text-slate-500">{t.admin.noTelemetryYet}</p>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                          {/* Device & Active Learning */}
                          <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                            <div className="flex items-center gap-2 text-xs font-semibold">
                              <Monitor className="w-4 h-4 text-blue-600" />
                              <span>{t.admin.deviceOsLabel}</span>
                            </div>
                            {tm ? (
                              <div className="space-y-2 text-xs font-mono tabular-nums">
                                <p className="flex items-center justify-between gap-2">
                                  <span className="text-slate-500">OS</span>
                                  <span className="font-semibold truncate">
                                    {osDisplayLabel(tm.os, t)}
                                  </span>
                                </p>
                                <p className="flex items-center justify-between gap-2">
                                  <span className="text-slate-500 shrink-0">
                                    {t.admin.clientPlatformLabel}
                                  </span>
                                  <span className="inline-flex items-center gap-1 font-semibold truncate">
                                    {tm.clientType === 'desktop' ? (
                                      <Laptop className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                    ) : (
                                      <Globe className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                    )}
                                    <span className="truncate">
                                      {tm.clientType === 'desktop'
                                        ? t.admin.clientDesktopApp
                                        : t.admin.clientWeb}{' '}
                                      v{tm.appVersion}
                                    </span>
                                  </span>
                                </p>
                                <p className="flex items-center justify-between gap-2">
                                  <span className="text-slate-500">{t.admin.totalStudyTime}</span>
                                  <span className="font-semibold">
                                    {formatStudySecondsCompact(tm.totalStudySeconds)}
                                  </span>
                                </p>
                                {(tm.activeProjectTitle || tm.activeCourseTitle) && (
                                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                                    <p className="text-[11px] text-slate-400">
                                      {t.admin.activeProjectLabel}
                                    </p>
                                    <p className="font-sans font-semibold text-slate-800 dark:text-slate-100 mt-0.5 break-words">
                                      {tm.activeProjectTitle || tm.activeCourseTitle}
                                    </p>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <p className="text-xs text-slate-400">{t.admin.noTelemetryYet}</p>
                            )}

                            {/* Recent Navigation Trail */}
                            {tm && tm.recentRoutes && tm.recentRoutes.length > 0 && (
                              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                                <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                                  <Route className="w-3.5 h-3.5" />
                                  <span>{t.admin.recentRoutesLabel}</span>
                                </p>
                                <div className="space-y-1 max-h-36 overflow-y-auto">
                                  {tm.recentRoutes.slice(0, 8).map((entry, idx) => (
                                    <div
                                      key={`${entry.timestamp}-${idx}`}
                                      className="flex items-center justify-between gap-2 text-[11px] font-mono"
                                    >
                                      <span className="truncate text-slate-700 dark:text-slate-200">
                                        /{entry.route}
                                        {entry.courseTitle ? ` · ${entry.courseTitle}` : ''}
                                      </span>
                                      <span className="text-slate-400 shrink-0">
                                        {new Date(entry.timestamp).toLocaleTimeString()}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Time Spent per Course & Project */}
                          <div className="min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                            <div className="flex items-center gap-2 text-xs font-semibold">
                              <Clock className="w-4 h-4 text-amber-500" />
                              <span>{t.admin.projectTimeBreakdown}</span>
                            </div>
                            {projectEntries.length === 0 ? (
                              <p className="text-xs text-slate-400">{t.common.noResults}</p>
                            ) : (
                              <div className="space-y-2 max-h-56 overflow-y-auto">
                                {projectEntries.map(([id, stat]) => (
                                  <div
                                    key={id}
                                    className="flex items-center justify-between gap-2 text-xs border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="font-medium truncate">{stat.title || id}</p>
                                      <p className="text-[11px] font-mono text-slate-400 inline-flex items-center gap-1">
                                        {stat.isProject && (
                                          <FolderGit2 className="w-3 h-3 text-[#F39224]" />
                                        )}
                                        <span>
                                          {stat.isProject ? t.admin.tabProjects : t.admin.tabCourses}
                                        </span>
                                      </p>
                                    </div>
                                    <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                                      {formatStudySecondsCompact(stat.seconds)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Course/Project Progress & Certificates */}
                          <div className="min-w-0 md:col-span-2 xl:col-span-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                            <div className="flex items-center gap-2 text-xs font-semibold">
                              <Award className="w-4 h-4 text-emerald-600" />
                              <span>{t.admin.courseProgressLabel}</span>
                            </div>

                            {studentCourseProgress.length === 0 && studentEnrollments.length === 0 ? (
                              <p className="text-xs text-slate-400">{t.common.noResults}</p>
                            ) : (
                              <div className="space-y-2.5 max-h-40 overflow-y-auto">
                                {(studentCourseProgress.length > 0
                                  ? studentCourseProgress.map((cp) => ({
                                      courseId: cp.courseId,
                                      pct: cp.progressPercent,
                                      completed: cp.completed,
                                    }))
                                  : studentEnrollments.map((en) => ({
                                      courseId: en.courseId,
                                      pct: 0,
                                      completed: false,
                                    }))
                                ).map((row) => {
                                  const c = courseById.get(row.courseId);
                                  return (
                                    <div key={row.courseId} className="space-y-1 text-xs">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="truncate font-medium">
                                          {c?.title || row.courseId}
                                        </span>
                                        <span className="font-mono tabular-nums text-slate-500 shrink-0">
                                          {row.pct}%
                                        </span>
                                      </div>
                                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                        <div
                                          className={`h-full rounded-full ${
                                            row.completed ? 'bg-emerald-600' : 'bg-blue-600'
                                          }`}
                                          style={{ width: `${Math.min(100, row.pct)}%` }}
                                        />
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                              <p className="text-[11px] font-semibold text-slate-500">
                                {t.admin.earnedCertificatesLabel} ({studentCerts.length})
                              </p>
                              {studentCerts.length === 0 ? (
                                <p className="text-[11px] text-slate-400">{t.common.noResults}</p>
                              ) : (
                                <div className="space-y-1">
                                  {studentCerts.map((cert) => (
                                    <p key={cert.certificateId} className="text-[11px] truncate">
                                      • {cert.courseTitle}{' '}
                                      <span className="font-mono text-slate-400">
                                        ({cert.certificateId})
                                      </span>
                                    </p>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Certificates Management */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 font-display font-bold text-sm flex items-center gap-2">
          <Award className="w-4 h-4" />
          <span>
            {t.admin.manageCertificates} ({certificates.length})
          </span>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {certificates.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">{t.common.noResults}</div>
          ) : (
            certificates.map((cert) => {
              const certType = resolveCertificateType(cert, courses);
              return (
                <div
                  key={cert.certificateId}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm break-words">
                      {cert.studentName} — {cert.courseTitle}
                    </p>
                    <p className="font-mono text-slate-500 break-all">
                      {cert.certificateId} ·{' '}
                      {certType === 'project'
                        ? t.certificates.projectCertificateBadge
                        : t.certificates.courseCertificateBadge}{' '}
                      · {cert.revoked ? 'REVOKED' : 'VALID'}
                    </p>
                  </div>
                  {!cert.revoked && (
                    <button
                      type="button"
                      onClick={async () => {
                        await updateDoc(doc(db, 'certificates', cert.certificateId), {
                          revoked: true,
                        });
                        await onRefreshRecords();
                      }}
                      className="h-9 px-3 rounded-lg border border-red-200 dark:border-red-900 text-red-600 shrink-0 self-start sm:self-center"
                    >
                      {t.admin.revokeCert}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
