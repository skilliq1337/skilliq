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
  encodePlatformMetadata,
  filterPlayableLessons,
  generateCertificateId,
  isEligibleForCourseCertificate,
  isPlayableLesson,
  isProjectCourse,
  mergeUserPlatformSnapshot,
  sanitizeId,
  sanitizePlainText as sanitizeChatText,
  stripUndefinedDeep,
  type AppNotification,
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
  type UserTelemetry,
  type VideoIssueReport,
  type VideoLesson,
} from '../../../../packages/shared-core/src/index.ts';
import { MOBILE_INITIAL_ADMIN_EMAIL, mobileDb } from './mobileFirebase.ts';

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

export async function syncMobilePublicProfilePatch(
  uid: string,
  patch: Partial<Pick<PublicLearnerProfile, 'fullName' | 'bio' | 'privacy'>>,
  fallback?: { fullName: string; bio?: string; privacy?: PublicLearnerProfile['privacy']; level?: number; totalXp?: number; streakDays?: number }
): Promise<void> {
  const ref = doc(mobileDb, 'publicProfiles', uid);
  const now = new Date().toISOString();
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const safeName = sanitizeChatText(patch.fullName ?? fallback?.fullName ?? 'Student', 120) || 'Student';
      const created: PublicLearnerProfile = {
        uid,
        fullName: safeName,
        ...(patch.bio ?? fallback?.bio ? { bio: sanitizeChatText(patch.bio ?? fallback?.bio ?? '', 240) } : {}),
        privacy: patch.privacy ?? fallback?.privacy ?? { ...DEFAULT_USER_PRIVACY },
        level: fallback?.level ?? 1,
        totalXp: fallback?.totalXp ?? 0,
        streakDays: fallback?.streakDays ?? 0,
        enrolledCoursesCount: 0,
        completedCoursesCount: 0,
        completedLessonsCount: 0,
        overallProgressPercent: 0,
        totalFocusMinutes: 0,
        certificatesCount: 0,
        updatedAt: now,
      };
      await setDoc(ref, stripUndefinedDeep(created));
      return;
    }
    await updateDoc(
      ref,
      stripUndefinedDeep({
        ...patch,
        updatedAt: now,
      })
    );
  } catch {
    // Non-blocking: userProfiles remains source of truth if offline
  }
}

export function subscribeMobileUserProfile(
  uid: string,
  onUpdate: (profile: UserProfile) => void
): Unsubscribe {
  return onSnapshot(
    doc(mobileDb, 'userProfiles', uid),
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as UserProfile);
      }
    },
    (err) => console.warn('Mobile userProfile subscription error:', err)
  );
}

export function subscribeMobileLearningState(
  uid: string,
  handlers: {
    onEnrollments: (items: Enrollment[]) => void;
    onLessonProgress: (map: Record<string, LessonProgress>) => void;
    onCourseProgress: (map: Record<string, CourseProgress>) => void;
    onCertificates: (items: Certificate[]) => void;
    onBookmarks: (items: Bookmark[]) => void;
    onNotesCount: (count: number) => void;
  }
): () => void {
  const unsubs: Unsubscribe[] = [
    onSnapshot(
      query(collection(mobileDb, 'enrollments'), where('userId', '==', uid)),
      (snap) => handlers.onEnrollments(snap.docs.map((d) => d.data() as Enrollment)),
      (err) => console.warn('Mobile enrollments sync error:', err)
    ),
    onSnapshot(
      query(collection(mobileDb, 'lessonProgress'), where('userId', '==', uid)),
      (snap) => {
        const map: Record<string, LessonProgress> = {};
        snap.docs.forEach((d) => {
          const item = d.data() as LessonProgress;
          map[item.lessonId] = item;
        });
        handlers.onLessonProgress(map);
      },
      (err) => console.warn('Mobile lessonProgress sync error:', err)
    ),
    onSnapshot(
      query(collection(mobileDb, 'courseProgress'), where('userId', '==', uid)),
      (snap) => {
        const map: Record<string, CourseProgress> = {};
        snap.docs.forEach((d) => {
          const item = d.data() as CourseProgress;
          map[item.courseId] = item;
        });
        handlers.onCourseProgress(map);
      },
      (err) => console.warn('Mobile courseProgress sync error:', err)
    ),
    onSnapshot(
      query(collection(mobileDb, 'certificates'), where('userId', '==', uid)),
      (snap) => handlers.onCertificates(snap.docs.map((d) => d.data() as Certificate)),
      (err) => console.warn('Mobile certificates sync error:', err)
    ),
    onSnapshot(
      query(collection(mobileDb, 'bookmarks'), where('userId', '==', uid)),
      (snap) => handlers.onBookmarks(snap.docs.map((d) => d.data() as Bookmark)),
      (err) => console.warn('Mobile bookmarks sync error:', err)
    ),
    onSnapshot(
      query(collection(mobileDb, 'lessonNotes'), where('userId', '==', uid)),
      (snap) => handlers.onNotesCount(snap.size),
      () => undefined
    ),
  ];
  return () => {
    unsubs.forEach((fn) => fn());
  };
}

export function isMobilePrimaryAdmin(email: string | null | undefined, verified: boolean): boolean {
  return verified && (email || '').trim().toLowerCase() === MOBILE_INITIAL_ADMIN_EMAIL;
}

export async function deleteMobileAccountData(
  uid: string
): Promise<{ restore: () => Promise<void> }> {
  const safeUid = sanitizeId(uid);
  const [userSnap, profileSnap, publicProfileSnap] = await Promise.all([
    getDoc(doc(mobileDb, 'users', safeUid)).catch(() => null),
    getDoc(doc(mobileDb, 'userProfiles', safeUid)).catch(() => null),
    getDoc(doc(mobileDb, 'publicProfiles', safeUid)).catch(() => null),
  ]);

  const restore = async () => {
    await Promise.allSettled([
      userSnap?.exists() ? setDoc(doc(mobileDb, 'users', safeUid), userSnap.data()) : Promise.resolve(),
      profileSnap?.exists()
        ? setDoc(doc(mobileDb, 'userProfiles', safeUid), profileSnap.data())
        : Promise.resolve(),
      publicProfileSnap?.exists()
        ? setDoc(doc(mobileDb, 'publicProfiles', safeUid), publicProfileSnap.data())
        : Promise.resolve(),
    ]);
  };

  const deleteOwnedDocsByQuery = async (collectionName: string) => {
    try {
      const snap = await getDocs(query(collection(mobileDb, collectionName), where('userId', '==', safeUid)));
      if (!snap.empty) {
        await Promise.allSettled(snap.docs.map((d) => deleteDoc(d.ref)));
      }
    } catch {
      // Ignore missing or restricted collections
    }
  };

  await Promise.allSettled([
    deleteDoc(doc(mobileDb, 'publicProfiles', safeUid)),
    deleteDoc(doc(mobileDb, 'userProfiles', safeUid)),
    deleteDoc(doc(mobileDb, 'users', safeUid)),
    deleteDoc(doc(mobileDb, 'userTelemetry', safeUid)),
    deleteOwnedDocsByQuery('enrollments'),
    deleteOwnedDocsByQuery('bookmarks'),
    deleteOwnedDocsByQuery('lessonNotes'),
  ]);

  return { restore };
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

export async function deleteMobileEnrollment(uid: string, courseId: string): Promise<void> {
  const id = sanitizeId(`${uid}_${courseId}`);
  await deleteDoc(doc(mobileDb, 'enrollments', id));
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

export async function updateMobileLessonNote(
  noteId: string,
  content: string,
  tag?: LessonNote['tag']
): Promise<string> {
  const safeId = sanitizeId(noteId);
  const now = new Date().toISOString();
  const payload: { content: string; updatedAt: string; tag?: LessonNote['tag'] } = {
    content: content.trim().slice(0, 4000),
    updatedAt: now,
  };
  if (tag) payload.tag = tag;
  await updateDoc(doc(mobileDb, 'lessonNotes', safeId), payload);
  return now;
}

export async function deleteMobileLessonNote(noteId: string): Promise<void> {
  const safeId = sanitizeId(noteId);
  await deleteDoc(doc(mobileDb, 'lessonNotes', safeId));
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

export async function createMobileGroupChatRoom(params: {
  creatorUid: string;
  creatorName: string;
  name: string;
  description?: string;
  members: Array<{ uid: string; fullName: string }>;
}): Promise<ChatRoom> {
  const safeName = sanitizeChatText(params.name, 120);
  if (!safeName) throw new Error('Group name is required.');
  const safeCreatorName = sanitizeChatText(params.creatorName, 120) || 'Student';
  const participantIds = Array.from(
    new Set([params.creatorUid, ...params.members.map((m) => m.uid).filter(Boolean)])
  );
  if (participantIds.length < 2) {
    throw new Error('Select at least one other learner to create a group.');
  }
  const participantNames: Record<string, string> = {
    [params.creatorUid]: safeCreatorName,
  };
  for (const m of params.members) {
    if (m.uid && m.uid !== params.creatorUid) {
      participantNames[m.uid] = sanitizeChatText(m.fullName, 120) || 'Student';
    }
  }
  const roomId = sanitizeId(`grp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const now = new Date().toISOString();
  const cleanDesc = params.description ? sanitizeChatText(params.description, 300) : '';
  const room: ChatRoom = {
    id: roomId,
    type: 'group',
    name: safeName,
    ...(cleanDesc ? { description: cleanDesc } : {}),
    participantIds,
    participantNames,
    createdBy: params.creatorUid,
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(doc(mobileDb, 'chatRooms', roomId), stripUndefinedDeep(room));
  return room;
}

export async function addMembersToMobileGroupChatRoom(
  room: ChatRoom,
  actorUid: string,
  newMembers: Array<{ uid: string; fullName: string }>
): Promise<ChatRoom> {
  if (room.type !== 'group' || room.createdBy !== actorUid) {
    throw new Error('Only the group owner can add members.');
  }
  const nextIds = Array.from(
    new Set([...room.participantIds, ...newMembers.map((m) => m.uid).filter(Boolean)])
  );
  const nextNames: Record<string, string> = { ...(room.participantNames || {}) };
  for (const m of newMembers) {
    if (m.uid) {
      nextNames[m.uid] = sanitizeChatText(m.fullName, 120) || 'Student';
    }
  }
  const updatedAt = new Date().toISOString();
  await updateDoc(doc(mobileDb, 'chatRooms', room.id), {
    participantIds: nextIds,
    participantNames: nextNames,
    updatedAt,
  });
  return { ...room, participantIds: nextIds, participantNames: nextNames, updatedAt };
}

export async function removeMemberFromMobileGroupChatRoom(
  room: ChatRoom,
  actorUid: string,
  targetUid: string
): Promise<ChatRoom> {
  if (room.type !== 'group' || room.createdBy !== actorUid) {
    throw new Error('Only the group owner can remove members.');
  }
  if (targetUid === room.createdBy) {
    throw new Error('Group owner cannot be removed. Delete the group instead.');
  }
  const nextIds = room.participantIds.filter((id) => id !== targetUid);
  if (nextIds.length < 2) {
    throw new Error('A group must have at least 2 participants. Delete the group instead.');
  }
  const nextNames: Record<string, string> = { ...(room.participantNames || {}) };
  delete nextNames[targetUid];
  const updatedAt = new Date().toISOString();
  await updateDoc(doc(mobileDb, 'chatRooms', room.id), {
    participantIds: nextIds,
    participantNames: nextNames,
    updatedAt,
  });
  return { ...room, participantIds: nextIds, participantNames: nextNames, updatedAt };
}

export async function leaveMobileGroupChatRoom(room: ChatRoom, actorUid: string): Promise<void> {
  if (room.type !== 'group' || room.createdBy === actorUid) {
    throw new Error('Group owners must delete the group to leave.');
  }
  const nextIds = room.participantIds.filter((id) => id !== actorUid);
  const nextNames: Record<string, string> = { ...(room.participantNames || {}) };
  delete nextNames[actorUid];
  await updateDoc(doc(mobileDb, 'chatRooms', room.id), {
    participantIds: nextIds,
    participantNames: nextNames,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteMobileGroupChatRoom(room: ChatRoom, actorUid: string): Promise<void> {
  if (room.type !== 'group' || room.createdBy !== actorUid) {
    throw new Error('Only the group owner can delete this group.');
  }
  await deleteDoc(doc(mobileDb, 'chatRooms', room.id));
}

// -------------------------------------------------------------------------
// Multi-Platform Telemetry & Real-Time Admin Push Notifications
// -------------------------------------------------------------------------
export async function upsertMobileTelemetry(uid: string, appVersion: string): Promise<void> {
  if (!uid) return;
  const now = new Date().toISOString();
  const safeVersion = (appVersion || 'unknown').trim().slice(0, 32);
  let existing: UserTelemetry | null = null;
  try {
    const snap = await getDoc(doc(mobileDb, 'userTelemetry', uid));
    if (snap.exists()) existing = snap.data() as UserTelemetry;
  } catch {
    // ignore read failure and upsert minimal doc
  }

  const nextPlatforms = mergeUserPlatformSnapshot(existing, 'android', safeVersion, now, 'android');
  const payload: UserTelemetry = {
    uid,
    os: 'android',
    clientType: 'web', // compatible with deployed firestore.rules clientType enum while android version is stored in platformVersions & platformRaw
    appVersion: safeVersion,
    platformRaw: encodePlatformMetadata('android-app', nextPlatforms),
    platformVersions: nextPlatforms,
    currentRoute: existing?.currentRoute || 'dashboard',
    recentRoutes: existing?.recentRoutes || [],
    totalStudySeconds: existing?.totalStudySeconds || 0,
    projectStudySeconds: existing?.projectStudySeconds || {},
    lastSeenAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(doc(mobileDb, 'userTelemetry', uid), stripUndefinedDeep({ ...payload }), {
      merge: true,
    });
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'permission-denied') {
      try {
        const { platformVersions: _omitted, ...legacy } = payload;
        void _omitted;
        await setDoc(doc(mobileDb, 'userTelemetry', uid), stripUndefinedDeep({ ...legacy }), {
          merge: true,
        });
      } catch {
        // non-blocking telemetry
      }
    }
  }
}

export function subscribeMobileNotifications(
  uid: string,
  onUpdate: (items: AppNotification[]) => void
): Unsubscribe {
  const q = query(collection(mobileDb, 'notifications'), where('userId', '==', uid), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as AppNotification)
        .sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0));
      onUpdate(items);
    },
    (err) => console.warn('Mobile notifications subscription skipped:', err)
  );
}

export async function markMobileNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(mobileDb, 'notifications', notificationId), { read: true });
  } catch {
    // non-blocking
  }
}

// -------------------------------------------------------------------------
// Direct Admin Firestore SDK Diagnostics Fallback (when backend returns 503)
// -------------------------------------------------------------------------
export async function runAdminCertificateSelfTestDirect(adminUid: string): Promise<{
  ok: boolean;
  courseCheck: { passed: boolean; reason: string; previewCertificateId?: string };
  projectCheck: { passed: boolean; reason: string; previewCertificateId?: string };
  firestoreRoundTrip: { passed: boolean; error: string | null };
}> {
  const [coursesSnap, videosSnap] = await Promise.all([
    getDocs(collection(mobileDb, 'courses')),
    getDocs(collection(mobileDb, 'videos')),
  ]);
  const courses = coursesSnap.docs.map((d) => ({ ...(d.data() as Course), id: d.id }));
  const videosByCourse = new Map<string, VideoLesson[]>();
  for (const d of videosSnap.docs) {
    const v = d.data() as VideoLesson;
    if (!v.courseId) continue;
    const list = videosByCourse.get(v.courseId) || [];
    list.push({ ...v, id: v.id || d.id });
    videosByCourse.set(v.courseId, list);
  }

  const checkTrack = (trackType: 'course' | 'project') => {
    const candidates = courses.filter(
      (c) =>
        c.status === 'published' &&
        (trackType === 'project' ? isProjectCourse(c) : !isProjectCourse(c))
    );
    const sample =
      candidates.find((c) => filterPlayableLessons(videosByCourse.get(c.id) || []).length > 0) ||
      candidates[0];
    if (!sample) return { passed: false, reason: `No published ${trackType} found.` };
    const lessons = videosByCourse.get(sample.id) || [];
    const playable = filterPlayableLessons(lessons);
    if (playable.length === 0) return { passed: false, reason: 'Zero playable lessons.' };
    const eligible = isEligibleForCourseCertificate(
      'course',
      sample,
      lessons,
      playable.map((l) => l.id)
    );
    return {
      passed: eligible,
      previewCertificateId: generateCertificateId(sample.id, adminUid),
      reason: eligible ? `Ready (${playable.length} playable lessons)` : 'Eligibility check failed.',
    };
  };

  const courseCheck = checkTrack('course');
  const projectCheck = checkTrack('project');
  let firestoreRoundTrip: { passed: boolean; error: string | null } = {
    passed: false,
    error: null,
  };
  const testId = `SKQ-SELFTEST-${Date.now()}`;
  const ref = doc(mobileDb, 'certificates', testId);
  try {
    await setDoc(ref, {
      certificateId: testId,
      userId: adminUid,
      studentName: 'Admin Self-Test',
      courseId: 'selftest_track',
      courseTitle: 'Certificate Diagnostic',
      creatorName: 'SKILLIQ',
      certificateType: 'course',
      issuedAt: new Date().toISOString(),
      revoked: true,
    });
    const back = await getDoc(ref);
    await deleteDoc(ref);
    firestoreRoundTrip = { passed: back.exists(), error: back.exists() ? null : 'Read-back failed.' };
  } catch (err) {
    firestoreRoundTrip = {
      passed: false,
      error: err instanceof Error ? err.message : 'Write/read failed.',
    };
  }

  return {
    ok: courseCheck.passed && projectCheck.passed && firestoreRoundTrip.passed,
    courseCheck,
    projectCheck,
    firestoreRoundTrip,
  };
}

export async function cleanUnavailableVideosAdminDirect(): Promise<{
  coursesScanned: number;
  coursesCleaned: number;
  totalRemoved: number;
}> {
  const coursesSnap = await getDocs(collection(mobileDb, 'courses'));
  let coursesCleaned = 0;
  let totalRemoved = 0;
  for (const courseDoc of coursesSnap.docs) {
    const videosSnap = await getDocs(
      query(collection(mobileDb, 'videos'), where('courseId', '==', courseDoc.id))
    );
    if (videosSnap.empty) continue;
    const allLessons = videosSnap.docs.map((d) => ({
      ref: d.ref,
      data: { ...(d.data() as VideoLesson), id: d.id },
    }));
    const dead = allLessons.filter((item) => !isPlayableLesson(item.data));
    if (dead.length === 0) continue;
    const batch = writeBatch(mobileDb);
    for (const item of dead) batch.delete(item.ref);
    await batch.commit();
    const remaining = allLessons.filter((item) => isPlayableLesson(item.data));
    await updateDoc(courseDoc.ref, {
      lessonCount: remaining.length,
      totalDurationSeconds: remaining.reduce(
        (sum, item) => sum + Math.max(0, Number(item.data.durationSeconds || 0)),
        0
      ),
      updatedAt: new Date().toISOString(),
    }).catch(() => {});
    coursesCleaned += 1;
    totalRemoved += dead.length;
  }
  return { coursesScanned: coursesSnap.size, coursesCleaned, totalRemoved };
}
