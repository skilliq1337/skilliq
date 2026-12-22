import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Bell,
  Briefcase,
  CheckCircle2,
  Eye,
  FileText,
  Globe,
  GraduationCap,
  Image as ImageIcon,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Save,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth, type StudentProfileUpdates } from '../../contexts/AuthContext.tsx';
import { useTheme } from '../../contexts/ThemeContext.tsx';
import {
  APP_VERSION,
  cancelDesktopUpdateDownload,
  checkDesktopUpdates,
  downloadDesktopUpdate,
  getDesktopUpdateStatus,
  installDesktopUpdate,
  isElectronEnvironment,
  setDesktopUpdateChannel,
  subscribeDesktopUpdateStatus,
  toggleDesktopFullscreen,
} from '../../lib/desktopBridge.ts';
import type {
  DesktopUpdateChannel,
  DesktopUpdateStatusPayload,
} from '../../../electron/preload.ts';
import { triggerOpenUpdatePopup, triggerOpenWhatsNewModal } from '../common/UpdateWhatsNewSystem.tsx';
import { checkForWebUpdate } from '../../lib/webUpdater.ts';
import {
  resolvePrivacySettings,
  sanitizeCareerInfo,
  sanitizeCertificatesInfo,
  sanitizeSafeUrl,
  sanitizeSchoolInfo,
  sanitizeSocialLinks,
  sanitizeUsername,
} from '../../shared/publicProfile.ts';
import {
  SOCIAL_PLATFORM_META,
  SocialPlatformIcon,
  WEBSITE_ICON_OPTIONS,
  WebsiteLinkIcon,
} from '../common/SocialPlatformIcons.tsx';
import { LearnerProfileShowcase } from '../common/LearnerProfileShowcase.tsx';
import { ContentLanguageSelector } from '../common/ContentLanguageSelector.tsx';
import { normalizeContentLanguages } from '../../shared/learning.ts';
import type {
  AppLanguage,
  AppTheme,
  LessonNoteTag,
  PersonalPrivateNote,
  UserCareerEntry,
  UserCareerInfo,
  UserCertificateEntry,
  UserCertificatesInfo,
  UserNoteSettings,
  UserPrivacySettings,
  UserSchoolEntry,
  UserSchoolInfo,
  UserSocialLinks,
  UserStudyPreferences,
  UserWebsiteIcon,
  UserWebsiteLink,
} from '../../shared/types.ts';

type SettingsTab = 'profile' | 'academic' | 'social' | 'focus' | 'privacy';

const BANNER_PRESETS: Array<{ id: string; label: string; from: string; to: string }> = [
  { id: 'ocean', label: 'Ocean', from: '#1d4ed8', to: '#0284c7' },
  { id: 'indigo', label: 'Indigo', from: '#4338ca', to: '#7c3aed' },
  { id: 'emerald', label: 'Emerald', from: '#047857', to: '#0d9488' },
  { id: 'sunset', label: 'Sunset', from: '#d97706', to: '#e11d48' },
  { id: 'rose', label: 'Rose', from: '#be185d', to: '#f43f5e' },
  { id: 'teal', label: 'Teal', from: '#0f766e', to: '#06b6d4' },
  { id: 'violet', label: 'Violet', from: '#5b21b6', to: '#c026d3' },
  { id: 'slate', label: 'Carbon', from: '#0f172a', to: '#334155' },
];

const AVATAR_PRESETS: Array<{ id: string; bg1: string; bg2: string }> = [
  { id: 'blue', bg1: '#2563eb', bg2: '#38bdf8' },
  { id: 'violet', bg1: '#6d28d9', bg2: '#a855f7' },
  { id: 'emerald', bg1: '#059669', bg2: '#34d399' },
  { id: 'amber', bg1: '#ea580c', bg2: '#f59e0b' },
  { id: 'rose', bg1: '#e11d48', bg2: '#fb7185' },
  { id: 'slate', bg1: '#1e293b', bg2: '#475569' },
];

function createLocalId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function renderGradientImage(
  from: string,
  to: string,
  width: number,
  height: number,
  letter?: string
): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, from);
    grad.addColorStop(1, to);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    if (letter) {
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.font = `700 ${Math.round(height * 0.46)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letter.charAt(0).toUpperCase(), width / 2, height / 2 + 2);
    }
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.9);
    if (jpegUrl && jpegUrl.length < 160000) return jpegUrl;
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return '';
  }
}

async function compressImageFile(
  file: File,
  maxWidth: number,
  maxHeight: number,
  maxChars: number
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image format'));
    image.src = dataUrl;
  });

  const ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
  const w = Math.max(1, Math.round(img.width * ratio));
  const h = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(img, 0, 0, w, h);

  for (const quality of [0.85, 0.72, 0.56, 0.4]) {
    const candidate = canvas.toDataURL('image/jpeg', quality);
    if (candidate.length <= maxChars) return candidate;
  }
  return canvas.toDataURL('image/jpeg', 0.3);
}

export function SettingsView({ onOpenProfile }: { onOpenProfile?: () => void }) {
  const { t, language, setLanguage } = useI18n();
  const { theme, setTheme } = useTheme();
  const { firebaseUser, account, profile, isAdmin, updateStudentProfile, deleteStudentAccount } =
    useAuth();

  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');

  // Profile & Media
  const [fullName, setFullName] = useState(profile?.fullName || account?.displayName || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl || '');
  const [bannerUrl, setBannerUrl] = useState(profile?.bannerUrl || '');
  const [activeBannerPreset, setActiveBannerPreset] = useState<string>('');
  const [bannerFromColor, setBannerFromColor] = useState('#1d4ed8');
  const [bannerToColor, setBannerToColor] = useState('#0284c7');
  const [bio, setBio] = useState(profile?.bio || '');
  const [description, setDescription] = useState(profile?.description || '');

  // Academic, Career & Certificates (primary + repeatable entries)
  const [schoolInfo, setSchoolInfo] = useState<UserSchoolInfo>(profile?.schoolInfo || {});
  const [careerInfo, setCareerInfo] = useState<UserCareerInfo>(profile?.careerInfo || {});
  const [certificatesInfo, setCertificatesInfo] = useState<UserCertificatesInfo>(
    profile?.certificatesInfo || {}
  );

  // Social & Notes
  const [socialLinks, setSocialLinks] = useState<UserSocialLinks>(profile?.socialLinks || {});
  const [noteSettings, setNoteSettings] = useState<UserNoteSettings>({
    defaultTag: profile?.noteSettings?.defaultTag || 'concept',
    autoTimestamp: profile?.noteSettings?.autoTimestamp ?? true,
    personalScratchpad: profile?.noteSettings?.personalScratchpad || '',
    personalNotes: profile?.noteSettings?.personalNotes || [],
  });
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteTag, setNewNoteTag] = useState<LessonNoteTag>('concept');
  const [newNoteContent, setNewNoteContent] = useState('');
  const [savingPrivateNote, setSavingPrivateNote] = useState(false);

  // Focus & App preferences
  const [studyPreferences, setStudyPreferences] = useState<UserStudyPreferences>({
    dailyGoalMinutes: profile?.studyPreferences?.dailyGoalMinutes ?? 30,
    autoFullscreenOnFocus: profile?.studyPreferences?.autoFullscreenOnFocus ?? true,
    defaultPlaybackSpeed: profile?.studyPreferences?.defaultPlaybackSpeed ?? 1,
    contentLanguages: normalizeContentLanguages(profile?.studyPreferences?.contentLanguages),
  });
  const [desktopNotifications, setDesktopNotifications] = useState<boolean>(
    profile?.desktopNotifications ?? true
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  // Privacy
  const [privacy, setPrivacy] = useState<UserPrivacySettings>(() =>
    resolvePrivacySettings(profile?.privacy)
  );

  // UI & live-sync tracking
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [desktopUpdateState, setDesktopUpdateState] =
    useState<DesktopUpdateStatusPayload | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [needsPasswordReauth, setNeedsPasswordReauth] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);

  const openDeleteConfirmation = () => {
    if (isAdmin) return;
    const providerIds = firebaseUser?.providerData.map((p) => p.providerId) || [];
    const hasPassword = providerIds.includes('password');
    const hasGoogle = providerIds.includes('google.com');
    const lastSignInMs = firebaseUser?.metadata?.lastSignInTime
      ? Date.parse(firebaseUser.metadata.lastSignInTime)
      : 0;
    const isRecentLogin =
      Number.isFinite(lastSignInMs) && Date.now() - lastSignInMs < 4 * 60 * 1000;

    setDeletePassword('');
    setDeleteAccountError(null);
    setNeedsPasswordReauth(hasPassword && !hasGoogle && !isRecentLogin);
    setConfirmDeleteOpen(true);
  };

  const handleConfirmDeleteAccount = async () => {
    if (deletingAccount || isAdmin) return;
    if (needsPasswordReauth && !deletePassword) {
      setDeleteAccountError(t.auth.deleteAccountReauthHint);
      return;
    }
    setDeletingAccount(true);
    setDeleteAccountError(null);
    try {
      await deleteStudentAccount(deletePassword ? { password: deletePassword } : undefined);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code || '';
      if (code === 'auth/requires-recent-login') {
        const hasPassword = Boolean(
          firebaseUser?.providerData.some((p) => p.providerId === 'password')
        );
        if (hasPassword) {
          setNeedsPasswordReauth(true);
          setDeleteAccountError(t.auth.deleteAccountReauthHint);
        } else {
          setDeleteAccountError(t.auth.deleteAccountCancelledError);
        }
      } else if (
        code === 'auth/wrong-password' ||
        code === 'auth/invalid-credential' ||
        code === 'auth/invalid-login-credentials'
      ) {
        setNeedsPasswordReauth(true);
        setDeleteAccountError(t.auth.deleteAccountWrongPassword);
      } else if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setDeleteAccountError(t.auth.deleteAccountCancelledError);
      } else if (code === 'auth/popup-blocked') {
        setDeleteAccountError(t.auth.googlePopupBlocked);
      } else if (code === 'auth/network-request-failed') {
        setDeleteAccountError(t.auth.deleteAccountOfflineError);
      } else {
        setDeleteAccountError(
          err instanceof Error && err.message ? err.message : t.auth.deleteAccountCancelledError
        );
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  useEffect(() => {
    if (!isElectronEnvironment()) return;
    let active = true;
    void getDesktopUpdateStatus().then((initial) => {
      if (active && initial) {
        setDesktopUpdateState(initial);
      }
    });
    const unsub = subscribeDesktopUpdateStatus((status) => {
      setDesktopUpdateState(status);
      if (status.message) {
        setUpdateMsg(status.message);
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const hydratedUidRef = useRef<string | null>(null);
  const lastCommittedSigRef = useRef<string>('');
  const pendingUpdatesRef = useRef<StudentProfileUpdates | null>(null);
  const commitProfileRef = useRef<(updates: StudentProfileUpdates, showNotice?: boolean) => Promise<void>>(
    async () => {}
  );

  const buildPayloadFromState = useCallback(
    (notesOverride?: PersonalPrivateNote[]): StudentProfileUpdates => {
      const safeAvatar = sanitizeSafeUrl(avatarUrl, { allowDataImage: true, maxLength: 118000 });
      const safeBanner = sanitizeSafeUrl(bannerUrl, { allowDataImage: true, maxLength: 178000 });
      const safeSocials = sanitizeSocialLinks(socialLinks) || {};
      const cleanSchool = sanitizeSchoolInfo(schoolInfo) || {};
      const cleanCareer = sanitizeCareerInfo(careerInfo) || {};
      const cleanCerts = sanitizeCertificatesInfo(certificatesInfo) || {};
      const cleanGoal = Math.min(
        480,
        Math.max(5, Number(studyPreferences.dailyGoalMinutes) || 30)
      );

      const sourceNotes = notesOverride ?? noteSettings.personalNotes ?? [];
      const cleanedNotes: PersonalPrivateNote[] = sourceNotes
        .filter((n) => n && (n.title?.trim() || n.content?.trim()))
        .slice(0, 50)
        .map((n, idx) => ({
          id: n.id || createLocalId(`note_${idx}`),
          title: (n.title || '').trim().slice(0, 140),
          content: (n.content || '').trim().slice(0, 3000),
          tag: n.tag || 'concept',
          updatedAt: n.updatedAt || new Date().toISOString(),
        }));

      return {
        fullName: fullName.trim().slice(0, 120) || profile?.fullName || 'Student',
        avatarUrl: safeAvatar,
        bannerUrl: safeBanner,
        bio: bio.trim().slice(0, 240),
        description: description.trim().slice(0, 2000),
        preferredTheme: theme,
        preferredLanguage: language,
        desktopNotifications,
        schoolInfo: cleanSchool,
        careerInfo: cleanCareer,
        certificatesInfo: cleanCerts,
        socialLinks: safeSocials,
        noteSettings: {
          defaultTag: noteSettings.defaultTag || 'concept',
          autoTimestamp: Boolean(noteSettings.autoTimestamp),
          personalScratchpad: (noteSettings.personalScratchpad || '').slice(0, 4000),
          personalNotes: cleanedNotes,
        },
        studyPreferences: {
          dailyGoalMinutes: cleanGoal,
          autoFullscreenOnFocus: Boolean(studyPreferences.autoFullscreenOnFocus),
          defaultPlaybackSpeed: studyPreferences.defaultPlaybackSpeed || 1,
          contentLanguages: normalizeContentLanguages(studyPreferences.contentLanguages),
        },
        privacy: resolvePrivacySettings(privacy),
      };
    },
    [
      avatarUrl,
      bannerUrl,
      bio,
      careerInfo,
      certificatesInfo,
      description,
      desktopNotifications,
      fullName,
      language,
      noteSettings,
      privacy,
      profile?.fullName,
      schoolInfo,
      socialLinks,
      studyPreferences,
      theme,
    ]
  );

  // Hydrate once per user UID so live typing never gets overwritten mid-keystroke
  useEffect(() => {
    if (!profile) return;
    if (hydratedUidRef.current === profile.uid) return;
    hydratedUidRef.current = profile.uid;

    const initFullName = profile.fullName || account?.displayName || '';
    const initAvatar = profile.avatarUrl || '';
    const initBanner = profile.bannerUrl || '';
    const initBio = profile.bio || '';
    const initDesc = profile.description || '';
    const initSchool = profile.schoolInfo || {};
    const initCareer = profile.careerInfo || {};
    const initCerts = profile.certificatesInfo || {};
    const initSocials = profile.socialLinks || {};
    const initNotes: UserNoteSettings = {
      defaultTag: profile.noteSettings?.defaultTag || 'concept',
      autoTimestamp: profile.noteSettings?.autoTimestamp ?? true,
      personalScratchpad: profile.noteSettings?.personalScratchpad || '',
      personalNotes: profile.noteSettings?.personalNotes || [],
    };
    const initStudy: UserStudyPreferences = {
      dailyGoalMinutes: profile.studyPreferences?.dailyGoalMinutes ?? 30,
      autoFullscreenOnFocus: profile.studyPreferences?.autoFullscreenOnFocus ?? true,
      defaultPlaybackSpeed: profile.studyPreferences?.defaultPlaybackSpeed ?? 1,
      contentLanguages: normalizeContentLanguages(profile.studyPreferences?.contentLanguages),
    };
    const initNotif = profile.desktopNotifications ?? true;
    const initPrivacy = resolvePrivacySettings(profile.privacy);

    setFullName(initFullName);
    setAvatarUrl(initAvatar);
    setBannerUrl(initBanner);
    setBio(initBio);
    setDescription(initDesc);
    setSchoolInfo(initSchool);
    setCareerInfo(initCareer);
    setCertificatesInfo(initCerts);
    setSocialLinks(initSocials);
    setNoteSettings(initNotes);
    setStudyPreferences(initStudy);
    setDesktopNotifications(initNotif);
    setPrivacy(initPrivacy);

    lastCommittedSigRef.current = JSON.stringify({
      fullName: initFullName.trim().slice(0, 120) || 'Student',
      avatarUrl: sanitizeSafeUrl(initAvatar, { allowDataImage: true, maxLength: 118000 }),
      bannerUrl: sanitizeSafeUrl(initBanner, { allowDataImage: true, maxLength: 178000 }),
      bio: initBio.trim().slice(0, 240),
      description: initDesc.trim().slice(0, 2000),
      preferredTheme: theme,
      preferredLanguage: language,
      desktopNotifications: initNotif,
      schoolInfo: sanitizeSchoolInfo(initSchool) || {},
      careerInfo: sanitizeCareerInfo(initCareer) || {},
      certificatesInfo: sanitizeCertificatesInfo(initCerts) || {},
      socialLinks: sanitizeSocialLinks(initSocials) || {},
      noteSettings: {
        defaultTag: initNotes.defaultTag || 'concept',
        autoTimestamp: Boolean(initNotes.autoTimestamp),
        personalScratchpad: (initNotes.personalScratchpad || '').slice(0, 4000),
        personalNotes: initNotes.personalNotes || [],
      },
      studyPreferences: {
        dailyGoalMinutes: Math.min(480, Math.max(5, Number(initStudy.dailyGoalMinutes) || 30)),
        autoFullscreenOnFocus: Boolean(initStudy.autoFullscreenOnFocus),
        defaultPlaybackSpeed: initStudy.defaultPlaybackSpeed || 1,
        contentLanguages: normalizeContentLanguages(initStudy.contentLanguages),
      },
      privacy: initPrivacy,
    });
  }, [account?.displayName, language, profile, theme]);

  // Keep contentLanguages synced if changed from Dashboard or Home page while Settings stays mounted
  useEffect(() => {
    if (!profile || hydratedUidRef.current !== profile.uid) return;
    const remoteLangs = normalizeContentLanguages(profile.studyPreferences?.contentLanguages);
    setStudyPreferences((prev) => {
      const localLangs = normalizeContentLanguages(prev.contentLanguages);
      if (JSON.stringify(localLangs) === JSON.stringify(remoteLangs)) return prev;
      return { ...prev, contentLanguages: remoteLangs };
    });
  }, [profile]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const commitProfileUpdates = useCallback(
    async (payload: StudentProfileUpdates, showNotice = false) => {
      const sig = JSON.stringify(payload);
      lastCommittedSigRef.current = sig;
      pendingUpdatesRef.current = null;
      setSaving(true);
      setSaveError(null);
      try {
        await updateStudentProfile(payload);
        if (showNotice) {
          setSavedNotice(true);
          setTimeout(() => setSavedNotice(false), 3000);
        }
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Unable to save settings');
      } finally {
        setSaving(false);
      }
    },
    [updateStudentProfile]
  );

  useEffect(() => {
    commitProfileRef.current = commitProfileUpdates;
  }, [commitProfileUpdates]);

  // Automatic live-sync debounce (650ms) so editing in Settings immediately updates Student Profile & Firestore
  useEffect(() => {
    if (!profile || hydratedUidRef.current !== profile.uid) return;
    const payload = buildPayloadFromState();
    const sig = JSON.stringify(payload);
    if (sig === lastCommittedSigRef.current) {
      pendingUpdatesRef.current = null;
      return;
    }
    pendingUpdatesRef.current = payload;
    const timer = window.setTimeout(() => {
      void commitProfileUpdates(payload, false);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [buildPayloadFromState, commitProfileUpdates, profile]);

  // Flush any pending unsaved changes immediately if the user navigates to Student Profile or closes Settings
  useEffect(() => {
    return () => {
      if (pendingUpdatesRef.current) {
        void commitProfileRef.current(pendingUpdatesRef.current, false);
      }
    };
  }, []);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 256, 256, 110000);
      setAvatarUrl(compressed);
      setSaveError(null);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to process avatar image');
    }
  };

  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 960, 320, 170000);
      setBannerUrl(compressed);
      setActiveBannerPreset('');
      setSaveError(null);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to process banner image');
    }
  };

  const applyBannerColors = (from: string, to: string, presetId = '') => {
    const generated = renderGradientImage(from, to, 640, 180);
    if (!generated) {
      setSaveError('Unable to generate banner image preview');
      return;
    }
    setBannerFromColor(from);
    setBannerToColor(to);
    setActiveBannerPreset(presetId);
    setBannerUrl(generated);
    setSaveError(null);
  };

  const handleSaveAll = async () => {
    const payload = buildPayloadFromState();
    await commitProfileUpdates(payload, true);
  };

  // Multi-entry handlers for School, Career, Certificates, Websites, and Private Notes
  const addSchoolEntry = () => {
    const next: UserSchoolEntry = {
      id: createLocalId('sch'),
      institution: '',
      fieldOfStudy: '',
      degreeLevel: '',
      graduationYear: '',
    };
    setSchoolInfo((prev) => ({
      ...prev,
      entries: [...(prev.entries || []), next],
    }));
  };

  const updateSchoolEntry = (id: string, patch: Partial<UserSchoolEntry>) => {
    setSchoolInfo((prev) => ({
      ...prev,
      entries: (prev.entries || []).map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry
      ),
    }));
  };

  const removeSchoolEntry = (id: string) => {
    setSchoolInfo((prev) => ({
      ...prev,
      entries: (prev.entries || []).filter((entry) => entry.id !== id),
    }));
  };

  const addCareerEntry = () => {
    const next: UserCareerEntry = {
      id: createLocalId('car'),
      jobTitle: '',
      company: '',
      yearsExperience: '',
      summary: '',
    };
    setCareerInfo((prev) => ({
      ...prev,
      entries: [...(prev.entries || []), next],
    }));
  };

  const updateCareerEntry = (id: string, patch: Partial<UserCareerEntry>) => {
    setCareerInfo((prev) => ({
      ...prev,
      entries: (prev.entries || []).map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry
      ),
    }));
  };

  const removeCareerEntry = (id: string) => {
    setCareerInfo((prev) => ({
      ...prev,
      entries: (prev.entries || []).filter((entry) => entry.id !== id),
    }));
  };

  const addCertificateEntry = () => {
    const next: UserCertificateEntry = {
      id: createLocalId('cert'),
      title: '',
      issuer: '',
      issuedYear: '',
      credentialUrl: '',
    };
    setCertificatesInfo((prev) => ({
      ...prev,
      entries: [...(prev.entries || []), next],
    }));
  };

  const updateCertificateEntry = (id: string, patch: Partial<UserCertificateEntry>) => {
    setCertificatesInfo((prev) => ({
      ...prev,
      entries: (prev.entries || []).map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry
      ),
    }));
  };

  const removeCertificateEntry = (id: string) => {
    setCertificatesInfo((prev) => ({
      ...prev,
      entries: (prev.entries || []).filter((entry) => entry.id !== id),
    }));
  };

  const addWebsiteLink = () => {
    const next: UserWebsiteLink = {
      id: createLocalId('site'),
      label: '',
      url: '',
      icon: 'globe',
    };
    setSocialLinks((prev) => ({
      ...prev,
      websites: [...(prev.websites || []), next],
    }));
  };

  const updateWebsiteLink = (id: string, patch: Partial<UserWebsiteLink>) => {
    setSocialLinks((prev) => ({
      ...prev,
      websites: (prev.websites || []).map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  };

  const removeWebsiteLink = (id: string) => {
    setSocialLinks((prev) => ({
      ...prev,
      websites: (prev.websites || []).filter((item) => item.id !== id),
    }));
  };

  const handleSaveNewPrivateNote = async () => {
    const title = newNoteTitle.trim();
    const content = newNoteContent.trim();
    if (!title && !content) return;

    const note: PersonalPrivateNote = {
      id: createLocalId('pnote'),
      title: title.slice(0, 140) || content.slice(0, 60),
      content: content.slice(0, 3000),
      tag: newNoteTag,
      updatedAt: new Date().toISOString(),
    };
    const nextNotes = [note, ...(noteSettings.personalNotes || [])].slice(0, 50);
    setNoteSettings((prev) => ({ ...prev, personalNotes: nextNotes }));
    setNewNoteTitle('');
    setNewNoteContent('');

    setSavingPrivateNote(true);
    try {
      const payload = buildPayloadFromState(nextNotes);
      await commitProfileUpdates(payload, true);
    } finally {
      setSavingPrivateNote(false);
    }
  };

  const handleDeletePrivateNote = async (noteId: string) => {
    const nextNotes = (noteSettings.personalNotes || []).filter((n) => n.id !== noteId);
    setNoteSettings((prev) => ({ ...prev, personalNotes: nextNotes }));
    const payload = buildPayloadFromState(nextNotes);
    await commitProfileUpdates(payload, false);
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'profile', label: t.settingsExt.tabProfile, icon: <User className="w-3.5 h-3.5" /> },
    {
      id: 'academic',
      label: t.settingsExt.tabAcademicCareer,
      icon: <GraduationCap className="w-3.5 h-3.5" />,
    },
    { id: 'social', label: t.settingsExt.tabSocialNotes, icon: <Share2 className="w-3.5 h-3.5" /> },
    { id: 'focus', label: t.settingsExt.tabFocusApp, icon: <Sliders className="w-3.5 h-3.5" /> },
    { id: 'privacy', label: t.settingsExt.tabPrivacy, icon: <Lock className="w-3.5 h-3.5" /> },
  ];

  const initialLetter = (fullName || account?.displayName || 'S').charAt(0).toUpperCase();

  return (
    <div className="w-full space-y-4 sm:space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <h1 className="font-display text-2xl font-bold">{t.nav.settings}</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            {t.settingsExt.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenProfile && (
            <button
              type="button"
              onClick={() => {
                const payload = buildPayloadFromState();
                void commitProfileUpdates(payload, false).finally(() => onOpenProfile());
              }}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Eye className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{t.nav.profile}</span>
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveAll()}
            className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? t.common.loading : t.common.save}</span>
          </button>
        </div>
      </div>

      {/* Live Modern Profile Showcase (Updates immediately as you edit) */}
      <LearnerProfileShowcase
        uid={profile?.uid}
        fullName={fullName || account?.displayName || 'Student'}
        username={privacy.username}
        role={account?.role}
        avatarUrl={avatarUrl}
        bannerUrl={bannerUrl}
        bio={bio}
        description={description}
        schoolInfo={schoolInfo}
        careerInfo={careerInfo}
        certificatesInfo={certificatesInfo}
        socialLinks={socialLinks}
        headerAction={
          <button
            type="button"
            onClick={() => void toggleDesktopFullscreen().then(setIsFullscreen)}
            className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{t.settingsExt.exitFullscreenNow}</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{t.settingsExt.enterFullscreenNow}</span>
              </>
            )}
          </button>
        }
      />

      {/* Category Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {tabs.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors border ${
                active
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Feedback Banner */}
      {savedNotice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{t.gamification.settingsSaved}</span>
        </div>
      )}
      {saveError && (
        <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300">
          {saveError}
        </div>
      )}

      {/* TAB 1: PROFILE & MEDIA */}
      {activeTab === 'profile' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-5">
          {/* Avatar & Banner Upload + Presets */}
          <div className="grid md:grid-cols-2 gap-4">
            {/* Avatar Editor */}
            <div className="space-y-3 p-4 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{t.settingsExt.avatarLabel}</span>
                </label>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl('')}
                    className="text-[11px] font-medium text-slate-500 hover:text-red-600 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{t.settingsExt.removeImage}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="h-9 px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t.settingsExt.avatarUpload}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={(e) => void handleAvatarUpload(e)}
                    className="sr-only"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-1.5">
                  {AVATAR_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      title={p.id}
                      onClick={() =>
                        setAvatarUrl(
                          renderGradientImage(p.bg1, p.bg2, 160, 160, initialLetter)
                        )
                      }
                      className="w-7 h-7 rounded-full border-2 border-white dark:border-slate-700 shadow-xs hover:scale-105 transition-transform"
                      style={{ background: `linear-gradient(135deg, ${p.bg1}, ${p.bg2})` }}
                    />
                  ))}
                </div>
              </div>

              <input
                type="url"
                value={avatarUrl.startsWith('data:') ? '' : avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder={t.settingsExt.avatarUrlPlaceholder}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>

            {/* Banner Editor */}
            <div className="space-y-3 p-4 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>{t.settingsExt.bannerLabel}</span>
                </label>
                {bannerUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setBannerUrl('');
                      setActiveBannerPreset('');
                    }}
                    className="text-[11px] font-medium text-slate-500 hover:text-red-600 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{t.settingsExt.removeImage}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="h-9 px-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t.settingsExt.bannerUpload}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={(e) => void handleBannerUpload(e)}
                    className="sr-only"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-1.5">
                  {BANNER_PRESETS.map((p) => {
                    const selected = activeBannerPreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        title={p.label}
                        aria-label={p.label}
                        onClick={() => applyBannerColors(p.from, p.to, p.id)}
                        className={`w-8 h-6 rounded-md transition-transform hover:scale-105 ${
                          selected
                            ? 'ring-2 ring-blue-600 ring-offset-2 ring-offset-slate-50 dark:ring-offset-slate-900'
                            : 'border border-white/80 dark:border-slate-700 shadow-xs'
                        }`}
                        style={{ background: `linear-gradient(135deg, ${p.from}, ${p.to})` }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Custom 2-color live banner picker */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t.settingsExt.bannerColorLabel}:
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Banner start color"
                    value={bannerFromColor}
                    onChange={(e) => applyBannerColors(e.target.value, bannerToColor, 'custom')}
                    className="w-8 h-7 p-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer"
                  />
                  <input
                    type="color"
                    aria-label="Banner end color"
                    value={bannerToColor}
                    onChange={(e) => applyBannerColors(bannerFromColor, e.target.value, 'custom')}
                    className="w-8 h-7 p-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => applyBannerColors(bannerFromColor, bannerToColor, 'custom')}
                    className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {t.settingsExt.applyColors}
                  </button>
                </div>
              </div>

              <input
                type="url"
                value={bannerUrl.startsWith('data:') ? '' : bannerUrl}
                onChange={(e) => {
                  setActiveBannerPreset('');
                  setBannerUrl(e.target.value);
                }}
                placeholder={t.settingsExt.bannerUrlPlaceholder}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
            </div>
          </div>

          {/* Identity Fields (Name, Public Username & Short Bio — Emails stay private) */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.auth.fullNameLabel}
              </label>
              <input
                type="text"
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.settingsExt.usernameLabel}
              </label>
              <div className="relative">
                <span className="font-mono text-xs font-semibold text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none">
                  @
                </span>
                <input
                  type="text"
                  maxLength={32}
                  value={privacy.username || ''}
                  onChange={(e) =>
                    setPrivacy({
                      ...privacy,
                      username: sanitizeUsername(e.target.value),
                    })
                  }
                  placeholder={t.settingsExt.usernamePlaceholder}
                  className="w-full h-10 ps-7 pe-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5 md:col-span-2 xl:col-span-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.settingsExt.bioLabel}
              </label>
              <input
                type="text"
                maxLength={240}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder={t.settingsExt.bioPlaceholder}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <div className="rounded-xl border border-blue-200/70 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>{t.settingsExt.emailHiddenPrivacyHint}</span>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              {t.settingsExt.descriptionLabel}
            </label>
            <textarea
              rows={4}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.settingsExt.descriptionPlaceholder}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm resize-y"
            />
          </div>
        </div>
      )}

      {/* TAB 2: SCHOOL, CAREER & CERTIFICATES (MULTI-ENTRY) */}
      {activeTab === 'academic' && (
        <div className="space-y-4">
          {/* School Info */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h2 className="font-display font-bold text-sm sm:text-base">
                  {t.settingsExt.schoolHeading}
                </h2>
              </div>
              <button
                type="button"
                onClick={addSchoolEntry}
                className="h-8 px-3 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-blue-100 dark:hover:bg-blue-900/50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.settingsExt.addSchool}</span>
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.institutionLabel}
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={schoolInfo.institution || ''}
                  onChange={(e) => setSchoolInfo({ ...schoolInfo, institution: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.fieldOfStudyLabel}
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={schoolInfo.fieldOfStudy || ''}
                  onChange={(e) => setSchoolInfo({ ...schoolInfo, fieldOfStudy: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.degreeLevelLabel}
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={schoolInfo.degreeLevel || ''}
                  onChange={(e) => setSchoolInfo({ ...schoolInfo, degreeLevel: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.graduationYearLabel}
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={schoolInfo.graduationYear || ''}
                  onChange={(e) => setSchoolInfo({ ...schoolInfo, graduationYear: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            </div>

            {schoolInfo.entries && schoolInfo.entries.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t.settingsExt.additionalSchoolsTitle}
                </p>
                {schoolInfo.entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3"
                  >
                    <div className="grid sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        maxLength={160}
                        value={entry.institution}
                        onChange={(e) =>
                          updateSchoolEntry(entry.id, { institution: e.target.value })
                        }
                        placeholder={t.settingsExt.institutionLabel}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <input
                        type="text"
                        maxLength={160}
                        value={entry.fieldOfStudy || ''}
                        onChange={(e) =>
                          updateSchoolEntry(entry.id, { fieldOfStudy: e.target.value })
                        }
                        placeholder={t.settingsExt.fieldOfStudyLabel}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <input
                        type="text"
                        maxLength={80}
                        value={entry.degreeLevel || ''}
                        onChange={(e) =>
                          updateSchoolEntry(entry.id, { degreeLevel: e.target.value })
                        }
                        placeholder={t.settingsExt.degreeLevelLabel}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={24}
                          value={entry.graduationYear || ''}
                          onChange={(e) =>
                            updateSchoolEntry(entry.id, { graduationYear: e.target.value })
                          }
                          placeholder={t.settingsExt.graduationYearLabel}
                          className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => removeSchoolEntry(entry.id)}
                          aria-label={t.settingsExt.removeEntry}
                          title={t.settingsExt.removeEntry}
                          className="w-9 h-9 rounded-lg border border-red-200 dark:border-red-900/70 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Career Info */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="font-display font-bold text-sm sm:text-base">
                  {t.settingsExt.careerHeading}
                </h2>
              </div>
              <button
                type="button"
                onClick={addCareerEntry}
                className="h-8 px-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.settingsExt.addCareer}</span>
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.jobTitleLabel}
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={careerInfo.jobTitle || ''}
                  onChange={(e) => setCareerInfo({ ...careerInfo, jobTitle: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.companyLabel}
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={careerInfo.company || ''}
                  onChange={(e) => setCareerInfo({ ...careerInfo, company: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.yearsExperienceLabel}
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={careerInfo.yearsExperience || ''}
                  onChange={(e) =>
                    setCareerInfo({ ...careerInfo, yearsExperience: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.careerGoalLabel}
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={careerInfo.careerGoal || ''}
                  onChange={(e) => setCareerInfo({ ...careerInfo, careerGoal: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.settingsExt.skillsLabel}
              </label>
              <input
                type="text"
                maxLength={400}
                value={careerInfo.skills || ''}
                onChange={(e) => setCareerInfo({ ...careerInfo, skills: e.target.value })}
                placeholder="TypeScript, React, Firebase, Cloud Architecture..."
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>

            {careerInfo.entries && careerInfo.entries.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t.settingsExt.additionalCareerTitle}
                </p>
                {careerInfo.entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2.5"
                  >
                    <div className="grid sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        maxLength={140}
                        value={entry.jobTitle}
                        onChange={(e) => updateCareerEntry(entry.id, { jobTitle: e.target.value })}
                        placeholder={t.settingsExt.jobTitleLabel}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <input
                        type="text"
                        maxLength={140}
                        value={entry.company || ''}
                        onChange={(e) => updateCareerEntry(entry.id, { company: e.target.value })}
                        placeholder={t.settingsExt.companyLabel}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={40}
                          value={entry.yearsExperience || ''}
                          onChange={(e) =>
                            updateCareerEntry(entry.id, { yearsExperience: e.target.value })
                          }
                          placeholder={t.settingsExt.yearsExperienceLabel}
                          className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => removeCareerEntry(entry.id)}
                          aria-label={t.settingsExt.removeEntry}
                          title={t.settingsExt.removeEntry}
                          className="w-9 h-9 rounded-lg border border-red-200 dark:border-red-900/70 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      maxLength={300}
                      value={entry.summary || ''}
                      onChange={(e) => updateCareerEntry(entry.id, { summary: e.target.value })}
                      placeholder={t.settingsExt.careerSummaryLabel}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Certificates Info */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="font-display font-bold text-sm sm:text-base">
                  {t.settingsExt.certificatesHeading}
                </h2>
              </div>
              <button
                type="button"
                onClick={addCertificateEntry}
                className="h-8 px-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.settingsExt.addCertificate}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.settingsExt.certHeadlineLabel}
              </label>
              <input
                type="text"
                maxLength={200}
                value={certificatesInfo.headline || ''}
                onChange={(e) =>
                  setCertificatesInfo({ ...certificatesInfo, headline: e.target.value })
                }
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.certShowcaseNoteLabel}
                </label>
                <textarea
                  rows={3}
                  maxLength={600}
                  value={certificatesInfo.showcaseNote || ''}
                  onChange={(e) =>
                    setCertificatesInfo({ ...certificatesInfo, showcaseNote: e.target.value })
                  }
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm resize-y"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.externalCertsLabel}
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={certificatesInfo.externalCertificates || ''}
                  onChange={(e) =>
                    setCertificatesInfo({
                      ...certificatesInfo,
                      externalCertificates: e.target.value,
                    })
                  }
                  className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm resize-y"
                />
              </div>
            </div>

            {certificatesInfo.entries && certificatesInfo.entries.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {t.settingsExt.additionalCertsTitle}
                </p>
                {certificatesInfo.entries.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2.5"
                  >
                    <div className="grid sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        maxLength={160}
                        value={entry.title}
                        onChange={(e) =>
                          updateCertificateEntry(entry.id, { title: e.target.value })
                        }
                        placeholder={t.settingsExt.certTitleLabel}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <input
                        type="text"
                        maxLength={140}
                        value={entry.issuer || ''}
                        onChange={(e) =>
                          updateCertificateEntry(entry.id, { issuer: e.target.value })
                        }
                        placeholder={t.settingsExt.certIssuerLabel}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={24}
                          value={entry.issuedYear || ''}
                          onChange={(e) =>
                            updateCertificateEntry(entry.id, { issuedYear: e.target.value })
                          }
                          placeholder={t.settingsExt.certYearLabel}
                          className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => removeCertificateEntry(entry.id)}
                          aria-label={t.settingsExt.removeEntry}
                          title={t.settingsExt.removeEntry}
                          className="w-9 h-9 rounded-lg border border-red-200 dark:border-red-900/70 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="url"
                      maxLength={320}
                      value={entry.credentialUrl || ''}
                      onChange={(e) =>
                        updateCertificateEntry(entry.id, { credentialUrl: e.target.value })
                      }
                      placeholder={t.settingsExt.certUrlLabel}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: SOCIAL & NOTES */}
      {activeTab === 'social' && (
        <div className="space-y-4">
          {/* Social Media Links with Modern Icons */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-5">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display font-bold text-sm sm:text-base">
                {t.settingsExt.socialHeading}
              </h2>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              {SOCIAL_PLATFORM_META.map((platform) => (
                <div key={platform.key} className="space-y-1.5">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <span
                      className={`w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 inline-flex items-center justify-center ${platform.accentClass}`}
                    >
                      <SocialPlatformIcon platform={platform.key} className="w-3.5 h-3.5" />
                    </span>
                    <span>{platform.label}</span>
                  </label>
                  <input
                    type="text"
                    value={(socialLinks[platform.key] as string | undefined) || ''}
                    onChange={(e) =>
                      setSocialLinks({ ...socialLinks, [platform.key]: e.target.value })
                    }
                    placeholder={platform.placeholder}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              ))}

              <div className="space-y-1.5 sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 inline-flex items-center justify-center text-blue-600 dark:text-blue-400">
                    <Globe className="w-3.5 h-3.5" />
                  </span>
                  <span>{t.settingsExt.websiteLabel}</span>
                </label>
                <input
                  type="url"
                  value={socialLinks.website || ''}
                  onChange={(e) => setSocialLinks({ ...socialLinks, website: e.target.value })}
                  placeholder="https://your-portfolio.dev"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            </div>

            {/* Multiple Custom Website Links with Icon Selector */}
            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {t.settingsExt.websitesHeading}
                </h3>
                <button
                  type="button"
                  onClick={addWebsiteLink}
                  className="h-8 px-3 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-blue-100 dark:hover:bg-blue-900/50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.settingsExt.addWebsite}</span>
                </button>
              </div>

              {(socialLinks.websites || []).map((site) => (
                <div
                  key={site.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                >
                  <div className="sm:col-span-3 flex items-center gap-2">
                    <span className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                      <WebsiteLinkIcon icon={site.icon} className="w-4 h-4" />
                    </span>
                    <select
                      aria-label={t.settingsExt.websiteIconLabel}
                      value={site.icon || 'globe'}
                      onChange={(e) =>
                        updateWebsiteLink(site.id, { icon: e.target.value as UserWebsiteIcon })
                      }
                      className="flex-1 h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      {WEBSITE_ICON_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <input
                    type="text"
                    maxLength={60}
                    value={site.label}
                    onChange={(e) => updateWebsiteLink(site.id, { label: e.target.value })}
                    placeholder={t.settingsExt.websiteNamePlaceholder}
                    className="sm:col-span-4 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />

                  <div className="sm:col-span-5 flex items-center gap-2">
                    <input
                      type="url"
                      maxLength={320}
                      value={site.url}
                      onChange={(e) => updateWebsiteLink(site.id, { url: e.target.value })}
                      placeholder={t.settingsExt.websiteUrlPlaceholder}
                      className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => removeWebsiteLink(site.id)}
                      aria-label={t.settingsExt.removeEntry}
                      title={t.settingsExt.removeEntry}
                      className="w-9 h-9 rounded-lg border border-red-200 dark:border-red-900/70 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Private Personal Notes & Smart Note Parameters */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h2 className="font-display font-bold text-sm sm:text-base">
                  {t.settingsExt.notesHeading}
                </h2>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <Lock className="w-3 h-3" />
                <span>{t.settingsExt.privateBadge}</span>
              </span>
            </div>

            <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>{t.settingsExt.privateNotesNotice}</span>
            </div>

            {/* Smart Note Defaults */}
            <div className="grid sm:grid-cols-2 gap-4 items-center">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.defaultNoteTagLabel}
                </label>
                <select
                  value={noteSettings.defaultTag || 'concept'}
                  onChange={(e) =>
                    setNoteSettings({
                      ...noteSettings,
                      defaultTag: e.target.value as LessonNoteTag,
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="concept">{t.learning.noteTagConcept}</option>
                  <option value="question">{t.learning.noteTagQuestion}</option>
                  <option value="code">{t.learning.noteTagCode}</option>
                  <option value="summary">{t.learning.noteTagSummary}</option>
                </select>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  {t.settingsExt.autoTimestampLabel}
                </span>
                <input
                  type="checkbox"
                  checked={noteSettings.autoTimestamp ?? true}
                  onChange={(e) =>
                    setNoteSettings({ ...noteSettings, autoTimestamp: e.target.checked })
                  }
                  className="w-4 h-4 rounded accent-blue-600"
                />
              </label>
            </div>

            {/* Add Private Note Composer */}
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                {t.settingsExt.privateNotesListHeading}
              </h3>

              <div className="grid sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  maxLength={140}
                  value={newNoteTitle}
                  onChange={(e) => setNewNoteTitle(e.target.value)}
                  placeholder={t.settingsExt.noteTitlePlaceholder}
                  className="sm:col-span-2 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
                <select
                  value={newNoteTag}
                  onChange={(e) => setNewNoteTag(e.target.value as LessonNoteTag)}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="concept">{t.learning.noteTagConcept}</option>
                  <option value="question">{t.learning.noteTagQuestion}</option>
                  <option value="code">{t.learning.noteTagCode}</option>
                  <option value="summary">{t.learning.noteTagSummary}</option>
                </select>
              </div>

              <textarea
                rows={3}
                maxLength={3000}
                value={newNoteContent}
                onChange={(e) => setNewNoteContent(e.target.value)}
                placeholder={t.settingsExt.noteContentPlaceholder}
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs resize-y"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingPrivateNote || (!newNoteTitle.trim() && !newNoteContent.trim())}
                  onClick={() => void handleSaveNewPrivateNote()}
                  className="h-9 px-4 rounded-lg bg-slate-900 dark:bg-blue-600 hover:opacity-95 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{savingPrivateNote ? t.common.loading : t.settingsExt.savePrivateNote}</span>
                </button>
              </div>

              {/* Saved Private Notes List */}
              {!noteSettings.personalNotes || noteSettings.personalNotes.length === 0 ? (
                <p className="text-xs text-slate-400 pt-1">{t.settingsExt.noPrivateNotesYet}</p>
              ) : (
                <div className="space-y-2.5 pt-2">
                  {noteSettings.personalNotes.map((note) => (
                    <div
                      key={note.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {note.title}
                          </p>
                          <p className="text-[10px] font-mono text-slate-400">
                            {(note.tag || 'concept').toUpperCase()} ·{' '}
                            {new Date(note.updatedAt).toLocaleDateString()} ·{' '}
                            {t.settingsExt.privateBadge}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeletePrivateNote(note.id)}
                          aria-label={t.settingsExt.removeEntry}
                          title={t.settingsExt.removeEntry}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {note.content && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                          {note.content}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Personal Scratchpad */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.settingsExt.personalScratchpadLabel}
              </label>
              <textarea
                rows={4}
                maxLength={4000}
                value={noteSettings.personalScratchpad || ''}
                onChange={(e) =>
                  setNoteSettings({ ...noteSettings, personalScratchpad: e.target.value })
                }
                placeholder={t.settingsExt.personalScratchpadPlaceholder}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono resize-y"
              />
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: FOCUS MODE & APP PARAMETERS */}
      {activeTab === 'focus' && (
        <div className="space-y-4">
          {/* Focus Mode & Fullscreen Parameters */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Maximize2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h2 className="font-display font-bold text-sm sm:text-base">
                  {t.settingsExt.focusHeading}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => void toggleDesktopFullscreen().then(setIsFullscreen)}
                className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  isFullscreen
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {isFullscreen
                    ? t.settingsExt.exitFullscreenNow
                    : t.settingsExt.enterFullscreenNow}
                </span>
              </button>
            </div>

            <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer">
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {t.settingsExt.autoFullscreenOnFocusLabel}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.settingsExt.autoFullscreenOnFocusHint}
                </p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(studyPreferences.autoFullscreenOnFocus)}
                onChange={(e) =>
                  setStudyPreferences({
                    ...studyPreferences,
                    autoFullscreenOnFocus: e.target.checked,
                  })
                }
                className="w-4 h-4 mt-0.5 rounded accent-blue-600 shrink-0"
              />
            </label>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.dailyGoalMinutesLabel}
                </label>
                <input
                  type="number"
                  min={5}
                  max={480}
                  step={5}
                  value={studyPreferences.dailyGoalMinutes ?? 30}
                  onChange={(e) =>
                    setStudyPreferences({
                      ...studyPreferences,
                      dailyGoalMinutes: Number(e.target.value),
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.settingsExt.defaultSpeedLabel}
                </label>
                <select
                  value={studyPreferences.defaultPlaybackSpeed ?? 1}
                  onChange={(e) =>
                    setStudyPreferences({
                      ...studyPreferences,
                      defaultPlaybackSpeed: Number(e.target.value) as 1 | 1.25 | 1.5,
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                >
                  <option value={1}>1.0x</option>
                  <option value={1.25}>1.25x</option>
                  <option value={1.5}>1.5x</option>
                </select>
              </div>
            </div>
          </section>

          {/* Course & Video Content Language Selection (Independent of Website UI Language) */}
          <ContentLanguageSelector
            value={studyPreferences.contentLanguages || []}
            onChange={(next) =>
              setStudyPreferences((prev) => ({
                ...prev,
                contentLanguages: next,
              }))
            }
            variant="card"
          />

          {/* Theme, Language & Desktop Updates */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.desktop.themeLabel}
                </label>
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as AppTheme)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="light">{t.desktop.themeLight}</option>
                  <option value="dark">{t.desktop.themeDark}</option>
                  <option value="system">{t.desktop.themeSystem}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t.desktop.languageLabel}
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as AppLanguage)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="en">English (LTR)</option>
                  <option value="fr">Français (LTR)</option>
                  <option value="es">Español (LTR)</option>
                  <option value="ar">العربية (RTL)</option>
                </select>
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer">
              <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{t.desktop.notificationsLabel}</span>
              </span>
              <input
                type="checkbox"
                checked={desktopNotifications}
                onChange={(e) => setDesktopNotifications(e.target.checked)}
                className="w-4 h-4 rounded accent-blue-600"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs font-mono text-slate-500">
                {t.desktop.versionLabel}: v{desktopUpdateState?.currentVersion || APP_VERSION}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isElectronEnvironment() && (
                  <button
                    type="button"
                    onClick={() => {
                      const hasPendingUpdate =
                        desktopUpdateState?.status === 'available' ||
                        desktopUpdateState?.status === 'downloading' ||
                        desktopUpdateState?.status === 'downloaded';
                      triggerOpenWhatsNewModal({
                        version: hasPendingUpdate
                          ? desktopUpdateState?.version || APP_VERSION
                          : desktopUpdateState?.currentVersion || APP_VERSION,
                        notes: hasPendingUpdate ? desktopUpdateState?.notes : undefined,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{t.desktop.whatsNew}</span>
                  </button>
                )}
                {isElectronEnvironment() && (
                  <select
                    aria-label="Update Channel"
                    value={desktopUpdateState?.channel || 'latest'}
                    disabled={desktopUpdateState?.status === 'downloading'}
                    onChange={async (e) => {
                      const nextChannel = e.target.value as DesktopUpdateChannel;
                      const updated = await setDesktopUpdateChannel(nextChannel);
                      if (updated?.state) {
                        setDesktopUpdateState(updated.state);
                        setUpdateMsg(`Switched update channel to ${nextChannel}.`);
                      }
                    }}
                    className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
                  >
                    <option value="latest">Stable</option>
                    <option value="beta">Beta</option>
                    <option value="alpha">Alpha</option>
                  </select>
                )}
                <button
                  type="button"
                  disabled={
                    desktopUpdateState?.status === 'checking' ||
                    desktopUpdateState?.status === 'downloading'
                  }
                  onClick={async () => {
                    triggerOpenUpdatePopup({ checkNow: true });
                    if (!isElectronEnvironment()) {
                      const webRes = await checkForWebUpdate();
                      if (webRes.available) {
                        setUpdateMsg(`${t.desktop.webUpdateAvailable} (v${webRes.version || APP_VERSION})`);
                      } else {
                        setUpdateMsg(`${t.desktop.upToDate} (v${APP_VERSION})`);
                      }
                      return;
                    }
                    const res = await checkDesktopUpdates();
                    setUpdateMsg(
                      res.message
                        ? res.message
                        : res.status === 'available'
                          ? `${t.desktop.updateAvailable} v${res.version}`
                          : `${t.desktop.upToDate} (v${res.version || APP_VERSION})`
                    );
                  }}
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  {t.desktop.checkUpdates}
                </button>
              </div>
            </div>

            {isElectronEnvironment() && desktopUpdateState?.status === 'available' && desktopUpdateState.version && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30">
                <span className="text-xs font-medium text-blue-800 dark:text-blue-200">
                  {t.desktop.updateAvailable}: v{desktopUpdateState.version} ({desktopUpdateState.channel})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      triggerOpenWhatsNewModal({
                        version: desktopUpdateState.version,
                        notes: desktopUpdateState.notes,
                      })
                    }
                    className="h-8 px-2.5 rounded-lg border border-blue-200 dark:border-blue-700 text-blue-800 dark:text-blue-200 text-xs font-medium hover:bg-blue-100/60 dark:hover:bg-blue-900/40"
                  >
                    {t.desktop.whatsNew}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await downloadDesktopUpdate();
                      if (!res.ok && res.message) setUpdateMsg(res.message);
                    }}
                    className="h-8 px-3 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                  >
                    {t.desktop.downloadUpdate}
                  </button>
                </div>
              </div>
            )}

            {isElectronEnvironment() && desktopUpdateState?.status === 'downloading' && (
              <div className="space-y-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    Downloading v{desktopUpdateState.version || ''} ({Math.round(desktopUpdateState.percent || 0)}%)
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await cancelDesktopUpdateDownload();
                    }}
                    className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-600 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    Cancel
                  </button>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-200"
                    style={{ width: `${Math.min(100, Math.max(0, desktopUpdateState.percent || 0))}%` }}
                  />
                </div>
              </div>
            )}

            {isElectronEnvironment() && desktopUpdateState?.status === 'downloaded' && desktopUpdateState.version && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30">
                <span className="text-xs font-medium text-emerald-800 dark:text-emerald-200">
                  Update v{desktopUpdateState.version} verified and ready.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      triggerOpenWhatsNewModal({
                        version: desktopUpdateState.version,
                        notes: desktopUpdateState.notes,
                      })
                    }
                    className="h-8 px-2.5 rounded-lg border border-emerald-200 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-medium hover:bg-emerald-100/60 dark:hover:bg-emerald-900/40"
                  >
                    {t.desktop.whatsNew}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await installDesktopUpdate();
                      if (!res.ok && res.message) setUpdateMsg(res.message);
                    }}
                    className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
                  >
                    {t.desktop.installNewUpdate}
                  </button>
                </div>
              </div>
            )}

            {updateMsg && (
              <p
                className={`text-xs ${
                  desktopUpdateState?.status === 'error'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-blue-600 dark:text-blue-400'
                }`}
              >
                {updateMsg}
              </p>
            )}
          </section>
        </div>
      )}

      {/* TAB 5: PRIVACY & VISIBILITY */}
      {activeTab === 'privacy' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display font-bold text-sm sm:text-base">
                {t.settingsExt.privacyHeading}
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.settingsExt.privacySubtitle}
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {(
              [
                ['showLearningProgress', t.settingsExt.showProgressLabel],
                ['showCurrentlyLearning', t.settingsExt.showCurrentLearningLabel],
                ['showCertificates', t.settingsExt.showCertificatesLabel],
                ['showBioAndCareer', t.settingsExt.showBioCareerLabel],
                ['showSchoolInfo', t.settingsExt.showSchoolLabel],
                ['showSocialLinks', t.settingsExt.showSocialLabel],
                ['allowDirectMessages', t.settingsExt.allowDirectMessagesLabel],
              ] as Array<[Exclude<keyof UserPrivacySettings, 'username'>, string]>
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-4 px-4 py-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer"
              >
                <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100">
                  {label}
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(privacy[key])}
                  onChange={(e) => setPrivacy({ ...privacy, [key]: e.target.checked })}
                  className="w-4 h-4 rounded accent-blue-600 shrink-0"
                />
              </label>
            ))}
          </div>
        </section>
      )}

      {/* Save Action Footer + Account Danger Zone */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveAll()}
          className="h-10 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? t.common.loading : t.common.save}</span>
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
        <h2
          className={`font-display font-bold text-sm ${
            isAdmin ? 'text-slate-900 dark:text-slate-100' : 'text-red-600 dark:text-red-400'
          }`}
        >
          {t.auth.accountSettings}
        </h2>

        {isAdmin ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 text-xs text-blue-800 dark:text-blue-200">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
            <p>{t.auth.adminDeleteBlockedNotice}</p>
          </div>
        ) : (
          <>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.auth.deleteAccountConfirm}</p>

            {confirmDeleteOpen ? (
              <div className="space-y-3">
                {needsPasswordReauth && (
                  <div className="max-w-sm space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t.auth.passwordLabel}
                    </label>
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={deletePassword}
                      disabled={deletingAccount}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleConfirmDeleteAccount();
                        }
                      }}
                      placeholder={t.auth.deleteAccountPasswordPlaceholder}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm"
                    />
                  </div>
                )}

                {deleteAccountError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{deleteAccountError}</p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={deletingAccount}
                    onClick={() => void handleConfirmDeleteAccount()}
                    className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>{deletingAccount ? t.auth.deleteAccountDeleting : t.common.confirm}</span>
                  </button>
                  <button
                    type="button"
                    disabled={deletingAccount}
                    onClick={() => {
                      setConfirmDeleteOpen(false);
                      setDeletePassword('');
                      setDeleteAccountError(null);
                      setNeedsPasswordReauth(false);
                    }}
                    className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {t.common.cancel}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={openDeleteConfirmation}
                className="h-9 px-4 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>{t.auth.deleteAccount}</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
