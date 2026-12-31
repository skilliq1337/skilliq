import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Query,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import { apiRequestJson } from './apiClient.ts';
import {
  enqueueRuntimeOfflineProgress,
  flushRuntimeOfflineProgressQueue,
  type FlushOfflineQueueResult,
} from './offlineProgressQueue.ts';
import { isProjectCourse } from '../shared/learning.ts';
import {
  MAX_CHAT_IMAGE_DATA_URL_LENGTH,
  SCREENSHOT_TTL_MS,
} from '../shared/chatMedia.ts';
import {
  sanitizeId as sharedSanitizeId,
  sanitizePlainText,
  stripUndefinedDeep as sharedStripUndefinedDeep,
} from '../shared/sanitize.ts';
import type {
  Achievement,
  AppNotification,
  AuditLog,
  Bookmark,
  Category,
  Certificate,
  ChatMessage,
  ChatRoom,
  ContactMessage,
  ContactMessageStatus,
  ContactMessageTopic,
  Course,
  CourseProgress,
  CreatorChannel,
  Enrollment,
  LessonNote,
  LessonProgress,
  Masterclass,
  PlatformSettings,
  PublicLearnerProfile,
  SupportTicket,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketReply,
  SupportTicketStatus,
  UserAccount,
  UserFeatureUnlocks,
  UserProfile,
  UserRole,
  UserTelemetry,
  VideoIssueReport,
  VideoIssueStatus,
  VideoLesson,
  XpTransaction,
} from '../shared/types.ts';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  requiredWatchPercent: 100,
  xpPerLesson: 50,
  xpPerCourse: 250,
  xpStreakBonus: 30,
  allowPublicCatalogPreview: true,
  requireAdminApprovalForPartners: true,
  allowNewRegistrations: true,
  maintenanceMode: false,
  maintenanceMessage: '',
  enableCommunityChat: true,
  enableSupportTickets: true,
  enableProjectsCertificates: true,
  strictSequentialUnlock: true,
  maxPlaybackSpeed: 2,
  minAppVersionDesktop: '',
  featuredAnnouncement: '',
  updatedAt: new Date().toISOString(),
};

export const stripUndefinedDeep = sharedStripUndefinedDeep;

function isClientOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

/**
 * When offline, Firestore's persistentLocalCache stores writes locally in IndexedDB
 * and resolves the Promise only after a server ACK. Deferring the await offline keeps
 * desktop UI responsive and lets Firestore auto-sync on reconnect.
 */
async function commitOfflineSafeWrite(op: Promise<unknown>, context: string): Promise<void> {
  if (!isClientOnline()) {
    void op.catch((err) => {
      console.warn(`Deferred offline Firestore write (${context}):`, err);
    });
    return;
  }
  await op;
}

async function getDocsWithCacheFallback(q: Query) {
  try {
    return await getDocs(q);
  } catch (err) {
    if (!isClientOnline()) {
      return await getDocsFromCache(q);
    }
    throw err;
  }
}

const LESSONS_CACHE_PREFIX = 'skilliq_lessons_cache_';

function readCachedLessons(courseId: string): VideoLesson[] {
  try {
    const raw = localStorage.getItem(`${LESSONS_CACHE_PREFIX}${sanitizeId(courseId)}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as VideoLesson[]) : [];
  } catch {
    return [];
  }
}

function writeCachedLessons(courseId: string, lessons: VideoLesson[]): void {
  try {
    localStorage.setItem(`${LESSONS_CACHE_PREFIX}${sanitizeId(courseId)}`, JSON.stringify(lessons));
  } catch {
    // ignore storage quota errors
  }
}

export const sanitizeId = sharedSanitizeId;

async function syncLessonPositionDirect(progress: LessonProgress): Promise<void> {
  const currentUser = auth.currentUser;
  const activeUid = currentUser?.uid;
  if (!currentUser || !activeUid || activeUid !== progress.userId) {
    throw new Error('auth/session-mismatch');
  }

  const token = await currentUser.getIdToken();
  if (!token) {
    throw new Error('auth/missing-token');
  }

  const serverResult = await apiRequestJson<{
    validated: boolean;
    persistedByServer?: boolean;
    normalizedProgress: LessonProgress;
  }>('/api/learning/sync-progress', {
    method: 'POST',
    token,
    body: {
      id: progress.id,
      userId: activeUid,
      courseId: progress.courseId,
      lessonId: progress.lessonId,
      lastPositionSeconds: progress.lastPositionSeconds,
      watchedSeconds: progress.watchedSeconds,
      watchedPercent: progress.watchedPercent,
      completed: false,
      updatedAt: progress.updatedAt,
    },
  });

  if (serverResult.persistedByServer) {
    return;
  }

  const normalized = serverResult.normalizedProgress;
  const ref = doc(db, 'lessonProgress', normalized.id);
  const existing = await getDoc(ref);
  if (!existing.exists()) {
    await setDoc(ref, {
      ...normalized,
      completed: false,
    });
  } else {
    const prev = existing.data() as Partial<LessonProgress>;
    await updateDoc(ref, {
      lastPositionSeconds: normalized.lastPositionSeconds,
      watchedSeconds: Math.max(Number(prev.watchedSeconds) || 0, normalized.watchedSeconds),
      watchedPercent: Math.max(Number(prev.watchedPercent) || 0, normalized.watchedPercent),
      updatedAt: normalized.updatedAt,
    });
  }
}

export async function queueOfflineProgress(progress: LessonProgress, uid?: string): Promise<void> {
  const targetUid = uid || auth.currentUser?.uid;
  if (!targetUid || progress.userId !== targetUid) return;
  await enqueueRuntimeOfflineProgress(targetUid, progress);
}

export async function flushOfflineProgressQueue(
  authenticatedUid?: string
): Promise<FlushOfflineQueueResult> {
  const uid = authenticatedUid || auth.currentUser?.uid || '';
  return flushRuntimeOfflineProgressQueue({
    uid,
    getCurrentUid: () => auth.currentUser?.uid,
    isOnline: () => (typeof navigator !== 'undefined' ? navigator.onLine : true),
    syncItem: syncLessonPositionDirect,
  });
}

export async function fetchCategories(): Promise<Category[]> {
  try {
    const snap = await getDocsWithCacheFallback(query(collection(db, 'categories'), orderBy('name', 'asc')));
    return snap.docs.map((d) => d.data() as Category);
  } catch (error) {
    if (!isClientOnline()) return [];
    handleFirestoreError(error, OperationType.LIST, 'categories');
  }
}

export async function fetchCreators(): Promise<CreatorChannel[]> {
  try {
    const snap = await getDocsWithCacheFallback(collection(db, 'creators'));
    return snap.docs.map((d) => d.data() as CreatorChannel);
  } catch (error) {
    if (!isClientOnline()) return [];
    handleFirestoreError(error, OperationType.LIST, 'creators');
  }
}

export async function fetchCourses(
  roleOrAdmin: boolean | UserRole = false,
  partnerUid?: string
): Promise<Course[]> {
  try {
    const mode: UserRole =
      typeof roleOrAdmin === 'boolean' ? (roleOrAdmin ? 'admin' : 'student') : roleOrAdmin;

    const mapDoc = (c: Course): Course => ({
      ...c,
      courseType: isProjectCourse(c) ? ('project' as const) : ('course' as const),
    });

    if (mode === 'admin') {
      const snap = await getDocsWithCacheFallback(query(collection(db, 'courses')));
      return snap.docs
        .map((d) => mapDoc(d.data() as Course))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    if (mode === 'partner' && partnerUid) {
      const [pubSnap, ownSnap] = await Promise.all([
        getDocsWithCacheFallback(query(collection(db, 'courses'), where('status', '==', 'published'))),
        getDocsWithCacheFallback(query(collection(db, 'courses'), where('submittedByUid', '==', partnerUid))),
      ]);
      const byId = new Map<string, Course>();
      for (const d of pubSnap.docs) {
        const mapped = mapDoc(d.data() as Course);
        byId.set(mapped.id, mapped);
      }
      for (const d of ownSnap.docs) {
        const mapped = mapDoc(d.data() as Course);
        byId.set(mapped.id, mapped);
      }
      return Array.from(byId.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }

    const snap = await getDocsWithCacheFallback(
      query(collection(db, 'courses'), where('status', '==', 'published'))
    );
    return snap.docs
      .map((d) => mapDoc(d.data() as Course))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    if (!isClientOnline()) return [];
    handleFirestoreError(error, OperationType.LIST, 'courses');
  }
}

export async function fetchCourseLessons(courseId: string): Promise<VideoLesson[]> {
  const q = query(collection(db, 'videos'), where('courseId', '==', courseId));
  try {
    const snap = await getDocsWithCacheFallback(q);
    const lessons = snap.docs
      .map((d) => d.data() as VideoLesson)
      .sort((a, b) => a.orderIndex - b.orderIndex);
    if (lessons.length > 0) {
      writeCachedLessons(courseId, lessons);
      return lessons;
    }
    if (!isClientOnline()) {
      return readCachedLessons(courseId);
    }
    return lessons;
  } catch (error) {
    if (!isClientOnline()) {
      try {
        const cachedSnap = await getDocsFromCache(q);
        const cachedDocs = cachedSnap.docs
          .map((d) => d.data() as VideoLesson)
          .sort((a, b) => a.orderIndex - b.orderIndex);
        if (cachedDocs.length > 0) return cachedDocs;
      } catch {
        // fall through to localStorage lesson cache
      }
      return readCachedLessons(courseId);
    }
    handleFirestoreError(error, OperationType.LIST, `videos?courseId=${courseId}`);
  }
}

export async function fetchMasterclasses(
  roleOrAdmin: boolean | UserRole = false,
  partnerUid?: string
): Promise<Masterclass[]> {
  try {
    const mode: UserRole =
      typeof roleOrAdmin === 'boolean' ? (roleOrAdmin ? 'admin' : 'student') : roleOrAdmin;

    if (mode === 'admin') {
      const snap = await getDocsWithCacheFallback(query(collection(db, 'masterclasses')));
      return snap.docs
        .map((d) => d.data() as Masterclass)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    if (mode === 'partner' && partnerUid) {
      const [pubSnap, ownSnap] = await Promise.all([
        getDocsWithCacheFallback(query(collection(db, 'masterclasses'), where('status', '==', 'published'))),
        getDocsWithCacheFallback(query(collection(db, 'masterclasses'), where('submittedByUid', '==', partnerUid))),
      ]);
      const byId = new Map<string, Masterclass>();
      for (const d of pubSnap.docs) {
        const mc = d.data() as Masterclass;
        byId.set(mc.id, mc);
      }
      for (const d of ownSnap.docs) {
        const mc = d.data() as Masterclass;
        byId.set(mc.id, mc);
      }
      return Array.from(byId.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }

    const snap = await getDocsWithCacheFallback(
      query(collection(db, 'masterclasses'), where('status', '==', 'published'))
    );
    return snap.docs
      .map((d) => d.data() as Masterclass)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    if (!isClientOnline()) return [];
    handleFirestoreError(error, OperationType.LIST, 'masterclasses');
  }
}

export function subscribeCategories(onUpdate: (categories: Category[]) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'categories'), orderBy('name', 'asc')),
    (snap) => {
      onUpdate(snap.docs.map((d) => d.data() as Category));
    },
    (error) => {
      console.warn('Categories real-time listener error:', error);
    }
  );
}

export function subscribeCreators(onUpdate: (creators: CreatorChannel[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'creators'),
    (snap) => {
      onUpdate(snap.docs.map((d) => d.data() as CreatorChannel));
    },
    (error) => {
      console.warn('Creators real-time listener error:', error);
    }
  );
}

export function subscribeCourses(
  role: UserRole,
  partnerUid: string | undefined,
  onUpdate: (courses: Course[]) => void
): Unsubscribe {
  const mapDoc = (c: Course): Course => ({
    ...c,
    courseType: isProjectCourse(c) ? ('project' as const) : ('course' as const),
  });

  const sortCourses = (items: Course[]) =>
    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (role === 'admin') {
    return onSnapshot(
      collection(db, 'courses'),
      (snap) => {
        onUpdate(sortCourses(snap.docs.map((d) => mapDoc(d.data() as Course))));
      },
      (error) => {
        console.warn('Admin courses listener error:', error);
      }
    );
  }

  if (role === 'partner' && partnerUid) {
    let pubDocs: Course[] = [];
    let ownDocs: Course[] = [];
    const emitMerged = () => {
      const byId = new Map<string, Course>();
      for (const item of pubDocs) byId.set(item.id, item);
      for (const item of ownDocs) byId.set(item.id, item);
      onUpdate(sortCourses(Array.from(byId.values())));
    };

    const unsubPub = onSnapshot(
      query(collection(db, 'courses'), where('status', '==', 'published')),
      (snap) => {
        pubDocs = snap.docs.map((d) => mapDoc(d.data() as Course));
        emitMerged();
      },
      (error) => {
        console.warn('Partner published courses listener error:', error);
      }
    );

    const unsubOwn = onSnapshot(
      query(collection(db, 'courses'), where('submittedByUid', '==', partnerUid)),
      (snap) => {
        ownDocs = snap.docs.map((d) => mapDoc(d.data() as Course));
        emitMerged();
      },
      (error) => {
        console.warn('Partner own courses listener error:', error);
      }
    );

    return () => {
      unsubPub();
      unsubOwn();
    };
  }

  return onSnapshot(
    query(collection(db, 'courses'), where('status', '==', 'published')),
    (snap) => {
      onUpdate(sortCourses(snap.docs.map((d) => mapDoc(d.data() as Course))));
    },
    (error) => {
      console.warn('Public courses listener error:', error);
    }
  );
}

export function subscribeMasterclasses(
  role: UserRole,
  partnerUid: string | undefined,
  onUpdate: (masterclasses: Masterclass[]) => void
): Unsubscribe {
  const sortMasterclasses = (items: Masterclass[]) =>
    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (role === 'admin') {
    return onSnapshot(
      collection(db, 'masterclasses'),
      (snap) => {
        onUpdate(sortMasterclasses(snap.docs.map((d) => d.data() as Masterclass)));
      },
      (error) => {
        console.warn('Admin masterclasses listener error:', error);
      }
    );
  }

  if (role === 'partner' && partnerUid) {
    let pubDocs: Masterclass[] = [];
    let ownDocs: Masterclass[] = [];
    const emitMerged = () => {
      const byId = new Map<string, Masterclass>();
      for (const item of pubDocs) byId.set(item.id, item);
      for (const item of ownDocs) byId.set(item.id, item);
      onUpdate(sortMasterclasses(Array.from(byId.values())));
    };

    const unsubPub = onSnapshot(
      query(collection(db, 'masterclasses'), where('status', '==', 'published')),
      (snap) => {
        pubDocs = snap.docs.map((d) => d.data() as Masterclass);
        emitMerged();
      },
      (error) => {
        console.warn('Partner published masterclasses listener error:', error);
      }
    );

    const unsubOwn = onSnapshot(
      query(collection(db, 'masterclasses'), where('submittedByUid', '==', partnerUid)),
      (snap) => {
        ownDocs = snap.docs.map((d) => d.data() as Masterclass);
        emitMerged();
      },
      (error) => {
        console.warn('Partner own masterclasses listener error:', error);
      }
    );

    return () => {
      unsubPub();
      unsubOwn();
    };
  }

  return onSnapshot(
    query(collection(db, 'masterclasses'), where('status', '==', 'published')),
    (snap) => {
      onUpdate(sortMasterclasses(snap.docs.map((d) => d.data() as Masterclass)));
    },
    (error) => {
      console.warn('Public masterclasses listener error:', error);
    }
  );
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  const settingsRef = doc(db, 'platformSettings', 'global');
  try {
    const snap = await getDoc(settingsRef);
    if (snap.exists()) {
      return {
        ...DEFAULT_PLATFORM_SETTINGS,
        ...(snap.data() as Partial<PlatformSettings>),
      };
    }
    return DEFAULT_PLATFORM_SETTINGS;
  } catch {
    try {
      const cached = await getDocFromCache(settingsRef);
      if (cached.exists()) {
        return {
          ...DEFAULT_PLATFORM_SETTINGS,
          ...(cached.data() as Partial<PlatformSettings>),
        };
      }
    } catch {
      // ignore missing cache
    }
    return DEFAULT_PLATFORM_SETTINGS;
  }
}

export async function fetchUserLearningState(uid: string): Promise<{
  enrollments: Enrollment[];
  lessonProgress: LessonProgress[];
  courseProgress: CourseProgress[];
  certificates: Certificate[];
  xpTransactions: XpTransaction[];
  achievements: Achievement[];
  bookmarks: Bookmark[];
  notifications: AppNotification[];
  lessonNotes: LessonNote[];
}> {
  const emptySnap = { docs: [] as Array<{ data: () => unknown }> };
  const safeGet = (q: Query) => getDocsWithCacheFallback(q).catch(() => emptySnap);

  const [
    enrollSnap,
    lpSnap,
    cpSnap,
    certSnap,
    xpSnap,
    achSnap,
    bmSnap,
    notifSnap,
    notesSnap,
  ] = await Promise.all([
    safeGet(query(collection(db, 'enrollments'), where('userId', '==', uid))),
    safeGet(query(collection(db, 'lessonProgress'), where('userId', '==', uid))),
    safeGet(query(collection(db, 'courseProgress'), where('userId', '==', uid))),
    safeGet(query(collection(db, 'certificates'), where('userId', '==', uid))),
    safeGet(query(collection(db, 'xpTransactions'), where('userId', '==', uid), limit(50))),
    safeGet(query(collection(db, 'achievements'), where('userId', '==', uid))),
    safeGet(query(collection(db, 'bookmarks'), where('userId', '==', uid))),
    safeGet(query(collection(db, 'notifications'), where('userId', '==', uid), limit(30))),
    safeGet(query(collection(db, 'lessonNotes'), where('userId', '==', uid))),
  ]);

  return {
    enrollments: enrollSnap.docs.map((d) => d.data() as Enrollment),
    lessonProgress: lpSnap.docs.map((d) => d.data() as LessonProgress),
    courseProgress: cpSnap.docs.map((d) => d.data() as CourseProgress),
    certificates: certSnap.docs.map((d) => d.data() as Certificate),
    xpTransactions: xpSnap.docs.map((d) => d.data() as XpTransaction),
    achievements: achSnap.docs.map((d) => d.data() as Achievement),
    bookmarks: bmSnap.docs.map((d) => d.data() as Bookmark),
    notifications: notifSnap.docs.map((d) => d.data() as AppNotification),
    lessonNotes: notesSnap.docs.map((d) => d.data() as LessonNote),
  };
}

export function subscribeUserLearningState(
  uid: string,
  handlers: {
    onEnrollments: (items: Enrollment[]) => void;
    onLessonProgress: (items: LessonProgress[]) => void;
    onCourseProgress: (items: CourseProgress[]) => void;
    onCertificates: (items: Certificate[]) => void;
    onXpTransactions: (items: XpTransaction[]) => void;
    onAchievements: (items: Achievement[]) => void;
    onBookmarks: (items: Bookmark[]) => void;
    onLessonNotes: (items: LessonNote[]) => void;
  }
): Unsubscribe {
  const unsubs: Unsubscribe[] = [
    onSnapshot(
      query(collection(db, 'enrollments'), where('userId', '==', uid)),
      (snap) => {
        if (snap.empty && snap.metadata.fromCache) return;
        handlers.onEnrollments(snap.docs.map((d) => d.data() as Enrollment));
      },
      (err) => console.warn('Enrollments live sync error:', err)
    ),
    onSnapshot(
      query(collection(db, 'lessonProgress'), where('userId', '==', uid)),
      (snap) => {
        if (snap.empty && snap.metadata.fromCache) return;
        handlers.onLessonProgress(snap.docs.map((d) => d.data() as LessonProgress));
      },
      (err) => console.warn('Lesson progress live sync error:', err)
    ),
    onSnapshot(
      query(collection(db, 'courseProgress'), where('userId', '==', uid)),
      (snap) => {
        if (snap.empty && snap.metadata.fromCache) return;
        handlers.onCourseProgress(snap.docs.map((d) => d.data() as CourseProgress));
      },
      (err) => console.warn('Course progress live sync error:', err)
    ),
    onSnapshot(
      query(collection(db, 'certificates'), where('userId', '==', uid)),
      (snap) => {
        if (snap.empty && snap.metadata.fromCache) return;
        handlers.onCertificates(snap.docs.map((d) => d.data() as Certificate));
      },
      (err) => console.warn('Certificates live sync error:', err)
    ),
    onSnapshot(
      query(collection(db, 'xpTransactions'), where('userId', '==', uid), limit(50)),
      (snap) => {
        if (snap.empty && snap.metadata.fromCache) return;
        handlers.onXpTransactions(snap.docs.map((d) => d.data() as XpTransaction));
      },
      (err) => console.warn('XP live sync error:', err)
    ),
    onSnapshot(
      query(collection(db, 'achievements'), where('userId', '==', uid)),
      (snap) => {
        if (snap.empty && snap.metadata.fromCache) return;
        handlers.onAchievements(snap.docs.map((d) => d.data() as Achievement));
      },
      (err) => console.warn('Achievements live sync error:', err)
    ),
    onSnapshot(
      query(collection(db, 'bookmarks'), where('userId', '==', uid)),
      (snap) => {
        if (snap.empty && snap.metadata.fromCache) return;
        handlers.onBookmarks(snap.docs.map((d) => d.data() as Bookmark));
      },
      (err) => console.warn('Bookmarks live sync error:', err)
    ),
    onSnapshot(
      query(collection(db, 'lessonNotes'), where('userId', '==', uid)),
      (snap) => {
        if (snap.empty && snap.metadata.fromCache) return;
        handlers.onLessonNotes(snap.docs.map((d) => d.data() as LessonNote));
      },
      (err) => console.warn('Lesson notes live sync error:', err)
    ),
  ];

  return () => {
    unsubs.forEach((fn) => fn());
  };
}

export async function enrollStudentInCourse(
  uid: string,
  courseId: string,
  firstLessonId?: string
): Promise<Enrollment> {
  const id = sanitizeId(`${uid}_${courseId}`);
  const now = new Date().toISOString();
  const enrollment: Enrollment = {
    id,
    userId: uid,
    courseId,
    enrolledAt: now,
    lastAccessedAt: now,
    currentLessonId: firstLessonId,
  };
  try {
    await commitOfflineSafeWrite(
      setDoc(doc(db, 'enrollments', id), enrollment, { merge: true }),
      `enrollments/${id}`
    );
    return enrollment;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `enrollments/${id}`);
  }
}

export async function deleteEnrollmentDoc(uid: string, courseId: string): Promise<void> {
  const id = sanitizeId(`${uid}_${courseId}`);
  try {
    await commitOfflineSafeWrite(deleteDoc(doc(db, 'enrollments', id)), `enrollments/${id}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `enrollments/${id}`);
  }
}

export async function updateEnrollmentAccess(
  uid: string,
  courseId: string,
  currentLessonId: string
): Promise<void> {
  const id = sanitizeId(`${uid}_${courseId}`);
  try {
    await commitOfflineSafeWrite(
      updateDoc(doc(db, 'enrollments', id), {
        lastAccessedAt: new Date().toISOString(),
        currentLessonId,
      }),
      `enrollments/${id}`
    );
  } catch {
    // non-fatal if not enrolled yet
  }
}

export async function upsertLessonPosition(progress: LessonProgress): Promise<void> {
  const activeUid = auth.currentUser?.uid;
  if (!activeUid || activeUid !== progress.userId) return;
  if (!navigator.onLine) {
    await queueOfflineProgress(progress, activeUid);
    return;
  }
  try {
    await syncLessonPositionDirect(progress);
  } catch (error) {
    await queueOfflineProgress(progress, activeUid);
    console.warn('Queued lesson progress locally after write failure:', error);
  }
}

export async function toggleBookmarkDoc(
  uid: string,
  itemType: 'course' | 'masterclass',
  itemId: string,
  currentlyBookmarked: boolean
): Promise<Bookmark | null> {
  const id = sanitizeId(`${uid}_${itemType}_${itemId}`);
  try {
    if (currentlyBookmarked) {
      await commitOfflineSafeWrite(deleteDoc(doc(db, 'bookmarks', id)), `bookmarks/${id}`);
      return null;
    }
    const bookmark: Bookmark = {
      id,
      userId: uid,
      itemType,
      itemId,
      createdAt: new Date().toISOString(),
    };
    await commitOfflineSafeWrite(setDoc(doc(db, 'bookmarks', id), bookmark), `bookmarks/${id}`);
    return bookmark;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `bookmarks/${id}`);
  }
}

export async function markNotificationReadDoc(notificationId: string): Promise<void> {
  try {
    await commitOfflineSafeWrite(
      updateDoc(doc(db, 'notifications', notificationId), { read: true }),
      `notifications/${notificationId}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function verifyCertificateById(certificateId: string): Promise<Certificate | null> {
  const clean = sanitizeId(certificateId.trim());
  if (!clean) return null;
  try {
    const snap = await getDoc(doc(db, 'certificates', clean));
    return snap.exists() ? (snap.data() as Certificate) : null;
  } catch {
    return null;
  }
}

// -------------------------------------------------------------------------
// Smart Notes & Video Issue Reports
// -------------------------------------------------------------------------
export async function fetchUserLessonNotes(uid: string, courseId: string): Promise<LessonNote[]> {
  try {
    const q = query(
      collection(db, 'lessonNotes'),
      where('userId', '==', uid),
      where('courseId', '==', courseId)
    );
    const snap = await getDocsWithCacheFallback(q);
    return snap.docs
      .map((d) => d.data() as LessonNote)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch {
    return [];
  }
}

export async function saveLessonNoteDoc(note: LessonNote): Promise<void> {
  try {
    await commitOfflineSafeWrite(
      setDoc(doc(db, 'lessonNotes', note.id), note, { merge: true }),
      `lessonNotes/${note.id}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `lessonNotes/${note.id}`);
  }
}

export async function deleteLessonNoteDoc(noteId: string): Promise<void> {
  try {
    await commitOfflineSafeWrite(deleteDoc(doc(db, 'lessonNotes', noteId)), `lessonNotes/${noteId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `lessonNotes/${noteId}`);
  }
}

export async function submitVideoReportDoc(report: VideoIssueReport): Promise<void> {
  try {
    await setDoc(doc(db, 'videoReports', report.id), report);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `videoReports/${report.id}`);
  }
}

// -------------------------------------------------------------------------
// Admin Operations (protected by Firestore Rules + Admin auth)
// -------------------------------------------------------------------------
export async function writeAuditLog(entry: Omit<AuditLog, 'id' | 'createdAt'>): Promise<void> {
  const id = sanitizeId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      ...entry,
      id,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.warn('Audit log write skipped:', error);
  }
}

export async function saveCategoryDoc(category: Category): Promise<void> {
  try {
    const clean = stripUndefinedDeep({ ...category });
    await setDoc(doc(db, 'categories', category.id), clean, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `categories/${category.id}`);
  }
}

export async function deleteCategoryDoc(categoryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function saveCourseWithLessons(
  course: Course,
  lessons: VideoLesson[],
  creator: CreatorChannel
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'creators', creator.channelId), stripUndefinedDeep({ ...creator }), {
      merge: true,
    });
    batch.set(
      doc(db, 'playlists', course.playlistId),
      {
        playlistId: course.playlistId,
        title: course.title,
        description: course.description.slice(0, 2000),
        channelId: creator.channelId,
        itemCount: lessons.length,
        syncedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    const firestoreCourse = stripUndefinedDeep({
      ...course,
      courseType: isProjectCourse(course) ? ('project' as const) : ('course' as const),
    });
    batch.set(doc(db, 'courses', course.id), firestoreCourse, { merge: true });
    for (const lesson of lessons) {
      batch.set(doc(db, 'videos', lesson.id), stripUndefinedDeep({ ...lesson }), { merge: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `courses/${course.id}`);
  }
}

export async function deleteCourseAndLessons(courseId: string, lessons: VideoLesson[]): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'courses', courseId));
    for (const lesson of lessons) {
      batch.delete(doc(db, 'videos', lesson.id));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `courses/${courseId}`);
  }
}

export async function saveMasterclassDoc(
  masterclass: Masterclass,
  creator: CreatorChannel
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'creators', creator.channelId), stripUndefinedDeep({ ...creator }), {
      merge: true,
    });
    batch.set(
      doc(db, 'masterclasses', masterclass.id),
      stripUndefinedDeep({
        ...masterclass,
        issuesCertificate: false,
      }),
      { merge: true }
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `masterclasses/${masterclass.id}`);
  }
}

export async function deleteMasterclassDoc(masterclassId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'masterclasses', masterclassId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `masterclasses/${masterclassId}`);
  }
}

export async function saveCreatorDoc(creator: CreatorChannel): Promise<void> {
  const safeId = sanitizeId(creator.channelId);
  if (!safeId) throw new Error('Invalid channelId');
  try {
    const clean = stripUndefinedDeep({
      ...creator,
      channelId: safeId,
      channelName: creator.channelName.trim().slice(0, 160),
      channelUrl: creator.channelUrl.trim().slice(0, 256),
      syncedAt: creator.syncedAt || new Date().toISOString(),
    });
    await setDoc(doc(db, 'creators', safeId), clean, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `creators/${safeId}`);
  }
}

export async function deleteCreatorDoc(channelId: string): Promise<void> {
  if (!channelId) return;
  try {
    await deleteDoc(doc(db, 'creators', channelId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `creators/${channelId}`);
  }
}

export async function savePlatformSettingsDoc(settings: PlatformSettings): Promise<void> {
  try {
    await setDoc(doc(db, 'platformSettings', 'global'), stripUndefinedDeep({ ...settings }), {
      merge: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platformSettings/global');
  }
}

export async function upsertUserTelemetryDoc(telemetry: UserTelemetry): Promise<void> {
  if (!isClientOnline()) return;
  try {
    const clean = stripUndefinedDeep({ ...telemetry });
    await setDoc(doc(db, 'userTelemetry', telemetry.uid), clean, { merge: true });
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    if (code === 'permission-denied' && telemetry.platformVersions) {
      try {
        const { platformVersions: _omitted, ...legacyPayload } = telemetry;
        void _omitted;
        await setDoc(
          doc(db, 'userTelemetry', telemetry.uid),
          stripUndefinedDeep({ ...legacyPayload }),
          { merge: true }
        );
        return;
      } catch (retryErr) {
        console.warn('User telemetry legacy retry skipped:', retryErr);
        return;
      }
    }
    console.warn('User telemetry sync skipped:', error);
  }
}

export async function fetchUserTelemetryDoc(uid: string): Promise<UserTelemetry | null> {
  try {
    const snap = await getDoc(doc(db, 'userTelemetry', uid));
    return snap.exists() ? (snap.data() as UserTelemetry) : null;
  } catch {
    return null;
  }
}

export async function sendAdminPushNotification(params: {
  recipientUids: string[];
  title: string;
  body: string;
  kind?: AppNotification['kind'];
  targetPlatform?: AppNotification['targetPlatform'];
}): Promise<{ sentCount: number }> {
  const uniqueUids = Array.from(new Set(params.recipientUids.map((u) => u.trim()).filter(Boolean)));
  const cleanTitle = sanitizePlainText(params.title, 120);
  const cleanBody = sanitizePlainText(params.body, 600);
  if (uniqueUids.length === 0 || !cleanTitle || !cleanBody) {
    throw new Error('Select at least one recipient and enter both a title and message.');
  }

  const now = new Date().toISOString();
  const stamp = Date.now();
  const chunkSize = 400;
  let sentCount = 0;

  for (let i = 0; i < uniqueUids.length; i += chunkSize) {
    const chunk = uniqueUids.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const uid of chunk) {
      const suffix = Math.random().toString(36).slice(2, 7);
      const id = sanitizeId(`admin_${stamp}_${suffix}_${uid.slice(0, 8)}`);
      const payload: AppNotification = {
        id,
        userId: uid,
        title: cleanTitle,
        body: cleanBody,
        read: false,
        createdAt: now,
        kind: params.kind || 'announcement',
        targetPlatform: params.targetPlatform || 'all',
        sentByAdmin: true,
      };
      batch.set(doc(db, 'notifications', id), stripUndefinedDeep({ ...payload }));
    }
    await batch.commit();
    sentCount += chunk.length;
  }

  return { sentCount };
}

export function subscribeUserNotifications(
  uid: string,
  onUpdate: (items: AppNotification[]) => void
): Unsubscribe {
  const q = query(collection(db, 'notifications'), where('userId', '==', uid), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as AppNotification)
        .sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0));
      onUpdate(items);
    },
    (err) => console.warn('Notifications subscription skipped:', err)
  );
}

export async function fetchAdminDashboardData(): Promise<{
  students: UserAccount[];
  profiles: UserProfile[];
  certificates: Certificate[];
  auditLogs: AuditLog[];
  reports: VideoIssueReport[];
  telemetries: UserTelemetry[];
  enrollments: Enrollment[];
  courseProgress: CourseProgress[];
  lessonProgress: LessonProgress[];
}> {
  const [
    usersSnap,
    profilesSnap,
    certsSnap,
    logsSnap,
    reportsSnap,
    telemetrySnap,
    enrollSnap,
    cpSnap,
    lpSnap,
  ] = await Promise.all([
    getDocs(query(collection(db, 'users'), limit(200))),
    getDocs(query(collection(db, 'userProfiles'), limit(200))),
    getDocs(query(collection(db, 'certificates'), orderBy('issuedAt', 'desc'), limit(200))),
    getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(120))),
    getDocs(query(collection(db, 'videoReports'), orderBy('createdAt', 'desc'), limit(200))),
    getDocs(query(collection(db, 'userTelemetry'), limit(200))).catch(() => null),
    getDocs(query(collection(db, 'enrollments'), limit(350))).catch(() => null),
    getDocs(query(collection(db, 'courseProgress'), limit(350))).catch(() => null),
    getDocs(query(collection(db, 'lessonProgress'), limit(450))).catch(() => null),
  ]);

  return {
    students: usersSnap.docs.map((d) => d.data() as UserAccount),
    profiles: profilesSnap.docs.map((d) => d.data() as UserProfile),
    certificates: certsSnap.docs.map((d) => d.data() as Certificate),
    auditLogs: logsSnap.docs.map((d) => d.data() as AuditLog),
    reports: reportsSnap.docs.map((d) => d.data() as VideoIssueReport),
    telemetries: telemetrySnap ? telemetrySnap.docs.map((d) => d.data() as UserTelemetry) : [],
    enrollments: enrollSnap ? enrollSnap.docs.map((d) => d.data() as Enrollment) : [],
    courseProgress: cpSnap ? cpSnap.docs.map((d) => d.data() as CourseProgress) : [],
    lessonProgress: lpSnap ? lpSnap.docs.map((d) => d.data() as LessonProgress) : [],
  };
}

export async function updateVideoReportDoc(
  reportId: string,
  status: VideoIssueStatus,
  adminNote?: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'videoReports', reportId), {
      status,
      ...(typeof adminNote === 'string' ? { adminNote: adminNote.slice(0, 1000) } : {}),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `videoReports/${reportId}`);
  }
}

export async function deleteVideoReportDoc(reportId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'videoReports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `videoReports/${reportId}`);
  }
}

// -------------------------------------------------------------------------
// Public Peer Directory, Real-Time Peer/Group Chat & Admin Support Tickets
// -------------------------------------------------------------------------
export async function syncPublicLearnerProfileDoc(
  publicProfile: PublicLearnerProfile
): Promise<void> {
  try {
    // Full replacement (no merge) guarantees fields toggled to hidden are removed server-side.
    await setDoc(doc(db, 'publicProfiles', publicProfile.uid), publicProfile);
  } catch (error) {
    console.warn('Public learner profile sync skipped:', error);
  }
}

export function subscribePublicLearnerProfiles(
  onUpdate: (profiles: PublicLearnerProfile[]) => void
): Unsubscribe {
  const q = query(collection(db, 'publicProfiles'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PublicLearnerProfile)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onUpdate(list);
    },
    (err) => {
      console.warn('Unable to subscribe public learner profiles:', err);
    }
  );
}

export function subscribeUserChatRooms(
  uid: string,
  onUpdate: (rooms: ChatRoom[]) => void
): Unsubscribe {
  const q = query(collection(db, 'chatRooms'), where('participantIds', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as ChatRoom)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onUpdate(list);
    },
    (err) => {
      console.warn('Unable to subscribe chat rooms:', err);
    }
  );
}

function sanitizeChatText(raw: string, maxLength: number): string {
  // Strip ASCII control characters (except newline and tab) and bidirectional override spoofing chars
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim()
    .slice(0, maxLength);
}

function sanitizeChatAvatarUrl(raw: string | undefined): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 118000) return undefined;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  if (/^https:\/\/[^\s]+$/.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') return parsed.toString();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export async function createOrOpenDirectChatRoom(params: {
  currentUser: { uid: string; fullName: string };
  peer: { uid: string; fullName: string };
}): Promise<ChatRoom> {
  const { currentUser, peer } = params;
  if (!currentUser.uid || !peer.uid || currentUser.uid === peer.uid) {
    throw new Error('Select a different learner to start a direct conversation.');
  }
  const sortedIds = [currentUser.uid, peer.uid].sort();
  const roomId = sanitizeId(`dm_${sortedIds[0]}_${sortedIds[1]}`);
  const ref = doc(db, 'chatRooms', roomId);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return existingSnap.data() as ChatRoom;
    }
  } catch {
    // Non-existent DM rooms deny `get` for privacy; proceed to verified creation
  }

  // Verify the recipient allows direct messages before creating the room
  const peerProfileSnap = await getDoc(doc(db, 'publicProfiles', peer.uid));
  const peerPrivacy = peerProfileSnap.exists()
    ? (peerProfileSnap.data() as PublicLearnerProfile).privacy
    : undefined;
  if (!peerProfileSnap.exists() || peerPrivacy?.allowDirectMessages !== true) {
    throw new Error('Direct messages are disabled by this learner.');
  }

  const now = new Date().toISOString();
  const safeCurrentName = sanitizeChatText(currentUser.fullName, 120) || 'Student';
  const safePeerName = sanitizeChatText(peer.fullName, 120) || 'Student';
  const room: ChatRoom = {
    id: roomId,
    type: 'direct',
    name: `${safeCurrentName} & ${safePeerName}`.slice(0, 120),
    participantIds: sortedIds,
    participantNames: {
      [currentUser.uid]: safeCurrentName,
      [peer.uid]: safePeerName,
    },
    createdBy: currentUser.uid,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(ref, room);
    return room;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `chatRooms/${roomId}`);
  }
}

export async function createGroupChatRoom(params: {
  creatorUid: string;
  creatorName: string;
  name: string;
  description?: string;
  members: Array<{ uid: string; fullName: string }>;
}): Promise<ChatRoom> {
  const { creatorUid, creatorName, name, description, members } = params;
  const roomId = sanitizeId(`grp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const now = new Date().toISOString();

  const participantMap = new Map<string, string>();
  participantMap.set(creatorUid, sanitizeChatText(creatorName, 120) || 'Student');
  for (const m of members) {
    if (m.uid && m.uid !== creatorUid) {
      participantMap.set(m.uid, sanitizeChatText(m.fullName || 'Student', 120) || 'Student');
    }
  }

  const participantIds = Array.from(participantMap.keys()).slice(0, 50);
  if (participantIds.length < 2) {
    throw new Error('Select at least one peer to create a group conversation.');
  }

  const participantNames: Record<string, string> = {};
  for (const pid of participantIds) {
    participantNames[pid] = participantMap.get(pid) || 'Student';
  }

  const cleanDesc = description ? sanitizeChatText(description, 500) : '';
  const room: ChatRoom = {
    id: roomId,
    type: 'group',
    name: sanitizeChatText(name, 120) || 'Study Group',
    ...(cleanDesc ? { description: cleanDesc } : {}),
    participantIds,
    participantNames,
    createdBy: creatorUid,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(doc(db, 'chatRooms', roomId), room);
    return room;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `chatRooms/${roomId}`);
  }
}

export async function addMembersToGroupChatRoom(
  room: ChatRoom,
  actorUid: string,
  newMembers: Array<{ uid: string; fullName: string }>
): Promise<void> {
  if (room.type !== 'group' || room.createdBy !== actorUid) {
    throw new Error('Only the group creator can add members.');
  }
  const nextNames: Record<string, string> = { ...(room.participantNames || {}) };
  const nextIds = new Set<string>(room.participantIds);
  for (const m of newMembers) {
    if (m.uid && nextIds.size < 50) {
      nextIds.add(m.uid);
      nextNames[m.uid] = sanitizeChatText(m.fullName || 'Student', 120) || 'Student';
    }
  }
  try {
    await updateDoc(doc(db, 'chatRooms', room.id), {
      participantIds: Array.from(nextIds),
      participantNames: nextNames,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chatRooms/${room.id}`);
  }
}

export async function removeMemberFromGroupChatRoom(
  room: ChatRoom,
  actorUid: string,
  targetUid: string
): Promise<void> {
  if (room.type !== 'group' || room.createdBy !== actorUid) {
    throw new Error('Only the group creator can remove members.');
  }
  if (targetUid === room.createdBy) {
    throw new Error('The group creator cannot be removed from the group.');
  }
  const remaining = room.participantIds.filter((id) => id !== targetUid);
  if (remaining.length < 2) {
    throw new Error('A group must have at least 2 members. Delete the group instead.');
  }
  const nextNames: Record<string, string> = { ...(room.participantNames || {}) };
  delete nextNames[targetUid];
  try {
    await updateDoc(doc(db, 'chatRooms', room.id), {
      participantIds: remaining,
      participantNames: nextNames,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chatRooms/${room.id}`);
  }
}

export async function deleteGroupChatRoom(room: ChatRoom, actorUid: string): Promise<void> {
  if (room.type !== 'group' || room.createdBy !== actorUid) {
    throw new Error('Only the group creator can delete this group.');
  }
  try {
    await deleteDoc(doc(db, 'chatRooms', room.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `chatRooms/${room.id}`);
  }
}

export async function leaveGroupChatRoom(room: ChatRoom, uid: string): Promise<void> {
  if (room.type !== 'group') {
    throw new Error('Only group conversations can be left.');
  }
  const remaining = room.participantIds.filter((id) => id !== uid);
  try {
    if (room.createdBy === uid) {
      await deleteDoc(doc(db, 'chatRooms', room.id));
      return;
    }
    if (remaining.length < 1) {
      await deleteDoc(doc(db, 'chatRooms', room.id));
      return;
    }
    const nextNames: Record<string, string> = { ...(room.participantNames || {}) };
    delete nextNames[uid];
    await updateDoc(doc(db, 'chatRooms', room.id), {
      participantIds: remaining,
      participantNames: nextNames,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chatRooms/${room.id}`);
  }
}

export function subscribeChatRoomMessages(
  roomId: string,
  onUpdate: (messages: ChatMessage[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  // Keep only the single equality filter matching security rules so Firestore
  // never requires a composite index for `(roomId, createdAt)`.
  const q = query(
    collection(db, 'chatRooms', roomId, 'messages'),
    where('roomId', '==', roomId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const sorted = snap.docs
        .map((d) => d.data() as ChatMessage)
        .sort((a, b) => {
          const ta = Date.parse(a.createdAt || '') || 0;
          const tb = Date.parse(b.createdAt || '') || 0;
          if (ta !== tb) return ta - tb;
          return (a.id || '').localeCompare(b.id || '');
        })
        .slice(-200);
      onUpdate(sorted);
    },
    (err) => {
      console.warn(`Unable to subscribe messages for ${roomId}:`, err);
      if (onError) onError(err);
    }
  );
}

export async function sendChatMessageDoc(params: {
  roomId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string;
  text: string;
  attachment?: {
    dataUrl: string;
    mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  };
}): Promise<void> {
  const { roomId, senderId, senderName, senderAvatarUrl, text, attachment } = params;
  const cleanText = sanitizeChatText(text, 2000);
  const validAttachment =
    attachment &&
    /^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=]+$/.test(attachment.dataUrl) &&
    attachment.dataUrl.length <= MAX_CHAT_IMAGE_DATA_URL_LENGTH
      ? attachment
      : undefined;

  if (!cleanText && !validAttachment) return;

  const msgId = sanitizeId(`msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const expiresAtMs = nowMs + SCREENSHOT_TTL_MS;
  const expiresAt = new Date(expiresAtMs).toISOString();
  const safeName = sanitizeChatText(senderName, 120) || 'Student';
  const safeAvatar = sanitizeChatAvatarUrl(senderAvatarUrl);
  const msg: ChatMessage = {
    id: msgId,
    roomId,
    senderId,
    senderName: safeName,
    ...(safeAvatar ? { senderAvatarUrl: safeAvatar } : {}),
    text: cleanText,
    ...(validAttachment
      ? {
          attachmentDataUrl: validAttachment.dataUrl,
          attachmentMimeType: validAttachment.mimeType,
          attachmentExpiresAt: expiresAt,
          attachmentExpiresAtMs: expiresAtMs,
          attachmentExpired: false,
        }
      : {}),
    createdAt: now,
  };
  const previewText = cleanText || '📷 Screenshot (24h)';

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'chatRooms', roomId, 'messages', msgId), msg);
    batch.update(doc(db, 'chatRooms', roomId), {
      lastMessageText: previewText.slice(0, 2000),
      lastMessageSenderId: senderId,
      lastMessageSenderName: safeName,
      lastMessageAt: now,
      updatedAt: now,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `chatRooms/${roomId}/messages/${msgId}`);
  }
}

export async function toggleChatMessageReactionDoc(params: {
  roomId: string;
  messageId: string;
  reactions: Record<string, string[]>;
}): Promise<void> {
  const { roomId, messageId, reactions } = params;
  try {
    await updateDoc(doc(db, 'chatRooms', roomId, 'messages', messageId), {
      reactions,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chatRooms/${roomId}/messages/${messageId}`);
  }
}

export async function expireChatMessageAttachmentDoc(params: {
  roomId: string;
  messageId: string;
}): Promise<void> {
  const { roomId, messageId } = params;
  try {
    await updateDoc(doc(db, 'chatRooms', roomId, 'messages', messageId), {
      attachmentDataUrl: deleteField(),
      attachmentExpired: true,
    });
  } catch {
    // Non-fatal: UI still hides expired screenshots immediately even if cleanup awaits 24h server clock or rules publish
  }
}

export async function deleteChatMessageDoc(params: {
  roomId: string;
  messageId: string;
}): Promise<void> {
  const { roomId, messageId } = params;
  try {
    await deleteDoc(doc(db, 'chatRooms', roomId, 'messages', messageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `chatRooms/${roomId}/messages/${messageId}`);
  }
}

export async function createSupportTicketDoc(params: {
  userId: string;
  userName: string;
  userEmail?: string;
  subject: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  description: string;
}): Promise<SupportTicket> {
  const id = sanitizeId(`tkt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const now = new Date().toISOString();
  const ticket: SupportTicket = {
    id,
    userId: params.userId,
    userName: params.userName.trim().slice(0, 120) || 'Student',
    ...(params.userEmail ? { userEmail: params.userEmail.slice(0, 254) } : {}),
    subject: params.subject.trim().slice(0, 180),
    category: params.category,
    priority: params.priority,
    description: params.description.trim().slice(0, 3000),
    status: 'open',
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(doc(db, 'supportTickets', id), ticket);
    return ticket;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `supportTickets/${id}`);
  }
}

export function subscribeUserSupportTickets(
  uid: string,
  onUpdate: (tickets: SupportTicket[]) => void
): Unsubscribe {
  const q = query(collection(db, 'supportTickets'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as SupportTicket)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onUpdate(list);
    },
    (err) => {
      console.warn('Unable to subscribe user support tickets:', err);
    }
  );
}

export function subscribeAllSupportTicketsAdmin(
  onUpdate: (tickets: SupportTicket[]) => void
): Unsubscribe {
  const q = query(collection(db, 'supportTickets'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as SupportTicket)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onUpdate(list);
    },
    (err) => {
      console.warn('Unable to subscribe admin support tickets:', err);
    }
  );
}

export function subscribeSupportTicketReplies(
  ticketId: string,
  onUpdate: (replies: SupportTicketReply[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'supportTickets', ticketId, 'replies'),
    orderBy('createdAt', 'asc')
  );
  return onSnapshot(
    q,
    (snap) => {
      onUpdate(snap.docs.map((d) => d.data() as SupportTicketReply));
    },
    (err) => {
      console.warn(`Unable to subscribe ticket replies for ${ticketId}:`, err);
    }
  );
}

export async function sendSupportTicketReplyDoc(params: {
  ticket: SupportTicket;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  message: string;
}): Promise<void> {
  const { ticket, senderId, senderName, senderRole, message } = params;
  const cleanMsg = message.trim().slice(0, 2500);
  if (!cleanMsg) return;

  const replyId = sanitizeId(`rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const now = new Date().toISOString();
  const safeSenderName = senderName.trim().slice(0, 120) || 'User';

  const reply: SupportTicketReply = {
    id: replyId,
    ticketId: ticket.id,
    senderId,
    senderName: safeSenderName,
    senderRole,
    message: cleanMsg,
    createdAt: now,
  };

  try {
    await setDoc(doc(db, 'supportTickets', ticket.id, 'replies', replyId), reply);
    await updateDoc(doc(db, 'supportTickets', ticket.id), {
      lastReplyText: cleanMsg.slice(0, 2000),
      lastReplyAt: now,
      updatedAt: now,
      ...(senderRole === 'admin'
        ? {
            adminResponderId: senderId,
            adminResponderName: safeSenderName,
            ...(ticket.status === 'open' ? { status: 'in_progress' as SupportTicketStatus } : {}),
          }
        : {}),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `supportTickets/${ticket.id}/replies/${replyId}`
    );
  }
}

export async function updateSupportTicketStatusDoc(params: {
  ticketId: string;
  status: SupportTicketStatus;
  adminResponderId?: string;
  adminResponderName?: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'supportTickets', params.ticketId), {
      status: params.status,
      ...(params.adminResponderId ? { adminResponderId: params.adminResponderId } : {}),
      ...(params.adminResponderName ? { adminResponderName: params.adminResponderName } : {}),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `supportTickets/${params.ticketId}`);
  }
}

export async function createContactMessageDoc(params: {
  senderName: string;
  senderEmail: string;
  topic: ContactMessageTopic;
  message: string;
  userId?: string;
}): Promise<ContactMessage> {
  const cleanName = params.senderName.trim().slice(0, 120);
  const cleanEmail = params.senderEmail.trim().slice(0, 254);
  const cleanMessage = params.message.trim().slice(0, 3000);

  if (cleanName.length < 1) {
    throw new Error('Please enter your name.');
  }
  if (cleanEmail.length < 5 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
    throw new Error('Please enter a valid reply email address.');
  }
  if (cleanMessage.length < 2) {
    throw new Error('Please enter a message before sending.');
  }

  const id = sanitizeId(`cmsg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const now = new Date().toISOString();
  const safeUid = params.userId ? sanitizeId(params.userId) : '';

  const contactMessage: ContactMessage = {
    id,
    senderName: cleanName,
    senderEmail: cleanEmail,
    topic: params.topic,
    message: cleanMessage,
    status: 'new',
    ...(safeUid ? { userId: safeUid } : {}),
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(doc(db, 'contactMessages', id), contactMessage);
    return contactMessage;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contactMessages/${id}`);
  }
}

export function subscribeAllContactMessagesAdmin(
  onUpdate: (messages: ContactMessage[]) => void
): Unsubscribe {
  const q = query(collection(db, 'contactMessages'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as ContactMessage)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onUpdate(list);
    },
    (err) => {
      console.warn('Unable to subscribe admin contact messages:', err);
    }
  );
}

export async function updateContactMessageDoc(params: {
  messageId: string;
  status: ContactMessageStatus;
  adminNote?: string;
  handledByUid?: string;
  handledByName?: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'contactMessages', params.messageId), {
      status: params.status,
      ...(typeof params.adminNote === 'string'
        ? { adminNote: params.adminNote.trim().slice(0, 1000) }
        : {}),
      ...(params.handledByUid ? { handledByUid: sanitizeId(params.handledByUid) } : {}),
      ...(params.handledByName
        ? { handledByName: params.handledByName.trim().slice(0, 120) }
        : {}),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contactMessages/${params.messageId}`);
  }
}

export async function deleteContactMessageDoc(messageId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'contactMessages', messageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `contactMessages/${messageId}`);
  }
}

export function subscribeUserUnlocks(
  uid: string,
  onUpdate: (unlocks: UserFeatureUnlocks | null) => void
): Unsubscribe {
  const safeUid = sanitizeId(uid);
  return onSnapshot(
    doc(db, 'userUnlocks', safeUid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(snap.data() as UserFeatureUnlocks);
    },
    (err) => {
      console.warn(`Unable to subscribe feature unlocks for ${safeUid}:`, err);
      onUpdate(null);
    }
  );
}

export function subscribeAllUserUnlocksAdmin(
  onUpdate: (unlocksByUid: Record<string, UserFeatureUnlocks>) => void
): Unsubscribe {
  const q = query(collection(db, 'userUnlocks'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const next: Record<string, UserFeatureUnlocks> = {};
      snap.docs.forEach((d) => {
        const data = d.data() as UserFeatureUnlocks;
        next[data.uid || d.id] = data;
      });
      onUpdate(next);
    },
    (err) => {
      console.warn('Unable to subscribe admin feature unlocks:', err);
      onUpdate({});
    }
  );
}

export async function saveUserUnlocksDoc(
  uid: string,
  patch: {
    vip?: boolean;
    directMessages?: boolean;
    groupChats?: boolean;
    note?: string;
    updatedBy?: string;
  }
): Promise<UserFeatureUnlocks> {
  const safeUid = sanitizeId(uid);
  const now = new Date().toISOString();
  const payload: UserFeatureUnlocks = {
    uid: safeUid,
    ...(typeof patch.vip === 'boolean' ? { vip: patch.vip } : {}),
    ...(typeof patch.directMessages === 'boolean'
      ? { directMessages: patch.directMessages }
      : {}),
    ...(typeof patch.groupChats === 'boolean' ? { groupChats: patch.groupChats } : {}),
    ...(typeof patch.note === 'string' && patch.note.trim()
      ? { note: patch.note.trim().slice(0, 300) }
      : {}),
    ...(patch.updatedBy ? { updatedBy: patch.updatedBy.slice(0, 128) } : {}),
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'userUnlocks', safeUid), payload, { merge: true });
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userUnlocks/${safeUid}`);
  }
}
