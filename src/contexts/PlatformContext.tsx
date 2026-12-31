import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase.ts';
import {
  DEFAULT_PLATFORM_SETTINGS,
  createOrOpenDirectChatRoom,
  deleteCategoryDoc,
  deleteCourseAndLessons,
  deleteCreatorDoc,
  deleteEnrollmentDoc,
  deleteMasterclassDoc,
  enrollStudentInCourse,
  fetchCategories,
  fetchCourseLessons,
  fetchCourses,
  fetchCreators,
  fetchMasterclasses,
  fetchPlatformSettings,
  fetchUserLearningState,
  fetchUserTelemetryDoc,
  flushOfflineProgressQueue,
  markNotificationReadDoc,
  saveCategoryDoc,
  saveCourseWithLessons,
  saveCreatorDoc,
  saveMasterclassDoc,
  savePlatformSettingsDoc,
  subscribeCategories,
  subscribeCourses,
  subscribeCreators,
  subscribeMasterclasses,
  subscribePublicLearnerProfiles,
  subscribeUserChatRooms,
  subscribeUserLearningState,
  subscribeUserSupportTickets,
  subscribeUserUnlocks,
  subscribeUserNotifications,
  syncPublicLearnerProfileDoc,
  toggleBookmarkDoc,
  updateEnrollmentAccess,
  upsertLessonPosition,
  upsertUserTelemetryDoc,
  writeAuditLog,
} from '../lib/firestoreService.ts';
import { countUnreadChatRooms } from '../shared/chatUnread.ts';
import {
  DEV_FIXTURE_CATEGORIES,
  DEV_FIXTURE_COURSES,
  DEV_FIXTURE_CREATORS,
  DEV_FIXTURE_LESSONS,
  DEV_FIXTURE_MASTERCLASSES,
} from '../lib/devFixtures.ts';
import {
  calculateLevelFromXp,
  isEligibleForCourseCertificate,
  isProjectCourse,
} from '../shared/learning.ts';
import { computeRecentCourseSummaries, computeSmartStudentMetrics } from '../shared/studyMetrics.ts';
import { buildSanitizedPublicProfile } from '../shared/publicProfile.ts';
import { computeUserUnlockStatus, type UserUnlockStatus } from '../shared/unlocks.ts';
import {
  detectClientEnvironment,
  encodePlatformMetadata,
  mergeUserPlatformSnapshot,
  resolveEffectiveSaveStatus,
} from '../shared/telemetry.ts';
import { APP_VERSION, getDesktopInfo, sendDesktopNotification } from '../lib/desktopBridge.ts';
import { apiRequestJson } from '../lib/apiClient.ts';
import { readRuntimeOfflineProgressQueue } from '../lib/offlineProgressQueue.ts';
import { useAuth } from './AuthContext.tsx';
import type {
  Achievement,
  AppNotification,
  AppRoute,
  Bookmark,
  Category,
  Certificate,
  ChatRoom,
  Course,
  CourseProgress,
  CreatorChannel,
  DailyStudyItemEntry,
  DailyStudyLogEntry,
  Enrollment,
  LessonNote,
  LessonProgress,
  Masterclass,
  PlatformSettings,
  PublicLearnerProfile,
  PublishStatus,
  SupportTicket,
  UserFeatureUnlocks,
  UserTelemetry,
  UserTelemetryCourseStats,
  VideoLesson,
  WatchedInterval,
  XpTransaction,
  YouTubePlaylistImportResult,
  YouTubeVideoImportResult,
} from '../shared/types.ts';

function readCachedCertificates(uid: string): Certificate[] {
  try {
    const raw = localStorage.getItem(`skilliq_certificates_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Certificate[];
    return Array.isArray(parsed) ? parsed.filter((c) => c.userId === uid) : [];
  } catch {
    return [];
  }
}

function writeCachedCertificates(uid: string, certs: Certificate[]): void {
  try {
    localStorage.setItem(`skilliq_certificates_${uid}`, JSON.stringify(certs));
  } catch {
    // ignore storage quota errors
  }
}

function mergeCertificates(primary: Certificate[], secondary: Certificate[]): Certificate[] {
  const byId = new Map<string, Certificate>();
  for (const cert of secondary) {
    byId.set(cert.certificateId, cert);
  }
  for (const cert of primary) {
    byId.set(cert.certificateId, cert);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime()
  );
}

interface OfflineCatalogSnapshot {
  categories: Category[];
  creators: CreatorChannel[];
  courses: Course[];
  masterclasses: Masterclass[];
  platformSettings: PlatformSettings;
  savedAt: string;
}

function getCatalogCacheKey(role: string, uid?: string): string {
  if (uid && (role === 'admin' || role === 'partner')) {
    return `skilliq_offline_catalog_${role}_${uid}`;
  }
  return 'skilliq_offline_catalog_public';
}

function readCachedCatalog(key: string): OfflineCatalogSnapshot | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineCatalogSnapshot>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      creators: Array.isArray(parsed.creators) ? parsed.creators : [],
      courses: Array.isArray(parsed.courses) ? parsed.courses : [],
      masterclasses: Array.isArray(parsed.masterclasses) ? parsed.masterclasses : [],
      platformSettings: parsed.platformSettings
        ? { ...DEFAULT_PLATFORM_SETTINGS, ...parsed.platformSettings }
        : DEFAULT_PLATFORM_SETTINGS,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function writeCachedCatalog(key: string, snapshot: Omit<OfflineCatalogSnapshot, 'savedAt'>): void {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({
        ...snapshot,
        savedAt: new Date().toISOString(),
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

interface OfflineLearningStateSnapshot {
  uid: string;
  enrollments: Enrollment[];
  lessonProgress: LessonProgress[];
  courseProgress: CourseProgress[];
  xpTransactions: XpTransaction[];
  achievements: Achievement[];
  bookmarks: Bookmark[];
  notifications: AppNotification[];
  lessonNotes: LessonNote[];
  savedAt: string;
}

function readCachedLearningState(uid: string): OfflineLearningStateSnapshot | null {
  try {
    const raw = localStorage.getItem(`skilliq_learning_state_${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineLearningStateSnapshot>;
    if (!parsed || parsed.uid !== uid) return null;
    return {
      uid,
      enrollments: Array.isArray(parsed.enrollments) ? parsed.enrollments.filter((x) => x.userId === uid) : [],
      lessonProgress: Array.isArray(parsed.lessonProgress) ? parsed.lessonProgress.filter((x) => x.userId === uid) : [],
      courseProgress: Array.isArray(parsed.courseProgress) ? parsed.courseProgress.filter((x) => x.userId === uid) : [],
      xpTransactions: Array.isArray(parsed.xpTransactions) ? parsed.xpTransactions.filter((x) => x.userId === uid) : [],
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements.filter((x) => x.userId === uid) : [],
      bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks.filter((x) => x.userId === uid) : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications.filter((x) => x.userId === uid) : [],
      lessonNotes: Array.isArray(parsed.lessonNotes) ? parsed.lessonNotes.filter((x) => x.userId === uid) : [],
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function writeCachedLearningState(
  uid: string,
  state: Omit<OfflineLearningStateSnapshot, 'uid' | 'savedAt'>
): void {
  try {
    localStorage.setItem(
      `skilliq_learning_state_${uid}`,
      JSON.stringify({
        uid,
        ...state,
        savedAt: new Date().toISOString(),
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

function getTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function readSeenRecord(storageKey: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string') clean[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}

function writeSeenRecord(storageKey: string, record: Record<string, string>): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(record));
  } catch {
    // ignore storage quota errors
  }
}

function readRemovedLearningCourseIds(uid: string): string[] {
  try {
    const raw = localStorage.getItem(`skilliq_removed_learning_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeRemovedLearningCourseIds(uid: string, ids: string[]): void {
  try {
    localStorage.setItem(`skilliq_removed_learning_${uid}`, JSON.stringify(ids));
  } catch {
    // ignore storage quota errors
  }
}

function readDailyStudyLog(uid: string): Record<string, DailyStudyLogEntry> {
  const result: Record<string, DailyStudyLogEntry> = {};
  try {
    const rawStructured = localStorage.getItem(`skilliq_daily_activity_${uid}`);
    if (rawStructured) {
      const parsed = JSON.parse(rawStructured) as Record<string, DailyStudyLogEntry>;
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (v && typeof v === 'object') {
            result[k] = {
              dateKey: k,
              seconds: typeof v.seconds === 'number' && Number.isFinite(v.seconds) ? v.seconds : 0,
              items: v.items && typeof v.items === 'object' ? v.items : {},
            };
          }
        }
      }
    }
    // Merge legacy numeric seconds map if present
    const rawLegacy = localStorage.getItem(`skilliq_daily_study_${uid}`);
    if (rawLegacy) {
      const parsedLegacy = JSON.parse(rawLegacy) as Record<string, unknown>;
      for (const [k, v] of Object.entries(parsedLegacy)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          if (!result[k]) {
            result[k] = { dateKey: k, seconds: v, items: {} };
          } else {
            result[k].seconds = Math.max(result[k].seconds, v);
          }
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return result;
}

function persistDailyStudyUpdate(
  uid: string,
  prevMap: Record<string, DailyStudyLogEntry>,
  deltaSeconds: number,
  item?: {
    itemType: 'course' | 'masterclass';
    itemId: string;
    title: string;
    lessonId?: string;
  }
): Record<string, DailyStudyLogEntry> {
  const key = getTodayKey();
  const nowIso = new Date().toISOString();
  const existingDay = prevMap[key] || { dateKey: key, seconds: 0, items: {} };
  const nextSeconds = Math.max(0, existingDay.seconds + Math.max(0, deltaSeconds));
  const nextItems: Record<string, DailyStudyItemEntry> = { ...existingDay.items };

  if (item) {
    const itemKey = `${item.itemType}:${item.itemId}`;
    const prevItem = nextItems[itemKey];
    const prevLessonIds = prevItem?.lessonIds || [];
    const nextLessonIds =
      item.lessonId && !prevLessonIds.includes(item.lessonId)
        ? [...prevLessonIds, item.lessonId]
        : prevLessonIds;
    nextItems[itemKey] = {
      itemType: item.itemType,
      itemId: item.itemId,
      title: item.title || prevItem?.title || item.itemId,
      seconds: Math.max(0, (prevItem?.seconds || 0) + Math.max(0, deltaSeconds)),
      lessonIds: nextLessonIds.length > 0 ? nextLessonIds : undefined,
      lastUpdatedAt: nowIso,
    };
  }

  const nextMap: Record<string, DailyStudyLogEntry> = {
    ...prevMap,
    [key]: {
      dateKey: key,
      seconds: nextSeconds,
      items: nextItems,
    },
  };

  try {
    localStorage.setItem(`skilliq_daily_activity_${uid}`, JSON.stringify(nextMap));
    const legacyRaw = localStorage.getItem(`skilliq_daily_study_${uid}`);
    const legacyMap: Record<string, number> = legacyRaw
      ? (JSON.parse(legacyRaw) as Record<string, number>)
      : {};
    legacyMap[key] = nextSeconds;
    localStorage.setItem(`skilliq_daily_study_${uid}`, JSON.stringify(legacyMap));
  } catch {
    // ignore storage quota errors
  }

  return nextMap;
}

interface PlatformContextValue {
  categories: Category[];
  courses: Course[];
  masterclasses: Masterclass[];
  creators: CreatorChannel[];
  lessonsByCourseId: Record<string, VideoLesson[]>;
  enrollments: Enrollment[];
  lessonProgress: LessonProgress[];
  courseProgress: CourseProgress[];
  certificates: Certificate[];
  xpTransactions: XpTransaction[];
  achievements: Achievement[];
  bookmarks: Bookmark[];
  notifications: AppNotification[];
  lessonNotes: LessonNote[];
  dailyStudyLog: Record<string, DailyStudyLogEntry>;
  platformSettings: PlatformSettings;
  publicProfiles: PublicLearnerProfile[];
  chatRooms: ChatRoom[];
  supportTickets: SupportTicket[];
  userUnlocks: UserFeatureUnlocks | null;
  unlockStatus: UserUnlockStatus;
  openDirectChat: (peer: { uid: string; fullName: string }) => Promise<ChatRoom>;
  isOnline: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced';
  pendingSyncCount: number;
  syncNow: () => Promise<void>;
  isLoadingCatalog: boolean;
  youtubeConfigured: boolean;
  catalogError: string | null;
  reloadCatalog: () => Promise<void>;
  ensureCourseLessons: (courseId: string, options?: { force?: boolean }) => Promise<VideoLesson[]>;
  enrollInCourse: (courseId: string) => Promise<void>;
  unenrollFromCourse: (courseId: string) => Promise<void>;
  removedLearningCourseIds: string[];
  recordPlaybackPosition: (
    courseId: string,
    lessonId: string,
    positionSeconds: number,
    watchedSeconds: number,
    watchedPercent: number
  ) => Promise<void>;
  recordMasterclassStudyTick: (masterclass: Masterclass, deltaSeconds: number) => void;
  completeLesson: (
    course: Course,
    lesson: VideoLesson,
    watchedIntervals: WatchedInterval[]
  ) => Promise<{
    awardedXp: number;
    courseCompleted: boolean;
    certificate: Certificate | null;
  }>;
  toggleBookmark: (itemType: 'course' | 'masterclass', itemId: string) => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  chatLastReadByRoom: Record<string, string>;
  unreadChatRoomsCount: number;
  markChatRoomRead: (roomId: string, readAtIso?: string) => void;
  unseenFavoriteCoursesCount: number;
  unreadNotificationsCount: number;
  acknowledgeFavoriteCourses: () => void;
  acknowledgeNotifications: () => Promise<void>;
  // Admin actions
  importYouTubePlaylist: (urlOrId: string, forceRefresh?: boolean) => Promise<YouTubePlaylistImportResult>;
  importYouTubeVideo: (urlOrId: string) => Promise<YouTubeVideoImportResult>;
  publishImportedCourse: (
    course: Course,
    lessons: VideoLesson[],
    creator: CreatorChannel
  ) => Promise<void>;
  removeCourse: (course: Course) => Promise<void>;
  publishMasterclass: (masterclass: Masterclass, creator: CreatorChannel) => Promise<void>;
  removeMasterclass: (masterclass: Masterclass) => Promise<void>;
  saveCreatorProfile: (creator: CreatorChannel) => Promise<void>;
  removeCreatorProfile: (channelId: string) => Promise<void>;
  saveCategory: (category: Category) => Promise<void>;
  removeCategory: (categoryId: string) => Promise<void>;
  updatePlatformSettings: (settings: PlatformSettings) => Promise<void>;
  reviewCatalogSubmission: (params: {
    itemType: 'course' | 'masterclass';
    id: string;
    decision: 'published' | 'rejected';
    reviewNote?: string;
  }) => Promise<void>;
  trackTelemetryMovement: (
    route: AppRoute,
    context?: { courseId?: string; courseTitle?: string; isProject?: boolean }
  ) => void;
  loadSampleDevFixtures: () => Promise<void>;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const {
    firebaseUser,
    isAdmin,
    isPartner,
    role,
    isAuthReady,
    getIdToken,
    account,
    profile,
    updateStudentProfile,
    refreshProfileFromDb,
  } = useAuth();

  const initialCatalog = useMemo(() => readCachedCatalog('skilliq_offline_catalog_public'), []);

  const [categories, setCategories] = useState<Category[]>(() => initialCatalog?.categories || []);
  const [courses, setCourses] = useState<Course[]>(() => initialCatalog?.courses || []);
  const [masterclasses, setMasterclasses] = useState<Masterclass[]>(
    () => initialCatalog?.masterclasses || []
  );
  const [creators, setCreators] = useState<CreatorChannel[]>(() => initialCatalog?.creators || []);
  const [lessonsByCourseId, setLessonsByCourseId] = useState<Record<string, VideoLesson[]>>({});

  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [lessonProgress, setLessonProgress] = useState<LessonProgress[]>([]);
  const [courseProgress, setCourseProgress] = useState<CourseProgress[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [xpTransactions, setXpTransactions] = useState<XpTransaction[]>([]);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [lessonNotes, setLessonNotes] = useState<LessonNote[]>([]);
  const [dailyStudyLog, setDailyStudyLog] = useState<Record<string, DailyStudyLogEntry>>({});
  const [removedLearningCourseIds, setRemovedLearningCourseIds] = useState<string[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(
    () => initialCatalog?.platformSettings || DEFAULT_PLATFORM_SETTINGS
  );
  const [publicProfiles, setPublicProfiles] = useState<PublicLearnerProfile[]>([]);
  const [chatRooms, setChatRooms] = useState<ChatRoom[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [userUnlocks, setUserUnlocks] = useState<UserFeatureUnlocks | null>(null);
  const lastPublicSyncSigRef = useRef<string>('');
  const telemetryRef = useRef<UserTelemetry | null>(null);
  const telemetrySyncTimerRef = useRef<number | null>(null);
  const syncedResetTimerRef = useRef<number | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced'>('idle');
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(() => !initialCatalog);
  const [youtubeConfigured, setYoutubeConfigured] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const catalogCacheKey = useMemo(
    () => getCatalogCacheKey(role, firebaseUser?.uid),
    [firebaseUser?.uid, role]
  );

  const seenScope = firebaseUser?.uid || 'guest';
  const seenFavoritesKey = `skilliq_seen_favorites_${seenScope}`;
  const seenCourseNotifsKey = `skilliq_seen_course_notifs_${seenScope}`;
  const chatLastReadKey = `skilliq_chat_last_read_${seenScope}`;

  const [seenFavorites, setSeenFavorites] = useState<Record<string, string>>(() =>
    readSeenRecord(`skilliq_seen_favorites_${seenScope}`)
  );
  const [seenCourseNotifs, setSeenCourseNotifs] = useState<Record<string, string>>(() =>
    readSeenRecord(`skilliq_seen_course_notifs_${seenScope}`)
  );
  const [chatLastReadByRoom, setChatLastReadByRoom] = useState<Record<string, string>>(() =>
    readSeenRecord(`skilliq_chat_last_read_${seenScope}`)
  );

  useEffect(() => {
    setSeenFavorites(readSeenRecord(seenFavoritesKey));
    setSeenCourseNotifs(readSeenRecord(seenCourseNotifsKey));
    setChatLastReadByRoom(readSeenRecord(chatLastReadKey));
  }, [seenFavoritesKey, seenCourseNotifsKey, chatLastReadKey]);

  const lastLoadedUidRef = useRef<string | null>(null);
  const activeUidRef = useRef<string | null>(firebaseUser?.uid || null);
  useEffect(() => {
    activeUidRef.current = firebaseUser?.uid || null;
  }, [firebaseUser?.uid]);

  useEffect(() => {
    void apiRequestJson<{ configured?: boolean }>('/api/youtube/status')
      .then((d) => setYoutubeConfigured(Boolean(d.configured)))
      .catch(() => setYoutubeConfigured(false));
  }, []);

  const mergeQueuedProgress = useCallback(
    (remote: LessonProgress[], queued: LessonProgress[]): LessonProgress[] => {
      if (queued.length === 0) return remote;
      const byId = new Map<string, LessonProgress>(remote.map((lp) => [lp.id, lp]));
      for (const q of queued) {
        const prev = byId.get(q.id);
        if (!prev) {
          byId.set(q.id, { ...q, completed: false });
        } else {
          byId.set(q.id, {
            ...prev,
            lastPositionSeconds:
              Date.parse(q.updatedAt) >= Date.parse(prev.updatedAt)
                ? q.lastPositionSeconds
                : prev.lastPositionSeconds,
            watchedSeconds: Math.max(prev.watchedSeconds, q.watchedSeconds),
            watchedPercent: Math.max(prev.watchedPercent, q.watchedPercent),
            completed: Boolean(prev.completed),
            updatedAt:
              Date.parse(q.updatedAt) >= Date.parse(prev.updatedAt) ? q.updatedAt : prev.updatedAt,
          });
        }
      }
      return Array.from(byId.values());
    },
    []
  );

  const reloadCatalog = useCallback(async () => {
    const cached = readCachedCatalog(catalogCacheKey);
    const hasExistingData = Boolean(
      cached &&
        (cached.categories.length > 0 ||
          cached.courses.length > 0 ||
          cached.masterclasses.length > 0)
    );
    if (!hasExistingData) {
      setIsLoadingCatalog(true);
    }
    setCatalogError(null);
    try {
      const [cats, crts, crs, mcs, settings] = await Promise.all([
        fetchCategories(),
        fetchCreators(),
        fetchCourses(role, firebaseUser?.uid),
        fetchMasterclasses(role, firebaseUser?.uid),
        fetchPlatformSettings(),
      ]);
      const clientOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      const nextCats = cats.length > 0 || clientOnline ? cats : cached?.categories || [];
      const nextCrts = crts.length > 0 || clientOnline ? crts : cached?.creators || [];
      const nextCrs = crs.length > 0 || clientOnline ? crs : cached?.courses || [];
      const nextMcs = mcs.length > 0 || clientOnline ? mcs : cached?.masterclasses || [];
      setCategories(nextCats);
      setCreators(nextCrts);
      setCourses(nextCrs);
      setMasterclasses(nextMcs);
      setPlatformSettings(settings);
      if (nextCats.length > 0 || nextCrs.length > 0 || nextMcs.length > 0) {
        writeCachedCatalog(catalogCacheKey, {
          categories: nextCats,
          creators: nextCrts,
          courses: nextCrs,
          masterclasses: nextMcs,
          platformSettings: settings,
        });
      }
    } catch (err) {
      if (cached && hasExistingData) {
        setCategories(cached.categories);
        setCreators(cached.creators);
        setCourses(cached.courses);
        setMasterclasses(cached.masterclasses);
        setPlatformSettings(cached.platformSettings);
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to load Firestore catalog';
        setCatalogError(msg);
      }
    } finally {
      setIsLoadingCatalog(false);
    }
  }, [catalogCacheKey, firebaseUser?.uid, role]);

  const syncUserLearningState = useCallback(
    async (uid: string) => {
      const cachedCerts = readCachedCertificates(uid);
      const cachedState = readCachedLearningState(uid);
      await flushOfflineProgressQueue(uid);
      const queuedAfterFlush = await readRuntimeOfflineProgressQueue(uid).catch(() => []);
      setPendingSyncCount(queuedAfterFlush.length);

      try {
        const state = await fetchUserLearningState(uid);
        const clientOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
        const resolvedEnrollments =
          state.enrollments.length > 0 || clientOnline
            ? state.enrollments
            : cachedState?.enrollments || [];
        const resolvedCourseProgress =
          state.courseProgress.length > 0 || clientOnline
            ? state.courseProgress
            : cachedState?.courseProgress || [];
        const resolvedXp =
          state.xpTransactions.length > 0 || clientOnline
            ? state.xpTransactions
            : cachedState?.xpTransactions || [];
        const resolvedAchievements =
          state.achievements.length > 0 || clientOnline
            ? state.achievements
            : cachedState?.achievements || [];
        const resolvedBookmarks =
          state.bookmarks.length > 0 || clientOnline
            ? state.bookmarks
            : cachedState?.bookmarks || [];
        const resolvedNotifications =
          state.notifications.length > 0 || clientOnline
            ? state.notifications
            : cachedState?.notifications || [];
        const resolvedNotes =
          state.lessonNotes.length > 0 || clientOnline
            ? state.lessonNotes
            : cachedState?.lessonNotes || [];
        const baseLessonProgress =
          state.lessonProgress.length > 0 || clientOnline
            ? state.lessonProgress
            : cachedState?.lessonProgress || [];
        const mergedLessonProgress = mergeQueuedProgress(baseLessonProgress, queuedAfterFlush);

        setEnrollments(resolvedEnrollments);
        setLessonProgress(mergedLessonProgress);
        setCourseProgress(resolvedCourseProgress);
        const mergedCerts = mergeCertificates(state.certificates, cachedCerts);
        setCertificates(mergedCerts);
        writeCachedCertificates(uid, mergedCerts);
        setXpTransactions(resolvedXp);
        setAchievements(resolvedAchievements);
        setBookmarks(resolvedBookmarks);
        setNotifications(resolvedNotifications);
        setLessonNotes(resolvedNotes);

        writeCachedLearningState(uid, {
          enrollments: resolvedEnrollments,
          lessonProgress: mergedLessonProgress,
          courseProgress: resolvedCourseProgress,
          xpTransactions: resolvedXp,
          achievements: resolvedAchievements,
          bookmarks: resolvedBookmarks,
          notifications: resolvedNotifications,
          lessonNotes: resolvedNotes,
        });
      } catch (err) {
        if (cachedState) {
          setEnrollments(cachedState.enrollments);
          setLessonProgress(mergeQueuedProgress(cachedState.lessonProgress, queuedAfterFlush));
          setCourseProgress(cachedState.courseProgress);
          setXpTransactions(cachedState.xpTransactions);
          setAchievements(cachedState.achievements);
          setBookmarks(cachedState.bookmarks);
          setNotifications(cachedState.notifications);
          setLessonNotes(cachedState.lessonNotes);
        } else {
          setLessonProgress(mergeQueuedProgress([], queuedAfterFlush));
        }
        console.warn('Unable to load user learning state:', err);
      }
    },
    [mergeQueuedProgress]
  );

  const syncNow = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
      return;
    }
    setSyncStatus('syncing');
    if (syncedResetTimerRef.current !== null) {
      window.clearTimeout(syncedResetTimerRef.current);
      syncedResetTimerRef.current = null;
    }
    try {
      const uid = activeUidRef.current;
      await Promise.all([
        reloadCatalog(),
        uid ? syncUserLearningState(uid) : Promise.resolve(),
        uid ? refreshProfileFromDb() : Promise.resolve(),
      ]);
      setSyncStatus('synced');
      syncedResetTimerRef.current = window.setTimeout(() => {
        setSyncStatus('idle');
        syncedResetTimerRef.current = null;
      }, 3500);
    } catch {
      setSyncStatus('idle');
    }
  }, [refreshProfileFromDb, reloadCatalog, syncUserLearningState]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const onOffline = () => {
      setIsOnline(false);
      setSyncStatus('idle');
    };
    const onFocusCheck = () => {
      if (document.visibilityState === 'visible' && navigator.onLine && !isOnline) {
        onOnline();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', onFocusCheck);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', onFocusCheck);
      if (syncedResetTimerRef.current !== null) {
        window.clearTimeout(syncedResetTimerRef.current);
        syncedResetTimerRef.current = null;
      }
    };
  }, [isOnline, syncNow]);

  useEffect(() => {
    if (!isAuthReady) return;
    const cached = readCachedCatalog(catalogCacheKey);
    if (cached && (cached.categories.length > 0 || cached.courses.length > 0 || cached.masterclasses.length > 0)) {
      setCategories(cached.categories);
      setCreators(cached.creators);
      setCourses(cached.courses);
      setMasterclasses(cached.masterclasses);
      setPlatformSettings(cached.platformSettings);
      setIsLoadingCatalog(false);
    }
    void reloadCatalog();

    const unsubCategories = subscribeCategories(setCategories);
    const unsubCreators = subscribeCreators(setCreators);
    const unsubCourses = subscribeCourses(role, firebaseUser?.uid, setCourses);
    const unsubMasterclasses = subscribeMasterclasses(role, firebaseUser?.uid, setMasterclasses);

    return () => {
      unsubCategories();
      unsubCreators();
      unsubCourses();
      unsubMasterclasses();
    };
  }, [catalogCacheKey, firebaseUser?.uid, isAuthReady, reloadCatalog, role]);

  // Keep offline catalog snapshot continuously warm whenever live listeners push updates
  useEffect(() => {
    if (!isAuthReady || isLoadingCatalog) return;
    if (categories.length === 0 && courses.length === 0 && masterclasses.length === 0) return;
    const timer = window.setTimeout(() => {
      writeCachedCatalog(catalogCacheKey, {
        categories,
        creators,
        courses,
        masterclasses,
        platformSettings,
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [catalogCacheKey, categories, courses, creators, isAuthReady, isLoadingCatalog, masterclasses, platformSettings]);

  const scheduleTelemetryFlush = useCallback((immediate = false) => {
    if (!telemetryRef.current) return;
    if (telemetrySyncTimerRef.current !== null) {
      window.clearTimeout(telemetrySyncTimerRef.current);
      telemetrySyncTimerRef.current = null;
    }
    const flush = () => {
      telemetrySyncTimerRef.current = null;
      if (telemetryRef.current) {
        void upsertUserTelemetryDoc(telemetryRef.current);
      }
    };
    if (immediate) {
      flush();
    } else {
      telemetrySyncTimerRef.current = window.setTimeout(flush, 2500);
    }
  }, []);

  // Initialize cross-platform OS/client telemetry when user signs in
  useEffect(() => {
    if (!firebaseUser) {
      telemetryRef.current = null;
      if (telemetrySyncTimerRef.current !== null) {
        window.clearTimeout(telemetrySyncTimerRef.current);
        telemetrySyncTimerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    void (async () => {
      const [deskInfo, existing] = await Promise.all([
        getDesktopInfo(),
        fetchUserTelemetryDoc(firebaseUser.uid),
      ]);
      if (cancelled) return;

      const navUad = (navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData;
      const env = detectClientEnvironment({
        isElectron: deskInfo.isElectron,
        platform: deskInfo.platform || navigator.platform,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        userAgentPlatform: navUad?.platform,
        appVersion: deskInfo.version || APP_VERSION,
      });

      const now = new Date().toISOString();
      const current = telemetryRef.current;
      const platformKey = env.clientType === 'desktop' ? 'desktop' : 'web';
      const baseExisting = existing || current || undefined;
      const nextPlatformVersions = mergeUserPlatformSnapshot(
        baseExisting,
        platformKey,
        env.appVersion,
        now,
        env.os
      );
      const merged: UserTelemetry = {
        uid: firebaseUser.uid,
        os: env.os,
        clientType: env.clientType,
        appVersion: env.appVersion,
        platformRaw: encodePlatformMetadata(env.platformRaw, nextPlatformVersions),
        platformVersions: nextPlatformVersions,
        currentRoute: current?.currentRoute || existing?.currentRoute || 'dashboard',
        ...(current?.activeCourseId || existing?.activeCourseId
          ? { activeCourseId: current?.activeCourseId || existing?.activeCourseId }
          : {}),
        ...(current?.activeCourseTitle || existing?.activeCourseTitle
          ? { activeCourseTitle: current?.activeCourseTitle || existing?.activeCourseTitle }
          : {}),
        ...(current?.activeProjectId || existing?.activeProjectId
          ? { activeProjectId: current?.activeProjectId || existing?.activeProjectId }
          : {}),
        ...(current?.activeProjectTitle || existing?.activeProjectTitle
          ? { activeProjectTitle: current?.activeProjectTitle || existing?.activeProjectTitle }
          : {}),
        recentRoutes:
          current?.recentRoutes?.length
            ? current.recentRoutes
            : existing?.recentRoutes || [],
        totalStudySeconds: Math.max(
          current?.totalStudySeconds || 0,
          existing?.totalStudySeconds || 0
        ),
        projectStudySeconds: {
          ...(existing?.projectStudySeconds || {}),
          ...(current?.projectStudySeconds || {}),
        },
        lastSeenAt: now,
        updatedAt: now,
      };
      telemetryRef.current = merged;
      void upsertUserTelemetryDoc(merged);
    })();

    const seenNotifIds = new Set<string>();
    let initialNotifSnap = true;
    const unsubNotifs = subscribeUserNotifications(firebaseUser.uid, (items) => {
      if (!cancelled) {
        setNotifications(items);
      }
      if (initialNotifSnap) {
        for (const item of items) seenNotifIds.add(item.id);
        initialNotifSnap = false;
        return;
      }
      for (const item of items) {
        if (!seenNotifIds.has(item.id)) {
          seenNotifIds.add(item.id);
          if (!item.read && item.sentByAdmin) {
            void sendDesktopNotification(item.title, item.body);
          }
        }
      }
    });

    return () => {
      cancelled = true;
      unsubNotifs();
    };
  }, [firebaseUser]);

  const trackTelemetryMovement = useCallback(
    (
      route: AppRoute,
      context?: { courseId?: string; courseTitle?: string; isProject?: boolean }
    ) => {
      if (!firebaseUser || !telemetryRef.current) return;
      const prev = telemetryRef.current;
      const now = new Date().toISOString();
      const lastEntry = prev.recentRoutes[0];
      const sameStep =
        prev.currentRoute === route &&
        lastEntry?.courseId === context?.courseId;

      const label = context?.courseTitle ? `${route}: ${context.courseTitle}` : route;
      const nextRecent = sameStep
        ? prev.recentRoutes
        : [
            {
              route,
              label: label.slice(0, 120),
              ...(context?.courseId ? { courseId: context.courseId } : {}),
              ...(context?.courseTitle ? { courseTitle: context.courseTitle.slice(0, 120) } : {}),
              timestamp: now,
            },
            ...prev.recentRoutes,
          ].slice(0, 15);

      const nextProjectMap: Record<string, UserTelemetryCourseStats> = {
        ...prev.projectStudySeconds,
      };
      if (context?.courseId && context?.courseTitle) {
        const prevItem = nextProjectMap[context.courseId];
        nextProjectMap[context.courseId] = {
          title: context.courseTitle.slice(0, 160),
          seconds: prevItem?.seconds || 0,
          isProject: Boolean(context.isProject),
          lastVisitedAt: now,
        };
      }

      telemetryRef.current = {
        ...prev,
        currentRoute: route,
        ...(context?.courseId
          ? {
              activeCourseId: context.courseId,
              activeCourseTitle: context.courseTitle,
              ...(context.isProject
                ? {
                    activeProjectId: context.courseId,
                    activeProjectTitle: context.courseTitle,
                  }
                : {}),
            }
          : {}),
        recentRoutes: nextRecent,
        projectStudySeconds: nextProjectMap,
        lastSeenAt: now,
        updatedAt: now,
      };
      scheduleTelemetryFlush(false);
    },
    [firebaseUser, scheduleTelemetryFlush]
  );

  useEffect(() => {
    if (!firebaseUser) {
      lastLoadedUidRef.current = null;
      setEnrollments([]);
      setLessonProgress([]);
      setCourseProgress([]);
      setCertificates([]);
      setXpTransactions([]);
      setAchievements([]);
      setBookmarks([]);
      setNotifications([]);
      setLessonNotes([]);
      setDailyStudyLog({});
      setRemovedLearningCourseIds([]);
      return;
    }

    const uid = firebaseUser.uid;
    if (lastLoadedUidRef.current && lastLoadedUidRef.current !== uid) {
      // Prevent one user's React state from ever leaking into a newly signed-in account
      setEnrollments([]);
      setLessonProgress([]);
      setCourseProgress([]);
      setCertificates([]);
      setXpTransactions([]);
      setAchievements([]);
      setBookmarks([]);
      setNotifications([]);
      setLessonNotes([]);
      setDailyStudyLog({});
      setRemovedLearningCourseIds([]);
    }
    lastLoadedUidRef.current = uid;

    setDailyStudyLog(readDailyStudyLog(uid));
    setRemovedLearningCourseIds(readRemovedLearningCourseIds(uid));

    const cachedCerts = readCachedCertificates(uid);
    if (cachedCerts.length > 0) {
      setCertificates(cachedCerts);
    } else {
      setCertificates([]);
    }

    // Hydrate instantly from per-UID offline snapshot before network/IndexedDB completes
    const cachedState = readCachedLearningState(uid);
    if (cachedState) {
      setEnrollments(cachedState.enrollments);
      setLessonProgress(cachedState.lessonProgress);
      setCourseProgress(cachedState.courseProgress);
      setXpTransactions(cachedState.xpTransactions);
      setAchievements(cachedState.achievements);
      setBookmarks(cachedState.bookmarks);
      setNotifications(cachedState.notifications);
      setLessonNotes(cachedState.lessonNotes);
    }

    let cancelled = false;
    void (async () => {
      await syncUserLearningState(uid);
      if (cancelled) return;
    })();

    return () => {
      cancelled = true;
    };
  }, [firebaseUser, syncUserLearningState]);

  // Keep per-UID offline learning state snapshot warm when bookmarks, progress, or notes change
  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    const timer = window.setTimeout(() => {
      writeCachedLearningState(uid, {
        enrollments,
        lessonProgress,
        courseProgress,
        xpTransactions,
        achievements,
        bookmarks,
        notifications,
        lessonNotes,
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    achievements,
    bookmarks,
    courseProgress,
    enrollments,
    firebaseUser,
    lessonNotes,
    lessonProgress,
    notifications,
    xpTransactions,
  ]);

  // Real-time listeners for peer directory, peer/group chats, and student support tickets
  useEffect(() => {
    setChatRooms([]);
    setSupportTickets([]);
    setUserUnlocks(null);
    lastPublicSyncSigRef.current = '';
    if (!firebaseUser) {
      setPublicProfiles([]);
      return;
    }
    const uid = firebaseUser.uid;
    let active = true;
    const unsubLearning = subscribeUserLearningState(uid, {
      onEnrollments: (items) => {
        if (active) setEnrollments(items);
      },
      onLessonProgress: (items) => {
        void readRuntimeOfflineProgressQueue(uid)
          .catch(() => [])
          .then((queued) => {
            if (!active) return;
            setLessonProgress(mergeQueuedProgress(items, queued));
          });
      },
      onCourseProgress: (items) => {
        if (active) setCourseProgress(items);
      },
      onCertificates: (items) => {
        if (!active) return;
        const merged = mergeCertificates(items, readCachedCertificates(uid));
        setCertificates(merged);
        writeCachedCertificates(uid, merged);
      },
      onXpTransactions: (items) => {
        if (active) setXpTransactions(items);
      },
      onAchievements: (items) => {
        if (active) setAchievements(items);
      },
      onBookmarks: (items) => {
        if (active) setBookmarks(items);
      },
      onLessonNotes: (items) => {
        if (active) setLessonNotes(items);
      },
    });
    const unsubPeers = subscribePublicLearnerProfiles(setPublicProfiles);
    const unsubRooms = subscribeUserChatRooms(uid, setChatRooms);
    const unsubTickets = subscribeUserSupportTickets(uid, setSupportTickets);
    const unsubUnlocks = subscribeUserUnlocks(uid, setUserUnlocks);
    return () => {
      active = false;
      unsubLearning();
      unsubPeers();
      unsubRooms();
      unsubTickets();
      unsubUnlocks();
    };
  }, [firebaseUser, mergeQueuedProgress]);

  const unlockStatus = useMemo(() => {
    const validCerts = certificates.filter((c) => !c.revoked).length;
    const completedCourseCount = courseProgress.filter((cp) => cp.completed).length;
    return computeUserUnlockStatus({
      isAdmin,
      completedTracks: Math.max(completedCourseCount, validCerts),
      unlocks: userUnlocks,
    });
  }, [certificates, courseProgress, isAdmin, userUnlocks]);

  // Keep privacy-filtered public learner profile synced in Firestore
  useEffect(() => {
    if (!firebaseUser || !profile) return;

    const metrics = computeSmartStudentMetrics({
      uid: firebaseUser.uid,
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
    });
    const recentCourses = computeRecentCourseSummaries({
      courses,
      enrollments,
      lessonProgress,
      courseProgress,
      dailyStudyLog,
      lessonsByCourseId,
    });

    const sanitized = buildSanitizedPublicProfile({
      profile,
      role,
      metrics,
      recentCourses,
      certificates,
    });
    const { updatedAt: _omitUpdatedAt, ...sigPayload } = sanitized;
    const sig = JSON.stringify(sigPayload);
    if (sig === lastPublicSyncSigRef.current) return;

    const timer = window.setTimeout(() => {
      lastPublicSyncSigRef.current = sig;
      void syncPublicLearnerProfileDoc(sanitized);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    bookmarks,
    certificates,
    courseProgress,
    courses,
    dailyStudyLog,
    enrollments,
    firebaseUser,
    lessonNotes,
    lessonProgress,
    lessonsByCourseId,
    platformSettings,
    profile,
    role,
    xpTransactions,
  ]);

  const openDirectChat = useCallback(
    async (peer: { uid: string; fullName: string }): Promise<ChatRoom> => {
      if (!firebaseUser) throw new Error('Authentication required');
      const existing = chatRooms.find(
        (r) =>
          r.type === 'direct' &&
          r.participantIds.includes(firebaseUser.uid) &&
          r.participantIds.includes(peer.uid)
      );
      if (existing) return existing;
      if (!unlockStatus.canUseDirectMessages) {
        throw new Error('Direct messages are locked until you complete 2 tracks or receive VIP access.');
      }
      return createOrOpenDirectChatRoom({
        currentUser: {
          uid: firebaseUser.uid,
          fullName: profile?.fullName || account?.displayName || 'Student',
        },
        peer,
      });
    },
    [account?.displayName, chatRooms, firebaseUser, profile?.fullName, unlockStatus.canUseDirectMessages]
  );

  const ensureCourseLessons = useCallback(
    async (courseId: string, options?: { force?: boolean }): Promise<VideoLesson[]> => {
      if (!options?.force && lessonsByCourseId[courseId]?.length) {
        return lessonsByCourseId[courseId];
      }
      try {
        const lessons = await fetchCourseLessons(courseId);
        setLessonsByCourseId((prev) => ({ ...prev, [courseId]: lessons }));
        return lessons;
      } catch {
        return lessonsByCourseId[courseId] || [];
      }
    },
    [lessonsByCourseId]
  );

  // Automatically backfill missing certificates for any completed playlist
  useEffect(() => {
    if (!firebaseUser || courses.length === 0 || !isOnline) return;

    const candidateCourseIds = new Set<string>();
    for (const cp of courseProgress) {
      if (cp.completed || cp.progressPercent >= 100) {
        candidateCourseIds.add(cp.courseId);
      }
    }
    for (const lp of lessonProgress) {
      if (lp.completed) {
        candidateCourseIds.add(lp.courseId);
      }
    }

    const missingCourses = Array.from(candidateCourseIds)
      .filter((cid) => !certificates.some((cert) => cert.courseId === cid))
      .map((cid) => courses.find((c) => c.id === cid && c.status === 'published'))
      .filter((c): c is Course => Boolean(c));

    if (missingCourses.length === 0) return;

    let cancelled = false;
    void (async () => {
      const token = await getIdToken().catch(() => null);
      if (!token || cancelled) return;

      for (const course of missingCourses) {
        if (cancelled) break;
        const completedIds = lessonProgress
          .filter((lp) => lp.courseId === course.id && lp.completed)
          .map((lp) => lp.lessonId);
        const cp = courseProgress.find((p) => p.courseId === course.id);
        const mergedCompleted = Array.from(
          new Set([...completedIds, ...(cp?.completedLessonIds || [])])
        );
        if (!cp?.completed && mergedCompleted.length === 0) {
          continue;
        }
        const lessons = await ensureCourseLessons(course.id);
        if (
          cancelled ||
          (isProjectCourse(course) && platformSettings.enableProjectsCertificates === false) ||
          !isEligibleForCourseCertificate('course', course, lessons, mergedCompleted)
        ) {
          continue;
        }
        try {
          const payload = await apiRequestJson<{
            persistedByServer?: boolean;
            certificate?: Certificate;
          }>('/api/learning/ensure-course-certificate', {
            method: 'POST',
            token,
            body: {
              courseId: course.id,
              courseTitle: course.title,
              creatorName: course.channelName,
              certificateType: course.courseType === 'project' || course.id.startsWith('proj_') ? 'project' : 'course',
              studentName: profile?.fullName || account?.displayName || firebaseUser.displayName || '',
              orderedLessons: lessons,
              completedLessonIds: mergedCompleted,
            },
          });
          if (!payload.certificate || cancelled) continue;

          setCertificates((prev) => {
            const next = mergeCertificates([payload.certificate!], prev);
            writeCachedCertificates(firebaseUser.uid, next);
            return next;
          });

          if (!payload.persistedByServer && isAdmin) {
            try {
              await setDoc(
                doc(db, 'certificates', payload.certificate.certificateId),
                payload.certificate,
                { merge: true }
              );
            } catch {
              // non-fatal
            }
          }
        } catch {
          // non-fatal
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    account?.displayName,
    certificates,
    courseProgress,
    courses,
    ensureCourseLessons,
    firebaseUser,
    getIdToken,
    isAdmin,
    isOnline,
    lessonProgress,
    platformSettings.enableProjectsCertificates,
    profile?.fullName,
  ]);

  const effectiveRemovedLearningCourseIds = useMemo(() => {
    const remote = profile?.studyPreferences?.removedLearningCourseIds;
    if (Array.isArray(remote)) return remote;
    return removedLearningCourseIds;
  }, [profile?.studyPreferences?.removedLearningCourseIds, removedLearningCourseIds]);

  const enrollInCourse = useCallback(
    async (courseId: string) => {
      if (!firebaseUser) throw new Error('Authentication required');
      const lessons = await ensureCourseLessons(courseId);
      const firstLessonId = lessons[0]?.id;
      const enrollment = await enrollStudentInCourse(firebaseUser.uid, courseId, firstLessonId);
      setEnrollments((prev) => {
        const filtered = prev.filter((e) => e.id !== enrollment.id);
        return [enrollment, ...filtered];
      });
      if (effectiveRemovedLearningCourseIds.includes(courseId)) {
        const next = effectiveRemovedLearningCourseIds.filter((id) => id !== courseId);
        setRemovedLearningCourseIds(next);
        writeRemovedLearningCourseIds(firebaseUser.uid, next);
        void updateStudentProfile({
          studyPreferences: {
            ...(profile?.studyPreferences || { dailyGoalMinutes: 30, remindersEnabled: true }),
            removedLearningCourseIds: next,
          },
        }).catch(() => undefined);
      }
    },
    [
      effectiveRemovedLearningCourseIds,
      ensureCourseLessons,
      firebaseUser,
      profile?.studyPreferences,
      updateStudentProfile,
    ]
  );

  const unenrollFromCourse = useCallback(
    async (courseId: string) => {
      if (!firebaseUser) throw new Error('Authentication required');
      const uid = firebaseUser.uid;
      const hasEnrollment = enrollments.some((e) => e.courseId === courseId);
      if (hasEnrollment) {
        await deleteEnrollmentDoc(uid, courseId);
        setEnrollments((prev) => prev.filter((e) => e.courseId !== courseId));
      }
      if (!effectiveRemovedLearningCourseIds.includes(courseId)) {
        const next = [...effectiveRemovedLearningCourseIds, courseId];
        setRemovedLearningCourseIds(next);
        writeRemovedLearningCourseIds(uid, next);
        void updateStudentProfile({
          studyPreferences: {
            ...(profile?.studyPreferences || { dailyGoalMinutes: 30, remindersEnabled: true }),
            removedLearningCourseIds: next,
          },
        }).catch(() => undefined);
      }
    },
    [
      effectiveRemovedLearningCourseIds,
      enrollments,
      firebaseUser,
      profile?.studyPreferences,
      updateStudentProfile,
    ]
  );

  const recordPlaybackPosition = useCallback(
    async (
      courseId: string,
      lessonId: string,
      positionSeconds: number,
      watchedSeconds: number,
      watchedPercent: number
    ) => {
      if (!firebaseUser) return;
      const id = `${firebaseUser.uid}_${lessonId}`;
      const existing = lessonProgress.find((lp) => lp.id === id);
      const now = new Date().toISOString();
      const updated: LessonProgress = {
        id,
        userId: firebaseUser.uid,
        courseId,
        lessonId,
        lastPositionSeconds: Math.floor(positionSeconds),
        watchedSeconds: Math.max(existing?.watchedSeconds || 0, Math.floor(watchedSeconds)),
        watchedPercent: Math.max(existing?.watchedPercent || 0, Math.min(100, watchedPercent)),
        completed: Boolean(existing?.completed),
        completedAt: existing?.completedAt,
        updatedAt: now,
      };
      const deltaSeconds = Math.max(0, updated.watchedSeconds - (existing?.watchedSeconds || 0));
      if (deltaSeconds > 0) {
        const matchedCourse = courses.find((c) => c.id === courseId);
        setDailyStudyLog((prev) =>
          persistDailyStudyUpdate(firebaseUser.uid, prev, deltaSeconds, {
            itemType: 'course',
            itemId: courseId,
            title: matchedCourse?.title || courseId,
            lessonId,
          })
        );
        if (telemetryRef.current) {
          const prevTel = telemetryRef.current;
          const prevItem = prevTel.projectStudySeconds[courseId];
          const isProj = isProjectCourse(matchedCourse || { id: courseId });
          telemetryRef.current = {
            ...prevTel,
            totalStudySeconds: (prevTel.totalStudySeconds || 0) + deltaSeconds,
            projectStudySeconds: {
              ...prevTel.projectStudySeconds,
              [courseId]: {
                title: (matchedCourse?.title || prevItem?.title || courseId).slice(0, 160),
                seconds: (prevItem?.seconds || 0) + deltaSeconds,
                isProject: isProj,
                lastVisitedAt: now,
              },
            },
            lastSeenAt: now,
            updatedAt: now,
          };
          scheduleTelemetryFlush(false);
        }
      }
      setLessonProgress((prev) => [...prev.filter((p) => p.id !== id), updated]);
      await Promise.all([
        upsertLessonPosition(updated),
        updateEnrollmentAccess(firebaseUser.uid, courseId, lessonId),
      ]);
      const queuedNow = await readRuntimeOfflineProgressQueue(firebaseUser.uid).catch(() => []);
      setPendingSyncCount(queuedNow.length);
    },
    [courses, firebaseUser, lessonProgress, scheduleTelemetryFlush]
  );

  const recordMasterclassStudyTick = useCallback(
    (masterclass: Masterclass, deltaSeconds: number) => {
      if (!firebaseUser || deltaSeconds <= 0) return;
      setDailyStudyLog((prev) =>
        persistDailyStudyUpdate(firebaseUser.uid, prev, deltaSeconds, {
          itemType: 'masterclass',
          itemId: masterclass.id,
          title: masterclass.title,
        })
      );
      if (telemetryRef.current) {
        const now = new Date().toISOString();
        const prevTel = telemetryRef.current;
        const prevItem = prevTel.projectStudySeconds[masterclass.id];
        telemetryRef.current = {
          ...prevTel,
          totalStudySeconds: (prevTel.totalStudySeconds || 0) + deltaSeconds,
          projectStudySeconds: {
            ...prevTel.projectStudySeconds,
            [masterclass.id]: {
              title: masterclass.title.slice(0, 160),
              seconds: (prevItem?.seconds || 0) + deltaSeconds,
              isProject: false,
              lastVisitedAt: now,
            },
          },
          lastSeenAt: now,
          updatedAt: now,
        };
        scheduleTelemetryFlush(false);
      }
    },
    [firebaseUser, scheduleTelemetryFlush]
  );

  const completeLesson = useCallback(
    async (course: Course, lesson: VideoLesson, watchedIntervals: WatchedInterval[]) => {
      if (!firebaseUser) throw new Error('Authentication required');
      const token = await getIdToken();
      if (!token) throw new Error('Missing Firebase ID token');

      const lessons = await ensureCourseLessons(course.id);
      const completedLessonIds = lessonProgress
        .filter((lp) => lp.courseId === course.id && lp.completed)
        .map((lp) => lp.lessonId);

      const data = await apiRequestJson<{
        error?: string;
        verified?: boolean;
        persistedByServer?: boolean;
        watchedSeconds?: number;
        watchedPercent?: number;
        awardedXp?: number;
        courseCompleted?: boolean;
        certificate?: Certificate | null;
      }>('/api/learning/complete-lesson', {
        method: 'POST',
        token,
        body: {
          itemType: 'course',
          certificateType: course.courseType === 'project' || course.id.startsWith('proj_') ? 'project' : 'course',
          courseId: course.id,
          courseTitle: course.title,
          creatorName: course.channelName,
          studentName: profile?.fullName || account?.displayName || firebaseUser.displayName || '',
          lessonId: lesson.id,
          durationSeconds: lesson.durationSeconds,
          watchedIntervals,
          requiredWatchPercent: course.requiredWatchPercent || platformSettings.requiredWatchPercent || 100,
          orderedLessons: lessons,
          alreadyCompletedLessonIds: completedLessonIds,
          xpPerLesson: platformSettings.xpPerLesson,
          xpPerCourse: platformSettings.xpPerCourse,
        },
      });

      if (!data.verified) {
        throw new Error(data.error || 'Lesson completion validation failed');
      }

      const now = new Date().toISOString();
      const progressId = `${firebaseUser.uid}_${lesson.id}`;
      const completedProgress: LessonProgress = {
        id: progressId,
        userId: firebaseUser.uid,
        courseId: course.id,
        lessonId: lesson.id,
        lastPositionSeconds: lesson.durationSeconds,
        watchedSeconds: data.watchedSeconds || lesson.durationSeconds,
        watchedPercent: data.watchedPercent || 100,
        completed: true,
        completedAt: now,
        updatedAt: now,
      };
      setLessonProgress((prev) => [...prev.filter((p) => p.id !== progressId), completedProgress]);

      const nextCompletedIds = Array.from(new Set([...completedLessonIds, lesson.id]));
      const availableCount = lessons.filter((l) => l.isAvailable).length || 1;
      const nextCourseProgress: CourseProgress = {
        id: `${firebaseUser.uid}_${course.id}`,
        userId: firebaseUser.uid,
        courseId: course.id,
        completedLessonIds: nextCompletedIds,
        totalLessons: availableCount,
        progressPercent: Math.min(100, Math.round((nextCompletedIds.length / availableCount) * 100)),
        completed: Boolean(data.courseCompleted),
        completedAt: data.courseCompleted ? now : undefined,
        updatedAt: now,
      };
      setCourseProgress((prev) => [...prev.filter((c) => c.id !== nextCourseProgress.id), nextCourseProgress]);

      if ((data.awardedXp || 0) > 0) {
        const tx: XpTransaction = {
          id: `${firebaseUser.uid}_${course.id}_${lesson.id}_xp`,
          userId: firebaseUser.uid,
          amount: data.awardedXp || 0,
          reason: data.courseCompleted ? 'course_completed' : 'lesson_completed',
          sourceId: `${course.id}:${lesson.id}`,
          description: `${course.title} — ${lesson.title}`,
          createdAt: now,
        };
        setXpTransactions((prev) => [tx, ...prev.filter((t) => t.id !== tx.id)]);
      }

      if (data.certificate) {
        setCertificates((prev) => {
          const next = mergeCertificates([data.certificate!], prev);
          writeCachedCertificates(firebaseUser.uid, next);
          return next;
        });
        void sendDesktopNotification(
          'SKILLIQ Certificate Issued',
          `Congratulations! You completed ${course.title}.`
        );
      }

      // Sync fallback writes (for admin testing without server IAM) & profile refresh in background
      // so the next lesson unlocks immediately without blocking the UI.
      const syncFallbackWrites = async () => {
        if (!data.persistedByServer && isAdmin) {
          try {
            const writes: Array<Promise<unknown>> = [
              setDoc(doc(db, 'lessonProgress', progressId), completedProgress, { merge: true }),
              setDoc(doc(db, 'courseProgress', nextCourseProgress.id), nextCourseProgress, { merge: true }),
            ];
            if (data.certificate) {
              writes.push(
                setDoc(doc(db, 'certificates', data.certificate.certificateId), data.certificate, { merge: true })
              );
            }
            if ((data.awardedXp || 0) > 0 && profile) {
              const nextXp = (profile.totalXp || 0) + (data.awardedXp || 0);
              const lvl = calculateLevelFromXp(nextXp);
              writes.push(
                setDoc(
                  doc(db, 'userProfiles', firebaseUser.uid),
                  {
                    totalXp: nextXp,
                    level: lvl.level,
                    completedCoursesCount: (profile.completedCoursesCount || 0) + (data.courseCompleted ? 1 : 0),
                    certificatesCount: (profile.certificatesCount || 0) + (data.certificate ? 1 : 0),
                    updatedAt: now,
                  },
                  { merge: true }
                )
              );
            }
            await Promise.all(writes);
          } catch {
            // ignore fallback failure
          }
        }
        await refreshProfileFromDb();
      };
      void syncFallbackWrites();

      return {
        awardedXp: data.awardedXp || 0,
        courseCompleted: Boolean(data.courseCompleted),
        certificate: data.certificate || null,
      };
    },
    [
      account?.displayName,
      ensureCourseLessons,
      firebaseUser,
      getIdToken,
      isAdmin,
      lessonProgress,
      platformSettings.xpPerCourse,
      platformSettings.xpPerLesson,
      platformSettings.requiredWatchPercent,
      profile,
      refreshProfileFromDb,
    ]
  );

  const toggleBookmark = useCallback(
    async (itemType: 'course' | 'masterclass', itemId: string) => {
      if (!firebaseUser) return;
      const existing = bookmarks.find((b) => b.itemType === itemType && b.itemId === itemId);
      const result = await toggleBookmarkDoc(firebaseUser.uid, itemType, itemId, Boolean(existing));
      if (!result) {
        setBookmarks((prev) => prev.filter((b) => !(b.itemType === itemType && b.itemId === itemId)));
      } else {
        setBookmarks((prev) => [result, ...prev]);
      }
    },
    [bookmarks, firebaseUser]
  );

  const markNotificationRead = useCallback(async (notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
    );
    await markNotificationReadDoc(notificationId);
  }, []);

  const latestPublishedCourses = useMemo(
    () =>
      courses
        .filter((c) => c.status === 'published')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 4),
    [courses]
  );

  const unseenFavoriteCoursesCount = useMemo(
    () =>
      bookmarks.filter(
        (b) => b.itemType === 'course' && seenFavorites[b.itemId] !== (b.createdAt || 'seen')
      ).length,
    [bookmarks, seenFavorites]
  );

  const unreadNotificationsCount = useMemo(() => {
    const unreadNotifs = notifications.filter((n) => !n.read).length;
    const unseenCourses = latestPublishedCourses.filter(
      (c) => seenCourseNotifs[c.id] !== (c.createdAt || 'seen')
    ).length;
    return unreadNotifs + unseenCourses;
  }, [latestPublishedCourses, notifications, seenCourseNotifs]);

  const unreadChatRoomsCount = useMemo(
    () => countUnreadChatRooms(chatRooms, firebaseUser?.uid || '', chatLastReadByRoom),
    [chatLastReadByRoom, chatRooms, firebaseUser?.uid]
  );

  const markChatRoomRead = useCallback(
    (roomId: string, readAtIso?: string) => {
      if (!roomId || !firebaseUser?.uid) return;
      const nowIso = new Date().toISOString();
      const targetMs = Math.max(
        Date.parse(nowIso) || 0,
        readAtIso ? Date.parse(readAtIso) || 0 : 0
      );
      const nextIso = new Date(targetMs).toISOString();
      setChatLastReadByRoom((prev) => {
        const prevMs = prev[roomId] ? Date.parse(prev[roomId]) || 0 : 0;
        if (prevMs >= targetMs) return prev;
        const next = { ...prev, [roomId]: nextIso };
        writeSeenRecord(chatLastReadKey, next);
        return next;
      });
    },
    [chatLastReadKey, firebaseUser?.uid]
  );

  const acknowledgeFavoriteCourses = useCallback(() => {
    setSeenFavorites((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const b of bookmarks) {
        if (b.itemType === 'course') {
          const marker = b.createdAt || 'seen';
          if (next[b.itemId] !== marker) {
            next[b.itemId] = marker;
            changed = true;
          }
        }
      }
      if (!changed) return prev;
      writeSeenRecord(seenFavoritesKey, next);
      return next;
    });
  }, [bookmarks, seenFavoritesKey]);

  const acknowledgeNotifications = useCallback(async () => {
    setSeenCourseNotifs((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const c of latestPublishedCourses) {
        const marker = c.createdAt || 'seen';
        if (next[c.id] !== marker) {
          next[c.id] = marker;
          changed = true;
        }
      }
      if (!changed) return prev;
      writeSeenRecord(seenCourseNotifsKey, next);
      return next;
    });

    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length > 0) {
      setNotifications((prev) => prev.map((n) => (n.read ? n : { ...n, read: true })));
      await Promise.allSettled(unreadIds.map((id) => markNotificationReadDoc(id)));
    }
  }, [latestPublishedCourses, notifications, seenCourseNotifsKey]);

  // -------------------------------------------------------------------------
  // Admin Actions
  // -------------------------------------------------------------------------
  const importYouTubePlaylist = useCallback(
    async (urlOrId: string, forceRefresh = false): Promise<YouTubePlaylistImportResult> => {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required');
      return apiRequestJson<YouTubePlaylistImportResult>('/api/youtube/playlist', {
        method: 'POST',
        token,
        body: { urlOrId, forceRefresh },
      });
    },
    [getIdToken]
  );

  const importYouTubeVideo = useCallback(
    async (urlOrId: string): Promise<YouTubeVideoImportResult> => {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required');
      return apiRequestJson<YouTubeVideoImportResult>('/api/youtube/video', {
        method: 'POST',
        token,
        body: { urlOrId },
      });
    },
    [getIdToken]
  );

  const publishImportedCourse = useCallback(
    async (course: Course, lessons: VideoLesson[], creator: CreatorChannel) => {
      const effectiveStatus = resolveEffectiveSaveStatus(
        role,
        course.status,
        platformSettings.requireAdminApprovalForPartners ?? true
      );
      const enrichedCourse: Course = {
        ...course,
        status: effectiveStatus,
        ...(isPartner && firebaseUser
          ? {
              submittedByUid: firebaseUser.uid,
              submittedByName: profile?.fullName || account?.displayName || firebaseUser.email || 'Partner',
              submittedByEmail: firebaseUser.email || '',
            }
          : {}),
      };
      await saveCourseWithLessons(enrichedCourse, lessons, creator);
      setCourses((prev) => [enrichedCourse, ...prev.filter((c) => c.id !== enrichedCourse.id)]);
      setCreators((prev) => [creator, ...prev.filter((c) => c.channelId !== creator.channelId)]);
      setLessonsByCourseId((prev) => ({ ...prev, [enrichedCourse.id]: lessons }));
      if (firebaseUser) {
        await writeAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
          action: `${isPartner ? 'Partner submitted' : 'Saved'} course (${effectiveStatus})`,
          targetType: 'course',
          targetId: enrichedCourse.id,
          details: `${enrichedCourse.title} (${lessons.length} lessons)`,
        });
      }
    },
    [account?.displayName, firebaseUser, isPartner, platformSettings.requireAdminApprovalForPartners, profile?.fullName, role]
  );

  const removeCourse = useCallback(
    async (course: Course) => {
      const lessons = await ensureCourseLessons(course.id);
      await deleteCourseAndLessons(course.id, lessons);
      const remainingCourses = courses.filter((c) => c.id !== course.id);
      setCourses(remainingCourses);
      setLessonsByCourseId((prev) => {
        if (!(course.id in prev)) return prev;
        const next = { ...prev };
        delete next[course.id];
        return next;
      });
      if (
        course.channelId &&
        !remainingCourses.some((c) => c.channelId === course.channelId) &&
        !masterclasses.some((m) => m.channelId === course.channelId)
      ) {
        setCreators((prev) => prev.filter((cr) => cr.channelId !== course.channelId));
        if (isAdmin) {
          await deleteCreatorDoc(course.channelId).catch(() => undefined);
        }
      }
      if (firebaseUser) {
        await writeAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
          action: 'Deleted course',
          targetType: 'course',
          targetId: course.id,
          details: course.title,
        });
      }
    },
    [courses, ensureCourseLessons, firebaseUser, isAdmin, masterclasses]
  );

  const publishMasterclass = useCallback(
    async (masterclass: Masterclass, creator: CreatorChannel) => {
      const effectiveStatus = resolveEffectiveSaveStatus(
        role,
        masterclass.status,
        platformSettings.requireAdminApprovalForPartners ?? true
      );
      const enrichedMc: Masterclass = {
        ...masterclass,
        status: effectiveStatus,
        ...(isPartner && firebaseUser
          ? {
              submittedByUid: firebaseUser.uid,
              submittedByName: profile?.fullName || account?.displayName || firebaseUser.email || 'Partner',
              submittedByEmail: firebaseUser.email || '',
            }
          : {}),
      };
      await saveMasterclassDoc(enrichedMc, creator);
      setMasterclasses((prev) => [enrichedMc, ...prev.filter((m) => m.id !== enrichedMc.id)]);
      setCreators((prev) => [creator, ...prev.filter((c) => c.channelId !== creator.channelId)]);
      if (firebaseUser) {
        await writeAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
          action: `${isPartner ? 'Partner submitted' : 'Saved'} masterclass (${effectiveStatus})`,
          targetType: 'masterclass',
          targetId: enrichedMc.id,
          details: enrichedMc.title,
        });
      }
    },
    [account?.displayName, firebaseUser, isPartner, platformSettings.requireAdminApprovalForPartners, profile?.fullName, role]
  );

  const reviewCatalogSubmission = useCallback(
    async (params: {
      itemType: 'course' | 'masterclass';
      id: string;
      decision: 'published' | 'rejected';
      reviewNote?: string;
    }) => {
      if (!firebaseUser || !isAdmin) return;
      const now = new Date().toISOString();
      const collectionName = params.itemType === 'course' ? 'courses' : 'masterclasses';
      const patch = {
        status: params.decision as PublishStatus,
        reviewedByUid: firebaseUser.uid,
        reviewedAt: now,
        updatedAt: now,
        ...(params.reviewNote?.trim() ? { reviewNote: params.reviewNote.trim().slice(0, 1000) } : {}),
      };
      await setDoc(doc(db, collectionName, params.id), patch, { merge: true });
      if (params.itemType === 'course') {
        setCourses((prev) => prev.map((c) => (c.id === params.id ? { ...c, ...patch } : c)));
      } else {
        setMasterclasses((prev) => prev.map((m) => (m.id === params.id ? { ...m, ...patch } : m)));
      }
      await writeAuditLog({
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: `Reviewed ${params.itemType} (${params.decision})`,
        targetType: params.itemType,
        targetId: params.id,
        details: params.reviewNote?.trim() || `Marked ${params.decision}`,
      });
    },
    [firebaseUser, isAdmin]
  );

  const removeMasterclass = useCallback(
    async (masterclass: Masterclass) => {
      await deleteMasterclassDoc(masterclass.id);
      const remainingMasterclasses = masterclasses.filter((m) => m.id !== masterclass.id);
      setMasterclasses(remainingMasterclasses);
      if (
        masterclass.channelId &&
        !courses.some((c) => c.channelId === masterclass.channelId) &&
        !remainingMasterclasses.some((m) => m.channelId === masterclass.channelId)
      ) {
        setCreators((prev) => prev.filter((cr) => cr.channelId !== masterclass.channelId));
        if (isAdmin) {
          await deleteCreatorDoc(masterclass.channelId).catch(() => undefined);
        }
      }
      if (firebaseUser) {
        await writeAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
          action: 'Deleted masterclass',
          targetType: 'masterclass',
          targetId: masterclass.id,
          details: masterclass.title,
        });
      }
    },
    [courses, firebaseUser, isAdmin, masterclasses]
  );

  const saveCreatorProfile = useCallback(
    async (creator: CreatorChannel) => {
      await saveCreatorDoc(creator);
      setCreators((prev) => [
        creator,
        ...prev.filter((c) => c.channelId !== creator.channelId),
      ]);
      if (firebaseUser) {
        await writeAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
          action: 'Saved creator profile',
          targetType: 'creator',
          targetId: creator.channelId,
          details: creator.channelName,
        });
      }
    },
    [firebaseUser]
  );

  const removeCreatorProfile = useCallback(
    async (channelId: string) => {
      await deleteCreatorDoc(channelId);
      setCreators((prev) => prev.filter((c) => c.channelId !== channelId));
      if (firebaseUser) {
        await writeAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
          action: 'Deleted creator profile',
          targetType: 'creator',
          targetId: channelId,
          details: channelId,
        });
      }
    },
    [firebaseUser]
  );

  const saveCategory = useCallback(
    async (category: Category) => {
      await saveCategoryDoc(category);
      setCategories((prev) => [...prev.filter((c) => c.id !== category.id), category]);
      if (firebaseUser) {
        await writeAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
          action: 'Saved category',
          targetType: 'category',
          targetId: category.id,
          details: category.name,
        });
      }
    },
    [firebaseUser]
  );

  const removeCategory = useCallback(
    async (categoryId: string) => {
      await deleteCategoryDoc(categoryId);
      setCategories((prev) => prev.filter((c) => c.id !== categoryId));
      if (firebaseUser) {
        await writeAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
          action: 'Deleted category',
          targetType: 'category',
          targetId: categoryId,
          details: categoryId,
        });
      }
    },
    [firebaseUser]
  );

  const updatePlatformSettings = useCallback(
    async (settings: PlatformSettings) => {
      await savePlatformSettingsDoc(settings);
      setPlatformSettings(settings);
      if (firebaseUser) {
        await writeAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: firebaseUser.email || '',
          action: 'Updated platform settings',
          targetType: 'platformSettings',
          targetId: 'global',
          details: `Watch ${settings.requiredWatchPercent}%, Lesson XP ${settings.xpPerLesson}`,
        });
      }
    },
    [firebaseUser]
  );

  const loadSampleDevFixtures = useCallback(async () => {
    for (const cat of DEV_FIXTURE_CATEGORIES) {
      await saveCategoryDoc(cat);
    }
    for (const course of DEV_FIXTURE_COURSES) {
      const creator =
        DEV_FIXTURE_CREATORS.find((c) => c.channelId === course.channelId) || DEV_FIXTURE_CREATORS[0];
      const lessons = DEV_FIXTURE_LESSONS.filter((l) => l.courseId === course.id);
      await saveCourseWithLessons(course, lessons, creator);
    }
    for (const mc of DEV_FIXTURE_MASTERCLASSES) {
      const creator =
        DEV_FIXTURE_CREATORS.find((c) => c.channelId === mc.channelId) || DEV_FIXTURE_CREATORS[1];
      await saveMasterclassDoc(mc, creator);
    }
    if (firebaseUser) {
      await writeAuditLog({
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'Loaded sample development fixtures',
        targetType: 'system',
        targetId: 'fixtures',
        details: 'Inserted clearly marked [Test Fixture] sample course & masterclass',
      });
    }
    await reloadCatalog();
  }, [firebaseUser, reloadCatalog]);

  const value = useMemo<PlatformContextValue>(
    () => ({
      categories,
      courses,
      masterclasses,
      creators,
      lessonsByCourseId,
      enrollments,
      lessonProgress,
      courseProgress,
      certificates,
      xpTransactions,
      achievements,
      bookmarks,
      notifications,
      lessonNotes,
      dailyStudyLog,
      platformSettings,
      publicProfiles,
      chatRooms,
      supportTickets,
      userUnlocks,
      unlockStatus,
      openDirectChat,
      isOnline,
      syncStatus,
      pendingSyncCount,
      syncNow,
      isLoadingCatalog,
      youtubeConfigured,
      catalogError,
      reloadCatalog,
      ensureCourseLessons,
      enrollInCourse,
      unenrollFromCourse,
      removedLearningCourseIds: effectiveRemovedLearningCourseIds,
      recordPlaybackPosition,
      recordMasterclassStudyTick,
      completeLesson,
      toggleBookmark,
      markNotificationRead,
      chatLastReadByRoom,
      unreadChatRoomsCount,
      markChatRoomRead,
      unseenFavoriteCoursesCount,
      unreadNotificationsCount,
      acknowledgeFavoriteCourses,
      acknowledgeNotifications,
      importYouTubePlaylist,
      importYouTubeVideo,
      publishImportedCourse,
      removeCourse,
      publishMasterclass,
      removeMasterclass,
      saveCreatorProfile,
      removeCreatorProfile,
      saveCategory,
      removeCategory,
      updatePlatformSettings,
      reviewCatalogSubmission,
      trackTelemetryMovement,
      loadSampleDevFixtures,
    }),
    [
      categories,
      courses,
      masterclasses,
      creators,
      lessonsByCourseId,
      enrollments,
      lessonProgress,
      courseProgress,
      certificates,
      xpTransactions,
      achievements,
      bookmarks,
      notifications,
      lessonNotes,
      dailyStudyLog,
      platformSettings,
      publicProfiles,
      chatRooms,
      supportTickets,
      userUnlocks,
      unlockStatus,
      openDirectChat,
      isOnline,
      syncStatus,
      pendingSyncCount,
      syncNow,
      isLoadingCatalog,
      youtubeConfigured,
      catalogError,
      reloadCatalog,
      ensureCourseLessons,
      enrollInCourse,
      unenrollFromCourse,
      effectiveRemovedLearningCourseIds,
      recordPlaybackPosition,
      recordMasterclassStudyTick,
      completeLesson,
      toggleBookmark,
      markNotificationRead,
      chatLastReadByRoom,
      unreadChatRoomsCount,
      markChatRoomRead,
      unseenFavoriteCoursesCount,
      unreadNotificationsCount,
      acknowledgeFavoriteCourses,
      acknowledgeNotifications,
      importYouTubePlaylist,
      importYouTubeVideo,
      publishImportedCourse,
      removeCourse,
      publishMasterclass,
      removeMasterclass,
      saveCreatorProfile,
      removeCreatorProfile,
      saveCategory,
      removeCategory,
      updatePlatformSettings,
      reviewCatalogSubmission,
      trackTelemetryMovement,
      loadSampleDevFixtures,
    ]
  );

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error('usePlatform must be used within PlatformProvider');
  return ctx;
}
