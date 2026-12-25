import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  FolderGit2,
  GraduationCap,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { apiRequestJson } from '../../lib/apiClient.ts';
import { db } from '../../lib/firebase.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import {
  filterPlayableLessons,
  generateCertificateId,
  isEligibleForCourseCertificate,
  isPlayableLesson,
  isProjectCourse,
} from '../../shared/learning.ts';
import { isFirestoreAdminUnavailableError } from '../../shared/sanitize.ts';
import type { Certificate, Course, PlatformSettings, VideoLesson } from '../../shared/types.ts';

interface TrackHealth {
  id: string;
  title: string;
  trackType: 'course' | 'project';
  status: string;
  totalLessons: number;
  playableLessons: number;
  unavailableLessons: number;
  unavailableSampleTitles: string[];
  certificatesIssued: number;
  readyForCertificates: boolean;
  issues: string[];
}

interface CertificateHealthResponse {
  checkedAt: string;
  firestoreReady: boolean;
  coursesCertificatesEnabled: boolean;
  projectsCertificatesEnabled: boolean;
  requiredWatchPercent: number;
  summary: {
    totalCourses: number;
    totalProjects: number;
    coursesReady: number;
    projectsReady: number;
    coursesWithBlockedVideos: number;
    projectsWithBlockedVideos: number;
    totalCertificatesIssued: number;
    courseCertificatesIssued: number;
    projectCertificatesIssued: number;
    revokedCertificates: number;
  };
  tracks: TrackHealth[];
}

interface CertificateSelfTestCheck {
  passed: boolean;
  trackType: 'course' | 'project';
  trackId?: string;
  title?: string;
  playableLessons?: number;
  blockedLessons?: number;
  previewCertificateId?: string;
  reason: string;
}

interface CertificateSelfTestResponse {
  ok: boolean;
  testedAt: string;
  courseCheck: CertificateSelfTestCheck;
  projectCheck: CertificateSelfTestCheck;
  firestoreRoundTrip: { passed: boolean; error: string | null };
}

async function loadHealthViaClientSdk(): Promise<CertificateHealthResponse> {
  const [coursesSnap, videosSnap, certsSnap, settingsSnap] = await Promise.all([
    getDocs(collection(db, 'courses')),
    getDocs(collection(db, 'videos')),
    getDocs(collection(db, 'certificates')),
    getDoc(doc(db, 'platformSettings', 'global')).catch(() => null),
  ]);

  const settings = settingsSnap?.exists()
    ? (settingsSnap.data() as Partial<PlatformSettings>)
    : {};
  const requiredWatchPercent = Number(settings.requiredWatchPercent ?? 85) || 85;
  const projectsCertificatesEnabled = settings.enableProjectsCertificates !== false;

  const courses = coursesSnap.docs.map((d) => ({
    ...(d.data() as Course),
    id: d.id,
  }));
  const videosByCourse = new Map<string, VideoLesson[]>();
  for (const d of videosSnap.docs) {
    const v = d.data() as VideoLesson;
    const cid = v.courseId || '';
    if (!cid) continue;
    const list = videosByCourse.get(cid) || [];
    list.push({ ...v, id: v.id || d.id });
    videosByCourse.set(cid, list);
  }

  const certs = certsSnap.docs.map((d) => d.data() as Certificate);
  const activeCertsByCourse = new Map<string, number>();
  let courseCertificatesIssued = 0;
  let projectCertificatesIssued = 0;
  let revokedCertificates = 0;
  for (const c of certs) {
    if (c.revoked) {
      revokedCertificates += 1;
      continue;
    }
    if (c.courseId) {
      activeCertsByCourse.set(c.courseId, (activeCertsByCourse.get(c.courseId) || 0) + 1);
    }
    const isProj = c.certificateType === 'project' || String(c.courseId || '').startsWith('proj_');
    if (isProj) projectCertificatesIssued += 1;
    else courseCertificatesIssued += 1;
  }

  let totalCourses = 0;
  let totalProjects = 0;
  let coursesReady = 0;
  let projectsReady = 0;
  let coursesWithBlockedVideos = 0;
  let projectsWithBlockedVideos = 0;

  const tracks: TrackHealth[] = courses.map((course) => {
    const isProj = isProjectCourse(course);
    if (isProj) totalProjects += 1;
    else totalCourses += 1;

    const lessons = videosByCourse.get(course.id) || [];
    const playable = filterPlayableLessons(lessons);
    const unavailable = lessons.filter((l) => !isPlayableLesson(l));
    const issues: string[] = [];

    if (course.status !== 'published') issues.push('not_published');
    if (playable.length === 0) issues.push('no_playable_lessons');
    if (unavailable.length > 0) issues.push('has_blocked_videos');
    if (isProj && !projectsCertificatesEnabled) issues.push('project_certs_disabled');

    const readyForCertificates =
      course.status === 'published' &&
      playable.length > 0 &&
      (!isProj || projectsCertificatesEnabled);

    if (readyForCertificates) {
      if (isProj) projectsReady += 1;
      else coursesReady += 1;
    }
    if (unavailable.length > 0) {
      if (isProj) projectsWithBlockedVideos += 1;
      else coursesWithBlockedVideos += 1;
    }

    return {
      id: course.id,
      title: course.title || course.id,
      trackType: isProj ? 'project' : 'course',
      status: course.status || 'draft',
      totalLessons: lessons.length,
      playableLessons: playable.length,
      unavailableLessons: unavailable.length,
      unavailableSampleTitles: unavailable
        .slice(0, 3)
        .map((u) => u.title || u.videoId || 'Unavailable video'),
      certificatesIssued: activeCertsByCourse.get(course.id) || 0,
      readyForCertificates,
      issues,
    };
  });

  tracks.sort((a, b) => {
    if (b.unavailableLessons !== a.unavailableLessons) return b.unavailableLessons - a.unavailableLessons;
    if (a.readyForCertificates !== b.readyForCertificates) return a.readyForCertificates ? 1 : -1;
    return a.title.localeCompare(b.title);
  });

  return {
    checkedAt: new Date().toISOString(),
    firestoreReady: true,
    coursesCertificatesEnabled: true,
    projectsCertificatesEnabled,
    requiredWatchPercent,
    summary: {
      totalCourses,
      totalProjects,
      coursesReady,
      projectsReady,
      coursesWithBlockedVideos,
      projectsWithBlockedVideos,
      totalCertificatesIssued: courseCertificatesIssued + projectCertificatesIssued,
      courseCertificatesIssued,
      projectCertificatesIssued,
      revokedCertificates,
    },
    tracks,
  };
}

async function runSelfTestViaClientSdk(adminUid: string): Promise<CertificateSelfTestResponse> {
  const [coursesSnap, videosSnap] = await Promise.all([
    getDocs(collection(db, 'courses')),
    getDocs(collection(db, 'videos')),
  ]);
  const courses = coursesSnap.docs.map((d) => ({ ...(d.data() as Course), id: d.id }));
  const videosByCourse = new Map<string, VideoLesson[]>();
  for (const d of videosSnap.docs) {
    const v = d.data() as VideoLesson;
    const cid = v.courseId || '';
    if (!cid) continue;
    const list = videosByCourse.get(cid) || [];
    list.push({ ...v, id: v.id || d.id });
    videosByCourse.set(cid, list);
  }

  const checkTrack = (trackType: 'course' | 'project'): CertificateSelfTestCheck => {
    const candidates = courses.filter(
      (c) =>
        c.status === 'published' &&
        (trackType === 'project' ? isProjectCourse(c) : !isProjectCourse(c))
    );
    const sample =
      candidates.find((c) => filterPlayableLessons(videosByCourse.get(c.id) || []).length > 0) ||
      candidates[0];

    if (!sample) {
      return {
        passed: false,
        trackType,
        reason: `No published ${trackType} found in catalog yet.`,
      };
    }

    const lessons = videosByCourse.get(sample.id) || [];
    const playable = filterPlayableLessons(lessons);
    const blockedCount = lessons.length - playable.length;
    if (playable.length === 0) {
      return {
        passed: false,
        trackType,
        trackId: sample.id,
        title: sample.title,
        playableLessons: 0,
        blockedLessons: blockedCount,
        reason: 'Zero playable lessons remain after filtering private/unavailable videos.',
      };
    }

    const eligible = isEligibleForCourseCertificate(
      'course',
      sample,
      lessons,
      playable.map((l) => l.id)
    );
    const previewId = generateCertificateId(sample.id, adminUid);

    return {
      passed: eligible,
      trackType,
      trackId: sample.id,
      title: sample.title,
      playableLessons: playable.length,
      blockedLessons: blockedCount,
      previewCertificateId: previewId,
      reason: eligible
        ? `Ready (${playable.length} playable lesson${playable.length === 1 ? '' : 's'}${blockedCount > 0 ? `, ${blockedCount} blocked filtered out` : ''}).`
        : 'Eligibility check returned false for completed playable lessons.',
    };
  };

  const courseCheck = checkTrack('course');
  const projectCheck = checkTrack('project');

  let firestoreRoundTrip: { passed: boolean; error: string | null } = {
    passed: false,
    error: null,
  };
  const testCertId = `SKQ-SELFTEST-${Date.now()}`;
  const testRef = doc(db, 'certificates', testCertId);
  try {
    await setDoc(testRef, {
      certificateId: testCertId,
      userId: adminUid,
      studentName: 'Admin Self-Test',
      courseId: 'selftest_track',
      courseTitle: 'Certificate Pipeline Diagnostic',
      creatorName: 'SKILLIQ',
      certificateType: 'course',
      issuedAt: new Date().toISOString(),
      revoked: true,
    });
    const readBack = await getDoc(testRef);
    await deleteDoc(testRef);
    firestoreRoundTrip = {
      passed: readBack.exists(),
      error: readBack.exists() ? null : 'Created diagnostic record was not readable.',
    };
  } catch (err) {
    firestoreRoundTrip = {
      passed: false,
      error: err instanceof Error ? err.message : 'Direct Firestore write/read failed.',
    };
  }

  return {
    ok: courseCheck.passed && projectCheck.passed && firestoreRoundTrip.passed,
    testedAt: new Date().toISOString(),
    courseCheck,
    projectCheck,
    firestoreRoundTrip,
  };
}

async function cleanUnavailableViaClientSdk(): Promise<{
  coursesScanned: number;
  coursesCleaned: number;
  totalRemoved: number;
}> {
  const coursesSnap = await getDocs(collection(db, 'courses'));
  let coursesCleaned = 0;
  let totalRemoved = 0;

  for (const courseDoc of coursesSnap.docs) {
    const courseId = courseDoc.id;
    const videosSnap = await getDocs(
      query(collection(db, 'videos'), where('courseId', '==', courseId))
    );
    if (videosSnap.empty) continue;

    const allLessons = videosSnap.docs.map((d) => ({
      ref: d.ref,
      data: { ...(d.data() as VideoLesson), id: d.id },
    }));
    const dead = allLessons.filter((item) => !isPlayableLesson(item.data));
    if (dead.length === 0) continue;

    const batch = writeBatch(db);
    for (const item of dead) {
      batch.delete(item.ref);
    }
    await batch.commit();

    const remaining = allLessons.filter((item) => isPlayableLesson(item.data));
    const totalDurationSeconds = remaining.reduce(
      (sum, item) => sum + Math.max(0, Number(item.data.durationSeconds || 0)),
      0
    );
    await updateDoc(courseDoc.ref, {
      lessonCount: remaining.length,
      totalDurationSeconds,
      updatedAt: new Date().toISOString(),
    }).catch(() => {});

    coursesCleaned += 1;
    totalRemoved += dead.length;
  }

  return {
    coursesScanned: coursesSnap.size,
    coursesCleaned,
    totalRemoved,
  };
}

export function AdminCertificateHealthPanel({
  onCleanedVideos,
}: {
  onCleanedVideos?: () => void;
}) {
  const { firebaseUser, getIdToken } = useAuth();
  const [health, setHealth] = useState<CertificateHealthResponse | null>(null);
  const [testResult, setTestResult] = useState<CertificateSelfTestResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication token required.');
      const data = await apiRequestJson<CertificateHealthResponse>(
        '/api/admin/certificates/health',
        { method: 'GET', token }
      );
      setHealth(data);
    } catch (err) {
      if (isFirestoreAdminUnavailableError(err)) {
        try {
          const direct = await loadHealthViaClientSdk();
          setHealth(direct);
          return;
        } catch (fallbackErr) {
          setError(
            fallbackErr instanceof Error
              ? fallbackErr.message
              : 'Unable to load certificate health.'
          );
          return;
        }
      }
      setError(err instanceof Error ? err.message : 'Unable to load certificate health.');
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  const handleRunSelfTest = async () => {
    setTesting(true);
    setError(null);
    setStatusMessage(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication token required.');
      const data = await apiRequestJson<CertificateSelfTestResponse>(
        '/api/admin/certificates/test',
        { method: 'POST', token }
      );
      setTestResult(data);
      setStatusMessage(
        data.ok
          ? 'All certificate checks passed for both Courses and Projects.'
          : 'Some certificate checks need attention — review the details below.'
      );
    } catch (err) {
      if (isFirestoreAdminUnavailableError(err) && firebaseUser?.uid) {
        try {
          const data = await runSelfTestViaClientSdk(firebaseUser.uid);
          setTestResult(data);
          setStatusMessage(
            data.ok
              ? 'All certificate checks passed for both Courses and Projects.'
              : 'Some certificate checks need attention — review the details below.'
          );
          return;
        } catch (fallbackErr) {
          setError(
            fallbackErr instanceof Error ? fallbackErr.message : 'Certificate self-test failed.'
          );
          return;
        }
      }
      setError(err instanceof Error ? err.message : 'Certificate self-test failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleCleanUnavailable = async () => {
    setCleaning(true);
    setError(null);
    setStatusMessage(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication token required.');
      const data = await apiRequestJson<{
        coursesScanned: number;
        coursesCleaned: number;
        totalRemoved: number;
      }>('/api/admin/courses/all/clean-unavailable', { method: 'POST', token });
      setStatusMessage(
        data.totalRemoved > 0
          ? `Removed ${data.totalRemoved} private/unavailable video(s) across ${data.coursesCleaned} playlist(s).`
          : `Scanned ${data.coursesScanned} playlist(s) — all videos are clean and playable.`
      );
      await loadHealth();
      onCleanedVideos?.();
    } catch (err) {
      if (isFirestoreAdminUnavailableError(err)) {
        try {
          const data = await cleanUnavailableViaClientSdk();
          setStatusMessage(
            data.totalRemoved > 0
              ? `Removed ${data.totalRemoved} private/unavailable video(s) across ${data.coursesCleaned} playlist(s).`
              : `Scanned ${data.coursesScanned} playlist(s) — all videos are clean and playable.`
          );
          await loadHealth();
          onCleanedVideos?.();
          return;
        } catch (fallbackErr) {
          setError(
            fallbackErr instanceof Error
              ? fallbackErr.message
              : 'Failed to clean unavailable videos.'
          );
          return;
        }
      }
      setError(err instanceof Error ? err.message : 'Failed to clean unavailable videos.');
    } finally {
      setCleaning(false);
    }
  };

  const totalBlocked =
    (health?.summary.coursesWithBlockedVideos ?? 0) +
    (health?.summary.projectsWithBlockedVideos ?? 0);

  return (
    <div className="space-y-5">
      {/* Action Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display font-bold text-base flex items-center gap-2">
            <Award className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Certificate & Playlist Health</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Verify certificate generation for both Courses and Projects and auto-remove private, deleted, or blocked videos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadHealth()}
            className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            disabled={cleaning}
            onClick={() => void handleCleanUnavailable()}
            className="h-9 px-3.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50"
          >
            {cleaning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            <span>Clean Dead Videos</span>
          </button>

          <button
            type="button"
            disabled={testing}
            onClick={() => void handleRunSelfTest()}
            className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" />
            )}
            <span>Test Certificates</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Self-Test Report */}
      {testResult && (
        <div
          className={`rounded-xl border p-4 sm:p-5 space-y-3 ${
            testResult.ok
              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70'
              : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Live Certificate Self-Test Results
            </p>
            <span className="font-mono text-[11px] text-slate-500">
              {new Date(testResult.testedAt).toLocaleTimeString()}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              {
                label: 'Course Certificates',
                passed: testResult.courseCheck.passed,
                detail: testResult.courseCheck.title
                  ? `${testResult.courseCheck.title}: ${testResult.courseCheck.reason}`
                  : testResult.courseCheck.reason,
                id: testResult.courseCheck.previewCertificateId,
              },
              {
                label: 'Project Certificates',
                passed: testResult.projectCheck.passed,
                detail: testResult.projectCheck.title
                  ? `${testResult.projectCheck.title}: ${testResult.projectCheck.reason}`
                  : testResult.projectCheck.reason,
                id: testResult.projectCheck.previewCertificateId,
              },
              {
                label: 'Firestore Write/Read Test',
                passed: testResult.firestoreRoundTrip.passed,
                detail: testResult.firestoreRoundTrip.passed
                  ? 'Certificate record created, verified, and cleaned up.'
                  : testResult.firestoreRoundTrip.error || 'Round-trip failed.',
                id: undefined,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {item.label}
                  </span>
                  {item.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.detail}
                </p>
                {item.id && (
                  <p className="font-mono text-[10px] text-blue-600 dark:text-blue-400">
                    Sample ID: {item.id}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Summary KPIs */}
      {health && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <GraduationCap className="w-4 h-4 text-blue-500" />
              <span>Courses Ready</span>
            </div>
            <p className="font-display text-2xl font-bold tabular-nums">
              {health.summary.coursesReady}{' '}
              <span className="text-sm font-normal text-slate-400">
                / {health.summary.totalCourses}
              </span>
            </p>
            <p className="text-[11px] text-slate-500">
              {health.summary.courseCertificatesIssued} issued
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <FolderGit2 className="w-4 h-4 text-violet-500" />
              <span>Projects Ready</span>
            </div>
            <p className="font-display text-2xl font-bold tabular-nums">
              {health.summary.projectsReady}{' '}
              <span className="text-sm font-normal text-slate-400">
                / {health.summary.totalProjects}
              </span>
            </p>
            <p className="text-[11px] text-slate-500">
              {health.projectsCertificatesEnabled
                ? `${health.summary.projectCertificatesIssued} issued`
                : 'Disabled in Settings'}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <span>Blocked Playlists</span>
            </div>
            <p className="font-display text-2xl font-bold tabular-nums">{totalBlocked}</p>
            <p className="text-[11px] text-slate-500">
              {totalBlocked > 0 ? 'Run Clean Dead Videos' : 'All playlists clean'}
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Award className="w-4 h-4 text-emerald-500" />
              <span>Active Certificates</span>
            </div>
            <p className="font-display text-2xl font-bold tabular-nums">
              {health.summary.totalCertificatesIssued}
            </p>
            <p className="text-[11px] text-slate-500">
              Watch rule: {health.requiredWatchPercent}% required
            </p>
          </div>
        </div>
      )}

      {/* Per-Track Health Table */}
      {health && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">Track</th>
                  <th className="px-4 py-3 text-start font-semibold">Type</th>
                  <th className="px-4 py-3 text-start font-semibold">Playable</th>
                  <th className="px-4 py-3 text-start font-semibold">Blocked</th>
                  <th className="px-4 py-3 text-start font-semibold">Certs Issued</th>
                  <th className="px-4 py-3 text-start font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {health.tracks.map((track) => (
                  <tr key={track.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100 max-w-xs truncate">
                      {track.title}
                      {track.unavailableSampleTitles.length > 0 && (
                        <p className="text-[10px] text-amber-600 dark:text-amber-400 truncate mt-0.5">
                          Blocked: {track.unavailableSampleTitles.join(', ')}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 uppercase font-mono text-[10px] text-slate-500">
                      {track.trackType}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">{track.playableLessons}</td>
                    <td
                      className={`px-4 py-3 font-mono tabular-nums ${
                        track.unavailableLessons > 0
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-slate-400'
                      }`}
                    >
                      {track.unavailableLessons}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums">{track.certificatesIssued}</td>
                    <td className="px-4 py-3">
                      {track.readyForCertificates && track.unavailableLessons === 0 ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                        </span>
                      ) : track.unavailableLessons > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" /> Clean Needed
                        </span>
                      ) : (
                        <span className="text-slate-500 capitalize">
                          {track.issues[0]?.replace(/_/g, ' ') || track.status}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
