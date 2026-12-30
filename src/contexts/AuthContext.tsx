import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, INITIAL_ADMIN_EMAIL, testFirestoreConnection } from '../lib/firebase.ts';
import { isElectronEnvironment } from '../lib/desktopBridge.ts';
import { stripUndefinedDeep } from '../lib/firestoreService.ts';
import { useI18n } from '../i18n/index.tsx';
import { useTheme } from './ThemeContext.tsx';
import { normalizeContentLanguages } from '../shared/learning.ts';
import {
  createGmailOnlyError,
  extractFirebaseErrorCode,
  isAllowedGmailAddress,
  normalizeEmailAddress,
} from '../shared/authValidation.ts';
import type { AppLanguage, UserAccount, UserProfile, UserRole } from '../shared/types.ts';

function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export type StudentProfileUpdates = Partial<
  Pick<
    UserProfile,
    | 'fullName'
    | 'avatarUrl'
    | 'bannerUrl'
    | 'bio'
    | 'description'
    | 'preferredTheme'
    | 'preferredLanguage'
    | 'desktopNotifications'
    | 'socialLinks'
    | 'schoolInfo'
    | 'careerInfo'
    | 'certificatesInfo'
    | 'noteSettings'
    | 'studyPreferences'
    | 'privacy'
  >
>;

interface AuthContextValue {
  firebaseUser: User | null;
  account: UserAccount | null;
  profile: UserProfile | null;
  role: UserRole;
  isAdmin: boolean;
  isPartner: boolean;
  isStaff: boolean;
  isAuthReady: boolean;
  isVerified: boolean;
  firebaseConnected: boolean;
  getIdToken: () => Promise<string | null>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  sendResetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  reloadVerificationStatus: () => Promise<boolean>;
  updateStudentProfile: (updates: StudentProfileUpdates) => Promise<void>;
  contentLanguages: AppLanguage[];
  setContentLanguages: (languages: AppLanguage[]) => Promise<void>;
  deleteStudentAccount: (options?: { password?: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfileFromDb: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const GUEST_CONTENT_LANGUAGES_KEY = 'skilliq_guest_content_languages';
const DEFAULT_GUEST_CONTENT_LANGUAGES: AppLanguage[] = ['en'];

function readGuestContentLanguages(): AppLanguage[] {
  try {
    const raw = localStorage.getItem(GUEST_CONTENT_LANGUAGES_KEY);
    if (raw === null) return [...DEFAULT_GUEST_CONTENT_LANGUAGES];
    return normalizeContentLanguages(JSON.parse(raw));
  } catch {
    return [...DEFAULT_GUEST_CONTENT_LANGUAGES];
  }
}

function writeGuestContentLanguages(languages: AppLanguage[]): void {
  try {
    localStorage.setItem(GUEST_CONTENT_LANGUAGES_KEY, JSON.stringify(languages));
  } catch {
    // ignore storage errors
  }
}

function readCachedContentLanguages(uid: string): AppLanguage[] {
  try {
    const raw = localStorage.getItem(`skilliq_content_languages_${uid}`);
    if (!raw) return [];
    return normalizeContentLanguages(JSON.parse(raw));
  } catch {
    return [];
  }
}

function writeCachedContentLanguages(uid: string, languages: AppLanguage[]): void {
  try {
    localStorage.setItem(`skilliq_content_languages_${uid}`, JSON.stringify(languages));
  } catch {
    // ignore storage errors
  }
}

interface CachedAuthSnapshot {
  account: UserAccount;
  profile: UserProfile;
  role: UserRole;
}

function readCachedAuthSnapshot(uid: string): CachedAuthSnapshot | null {
  try {
    const raw = localStorage.getItem(`skilliq_cached_auth_snapshot_${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedAuthSnapshot>;
    if (!parsed || !parsed.account || !parsed.profile) return null;
    if (parsed.account.uid !== uid || parsed.profile.uid !== uid) return null;
    const safeRole: UserRole =
      parsed.role === 'admin' || parsed.role === 'partner' || parsed.role === 'student'
        ? parsed.role
        : 'student';
    return {
      account: parsed.account,
      profile: parsed.profile,
      role: safeRole,
    };
  } catch {
    return null;
  }
}

function writeCachedAuthSnapshot(uid: string, snapshot: CachedAuthSnapshot): void {
  try {
    localStorage.setItem(`skilliq_cached_auth_snapshot_${uid}`, JSON.stringify(snapshot));
  } catch {
    // ignore storage errors
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { language, setLanguage, t } = useI18n();
  const { theme, setTheme } = useTheme();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<UserRole>('student');
  const [contentLanguages, setContentLanguagesState] = useState<AppLanguage[]>(() =>
    readGuestContentLanguages()
  );
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [firebaseConnected, setFirebaseConnected] = useState(true);

  const themeRef = useRef(theme);
  const languageRef = useRef(language);
  const profileRef = useRef<UserProfile | null>(null);
  const roleRef = useRef<UserRole>('student');
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);
  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  const withAuthTimeout = useCallback(
    async <T,>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> => {
      let timerId: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          promise,
          new Promise<T>((resolve) => {
            timerId = setTimeout(() => resolve(fallback), timeoutMs);
          }),
        ]);
      } finally {
        if (timerId !== undefined) clearTimeout(timerId);
      }
    },
    []
  );

  const resolveUserData = useCallback(
    async (user: User) => {
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      const cachedSnapshot = readCachedAuthSnapshot(user.uid);

      let claims: Record<string, unknown> = {};
      try {
        const tokenResult = await withAuthTimeout(user.getIdTokenResult(), 5000, null);
        if (tokenResult) {
          claims = (tokenResult.claims as Record<string, unknown>) || {};
        }
      } catch {
        // Offline or transient token refresh failure — keep running with cached role/claims
      }

      const claimsPartner = claims.role === 'partner';
      const emailIsInitialAdmin =
        Boolean(user.email) &&
        user.email!.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase() &&
        user.emailVerified;

      let firestoreRole: UserRole | null = null;
      try {
        const roleRef = doc(db, 'roles', user.uid);
        const rolePromise = isOnline
          ? getDoc(roleRef)
          : getDocFromCache(roleRef).catch(() => getDoc(roleRef));
        const roleSnap = await withAuthTimeout(rolePromise, 4500, null);
        const val = roleSnap?.exists() ? roleSnap.data()?.role : undefined;
        if (val === 'partner' || val === 'student') {
          firestoreRole = val;
        }
      } catch {
        // roles doc may not exist or cache missed offline
      }

      const resolvedRole: UserRole = emailIsInitialAdmin
        ? 'admin'
        : claimsPartner || firestoreRole === 'partner'
          ? 'partner'
          : cachedSnapshot?.role && cachedSnapshot.role !== 'admin' && !isOnline
            ? cachedSnapshot.role
            : 'student';
      setRole(resolvedRole);

      const now = new Date().toISOString();
      const userRef = doc(db, 'users', user.uid);
      const profileRef = doc(db, 'userProfiles', user.uid);

      const getDocOfflineAware = async (ref: ReturnType<typeof doc>) => {
        try {
          return await getDoc(ref);
        } catch (err) {
          if (!isOnline) {
            return await getDocFromCache(ref);
          }
          throw err;
        }
      };

      try {
        const pairResult = await withAuthTimeout(
          Promise.all([getDocOfflineAware(userRef), getDocOfflineAware(profileRef)]),
          6000,
          null
        );
        if (!pairResult) {
          throw new Error('AUTH_PROFILE_READ_TIMEOUT');
        }
        const [userSnap, profileSnap] = pairResult;

        let resolvedAcc: UserAccount;
        if (!userSnap.exists()) {
          const newAcc: UserAccount = cachedSnapshot?.account
            ? { ...cachedSnapshot.account, role: resolvedRole }
            : {
                uid: user.uid,
                email: user.email || '',
                displayName: user.displayName || user.email?.split('@')[0] || 'Student',
                photoURL: user.photoURL || '',
                emailVerified: user.emailVerified,
                role: 'student',
                createdAt: now,
                updatedAt: now,
              };
          if (isOnline) {
            await setDoc(userRef, newAcc);
          } else {
            void setDoc(userRef, newAcc).catch((err) =>
              console.warn('Deferred offline user account write:', err)
            );
          }
          resolvedAcc = { ...newAcc, role: resolvedRole };
        } else {
          const existingAcc = userSnap.data() as UserAccount;
          resolvedAcc = { ...existingAcc, role: resolvedRole };
        }
        setAccount(resolvedAcc);

        let resolvedProf: UserProfile;
        if (!profileSnap.exists()) {
          const cachedContentLangs = readCachedContentLanguages(user.uid);
          const newProf: UserProfile = cachedSnapshot?.profile
            ? cachedSnapshot.profile
            : {
                uid: user.uid,
                fullName: user.displayName || user.email?.split('@')[0] || 'Student',
                avatarUrl: user.photoURL || '',
                preferredTheme: themeRef.current,
                preferredLanguage: languageRef.current,
                desktopNotifications: true,
                totalXp: 0,
                level: 1,
                streakDays: 0,
                enrolledCount: 0,
                completedCoursesCount: 0,
                certificatesCount: 0,
                ...(cachedContentLangs.length > 0
                  ? { studyPreferences: { contentLanguages: cachedContentLangs } }
                  : {}),
                createdAt: now,
                updatedAt: now,
              };
          if (isOnline) {
            await setDoc(profileRef, newProf);
          } else {
            void setDoc(profileRef, newProf).catch((err) =>
              console.warn('Deferred offline user profile write:', err)
            );
          }
          resolvedProf = newProf;
          setProfile(newProf);
          setContentLanguagesState(
            Array.isArray(newProf.studyPreferences?.contentLanguages)
              ? normalizeContentLanguages(newProf.studyPreferences.contentLanguages)
              : cachedContentLangs
          );
        } else {
          const existingProf = profileSnap.data() as UserProfile;
          const resolvedContentLangs = Array.isArray(existingProf.studyPreferences?.contentLanguages)
            ? normalizeContentLanguages(existingProf.studyPreferences?.contentLanguages)
            : readCachedContentLanguages(user.uid);
          resolvedProf = existingProf;
          setProfile(existingProf);
          setContentLanguagesState(resolvedContentLangs);
          writeCachedContentLanguages(user.uid, resolvedContentLangs);
          if (existingProf.preferredLanguage) {
            setLanguage(existingProf.preferredLanguage);
          }
          if (existingProf.preferredTheme) {
            const currentExplicitTheme = themeRef.current;
            if (currentExplicitTheme === 'dark' || currentExplicitTheme === 'light') {
              if (isOnline && existingProf.preferredTheme !== currentExplicitTheme) {
                resolvedProf = { ...existingProf, preferredTheme: currentExplicitTheme, updatedAt: now };
                setProfile(resolvedProf);
                void updateDoc(profileRef, {
                  preferredTheme: currentExplicitTheme,
                  updatedAt: now,
                }).catch(() => {
                  // non-fatal preference sync failure
                });
              }
            } else {
              setTheme(existingProf.preferredTheme);
            }
          }
        }

        writeCachedAuthSnapshot(user.uid, {
          account: resolvedAcc,
          profile: resolvedProf,
          role: resolvedRole,
        });
      } catch (err) {
        console.warn('Unable to sync user profile with Firestore:', err);
        if (cachedSnapshot) {
          const cachedLangs = Array.isArray(cachedSnapshot.profile.studyPreferences?.contentLanguages)
            ? normalizeContentLanguages(cachedSnapshot.profile.studyPreferences.contentLanguages)
            : readCachedContentLanguages(user.uid);
          setAccount({ ...cachedSnapshot.account, role: resolvedRole });
          setProfile(cachedSnapshot.profile);
          setContentLanguagesState(cachedLangs);
          if (cachedSnapshot.profile.preferredLanguage) {
            setLanguage(cachedSnapshot.profile.preferredLanguage);
          }
          if (cachedSnapshot.profile.preferredTheme) {
            if (themeRef.current === 'system') {
              setTheme(cachedSnapshot.profile.preferredTheme);
            }
          }
          return;
        }
        const cachedContentLangs = readCachedContentLanguages(user.uid);
        setAccount({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email?.split('@')[0] || 'Student',
          photoURL: user.photoURL || '',
          emailVerified: user.emailVerified,
          role: resolvedRole,
          createdAt: now,
        });
        setProfile({
          uid: user.uid,
          fullName: user.displayName || user.email?.split('@')[0] || 'Student',
          avatarUrl: user.photoURL || '',
          preferredTheme: themeRef.current,
          preferredLanguage: languageRef.current,
          desktopNotifications: true,
          totalXp: 0,
          level: 1,
          streakDays: 0,
          enrolledCount: 0,
          completedCoursesCount: 0,
          certificatesCount: 0,
          studyPreferences: {
            contentLanguages: cachedContentLangs,
          },
          createdAt: now,
        });
        setContentLanguagesState(cachedContentLangs);
      }
    },
    [setLanguage, setTheme, withAuthTimeout]
  );

  useEffect(() => {
    let cancelled = false;
    const runConnectionCheck = () => {
      void testFirestoreConnection().then((res) => {
        if (!cancelled) setFirebaseConnected(res.ok);
      });
    };
    const handleOffline = () => {
      if (!cancelled) setFirebaseConnected(false);
    };

    runConnectionCheck();
    if (typeof window !== 'undefined') {
      window.addEventListener('online', runConnectionCheck);
      window.addEventListener('offline', handleOffline);
    }

    const REDIRECT_PENDING_KEY = 'skilliq_google_redirect_pending';
    let redirectCheckDone = isElectronEnvironment();
    let initialAuthSnapshotSeen = false;
    let latestObservedUser: User | null = null;

    const finalizeAuthCheck = () => {
      if (!cancelled && redirectCheckDone && initialAuthSnapshotSeen) {
        setIsAuthReady(true);
      }
    };

    if (!isElectronEnvironment()) {
      const redirectPromise = Promise.race([
        getRedirectResult(auth),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]);
      void redirectPromise
        .then(async (result) => {
          if (cancelled) return;
          if (result?.user) {
            try {
              sessionStorage.removeItem(REDIRECT_PENDING_KEY);
            } catch {
              // ignore storage errors
            }
            latestObservedUser = result.user;
            setFirebaseUser(result.user);
            await resolveUserData(result.user);
          } else {
            try {
              const wasPending = sessionStorage.getItem(REDIRECT_PENDING_KEY) === '1';
              if (wasPending) {
                sessionStorage.removeItem(REDIRECT_PENDING_KEY);
              }
            } catch {
              // ignore storage errors
            }
          }
        })
        .catch((err) => {
          console.warn('Google redirect sign-in result check failed:', err);
          try {
            sessionStorage.removeItem(REDIRECT_PENDING_KEY);
          } catch {
            // ignore storage errors
          }
        })
        .finally(() => {
          redirectCheckDone = true;
          finalizeAuthCheck();
        });
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      try {
        latestObservedUser = user;
        if (user) {
          setFirebaseUser(user);
          await resolveUserData(user);
        } else if (redirectCheckDone || !latestObservedUser) {
          setFirebaseUser(null);
          setAccount(null);
          setProfile(null);
          setRole('student');
          setContentLanguagesState(readGuestContentLanguages());
        }
      } finally {
        initialAuthSnapshotSeen = true;
        finalizeAuthCheck();
      }
    });
    const authReadyFailsafe = setTimeout(() => {
      if (!cancelled) {
        redirectCheckDone = true;
        initialAuthSnapshotSeen = true;
        setIsAuthReady(true);
      }
    }, 6500);

    return () => {
      cancelled = true;
      clearTimeout(authReadyFailsafe);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', runConnectionCheck);
        window.removeEventListener('offline', handleOffline);
      }
      unsubscribe();
    };
  }, [resolveUserData]);

  // Real-time userProfiles subscription so Android edits sync live to Web/Desktop
  const activeUid = firebaseUser?.uid ?? null;
  useEffect(() => {
    if (!activeUid) return;
    const unsub = onSnapshot(
      doc(db, 'userProfiles', activeUid),
      (snap) => {
        if (!snap.exists()) return;
        const remote = snap.data() as UserProfile;
        profileRef.current = remote;
        setProfile(remote);
        if (remote.fullName) {
          setAccount((prev) =>
            prev && prev.displayName !== remote.fullName
              ? { ...prev, displayName: remote.fullName }
              : prev
          );
        }
        if (remote.preferredTheme === 'light' || remote.preferredTheme === 'dark') {
          setTheme(remote.preferredTheme);
        }
        if (
          remote.preferredLanguage === 'en' ||
          remote.preferredLanguage === 'fr' ||
          remote.preferredLanguage === 'es' ||
          remote.preferredLanguage === 'ar'
        ) {
          setLanguage(remote.preferredLanguage);
        }
        if (remote.studyPreferences?.contentLanguages !== undefined) {
          const clean = normalizeContentLanguages(remote.studyPreferences.contentLanguages);
          setContentLanguagesState(clean);
          writeCachedContentLanguages(activeUid, clean);
        }
      },
      () => {
        // non-fatal: local cache remains available when offline
      }
    );
    return () => unsub();
  }, [activeUid, setLanguage, setTheme]);

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      if (!isAllowedGmailAddress(email)) {
        throw createGmailOnlyError(t.auth.gmailOnlyError);
      }
      await signInWithEmailAndPassword(auth, normalizeEmailAddress(email), password);
    },
    [t.auth.gmailOnlyError]
  );

  const registerWithEmail = useCallback(
    async (fullName: string, email: string, password: string) => {
      if (!isAllowedGmailAddress(email)) {
        throw createGmailOnlyError(t.auth.gmailOnlyError);
      }
      const cred = await createUserWithEmailAndPassword(
        auth,
        normalizeEmailAddress(email),
        password
      );
      await updateProfile(cred.user, { displayName: fullName.trim() });
      await sendEmailVerification(cred.user);
    },
    [t.auth.gmailOnlyError]
  );

  const loginWithGoogle = useCallback(async () => {
    if (isElectronEnvironment() && window.skilliqDesktop?.signInWithGoogle) {
      const tokens = await window.skilliqDesktop.signInWithGoogle();
      const credential = GoogleAuthProvider.credential(tokens.idToken, tokens.accessToken);
      const result = await signInWithCredential(auth, credential);
      setFirebaseUser(result.user);
      await resolveUserData(result.user);
      return;
    }
    try {
      await setPersistence(auth, browserLocalPersistence);
    } catch {
      // keep existing configured persistence chain (IndexedDB / localStorage)
    }
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const result = await signInWithPopup(auth, provider);
      if (result?.user) {
        setFirebaseUser(result.user);
        await resolveUserData(result.user);
      }
    } catch (err) {
      const code = extractFirebaseErrorCode(err);
      if (
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment') &&
        !isEmbeddedIframe()
      ) {
        try {
          sessionStorage.setItem('skilliq_google_redirect_pending', '1');
        } catch {
          // ignore storage errors
        }
        await signInWithRedirect(auth, provider);
        return;
      }
      throw err;
    }
  }, [resolveUserData]);

  const sendResetPassword = useCallback(
    async (email: string) => {
      if (!isAllowedGmailAddress(email)) {
        throw createGmailOnlyError(t.auth.gmailOnlyError);
      }
      await sendPasswordResetEmail(auth, normalizeEmailAddress(email));
    },
    [t.auth.gmailOnlyError]
  );

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  }, []);

  const reloadVerificationStatus = useCallback(async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const verified = Boolean(auth.currentUser.emailVerified);
    if (verified) {
      await resolveUserData(auth.currentUser);
    }
    return verified;
  }, [resolveUserData]);

  const updateStudentProfile = useCallback(
    async (updates: StudentProfileUpdates) => {
      const currentProfile = profileRef.current;
      if (!auth.currentUser || !currentProfile) return;
      const now = new Date().toISOString();
      const sanitizedUpdates = stripUndefinedDeep(updates) as Record<string, unknown>;

      const nextProfile: UserProfile = {
        ...currentProfile,
        ...updates,
        updatedAt: now,
      };
      profileRef.current = nextProfile;
      setProfile(nextProfile);
      if (updates.studyPreferences?.contentLanguages !== undefined) {
        const cleanLangs = normalizeContentLanguages(updates.studyPreferences.contentLanguages);
        setContentLanguagesState(cleanLangs);
        writeCachedContentLanguages(auth.currentUser.uid, cleanLangs);
      }
      if (updates.fullName) {
        setAccount((prev) => (prev ? { ...prev, displayName: updates.fullName!, updatedAt: now } : prev));
      }
      if (updates.preferredLanguage) setLanguage(updates.preferredLanguage);
      if (updates.preferredTheme) setTheme(updates.preferredTheme);

      const currentSnapshot = readCachedAuthSnapshot(auth.currentUser.uid);
      if (currentSnapshot) {
        writeCachedAuthSnapshot(auth.currentUser.uid, {
          account: updates.fullName
            ? { ...currentSnapshot.account, displayName: updates.fullName, updatedAt: now }
            : currentSnapshot.account,
          profile: nextProfile,
          role: currentSnapshot.role,
        });
      }

      const authUpdates: { displayName?: string; photoURL?: string } = {};
      if (updates.fullName && updates.fullName !== auth.currentUser.displayName) {
        authUpdates.displayName = updates.fullName;
      }
      if (
        typeof updates.avatarUrl === 'string' &&
        updates.avatarUrl.startsWith('https://') &&
        updates.avatarUrl.length <= 512 &&
        updates.avatarUrl !== auth.currentUser.photoURL
      ) {
        authUpdates.photoURL = updates.avatarUrl;
      }
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (Object.keys(authUpdates).length > 0 && isOnline) {
        try {
          await updateProfile(auth.currentUser, authUpdates);
        } catch {
          // ignore Firebase Auth photoURL constraints
        }
      }

      const profileUpdateOp = updateDoc(doc(db, 'userProfiles', auth.currentUser.uid), {
        ...sanitizedUpdates,
        updatedAt: now,
      });
      if (!isOnline) {
        void profileUpdateOp.catch((err) => {
          console.warn('Deferred offline profile update:', err);
        });
        return;
      }

      try {
        await profileUpdateOp;
      } catch (err) {
        console.warn('Profile Firestore update failed:', err);
        throw err;
      }
    },
    [setLanguage, setTheme]
  );

  const setContentLanguages = useCallback(
    async (next: AppLanguage[]) => {
      const clean = normalizeContentLanguages(next);
      setContentLanguagesState(clean);
      const user = auth.currentUser;
      const currentProfile = profileRef.current;
      if (!user) {
        writeGuestContentLanguages(clean);
        return;
      }
      writeCachedContentLanguages(user.uid, clean);
      if (!currentProfile) return;
      try {
        await updateStudentProfile({
          studyPreferences: {
            ...currentProfile.studyPreferences,
            contentLanguages: clean,
          },
        });
      } catch {
        // local state & cache already updated; Firestore retry happens on next save
      }
    },
    [updateStudentProfile]
  );

  const deleteStudentAccount = useCallback(async (options?: { password?: string }) => {
    const user = auth.currentUser;
    if (!user) return;
    const isInitialAdminEmail =
      Boolean(user.email) &&
      user.email!.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase();
    if (isInitialAdminEmail || roleRef.current === 'admin') {
      const blockedErr = new Error('Primary admin account cannot be deleted.') as Error & {
        code?: string;
      };
      blockedErr.code = 'auth/admin-delete-protected';
      throw blockedErr;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const offlineErr = new Error('Offline: unable to delete account.') as Error & { code?: string };
      offlineErr.code = 'auth/network-request-failed';
      throw offlineErr;
    }

    const uid = user.uid;
    const providerIds = user.providerData.map((p) => p.providerId).filter(Boolean);
    const hasPasswordProvider = providerIds.includes('password');
    const hasGoogleProvider = providerIds.includes('google.com');

    const reauthenticateCurrentUser = async (password?: string) => {
      if (password && user.email) {
        const cred = EmailAuthProvider.credential(user.email, password);
        await reauthenticateWithCredential(user, cred);
        return;
      }
      if (hasGoogleProvider) {
        if (isElectronEnvironment() && window.skilliqDesktop?.signInWithGoogle) {
          const tokens = await window.skilliqDesktop.signInWithGoogle();
          const cred = GoogleAuthProvider.credential(tokens.idToken, tokens.accessToken);
          await reauthenticateWithCredential(user, cred);
          return;
        }
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        await reauthenticateWithPopup(user, provider);
        return;
      }
      const reauthErr = new Error('Recent authentication required.') as Error & { code?: string };
      reauthErr.code = 'auth/requires-recent-login';
      throw reauthErr;
    };

    const lastSignInMs = user.metadata?.lastSignInTime
      ? Date.parse(user.metadata.lastSignInTime)
      : 0;
    const isRecentLogin =
      Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs < 4 * 60 * 1000;

    if (options?.password) {
      await reauthenticateCurrentUser(options.password);
    } else if (!isRecentLogin) {
      if (hasGoogleProvider && !hasPasswordProvider) {
        await reauthenticateCurrentUser();
      } else if (hasPasswordProvider) {
        const reauthErr = new Error('Recent authentication required.') as Error & { code?: string };
        reauthErr.code = 'auth/requires-recent-login';
        throw reauthErr;
      } else {
        await reauthenticateCurrentUser();
      }
    }

    // Snapshot core docs so we can restore them if deleteUser fails due to auth/requires-recent-login or popup cancellation
    const [userSnap, profileSnap, publicProfileSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)).catch(() => null),
      getDoc(doc(db, 'userProfiles', uid)).catch(() => null),
      getDoc(doc(db, 'publicProfiles', uid)).catch(() => null),
    ]);

    const restoreCoreDocs = async () => {
      await Promise.allSettled([
        userSnap?.exists() ? setDoc(doc(db, 'users', uid), userSnap.data()) : Promise.resolve(),
        profileSnap?.exists()
          ? setDoc(doc(db, 'userProfiles', uid), profileSnap.data())
          : Promise.resolve(),
        publicProfileSnap?.exists()
          ? setDoc(doc(db, 'publicProfiles', uid), publicProfileSnap.data())
          : Promise.resolve(),
      ]);
    };

    const deleteOwnedDocsByQuery = async (collectionName: string) => {
      try {
        const snap = await getDocs(query(collection(db, collectionName), where('userId', '==', uid)));
        if (!snap.empty) {
          await Promise.allSettled(snap.docs.map((d) => deleteDoc(d.ref)));
        }
      } catch {
        // ignore missing or restricted collections
      }
    };

    await Promise.allSettled([
      deleteDoc(doc(db, 'publicProfiles', uid)),
      deleteDoc(doc(db, 'userProfiles', uid)),
      deleteDoc(doc(db, 'users', uid)),
      deleteDoc(doc(db, 'userTelemetry', uid)),
      deleteOwnedDocsByQuery('enrollments'),
      deleteOwnedDocsByQuery('bookmarks'),
      deleteOwnedDocsByQuery('lessonNotes'),
    ]);

    try {
      await deleteUser(user);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code || '';
      if (code === 'auth/requires-recent-login' && hasGoogleProvider && !options?.password) {
        try {
          await reauthenticateCurrentUser();
          await deleteUser(user);
        } catch (retryErr) {
          await restoreCoreDocs();
          throw retryErr;
        }
      } else {
        await restoreCoreDocs();
        throw err;
      }
    }

    try {
      localStorage.removeItem(`skilliq_cached_auth_snapshot_${uid}`);
      localStorage.removeItem(`skilliq_content_languages_${uid}`);
      localStorage.removeItem(`skilliq_certificates_${uid}`);
      localStorage.removeItem(`skilliq_daily_activity_${uid}`);
      localStorage.removeItem(`skilliq_daily_study_${uid}`);
      localStorage.removeItem(`skilliq_seen_favorites_${uid}`);
    } catch {
      // ignore storage errors
    }

    profileRef.current = null;
    setFirebaseUser(null);
    setAccount(null);
    setProfile(null);
    setRole('student');
    setContentLanguagesState(readGuestContentLanguages());
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const refreshProfileFromDb = useCallback(async () => {
    if (auth.currentUser) {
      await resolveUserData(auth.currentUser);
    }
  }, [resolveUserData]);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      account,
      profile,
      role,
      isAdmin: role === 'admin',
      isPartner: role === 'partner',
      isStaff: role === 'admin' || role === 'partner',
      isAuthReady,
      isVerified: Boolean(firebaseUser?.emailVerified),
      firebaseConnected,
      getIdToken,
      loginWithEmail,
      registerWithEmail,
      loginWithGoogle,
      sendResetPassword,
      resendVerificationEmail,
      reloadVerificationStatus,
      updateStudentProfile,
      contentLanguages,
      setContentLanguages,
      deleteStudentAccount,
      logout,
      refreshProfileFromDb,
    }),
    [
      firebaseUser,
      account,
      profile,
      role,
      isAuthReady,
      firebaseConnected,
      getIdToken,
      loginWithEmail,
      registerWithEmail,
      loginWithGoogle,
      sendResetPassword,
      resendVerificationEmail,
      reloadVerificationStatus,
      updateStudentProfile,
      contentLanguages,
      setContentLanguages,
      deleteStudentAccount,
      logout,
      refreshProfileFromDb,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
