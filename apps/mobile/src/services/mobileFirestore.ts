import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_USER_PRIVACY,
  type Bookmark,
  type Category,
  type Certificate,
  type ChatMessage,
  type ChatRoom,
  type Course,
  type CourseProgress,
  type CreatorChannel,
  type Enrollment,
  type LessonNote,
  type LessonProgress,
  type Masterclass,
  type PlatformSettings,
  type PublicLearnerProfile,
  type UserAccount,
  type UserFeatureUnlocks,
  type UserProfile,
  type VideoIssueReport,
  type VideoLesson,
} from '../../../../packages/shared-core/src/index.ts';
import { MOBILE_INITIAL_ADMIN_EMAIL, mobileDb } from './mobileFirebase.ts';

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function sanitizeChatText(raw: string, maxLength: number): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim()
    .slice(0, maxLength);
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

const DEFAULT_SETTINGS: PlatformSettings = {
  requiredWatchPercent: 85,
  xpPerLesson: 50,
  xpPerCourse: 250,
  xpStreakBonus: 25,
  allowPublicCatalogPreview: true,
  enableCommunityChat: true,
  enableSupportTickets: true,
  enableProjectsCertificates: true,
  strictSequentialUnlock: true,
  maxPlaybackSpeed: 1.5,
  updatedAt: new Date().toISOString(),
};

// -------------------------------------------------------------------------
// Catalog Subscriptions (Read-only public published content)
// -------------------------------------------------------------------------
export function subscribePublishedCourses(onUpdate: (courses: Course[]) => void): Unsubscribe {
  const q = query(collection(mobileDb, 'courses'), where('status', '==', 'published'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as Course)
        .filter((c) => c.status === 'published')
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(list);
    },
    (err) => console.warn('Mobile courses subscription error:', err)
  );
}

export function subscribePublishedMasterclasses(
  onUpdate: (items: Masterclass[]) => void
): Unsubscribe {
  const q = query(collection(mobileDb, 'masterclasses'), where('status', '==', 'published'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as Masterclass)
        .filter((m) => m.status === 'published')
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(list);
    },
    (err) => console.warn('Mobile masterclasses subscription error:', err)
  );
}

export function subscribeMobileCategories(onUpdate: (categories: Category[]) => void): Unsubscribe {
  return onSnapshot(
    collection(mobileDb, 'categories'),
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as Category)
        .sort((a, b) => (a.orderIndex ?? 999) - (b.orderIndex ?? 999) || a.name.localeCompare(b.name));
      onUpdate(list);
    },
    (err) => console.warn('Mobile categories subscription error:', err)
  );
}

export function subscribeMobileCreators(
  onUpdate: (creators: Record<string, CreatorChannel>) => void
): Unsubscribe {
  return onSnapshot(
    collection(mobileDb, 'creators'),
    (snap) => {
      const map: Record<string, CreatorChannel> = {};
      snap.docs.forEach((d) => {
        const item = d.data() as CreatorChannel;
        const id = item.channelId || d.id;
        map[id] = item;
      });
      onUpdate(map);
    },
    (err) => console.warn('Mobile creators subscription error:', err)
  );
}

export async function fetchMobileCourseLessons(courseId: string): Promise<VideoLesson[]> {
  const snap = await getDocs(
    query(collection(mobileDb, 'videos'), where('courseId', '==', courseId))
  );
  const lessons = snap.docs.map((d) => d.data() as VideoLesson);
  return lessons.sort((a, b) => a.orderIndex - b.orderIndex);
}

export async function fetchMobilePlatformSettings(): Promise<PlatformSettings> {
  try {
    const snap = await getDoc(doc(mobileDb, 'platformSettings', 'global'));
    if (snap.exists()) {
      return { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<PlatformSettings>) };
    }
  } catch {
    // Fallback to safe defaults when offline
  }
  return DEFAULT_SETTINGS;
}

// -------------------------------------------------------------------------
// User Account & Profile (strictly respects firestore.rules allow-lists)
// -------------------------------------------------------------------------
export async function fetchMobileUserData(uid: string): Promise<{
  account: UserAccount | null;
  profile: UserProfile | null;
  unlocks: UserFeatureUnlocks | null;
}> {
  const [accountSnap, profileSnap, unlocksSnap] = await Promise.all([
    getDoc(doc(mobileDb, 'users', uid)).catch(() => null),
    getDoc(doc(mobileDb, 'userProfiles', uid)).catch(() => null),
    getDoc(doc(mobileDb, 'userUnlocks', uid)).catch(() => null),
  ]);
  return {
    account: accountSnap?.exists() ? (accountSnap.data() as UserAccount) : null,
    profile: profileSnap?.exists() ? (profileSnap.data() as UserProfile) : null,
    unlocks: unlocksSnap?.exists() ? (unlocksSnap.data() as UserFeatureUnlocks) : null,
  };
}

export async function ensureMobileUserRecords(params: {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  photoURL?: string;
}): Promise<{ account: UserAccount; profile: UserProfile }> {
  const now = new Date().toISOString();
  const safeName = sanitizeChatText(params.displayName, 120) || 'Student';
  const accountRef = doc(mobileDb, 'users', params.uid);
  const profileRef = doc(mobileDb, 'userProfiles', params.uid);

  const [existingAcc, existingProf] = await Promise.all([
    getDoc(accountRef).catch(() => null),
    getDoc(profileRef).catch(() => null),
  ]);

  let account: UserAccount;
  if (existingAcc?.exists()) {
    account = existingAcc.data() as UserAccount;
  } else {
    account = {
      uid: params.uid,
      email: params.email,
      displayName: safeName,
      ...(params.photoURL ? { photoURL: params.photoURL } : {}),
      emailVerified: params.emailVerified,
      role: 'student',
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(accountRef, stripUndefinedDeep(account));
  }

  let profile: UserProfile;
  if (existingProf?.exists()) {
    profile = existingProf.data() as UserProfile;
  } else {
    profile = {
      uid: params.uid,
      fullName: safeName,
      ...(params.photoURL ? { avatarUrl: params.photoURL } : {}),
      preferredTheme: 'dark',
      preferredLanguage: 'en',
      desktopNotifications: true,
      totalXp: 0,
      level: 1,
      streakDays: 0,
      enrolledCount: 0,
      completedCoursesCount: 0,
      certificatesCount: 0,
      privacy: { ...DEFAULT_USER_PRIVACY },
      createdAt: now,
      updatedAt: now,
    };
    await setDoc(profileRef, stripUndefinedDeep(profile));
  }

  return { account, profile };
}

export async function updateMobileUserProfileFields(
  uid: string,
  patch: Partial<
    Pick<
      UserProfile,
      | 'fullName'
      | 'bio'
      | 'description'
      | 'preferredTheme'
      | 'preferredLanguage'
      | 'desktopNotifications'
      | 'privacy'
      | 'studyPreferences'
    >
  >
): Promise<void> {
  // Never writes totalXp, level, streakDays, role, or disallowed fields (preserves firestore.rules)
  await updateDoc(
    doc(mobileDb, 'userProfiles', uid),
    stripUndefinedDeep({
      ...patch,
      updatedAt: new Date().toISOString(),
    })
  );
}

export async function syncMobilePublicProfile(profile: PublicLearnerProfile): Promise<void> {
  await setDoc(doc(mobileDb, 'publicProfiles', profile.uid), stripUndefinedDeep(profile));
}

export function isMobilePrimaryAdmin(email: string | null | undefined, verified: boolean): boolean {
  return verified && (email || '').trim().toLowerCase() === MOBILE_INITIAL_ADMIN_EMAIL;
}

// -------------------------------------------------------------------------
// Learning State (Enrollments, Progress, Certificates, Bookmarks, Notes)
// -------------------------------------------------------------------------
export async function fetchMobileLearningState(uid: string): Promise<{
  enrollments: Enrollment[];
  lessonProgress: Record<string, LessonProgress>;
  courseProgress: Record<string, CourseProgress>;
  certificates: Certificate[];
  bookmarks: Bookmark[];
  totalNotesCount: number;
}> {
  const [enrSnap, lpSnap, cpSnap, certSnap, bmSnap, notesSnap] = await Promise.all([
    getDocs(query(collection(mobileDb, 'enrollments'), where('userId', '==', uid))),
    getDocs(query(collection(mobileDb, 'lessonProgress'), where('userId', '==', uid))),
    getDocs(query(collection(mobileDb, 'courseProgress'), where('userId', '==', uid))),
    getDocs(query(collection(mobileDb, 'certificates'), where('userId', '==', uid))),
    getDocs(query(collection(mobileDb, 'bookmarks'), where('userId', '==', uid))),
    getDocs(query(collection(mobileDb, 'lessonNotes'), where('userId', '==', uid))).catch(
      () => null
    ),
  ]);

  const lessonProgress: Record<string, LessonProgress> = {};
  lpSnap.docs.forEach((d) => {
    const item = d.data() as LessonProgress;
    lessonProgress[item.lessonId] = item;
  });

  const courseProgress: Record<string, CourseProgress> = {};
  cpSnap.docs.forEach((d) => {
    const item = d.data() as CourseProgress;
    courseProgress[item.courseId] = item;
  });

  return {
    enrollments: enrSnap.docs.map((d) => d.data() as Enrollment),
    lessonProgress,
    courseProgress,
    certificates: certSnap.docs.map((d) => d.data() as Certificate),
    bookmarks: bmSnap.docs.map((d) => d.data() as Bookmark),
    totalNotesCount: notesSnap ? notesSnap.size : 0,
  };
}

export async function enrollMobileInCourse(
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
    ...(firstLessonId ? { currentLessonId: firstLessonId } : {}),
  };
  await setDoc(doc(mobileDb, 'enrollments', id), stripUndefinedDeep(enrollment));
  return enrollment;
}

export async function upsertMobileLessonPosition(progress: LessonProgress): Promise<void> {
  // Never grants completion client-side; completion/XP requires backend verification
  const safeProgress: LessonProgress = {
    ...progress,
    watchedPercent: Math.min(100, Math.max(0, Number(progress.watchedPercent) || 0)),
    completed: false,
    updatedAt: new Date().toISOString(),
  };
  await setDoc(doc(mobileDb, 'lessonProgress', safeProgress.id), stripUndefinedDeep(safeProgress));
}

export async function toggleMobileBookmark(
  uid: string,
  itemType: 'course' | 'masterclass',
  itemId: string,
  currentlyBookmarked: boolean
): Promise<void> {
  const id = sanitizeId(`${uid}_${itemType}_${itemId}`);
  const ref = doc(mobileDb, 'bookmarks', id);
  if (currentlyBookmarked) {
    await deleteDoc(ref);
  } else {
    const bm: Bookmark = {
      id,
      userId: uid,
      itemType,
      itemId,
      createdAt: new Date().toISOString(),
    };
    await setDoc(ref, bm);
  }
}

export async function fetchMobileLessonNotes(uid: string, courseId: string): Promise<LessonNote[]> {
  const snap = await getDocs(
    query(
      collection(mobileDb, 'lessonNotes'),
      where('userId', '==', uid),
      where('courseId', '==', courseId)
    )
  );
  return snap.docs
    .map((d) => d.data() as LessonNote)
    .sort((a, b) => a.timestampSeconds - b.timestampSeconds);
}

export async function saveMobileLessonNote(note: LessonNote): Promise<void> {
  await setDoc(doc(mobileDb, 'lessonNotes', note.id), stripUndefinedDeep(note));
}

export async function submitMobileVideoReport(report: VideoIssueReport): Promise<void> {
  await setDoc(doc(mobileDb, 'videoReports', report.id), stripUndefinedDeep(report));
}

// -------------------------------------------------------------------------
// Zero-Trust Participant-Gated Community & Conversations
// Mirrors security_spec.md §9 and firestore.rules verbatim
// -------------------------------------------------------------------------
export function subscribeMobilePublicProfiles(
  onUpdate: (profiles: PublicLearnerProfile[]) => void
): Unsubscribe {
  const q = query(collection(mobileDb, 'publicProfiles'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as PublicLearnerProfile)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onUpdate(list);
    },
    (err) => console.warn('Mobile publicProfiles subscription error:', err)
  );
}

export function subscribeMobileChatRooms(
  uid: string,
  onUpdate: (rooms: ChatRoom[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(mobileDb, 'chatRooms'),
    where('participantIds', 'array-contains', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as ChatRoom)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      onUpdate(list);
    },
    (err) => {
      console.warn('Mobile chatRooms subscription error:', err);
      if (onError) onError(err);
    }
  );
}

export async function createOrOpenMobileDirectChat(params: {
  currentUser: { uid: string; fullName: string };
  peer: { uid: string; fullName: string };
}): Promise<ChatRoom> {
  const { currentUser, peer } = params;
  if (!currentUser.uid || !peer.uid || currentUser.uid === peer.uid) {
    throw new Error('Select a different learner to start a direct conversation.');
  }
  const sortedIds = [currentUser.uid, peer.uid].sort();
  const roomId = sanitizeId(`dm_${sortedIds[0]}_${sortedIds[1]}`);
  const ref = doc(mobileDb, 'chatRooms', roomId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) return existing.data() as ChatRoom;
  } catch {
    // Non-existent DM rooms deny `get` for privacy; proceed to verified creation
  }

  const peerSnap = await getDoc(doc(mobileDb, 'publicProfiles', peer.uid));
  const peerPrivacy = peerSnap.exists()
    ? (peerSnap.data() as PublicLearnerProfile).privacy
    : undefined;
  if (!peerSnap.exists() || peerPrivacy?.allowDirectMessages !== true) {
    throw new Error('Direct messages are disabled by this learner.');
  }

  const now = new Date().toISOString();
  const safeMe = sanitizeChatText(currentUser.fullName, 120) || 'Student';
  const safePeer = sanitizeChatText(peer.fullName, 120) || 'Student';
  const room: ChatRoom = {
    id: roomId,
    type: 'direct',
    name: `${safeMe} & ${safePeer}`.slice(0, 120),
    participantIds: sortedIds,
    participantNames: { [currentUser.uid]: safeMe, [peer.uid]: safePeer },
    createdBy: currentUser.uid,
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(ref, room);
  return room;
}

export function subscribeMobileChatMessages(
  roomId: string,
  onUpdate: (messages: ChatMessage[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(mobileDb, 'chatRooms', roomId, 'messages'),
    where('roomId', '==', roomId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const sorted = snap.docs
        .map((d) => d.data() as ChatMessage)
        .sort((a, b) => (Date.parse(a.createdAt || '') || 0) - (Date.parse(b.createdAt || '') || 0))
        .slice(-200);
      onUpdate(sorted);
    },
    (err) => {
      console.warn('Mobile messages subscription error:', err);
      if (onError) onError(err);
    }
  );
}

export async function sendMobileChatMessage(params: {
  roomId: string;
  senderId: string;
  senderName: string;
  text: string;
}): Promise<void> {
  const cleanText = sanitizeChatText(params.text, 2000);
  if (!cleanText) return;
  const msgId = sanitizeId(`msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const now = new Date().toISOString();
  const safeName = sanitizeChatText(params.senderName, 120) || 'Student';
  const msg: ChatMessage = {
    id: msgId,
    roomId: params.roomId,
    senderId: params.senderId,
    senderName: safeName,
    text: cleanText,
    createdAt: now,
  };
  const batch = writeBatch(mobileDb);
  batch.set(doc(mobileDb, 'chatRooms', params.roomId, 'messages', msgId), msg);
  batch.update(doc(mobileDb, 'chatRooms', params.roomId), {
    lastMessageText: cleanText,
    lastMessageSenderId: params.senderId,
    lastMessageSenderName: safeName,
    lastMessageAt: now,
    updatedAt: now,
  });
  await batch.commit();
}

export async function toggleMobileMessageReaction(
  roomId: string,
  messageId: string,
  reactions: Record<string, string[]>
): Promise<void> {
  await updateDoc(doc(mobileDb, 'chatRooms', roomId, 'messages', messageId), { reactions });
}

export async function deleteMobileChatMessage(roomId: string, messageId: string): Promise<void> {
  await deleteDoc(doc(mobileDb, 'chatRooms', roomId, 'messages', messageId));
}

export async function expireMobileChatAttachment(roomId: string, messageId: string): Promise<void> {
  try {
    await updateDoc(doc(mobileDb, 'chatRooms', roomId, 'messages', messageId), {
      attachmentDataUrl: deleteField(),
      attachmentExpired: true,
    });
  } catch {
    // UI still hides expired attachments locally
  }
}
