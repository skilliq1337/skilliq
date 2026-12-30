import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as Linking from 'expo-linking';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { I18nManager } from 'react-native';
import type {
  Bookmark,
  Category,
  Certificate,
  Course,
  CourseProgress,
  CreatorChannel,
  Enrollment,
  LessonProgress,
  Masterclass,
  PlatformSettings,
  UserAccount,
  UserFeatureUnlocks,
  UserProfile,
  VideoLesson,
} from '../../../../packages/shared-core/src/index.ts';
import { isAllowedGmailAddress, createGmailOnlyError } from '../../../../src/shared/authValidation.ts';
import { ar } from '../../../../src/i18n/ar.ts';
import { en } from '../../../../src/i18n/en.ts';
import { es } from '../../../../src/i18n/es.ts';
import { fr } from '../../../../src/i18n/fr.ts';
import type { TranslationDictionary } from '../../../../src/i18n/types.ts';
import {
  MOBILE_THEME_PALETTES,
  resolveMobileLayoutDirection,
  type MobileLanguageCode,
  type MobileThemeMode,
  type MobileThemePalette,
} from '../config/theme.ts';
import { MOBILE_STRINGS, type MobileStrings } from '../config/mobileStrings.ts';
import { syncOfflineProgressViaApi } from '../services/mobileApi.ts';
import { mobileAuth, MOBILE_INITIAL_ADMIN_EMAIL } from '../services/mobileFirebase.ts';
import {
  deleteMobileAccountData,
  deleteMobileEnrollment,
  enrollMobileInCourse,
  ensureMobileUserRecords,
  fetchMobileLearningState,
  fetchMobilePlatformSettings,
  fetchMobileUserData,
  isMobilePrimaryAdmin,
  subscribeMobileCategories,
  subscribeMobileCreators,
  subscribeMobileLearningState,
  subscribeMobileUserProfile,
  subscribePublishedCourses,
  subscribePublishedMasterclasses,
  syncMobilePublicProfilePatch,
  toggleMobileBookmark,
  updateMobileUserProfileFields,
} from '../services/mobileFirestore.ts';
import {
  completeMobileGoogleSignInFromUrl,
  reauthenticateMobileGoogleFromUrl,
  startMobileGoogleSignIn,
} from '../services/mobileGoogleAuth.ts';
import { cancelScheduledStudyReminders } from '../services/mobileNotifications.ts';
import {
  createAndroidPlatformAdapter,
  readMobileOfflineQueue,
  removeMobileOfflineQueueItem,
} from '../services/mobileStorage.ts';

const THEME_STORAGE_KEY = 'skilliq_mobile_theme';
const LANG_STORAGE_KEY = 'skilliq_mobile_language';
const WELCOME_SEEN_STORAGE_KEY = 'skilliq_mobile_welcome_seen';
const REMINDER_TIME_STORAGE_KEY = 'skilliq_mobile_reminder_time';

const DICTIONARIES: Record<MobileLanguageCode, TranslationDictionary> = { en, fr, es, ar };

export interface ActivePlaybackTarget {
  itemType: 'course' | 'masterclass';
  course?: Course;
  masterclass?: Masterclass;
  lesson?: VideoLesson;
  lessons?: VideoLesson[];
}

interface MobileAppContextValue {
  // Appearance & i18n
  theme: MobileThemeMode;
  palette: MobileThemePalette;
  language: MobileLanguageCode;
  direction: 'ltr' | 'rtl';
  isRtl: boolean;
  t: TranslationDictionary;
  ms: MobileStrings;
  setTheme: (mode: MobileThemeMode) => Promise<void>;
  setLanguage: (lang: MobileLanguageCode) => Promise<void>;
  reminderTime: string;
  setReminderTime: (time: string) => Promise<void>;

  // Onboarding Welcome state
  welcomeSeen: boolean;
  welcomeLoading: boolean;
  markWelcomeSeen: () => Promise<void>;
  reopenWelcome: () => void;

  // Network & Platform Adapter
  isOnline: boolean;
  openSafeExternalUrl: (url: string) => Promise<boolean>;

  // Auth & Profile
  user: User | null;
  account: UserAccount | null;
  profile: UserProfile | null;
  unlocks: UserFeatureUnlocks | null;
  authLoading: boolean;
  googleAuthError: string | null;
  clearGoogleAuthError: () => void;
  isAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationState: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  deleteAccount: (options?: { password?: string }) => Promise<void>;
  getIdToken: () => Promise<string | null>;
  saveProfilePatch: (
    patch: Partial<
      Pick<
        UserProfile,
        | 'fullName'
        | 'bio'
        | 'description'
        | 'preferredTheme'
        | 'preferredLanguage'
        | 'desktopNotifications'
        | 'studyPreferences'
        | 'privacy'
      >
    >
  ) => Promise<void>;

  // Catalog & Learning
  categories: Category[];
  creators: Record<string, CreatorChannel>;
  courses: Course[];
  masterclasses: Masterclass[];
  settings: PlatformSettings | null;
  enrollments: Enrollment[];
  lessonProgress: Record<string, LessonProgress>;
  courseProgress: Record<string, CourseProgress>;
  certificates: Certificate[];
  bookmarks: Bookmark[];
  totalNotesCount: number;
  catalogLoading: boolean;
  refreshLearningState: () => Promise<void>;
  enrollCourse: (courseId: string, firstLessonId?: string) => Promise<void>;
  unenrollCourse: (courseId: string) => Promise<void>;
  toggleBookmark: (itemType: 'course' | 'masterclass', itemId: string) => Promise<void>;
  isBookmarked: (itemType: 'course' | 'masterclass', itemId: string) => boolean;

  // Player selection
  activePlayback: ActivePlaybackTarget | null;
  setActivePlayback: (target: ActivePlaybackTarget | null) => void;
}

const MobileAppContext = createContext<MobileAppContextValue | null>(null);

export function MobileAppProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<MobileThemeMode>('dark');
  const [language, setLanguageState] = useState<MobileLanguageCode>('en');
  const [isOnline, setIsOnline] = useState(true);
  const isOnlineRef = useRef(true);

  const [user, setUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [unlocks, setUnlocks] = useState<UserFeatureUnlocks | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [welcomeSeen, setWelcomeSeen] = useState(true);
  const [welcomeLoading, setWelcomeLoading] = useState(true);
  const [reminderTime, setReminderTimeState] = useState('19:00');
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [creators, setCreators] = useState<Record<string, CreatorChannel>>({});
  const [courses, setCourses] = useState<Course[]>([]);
  const [masterclasses, setMasterclasses] = useState<Masterclass[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [lessonProgress, setLessonProgress] = useState<Record<string, LessonProgress>>({});
  const [courseProgress, setCourseProgress] = useState<Record<string, CourseProgress>>({});
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [totalNotesCount, setTotalNotesCount] = useState(0);

  const [activePlayback, setActivePlayback] = useState<ActivePlaybackTarget | null>(null);

  const adapter = useMemo(
    () => createAndroidPlatformAdapter(() => isOnlineRef.current),
    []
  );

  // Load saved preferences once on boot
  useEffect(() => {
    void (async () => {
      try {
        const [savedTheme, savedLang, savedWelcome, savedReminderTime] = await Promise.all([
          AsyncStorage.getItem(THEME_STORAGE_KEY),
          AsyncStorage.getItem(LANG_STORAGE_KEY),
          AsyncStorage.getItem(WELCOME_SEEN_STORAGE_KEY),
          AsyncStorage.getItem(REMINDER_TIME_STORAGE_KEY),
        ]);
        if (savedTheme === 'light' || savedTheme === 'dark') setThemeState(savedTheme);
        if (
          savedLang === 'en' ||
          savedLang === 'fr' ||
          savedLang === 'es' ||
          savedLang === 'ar'
        ) {
          setLanguageState(savedLang);
        }
        if (savedReminderTime && /^\d{2}:\d{2}$/.test(savedReminderTime)) {
          setReminderTimeState(savedReminderTime);
        }
        setWelcomeSeen(savedWelcome === '1');
      } catch {
        setWelcomeSeen(false);
      } finally {
        setWelcomeLoading(false);
      }
    })();
  }, []);

  // Handle Google Sign-In OAuth deep-link callback (skilliq://oauth/callback)
  useEffect(() => {
    const handleCallback = async (url: string | null) => {
      if (!url) return;
      try {
        const result = await completeMobileGoogleSignInFromUrl(url, mobileAuth);
        if (result === 'signed-in') {
          setGoogleAuthError(null);
        }
      } catch (err) {
        setGoogleAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
      }
    };

    void Linking.getInitialURL().then(handleCallback);
    const sub = Linking.addEventListener('url', (event) => {
      void handleCallback(event.url);
    });
    return () => sub.remove();
  }, []);

  // Network connectivity listener
  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      isOnlineRef.current = online;
      setIsOnline(online);
    });
    return () => unsub();
  }, []);

  // Subscribe to public catalog (matches Web/Desktop Firestore rules)
  useEffect(() => {
    void fetchMobilePlatformSettings().then(setSettings);
    const unsubCats = subscribeMobileCategories(setCategories);
    const unsubCreators = subscribeMobileCreators(setCreators);
    const unsubCourses = subscribePublishedCourses((items) => {
      setCourses(items);
      setCatalogLoading(false);
    });
    const unsubMc = subscribePublishedMasterclasses(setMasterclasses);
    return () => {
      unsubCats();
      unsubCreators();
      unsubCourses();
      unsubMc();
    };
  }, []);

  const refreshLearningState = useCallback(async (explicitUid?: string) => {
    const targetUid = explicitUid ?? mobileAuth.currentUser?.uid;
    if (!targetUid) {
      setEnrollments([]);
      setLessonProgress({});
      setCourseProgress({});
      setCertificates([]);
      setBookmarks([]);
      setTotalNotesCount(0);
      return;
    }
    try {
      const [data, userData] = await Promise.all([
        fetchMobileLearningState(targetUid),
        explicitUid ? Promise.resolve(null) : fetchMobileUserData(targetUid).catch(() => null),
      ]);
      setEnrollments(data.enrollments);
      setLessonProgress(data.lessonProgress);
      setCourseProgress(data.courseProgress);
      setCertificates(data.certificates);
      setBookmarks(data.bookmarks);
      setTotalNotesCount(data.totalNotesCount);
      if (userData?.profile) setProfile(userData.profile);
      if (userData?.unlocks) setUnlocks(userData.unlocks);
    } catch (err) {
      console.warn('Unable to load mobile learning state:', err);
    }
  }, []);

  // Flush queued offline playback positions when online & authenticated
  useEffect(() => {
    if (!isOnline || !user) return;
    void (async () => {
      const queued = await readMobileOfflineQueue(user.uid);
      if (queued.length === 0) return;
      const token = await user.getIdToken().catch(() => null);
      if (!token) return;
      for (const item of queued) {
        try {
          await syncOfflineProgressViaApi(token, item);
          await removeMobileOfflineQueueItem(user.uid, item.id);
        } catch {
          break;
        }
      }
    })();
  }, [isOnline, user]);

  const applyRemotePreferences = useCallback((remoteProfile: UserProfile) => {
    const remoteTheme = remoteProfile.preferredTheme;
    if (remoteTheme === 'light' || remoteTheme === 'dark') {
      setThemeState((prev) => {
        if (prev === remoteTheme) return prev;
        void AsyncStorage.setItem(THEME_STORAGE_KEY, remoteTheme).catch(() => {});
        return remoteTheme;
      });
    }
    const remoteLang = remoteProfile.preferredLanguage;
    if (remoteLang === 'en' || remoteLang === 'fr' || remoteLang === 'es' || remoteLang === 'ar') {
      setLanguageState((prev) => {
        if (prev === remoteLang) return prev;
        I18nManager.allowRTL(remoteLang === 'ar');
        void AsyncStorage.setItem(LANG_STORAGE_KEY, remoteLang).catch(() => {});
        return remoteLang;
      });
    }
    const remoteReminderTime = remoteProfile.studyPreferences?.reminderTime;
    if (remoteReminderTime && /^\d{2}:\d{2}$/.test(remoteReminderTime)) {
      setReminderTimeState((prev) => {
        if (prev === remoteReminderTime) return prev;
        void AsyncStorage.setItem(REMINDER_TIME_STORAGE_KEY, remoteReminderTime).catch(() => {});
        return remoteReminderTime;
      });
    }
  }, []);

  // Auth state observer + real-time cross-platform sync subscriptions
  useEffect(() => {
    let unsubData: (() => void) | null = null;
    const cleanupDataSubs = () => {
      if (unsubData) {
        unsubData();
        unsubData = null;
      }
    };

    const unsub = onAuthStateChanged(mobileAuth, async (fbUser) => {
      cleanupDataSubs();
      setUser(fbUser);
      if (!fbUser) {
        setAccount(null);
        setProfile(null);
        setUnlocks(null);
        setEnrollments([]);
        setLessonProgress({});
        setCourseProgress({});
        setCertificates([]);
        setBookmarks([]);
        setTotalNotesCount(0);
        setAuthLoading(false);
        return;
      }

      try {
        const fetched = await fetchMobileUserData(fbUser.uid);
        if (fetched.account && fetched.profile) {
          setAccount(fetched.account);
          setProfile(fetched.profile);
          setUnlocks(fetched.unlocks);
          applyRemotePreferences(fetched.profile);
        } else {
          const created = await ensureMobileUserRecords({
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: fbUser.displayName || 'Student',
            emailVerified: fbUser.emailVerified,
            photoURL: fbUser.photoURL || undefined,
          });
          setAccount(created.account);
          setProfile(created.profile);
          applyRemotePreferences(created.profile);
        }
        await refreshLearningState(fbUser.uid);

        const unsubProfile = subscribeMobileUserProfile(fbUser.uid, (remoteProfile) => {
          setProfile(remoteProfile);
          applyRemotePreferences(remoteProfile);
        });
        const unsubLearning = subscribeMobileLearningState(fbUser.uid, {
          onEnrollments: setEnrollments,
          onLessonProgress: setLessonProgress,
          onCourseProgress: setCourseProgress,
          onCertificates: setCertificates,
          onBookmarks: setBookmarks,
          onNotesCount: setTotalNotesCount,
        });
        unsubData = () => {
          unsubProfile();
          unsubLearning();
        };
      } catch (err) {
        console.warn('Mobile auth profile hydration failed:', err);
      } finally {
        setAuthLoading(false);
      }
    });
    return () => {
      cleanupDataSubs();
      unsub();
    };
  }, [applyRemotePreferences, refreshLearningState]);

  const setTheme = useCallback(async (mode: MobileThemeMode) => {
    setThemeState(mode);
    await AsyncStorage.setItem(THEME_STORAGE_KEY, mode).catch(() => {});
    if (mobileAuth.currentUser) {
      await updateMobileUserProfileFields(mobileAuth.currentUser.uid, {
        preferredTheme: mode,
      }).catch(() => {});
    }
  }, []);

  const setLanguage = useCallback(async (lang: MobileLanguageCode) => {
    setLanguageState(lang);
    const shouldBeRtl = lang === 'ar';
    I18nManager.allowRTL(shouldBeRtl);
    await AsyncStorage.setItem(LANG_STORAGE_KEY, lang).catch(() => {});
    if (mobileAuth.currentUser) {
      await updateMobileUserProfileFields(mobileAuth.currentUser.uid, {
        preferredLanguage: lang,
      }).catch(() => {});
    }
  }, []);

  const setReminderTime = useCallback(
    async (time: string) => {
      if (!/^\d{2}:\d{2}$/.test(time)) return;
      setReminderTimeState(time);
      await AsyncStorage.setItem(REMINDER_TIME_STORAGE_KEY, time).catch(() => {});
      if (mobileAuth.currentUser) {
        const nextStudyPrefs = {
          ...(profile?.studyPreferences || { dailyGoalMinutes: 30, remindersEnabled: true }),
          reminderTime: time,
        };
        setProfile((prev) => (prev ? { ...prev, studyPreferences: nextStudyPrefs } : prev));
        await updateMobileUserProfileFields(mobileAuth.currentUser.uid, {
          studyPreferences: nextStudyPrefs,
        }).catch(() => {});
      }
    },
    [profile?.studyPreferences]
  );

  const markWelcomeSeen = useCallback(async () => {
    setWelcomeSeen(true);
    await AsyncStorage.setItem(WELCOME_SEEN_STORAGE_KEY, '1').catch(() => {});
  }, []);

  const reopenWelcome = useCallback(() => {
    setWelcomeSeen(false);
  }, []);

  const clearGoogleAuthError = useCallback(() => {
    setGoogleAuthError(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setGoogleAuthError(null);
    const callbackUrl = await startMobileGoogleSignIn();
    if (callbackUrl) {
      await completeMobileGoogleSignInFromUrl(callbackUrl, mobileAuth);
      setGoogleAuthError(null);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setGoogleAuthError(null);
    await signInWithEmailAndPassword(mobileAuth, email.trim(), password);
  }, []);

  const registerWithEmail = useCallback(
    async (fullName: string, email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      if (!isAllowedGmailAddress(cleanEmail)) {
        throw createGmailOnlyError();
      }
      const cred = await createUserWithEmailAndPassword(mobileAuth, cleanEmail, password);
      const cleanName = fullName.trim() || 'Student';
      await updateProfile(cred.user, { displayName: cleanName });
      await sendEmailVerification(cred.user).catch(() => {});
      await ensureMobileUserRecords({
        uid: cred.user.uid,
        email: cleanEmail,
        displayName: cleanName,
        emailVerified: cred.user.emailVerified,
      });
    },
    []
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(mobileAuth, email.trim());
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (mobileAuth.currentUser) {
      await sendEmailVerification(mobileAuth.currentUser);
    }
  }, []);

  const refreshVerificationState = useCallback(async () => {
    if (!mobileAuth.currentUser) return false;
    await reload(mobileAuth.currentUser);
    const refreshed = mobileAuth.currentUser;
    setUser(refreshed);
    return refreshed.emailVerified;
  }, []);

  const signOutUser = useCallback(async () => {
    await firebaseSignOut(mobileAuth);
    setActivePlayback(null);
  }, []);

  const deleteAccount = useCallback(
    async (options?: { password?: string }) => {
      const currentUser = mobileAuth.currentUser;
      if (!currentUser) return;

      const emailLower = (currentUser.email || '').trim().toLowerCase();
      const isProtectedAdmin =
        isMobilePrimaryAdmin(currentUser.email, Boolean(currentUser.emailVerified)) ||
        emailLower === MOBILE_INITIAL_ADMIN_EMAIL.toLowerCase() ||
        account?.role === 'admin';
      if (isProtectedAdmin) {
        const blockedErr = new Error('Administrator accounts cannot be deleted.') as Error & {
          code?: string;
        };
        blockedErr.code = 'auth/admin-delete-protected';
        throw blockedErr;
      }

      if (!isOnlineRef.current) {
        const offlineErr = new Error('Offline: unable to delete account.') as Error & {
          code?: string;
        };
        offlineErr.code = 'auth/network-request-failed';
        throw offlineErr;
      }

      const providerIds = currentUser.providerData.map((p) => p.providerId).filter(Boolean);
      const hasPasswordProvider = providerIds.includes('password');
      const hasGoogleProvider = providerIds.includes('google.com');

      const reauthenticateUser = async (password?: string) => {
        if (password && currentUser.email) {
          const cred = EmailAuthProvider.credential(currentUser.email, password);
          await reauthenticateWithCredential(currentUser, cred);
          return;
        }
        if (hasGoogleProvider) {
          const callbackUrl = await startMobileGoogleSignIn();
          if (!callbackUrl) {
            const cancelErr = new Error('Verification cancelled.') as Error & { code?: string };
            cancelErr.code = 'auth/popup-closed-by-user';
            throw cancelErr;
          }
          const ok = await reauthenticateMobileGoogleFromUrl(callbackUrl, currentUser);
          if (!ok) {
            const cancelErr = new Error('Verification cancelled.') as Error & { code?: string };
            cancelErr.code = 'auth/popup-closed-by-user';
            throw cancelErr;
          }
          return;
        }
        const reauthErr = new Error('Recent authentication required.') as Error & { code?: string };
        reauthErr.code = 'auth/requires-recent-login';
        throw reauthErr;
      };

      const lastSignInMs = currentUser.metadata?.lastSignInTime
        ? Date.parse(currentUser.metadata.lastSignInTime)
        : 0;
      const isRecentLogin =
        Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs < 4 * 60 * 1000;

      if (options?.password) {
        await reauthenticateUser(options.password);
      } else if (!isRecentLogin) {
        if (hasGoogleProvider && !hasPasswordProvider) {
          await reauthenticateUser();
        } else if (hasPasswordProvider) {
          const reauthErr = new Error('Recent authentication required.') as Error & {
            code?: string;
          };
          reauthErr.code = 'auth/requires-recent-login';
          throw reauthErr;
        } else {
          await reauthenticateUser();
        }
      }

      const cleanupHandle = await deleteMobileAccountData(currentUser.uid);

      try {
        await deleteUser(currentUser);
      } catch (err) {
        const code = (err as { code?: string } | null)?.code || '';
        if (code === 'auth/requires-recent-login' && hasGoogleProvider && !options?.password) {
          try {
            await reauthenticateUser();
            await deleteUser(currentUser);
          } catch (retryErr) {
            await cleanupHandle.restore();
            throw retryErr;
          }
        } else {
          await cleanupHandle.restore();
          throw err;
        }
      }

      await cancelScheduledStudyReminders().catch(() => {});
      setActivePlayback(null);
      setUser(null);
      setAccount(null);
      setProfile(null);
      setUnlocks(null);
      setEnrollments([]);
      setLessonProgress({});
      setCourseProgress({});
      setCertificates([]);
      setBookmarks([]);
      setTotalNotesCount(0);
    },
    [account?.role]
  );

  const getIdToken = useCallback(async () => {
    if (!mobileAuth.currentUser) return null;
    return mobileAuth.currentUser.getIdToken();
  }, []);

  const saveProfilePatch = useCallback(
    async (
      patch: Partial<
        Pick<
          UserProfile,
          | 'fullName'
          | 'bio'
          | 'description'
          | 'preferredTheme'
          | 'preferredLanguage'
          | 'desktopNotifications'
          | 'studyPreferences'
          | 'privacy'
        >
      >
    ) => {
      if (!mobileAuth.currentUser) return;
      const uid = mobileAuth.currentUser.uid;
      await updateMobileUserProfileFields(uid, patch);
      const now = new Date().toISOString();
      if (patch.fullName && patch.fullName !== mobileAuth.currentUser.displayName) {
        try {
          await updateProfile(mobileAuth.currentUser, { displayName: patch.fullName });
        } catch {
          // non-blocking Auth displayName sync
        }
        setAccount((prev) =>
          prev ? { ...prev, displayName: patch.fullName!, updatedAt: now } : prev
        );
      }
      if (patch.fullName !== undefined || patch.bio !== undefined || patch.privacy !== undefined) {
        void syncMobilePublicProfilePatch(
          uid,
          {
            ...(patch.fullName !== undefined ? { fullName: patch.fullName } : {}),
            ...(patch.bio !== undefined ? { bio: patch.bio } : {}),
            ...(patch.privacy !== undefined ? { privacy: patch.privacy } : {}),
          },
          {
            fullName: patch.fullName ?? profile?.fullName ?? mobileAuth.currentUser.displayName ?? 'Student',
            bio: patch.bio ?? profile?.bio,
            privacy: patch.privacy ?? profile?.privacy,
            level: profile?.level,
            totalXp: profile?.totalXp,
            streakDays: profile?.streakDays,
          }
        );
      }
      setProfile((prev) => (prev ? { ...prev, ...patch, updatedAt: now } : prev));
    },
    [profile?.bio, profile?.fullName, profile?.level, profile?.privacy, profile?.streakDays, profile?.totalXp]
  );

  const enrollCourse = useCallback(
    async (courseId: string, firstLessonId?: string) => {
      if (!mobileAuth.currentUser) return;
      const uid = mobileAuth.currentUser.uid;
      const created = await enrollMobileInCourse(uid, courseId, firstLessonId);
      setEnrollments((prev) => {
        const next = prev.filter((e) => e.courseId !== courseId);
        return [created, ...next];
      });
      const existingRemoved = profile?.studyPreferences?.removedLearningCourseIds ?? [];
      if (existingRemoved.includes(courseId)) {
        const nextRemoved = existingRemoved.filter((id) => id !== courseId);
        const nextStudyPrefs = {
          ...(profile?.studyPreferences || { dailyGoalMinutes: 30, remindersEnabled: true }),
          removedLearningCourseIds: nextRemoved,
        };
        setProfile((prev) => (prev ? { ...prev, studyPreferences: nextStudyPrefs } : prev));
        void updateMobileUserProfileFields(uid, { studyPreferences: nextStudyPrefs }).catch(() => {});
      }
    },
    [profile?.studyPreferences]
  );

  const unenrollCourse = useCallback(
    async (courseId: string) => {
      if (!mobileAuth.currentUser) return;
      const uid = mobileAuth.currentUser.uid;
      await deleteMobileEnrollment(uid, courseId);
      setEnrollments((prev) => prev.filter((e) => e.courseId !== courseId));
      const existingRemoved = profile?.studyPreferences?.removedLearningCourseIds ?? [];
      if (!existingRemoved.includes(courseId)) {
        const nextRemoved = [...existingRemoved, courseId];
        const nextStudyPrefs = {
          ...(profile?.studyPreferences || { dailyGoalMinutes: 30, remindersEnabled: true }),
          removedLearningCourseIds: nextRemoved,
        };
        setProfile((prev) => (prev ? { ...prev, studyPreferences: nextStudyPrefs } : prev));
        void updateMobileUserProfileFields(uid, { studyPreferences: nextStudyPrefs }).catch(() => {});
      }
    },
    [profile?.studyPreferences]
  );

  const toggleBookmark = useCallback(
    async (itemType: 'course' | 'masterclass', itemId: string) => {
      if (!mobileAuth.currentUser) return;
      const uid = mobileAuth.currentUser.uid;
      const exists = bookmarks.some((b) => b.itemType === itemType && b.itemId === itemId);
      await toggleMobileBookmark(uid, itemType, itemId, exists);
      setBookmarks((prev) =>
        exists
          ? prev.filter((b) => !(b.itemType === itemType && b.itemId === itemId))
          : [
              {
                id: `${uid}_${itemType}_${itemId}`,
                userId: uid,
                itemType,
                itemId,
                createdAt: new Date().toISOString(),
              },
              ...prev,
            ]
      );
    },
    [bookmarks]
  );

  const isBookmarked = useCallback(
    (itemType: 'course' | 'masterclass', itemId: string) =>
      bookmarks.some((b) => b.itemType === itemType && b.itemId === itemId),
    [bookmarks]
  );

  const direction = resolveMobileLayoutDirection(language);
  const value = useMemo<MobileAppContextValue>(
    () => ({
      theme,
      palette: MOBILE_THEME_PALETTES[theme],
      language,
      direction,
      isRtl: direction === 'rtl',
      t: DICTIONARIES[language],
      ms: MOBILE_STRINGS[language],
      setTheme,
      setLanguage,
      reminderTime,
      setReminderTime,
      welcomeSeen,
      welcomeLoading,
      markWelcomeSeen,
      reopenWelcome,
      isOnline,
      openSafeExternalUrl: (url) => adapter.externalLinks.openExternal(url),
      user,
      account,
      profile,
      unlocks,
      authLoading,
      googleAuthError,
      clearGoogleAuthError,
      isAdmin: isMobilePrimaryAdmin(user?.email, Boolean(user?.emailVerified)),
      signInWithGoogle,
      signInWithEmail,
      registerWithEmail,
      sendPasswordReset,
      resendVerificationEmail,
      refreshVerificationState,
      signOutUser,
      deleteAccount,
      getIdToken,
      saveProfilePatch,
      categories,
      creators,
      courses,
      masterclasses,
      settings,
      enrollments,
      lessonProgress,
      courseProgress,
      certificates,
      bookmarks,
      totalNotesCount,
      catalogLoading,
      refreshLearningState: () => refreshLearningState(),
      enrollCourse,
      unenrollCourse,
      toggleBookmark,
      isBookmarked,
      activePlayback,
      setActivePlayback,
    }),
    [
      theme,
      language,
      direction,
      setTheme,
      setLanguage,
      reminderTime,
      setReminderTime,
      welcomeSeen,
      welcomeLoading,
      markWelcomeSeen,
      reopenWelcome,
      isOnline,
      adapter,
      user,
      account,
      profile,
      unlocks,
      authLoading,
      googleAuthError,
      clearGoogleAuthError,
      signInWithGoogle,
      signInWithEmail,
      registerWithEmail,
      sendPasswordReset,
      resendVerificationEmail,
      refreshVerificationState,
      signOutUser,
      deleteAccount,
      getIdToken,
      saveProfilePatch,
      categories,
      creators,
      courses,
      masterclasses,
      settings,
      enrollments,
      lessonProgress,
      courseProgress,
      certificates,
      bookmarks,
      totalNotesCount,
      catalogLoading,
      refreshLearningState,
      enrollCourse,
      unenrollCourse,
      toggleBookmark,
      isBookmarked,
      activePlayback,
    ]
  );

  return <MobileAppContext.Provider value={value}>{children}</MobileAppContext.Provider>;
}

export function useMobileApp(): MobileAppContextValue {
  const ctx = useContext(MobileAppContext);
  if (!ctx) throw new Error('useMobileApp must be used inside MobileAppProvider');
  return ctx;
}
