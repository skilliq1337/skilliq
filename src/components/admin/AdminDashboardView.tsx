import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Monitor, ShieldCheck } from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase.ts';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import {
  deleteContactMessageDoc,
  deleteVideoReportDoc,
  fetchAdminDashboardData,
  sanitizeId,
  saveUserUnlocksDoc,
  subscribeAllContactMessagesAdmin,
  subscribeAllSupportTicketsAdmin,
  subscribeAllUserUnlocksAdmin,
  subscribeSupportTicketReplies,
  updateVideoReportDoc,
  writeAuditLog,
} from '../../lib/firestoreService.ts';
import { isProjectCourse } from '../../shared/learning.ts';
import { canAssignUserRole } from '../../shared/telemetry.ts';
import { apiFetch } from '../../lib/apiClient.ts';
import { isGoogleAiStudioEnvironment } from '../../lib/runtimeConfig.ts';
import { triggerDesktopWelcomePreview } from '../desktop/DesktopWelcomeOnboarding.tsx';
import { AdminAnalyticsOverview } from './AdminAnalyticsOverview.tsx';
import { AdminAuditLogPanel } from './AdminAuditLogPanel.tsx';
import { AdminCategoriesPanel } from './AdminCategoriesPanel.tsx';
import { AdminCertificateHealthPanel } from './AdminCertificateHealthPanel.tsx';
import { AdminContactMessagesPanel } from './AdminContactMessagesPanel.tsx';
import { AdminContentTab } from './AdminContentTab.tsx';
import { AdminCreatorsPanel } from './AdminCreatorsPanel.tsx';
import { AdminPlatformSettingsPanel } from './AdminPlatformSettingsPanel.tsx';
import { AdminReportsPanel } from './AdminReportsPanel.tsx';
import { AdminStudentsPanel } from './AdminStudentsPanel.tsx';
import { AdminTicketsPanel } from './AdminTicketsPanel.tsx';
import type {
  AuditLog,
  Certificate,
  ContactMessage,
  Course,
  CourseProgress,
  Enrollment,
  LessonProgress,
  PlatformSettings,
  SupportTicket,
  SupportTicketReply,
  UserAccount,
  UserFeatureUnlocks,
  UserProfile,
  UserRole,
  UserTelemetry,
  VideoIssueReport,
  VideoIssueStatus,
  VideoLesson,
} from '../../shared/types.ts';

type AdminTab =
  | 'overview'
  | 'courses'
  | 'projects'
  | 'masterclass'
  | 'creators'
  | 'categories'
  | 'reports'
  | 'tickets'
  | 'messages'
  | 'students'
  | 'certificates'
  | 'settings'
  | 'audit';

export function AdminDashboardView() {
  const { t } = useI18n();
  const { role, isAdmin, isPartner, isStaff, firebaseUser, profile, account, getIdToken } =
    useAuth();
  const {
    courses,
    masterclasses,
    categories,
    creators,
    platformSettings,
    youtubeConfigured,
    importYouTubePlaylist,
    importYouTubeVideo,
    publishImportedCourse,
    removeCourse,
    publishMasterclass,
    removeMasterclass,
    saveCreatorProfile,
    removeCreatorProfile,
    reviewCatalogSubmission,
    saveCategory,
    removeCategory,
    updatePlatformSettings,
    loadSampleDevFixtures,
    ensureCourseLessons,
    reloadCatalog,
  } = usePlatform();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [adminData, setAdminData] = useState<{
    students: UserAccount[];
    profiles: UserProfile[];
    certificates: Certificate[];
    auditLogs: AuditLog[];
    reports: VideoIssueReport[];
    telemetries: UserTelemetry[];
    enrollments: Enrollment[];
    courseProgress: CourseProgress[];
    lessonProgress: LessonProgress[];
  }>({
    students: [],
    profiles: [],
    certificates: [],
    auditLogs: [],
    reports: [],
    telemetries: [],
    enrollments: [],
    courseProgress: [],
    lessonProgress: [],
  });
  const [adminNoteDrafts, setAdminNoteDrafts] = useState<Record<string, string>>({});

  // Support Tickets State
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [ticketReplies, setTicketReplies] = useState<SupportTicketReply[]>([]);

  // Contact Messages State
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>([]);
  const [selectedContactMessageId, setSelectedContactMessageId] = useState<string | null>(null);

  // Admin-managed Feature Unlocks (VIP / Messages / Groups)
  const [unlocksByUid, setUnlocksByUid] = useState<Record<string, UserFeatureUnlocks>>({});

  // Platform settings draft
  const [settingsDraft, setSettingsDraft] = useState<PlatformSettings>(platformSettings);

  // Feedback & confirmation modal
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'course' | 'masterclass' | 'category' | 'creator' | 'report' | 'message';
    label: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    setSettingsDraft(platformSettings);
  }, [platformSettings]);

  const loadAdminRecords = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const data = await fetchAdminDashboardData();
      setAdminData(data);
    } catch {
      // ignore if collections empty or permissions restricted
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      void loadAdminRecords();
    }
  }, [isAdmin, tab, loadAdminRecords]);

  useEffect(() => {
    if (!isAdmin) return;
    const unsubTickets = subscribeAllSupportTicketsAdmin(setTickets);
    const unsubMessages = subscribeAllContactMessagesAdmin(setContactMessages);
    const unsubUnlocks = subscribeAllUserUnlocksAdmin(setUnlocksByUid);
    return () => {
      unsubTickets();
      unsubMessages();
      unsubUnlocks();
    };
  }, [isAdmin]);

  const activeSelectedTicketId =
    selectedTicketId || (tickets.length > 0 ? tickets[0].id : null);

  useEffect(() => {
    if (!isAdmin || !activeSelectedTicketId) {
      setTicketReplies([]);
      return;
    }
    const unsub = subscribeSupportTicketReplies(activeSelectedTicketId, setTicketReplies);
    return () => unsub();
  }, [isAdmin, activeSelectedTicketId]);

  // Guard: non-admin partner cannot stay on admin-only tabs
  useEffect(() => {
    if (!isAdmin && isPartner) {
      const partnerAllowed: AdminTab[] = ['overview', 'courses', 'projects', 'masterclass'];
      if (!partnerAllowed.includes(tab)) {
        setTab('overview');
      }
    }
  }, [isAdmin, isPartner, tab]);

  if (!isStaff) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
        <ShieldCheck className="w-8 h-8 text-red-600 mx-auto" />
        <h1 className="font-display font-bold text-lg">Administrator or Partner Access Required</h1>
      </div>
    );
  }

  const handleRefreshCourseMetadata = async (course: Course) => {
    setBusy(true);
    setError(null);
    try {
      const result = await importYouTubePlaylist(course.playlistId, true);
      const lessons: VideoLesson[] = result.videos.map((v) => ({
        id: sanitizeId(`${course.id}_v_${v.videoId}_${v.orderIndex}`),
        courseId: course.id,
        playlistId: course.playlistId,
        videoId: v.videoId,
        orderIndex: v.orderIndex,
        title: v.title,
        description: v.description,
        thumbnailUrl: v.thumbnailUrl,
        durationSeconds: v.durationSeconds,
        channelId: result.channel.channelId,
        channelName: result.channel.channelName,
        publishedAt: v.publishedAt,
        viewCount: v.viewCount,
        likeCount: v.likeCount,
        commentCount: v.commentCount ?? null,
        isAvailable: v.isAvailable,
      }));
      await publishImportedCourse(
        {
          ...course,
          courseType: isProjectCourse(course) ? 'project' : 'course',
          lessonCount: lessons.length,
          totalDurationSeconds: lessons.reduce((a, l) => a + l.durationSeconds, 0),
          updatedAt: new Date().toISOString(),
        },
        lessons,
        result.channel
      );
      setSuccess(`Refreshed metadata for "${course.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refresh failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSetUserRole = async (targetUid: string, nextRole: UserRole) => {
    if (!isAdmin) return;
    const targetStudent = adminData.students.find((s) => s.uid === targetUid);
    const guard = canAssignUserRole(targetStudent?.email, nextRole);
    if (!guard.allowed) {
      setError(guard.reason || 'Role change is not permitted.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      await setDoc(doc(db, 'roles', targetUid), {
        uid: targetUid,
        role: nextRole,
        grantedBy: firebaseUser?.uid || 'admin',
        updatedAt: now,
      });
      await setDoc(
        doc(db, 'users', targetUid),
        {
          role: nextRole,
          updatedAt: now,
        },
        { merge: true }
      );
      const token = await getIdToken();
      if (token) {
        await apiFetch('/api/admin/set-role', {
          method: 'POST',
          token,
          body: { targetUid, role: nextRole },
        });
      }
      if (firebaseUser) {
        await writeAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
          action: `Updated role to ${nextRole}`,
          targetType: 'user',
          targetId: targetUid,
          details: `Assigned ${nextRole}`,
        });
      }
      await loadAdminRecords();
      setSuccess(`Updated user role to ${nextRole}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Role update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateUserUnlocks = async (
    targetUid: string,
    patch: { vip?: boolean; directMessages?: boolean; groupChats?: boolean }
  ) => {
    if (!isAdmin) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const existing = unlocksByUid[targetUid];
      const saved = await saveUserUnlocksDoc(targetUid, {
        vip: patch.vip ?? existing?.vip ?? false,
        directMessages: patch.directMessages ?? existing?.directMessages ?? false,
        groupChats: patch.groupChats ?? existing?.groupChats ?? false,
        updatedBy: firebaseUser?.uid || 'admin',
      });
      setUnlocksByUid((prev) => ({
        ...prev,
        [targetUid]: {
          ...prev[targetUid],
          ...saved,
        },
      }));
      if (firebaseUser) {
        await writeAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
          action: 'Updated feature unlocks',
          targetType: 'user',
          targetId: targetUid,
          details: `VIP=${Boolean(saved.vip)}, DM=${Boolean(saved.directMessages)}, Groups=${Boolean(saved.groupChats)}`,
        });
      }
      setSuccess(t.admin.unlocksUpdatedSuccess);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unlock update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateReportStatus = async (report: VideoIssueReport, nextStatus: VideoIssueStatus) => {
    setBusy(true);
    setError(null);
    try {
      const note =
        adminNoteDrafts[report.id] !== undefined ? adminNoteDrafts[report.id] : report.adminNote || '';
      await updateVideoReportDoc(report.id, nextStatus, note);
      if (firebaseUser) {
        await writeAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
          action: `Report ${nextStatus}`,
          targetType: 'videoReport',
          targetId: report.id,
          details: `${report.courseTitle} — ${report.lessonTitle}`,
        });
      }
      await loadAdminRecords();
      setSuccess(`Updated issue report status to ${nextStatus}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update report');
    } finally {
      setBusy(false);
    }
  };

  const pendingCoursesCount = isAdmin
    ? courses.filter((c) => !isProjectCourse(c) && c.status === 'pending_review').length
    : 0;
  const pendingProjectsCount = isAdmin
    ? courses.filter((c) => isProjectCourse(c) && c.status === 'pending_review').length
    : 0;
  const pendingMcCount = isAdmin
    ? masterclasses.filter((m) => m.status === 'pending_review').length
    : 0;
  const openReportsCount = adminData.reports.filter(
    (r) => r.status === 'open' || r.status === 'in_review'
  ).length;
  const openTicketsCount = tickets.filter(
    (tkt) => tkt.status === 'open' || tkt.status === 'in_progress'
  ).length;
  const newContactMessagesCount = contactMessages.filter((m) => m.status === 'new').length;

  const tabs: Array<{ id: AdminTab; label: string; count?: number }> = isAdmin
    ? [
        { id: 'overview', label: t.admin.overview },
        { id: 'courses', label: t.admin.tabCourses, count: pendingCoursesCount },
        { id: 'projects', label: t.admin.tabProjects, count: pendingProjectsCount },
        { id: 'masterclass', label: t.admin.tabMasterclass, count: pendingMcCount },
        { id: 'creators', label: t.admin.tabCreators, count: creators.length },
        { id: 'categories', label: t.admin.tabCategories },
        { id: 'reports', label: t.admin.tabReports, count: openReportsCount },
        { id: 'tickets', label: t.admin.tabTickets, count: openTicketsCount },
        { id: 'messages', label: t.admin.tabContactMessages, count: newContactMessagesCount },
        { id: 'students', label: t.admin.tabStudentsRoles },
        { id: 'certificates', label: 'Certificates' },
        { id: 'settings', label: t.admin.tabSettings },
        { id: 'audit', label: t.admin.tabAudit },
      ]
    : [
        { id: 'overview', label: t.admin.overview },
        { id: 'courses', label: t.admin.tabCourses },
        { id: 'projects', label: t.admin.tabProjects },
        { id: 'masterclass', label: t.admin.tabMasterclass },
      ];

  const currentUid = firebaseUser?.uid || '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold">
              {isAdmin ? t.admin.title : t.admin.partnerConsoleTitle}
            </h1>
            {!isAdmin && isPartner && (
              <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                {t.admin.partnerBadge}
              </span>
            )}
          </div>
        </div>

        {isAdmin && isGoogleAiStudioEnvironment() && (
          <button
            type="button"
            onClick={() => triggerDesktopWelcomePreview()}
            className="h-9 px-3.5 rounded-xl border border-blue-200 dark:border-blue-800/80 bg-blue-50/80 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Monitor className="w-4 h-4 shrink-0" />
            <span>{t.desktop.welcomePreviewBtn}</span>
          </button>
        )}
      </div>

      {/* Tab Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setError(null);
              setSuccess(null);
              setTab(item.id);
            }}
            className={`px-3.5 py-2 rounded-t-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
              tab === item.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' && item.count > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] font-bold tabular-nums ${
                  tab === item.id
                    ? 'bg-white/20 text-white'
                    : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                }`}
              >
                {item.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && (
        <AdminAnalyticsOverview
          isAdmin={isAdmin}
          currentUid={currentUid}
          courses={courses}
          masterclasses={masterclasses}
          categories={categories}
          creators={creators}
          students={adminData.students}
          profiles={adminData.profiles}
          certificates={adminData.certificates}
          enrollments={adminData.enrollments}
          telemetries={adminData.telemetries}
          reports={adminData.reports}
          tickets={tickets}
          contactMessages={contactMessages}
          platformSettings={platformSettings}
          busy={busy}
          onNavigateTab={(next) => setTab(next)}
          onLoadFixtures={async () => {
            setBusy(true);
            await loadSampleDevFixtures();
            setBusy(false);
            setSuccess('Loaded clearly labeled [Test Fixture] sample course & masterclass.');
          }}
        />
      )}

      {/* TABS: COURSES / PROJECTS / MASTERCLASS */}
      {(tab === 'courses' || tab === 'projects' || tab === 'masterclass') && (
        <AdminContentTab
          mode={tab}
          role={role}
          isAdmin={isAdmin}
          isPartner={isPartner}
          currentUid={currentUid}
          youtubeConfigured={youtubeConfigured}
          platformSettings={platformSettings}
          categories={categories}
          creators={creators}
          courses={courses}
          masterclasses={masterclasses}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          setSuccess={setSuccess}
          ensureCourseLessons={ensureCourseLessons}
          importYouTubePlaylist={importYouTubePlaylist}
          importYouTubeVideo={importYouTubeVideo}
          publishImportedCourse={publishImportedCourse}
          publishMasterclass={publishMasterclass}
          reviewCatalogSubmission={reviewCatalogSubmission}
          saveCategory={saveCategory}
          reloadCatalog={reloadCatalog}
          onRefreshCourseMetadata={handleRefreshCourseMetadata}
          onRequestDeleteCourse={(course) =>
            setDeleteTarget({
              type: 'course',
              label: course.title,
              onConfirm: () => removeCourse(course),
            })
          }
          onRequestDeleteMasterclass={(mc) =>
            setDeleteTarget({
              type: 'masterclass',
              label: mc.title,
              onConfirm: () => removeMasterclass(mc),
            })
          }
        />
      )}

      {/* TAB: CREATORS */}
      {isAdmin && tab === 'creators' && (
        <AdminCreatorsPanel
          creators={creators}
          courses={courses}
          masterclasses={masterclasses}
          youtubeConfigured={youtubeConfigured}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          setSuccess={setSuccess}
          importYouTubeVideo={importYouTubeVideo}
          saveCreatorProfile={saveCreatorProfile}
          onRequestDeleteCreator={(creator) =>
            setDeleteTarget({
              type: 'creator',
              label: creator.channelName,
              onConfirm: () => removeCreatorProfile(creator.channelId),
            })
          }
          onRequestPruneOrphans={(orphanIds) =>
            setDeleteTarget({
              type: 'creator',
              label: `${orphanIds.length} empty creator profiles`,
              onConfirm: async () => {
                for (const id of orphanIds) {
                  await removeCreatorProfile(id);
                }
              },
            })
          }
        />
      )}

      {/* TAB: CATEGORIES */}
      {isAdmin && tab === 'categories' && (
        <AdminCategoriesPanel
          categories={categories}
          courses={courses}
          masterclasses={masterclasses}
          busy={busy}
          saveCategory={saveCategory}
          onRequestDeleteCategory={(cat) =>
            setDeleteTarget({
              type: 'category',
              label: cat.name,
              onConfirm: () => removeCategory(cat.id),
            })
          }
          setSuccess={setSuccess}
        />
      )}

      {/* TAB: ISSUE REPORTS */}
      {isAdmin && tab === 'reports' && (
        <AdminReportsPanel
          reports={adminData.reports}
          courses={courses}
          busy={busy}
          adminNoteDrafts={adminNoteDrafts}
          setAdminNoteDrafts={setAdminNoteDrafts}
          onRefreshRecords={loadAdminRecords}
          onRefreshCourseMetadata={handleRefreshCourseMetadata}
          onUpdateReportStatus={handleUpdateReportStatus}
          onRequestDeleteReport={(report) =>
            setDeleteTarget({
              type: 'report',
              label: `${report.courseTitle} — ${report.lessonTitle}`,
              onConfirm: async () => {
                await deleteVideoReportDoc(report.id);
                await loadAdminRecords();
              },
            })
          }
        />
      )}

      {/* TAB: SUPPORT TICKETS */}
      {isAdmin && tab === 'tickets' && (
        <AdminTicketsPanel
          tickets={tickets}
          selectedTicketId={selectedTicketId}
          setSelectedTicketId={setSelectedTicketId}
          ticketReplies={ticketReplies}
          adminUid={currentUid}
          adminEmail={firebaseUser?.email || ''}
          adminName={profile?.fullName || account?.displayName || 'Admin'}
          setError={setError}
        />
      )}

      {/* TAB: CONTACT MESSAGES */}
      {isAdmin && tab === 'messages' && (
        <AdminContactMessagesPanel
          messages={contactMessages}
          selectedMessageId={selectedContactMessageId}
          setSelectedMessageId={setSelectedContactMessageId}
          adminUid={currentUid}
          adminEmail={firebaseUser?.email || ''}
          adminName={profile?.fullName || account?.displayName || 'Admin'}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          setSuccess={setSuccess}
          onRequestDeleteMessage={(msg) =>
            setDeleteTarget({
              type: 'message',
              label: `${msg.senderName} (${msg.senderEmail})`,
              onConfirm: () => deleteContactMessageDoc(msg.id),
            })
          }
        />
      )}

      {/* TAB: STUDENTS & ROLES + MOVEMENT/PROJECT INSPECTOR */}
      {isAdmin && tab === 'students' && (
        <AdminStudentsPanel
          students={adminData.students}
          profiles={adminData.profiles}
          certificates={adminData.certificates}
          telemetries={adminData.telemetries}
          enrollments={adminData.enrollments}
          courseProgress={adminData.courseProgress}
          courses={courses}
          unlocksByUid={unlocksByUid}
          busy={busy}
          onSetUserRole={handleSetUserRole}
          onUpdateUserUnlocks={handleUpdateUserUnlocks}
          onRefreshRecords={loadAdminRecords}
        />
      )}

      {/* TAB: CERTIFICATES HEALTH & SELF-TEST */}
      {isAdmin && tab === 'certificates' && (
        <AdminCertificateHealthPanel onCleanedVideos={loadAdminRecords} />
      )}

      {/* TAB: PLATFORM SETTINGS */}
      {isAdmin && tab === 'settings' && (
        <AdminPlatformSettingsPanel
          settingsDraft={settingsDraft}
          setSettingsDraft={setSettingsDraft}
          busy={busy}
          onSaveSettings={async () => {
            setBusy(true);
            try {
              await updatePlatformSettings({
                ...settingsDraft,
                updatedAt: new Date().toISOString(),
                updatedBy: firebaseUser?.uid,
              });
              setSuccess('Platform settings saved.');
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      {/* TAB: AUDIT LOGS */}
      {isAdmin && tab === 'audit' && <AdminAuditLogPanel auditLogs={adminData.auditLogs} />}

      {/* Destructive Delete Confirmation Dialog */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-3 sm:p-4">
          <div className="max-w-md w-full max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <h3 className="font-display font-bold text-lg">{t.admin.deleteConfirmTitle}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {deleteTarget.label} — {t.admin.deleteConfirmBody}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteTarget.onConfirm();
                  setDeleteTarget(null);
                  setSuccess(`Deleted "${deleteTarget.label}".`);
                }}
                className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                {t.common.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
