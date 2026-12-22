import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderGit2,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Mail,
  MailCheck,
  Maximize2,
  MessageSquare,
  Minimize2,
  Minus,
  PlayCircle,
  PlaySquare,
  Search,
  ShieldAlert,
  Square,
  ThumbsUp,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { verifyCertificateById } from '../../lib/firestoreService.ts';
import { apiRequestJson } from '../../lib/apiClient.ts';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import { usePublicYouTubeStats } from '../../hooks/usePublicYouTubeStats.ts';
import {
  closeDesktopWindow,
  getDesktopInfo,
  isElectronEnvironment,
  minimizeDesktopWindow,
  onDesktopFullscreenChange,
  toggleDesktopFullscreen,
  toggleMaximizeDesktopWindow,
} from '../../lib/desktopBridge.ts';
import { validateDesktopRuntimeConfig } from '../../lib/runtimeConfig.ts';
import {
  GMAIL_ONLY_ERROR_CODE,
  extractFirebaseErrorCode,
  isAllowedGmailAddress,
} from '../../shared/authValidation.ts';
import {
  countPublishedActiveCreators,
  isProjectCourse,
  matchesContentLanguages,
  resolveCertificateType,
} from '../../shared/learning.ts';
import { formatCompactCount, formatDuration } from '../../shared/youtube.ts';
import { ModernNavbar } from '../layout/ModernNavbar.tsx';
import { SiteFooter } from '../layout/SiteFooter.tsx';
import { ContentLanguageSelector } from '../common/ContentLanguageSelector.tsx';
import { triggerOpenUpdatePopup } from '../common/UpdateWhatsNewSystem.tsx';
import { InteractiveAuthBackground } from './InteractiveAuthBackground.tsx';
import { CertificateTemplateMockup } from '../student/CertificateTemplateMockup.tsx';
import type {
  AppRoute,
  Certificate,
  YouTubePublicStatsResponse,
} from '../../shared/types.ts';

const NETWORK_COMMUNITIES: Array<{ name: string; url: string; logoUrl: string }> = [
  {
    name: 'Club des Dirigeants (CDD)',
    url: 'https://www.clubdesdirigeants.ma',
    logoUrl:
      'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTnimF4K0u7yoTEXQ5yk1fwYFCt6kEKEpWEcuQvyTkM9g&s=10',
  },
  {
    name: 'BNI Morocco',
    url: 'https://bnimorocco.com',
    logoUrl:
      'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRaCky5kEX64E7LDFIQ9M7jQ-SPcIP2iAFiSjn5axxHuA&s',
  },
  {
    name: 'CJD Maroc',
    url: 'https://cjd.ma',
    logoUrl:
      'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRTRG0EyPoKWVSkdMOQei6aExI18Q8CW_gIavIjCcbyFLHWSWLTZRlmSr0&s=10',
  },
  {
    name: 'Réseau Entreprendre Maroc',
    url: 'https://www.reseau-entreprendre.org/maroc/',
    logoUrl:
      'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcT7gsbNRWYAWB7Tm9t_z1PvB2Rfcn2Pjdb8AQdquvc-nLqz9WQkzot9vFWC&s=10',
  },
  {
    name: 'Club Afrique Développement',
    url: 'https://clubafriquedeveloppement.com',
    logoUrl:
      'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTx8t8RLIG-5N5KWMtxTu61lOJP1473TSGXxYMUJtSrYhXgmjjT7Akzunc&s=10',
  },
  {
    name: 'The Bridge',
    url: 'https://www.thebridge.business',
    logoUrl:
      'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcR7iKrlwxNbiKwloDrfDP8f8dPyPnQ5PvPsmfRYgMhmE_PjH07VvvLLfthi&s=10',
  },
  {
    name: 'CGEM',
    url: 'https://cgem.ma',
    logoUrl:
      'https://upload.wikimedia.org/wikipedia/commons/0/06/LOGO_CGEM_OFFICIEL_2023.jpg?utm_source=commons.wikimedia.org&utm_campaign=index&utm_content=original',
  },
  {
    name: 'Check Mate',
    url: 'https://www.checkmate.ma',
    logoUrl:
      'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSwzUU-5iiCtefPEXGmHgb7Ck0yqHbGBvCzihrdU-QwDQ&s=10',
  },
  {
    name: 'Digital Now',
    url: 'https://digitalnow.ma',
    logoUrl:
      'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQlgG8UtU4O1wMbWo_uqEvHJfAcIks32BQ46u5if8YeEED4GEGerD1488Rb&s=10',
  },
  {
    name: 'Tikitino',
    url: 'https://www.tikitino.ma',
    logoUrl: 'https://tikitino.ma/storage/platform/icon%20txikitino.png',
  },
  {
    name: 'Club Business Maroc',
    url: 'https://club-business-maroc.com',
    logoUrl: 'https://club-business-maroc.com/wp-content/uploads/2026/05/1777140603608.jpeg',
  },
];

function DesktopFramelessAuthStrip() {
  const { t } = useI18n();
  const inElectron = isElectronEnvironment();
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!inElectron) return;
    let active = true;
    void getDesktopInfo().then((info) => {
      if (active) setIsFullscreen(info.isFullScreen);
    });
    const unsub = onDesktopFullscreenChange((fs) => setIsFullscreen(fs));
    return () => {
      active = false;
      unsub();
    };
  }, [inElectron]);

  if (!inElectron) return null;

  return (
    <div className="fixed top-0 inset-x-0 z-50 h-11 px-3 flex items-center justify-end gap-1 desktop-drag-region select-none">
      <div className="flex items-center gap-0.5 rounded-xl bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/70 dark:border-slate-800/70 p-0.5 shadow-sm desktop-no-drag">
        <button
          type="button"
          onClick={() => triggerOpenUpdatePopup({ checkNow: true })}
          title={t.desktop.checkUpdates}
          aria-label={t.desktop.checkUpdates}
          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <Download className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => void toggleDesktopFullscreen().then(setIsFullscreen)}
          title={t.desktop.fullscreen}
          aria-label={t.desktop.fullscreen}
          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => void minimizeDesktopWindow()}
          aria-label="Minimize window"
          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => void toggleMaximizeDesktopWindow()}
          aria-label="Maximize window"
          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <Square className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void closeDesktopWindow()}
          aria-label="Close window"
          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-red-600 hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

interface AuthViewsProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenCourse?: (courseId: string) => void;
  onOpenMasterclass?: (masterclassId: string) => void;
  onOpenCreator?: (channelId: string) => void;
  onOpenSearch?: () => void;
  onSelectTaxonomyCategory?: (
    categoryId: string,
    targetRoute?: 'explore' | 'projects' | 'masterclasses'
  ) => void;
  hasMobileBottomBar?: boolean;
}

export function AuthViews({
  route,
  onNavigate,
  onOpenCourse,
  onOpenMasterclass,
  onOpenCreator,
  onOpenSearch,
  onSelectTaxonomyCategory,
  hasMobileBottomBar = false,
}: AuthViewsProps) {
  const { t, isRtl } = useI18n();
  const {
    courses,
    masterclasses,
    creators,
    platformSettings,
    isLoadingCatalog,
    catalogError,
  } = usePlatform();
  const {
    firebaseUser,
    contentLanguages,
    setContentLanguages,
    loginWithEmail,
    registerWithEmail,
    loginWithGoogle,
    sendResetPassword,
    resendVerificationEmail,
    reloadVerificationStatus,
    logout,
  } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Public Certificate Verification state
  const [certQuery, setCertQuery] = useState('');
  const [certResult, setCertResult] = useState<{
    searched: boolean;
    certificate: Certificate | null;
  }>({ searched: false, certificate: null });

  // Slider refs & live cached YouTube statistics
  const coursesSliderRef = useRef<HTMLDivElement | null>(null);
  const projectsSliderRef = useRef<HTMLDivElement | null>(null);
  const masterclassesSliderRef = useRef<HTMLDivElement | null>(null);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});
  const [failedAvatarIds, setFailedAvatarIds] = useState<Record<string, boolean>>({});

  const creatorById = useMemo(
    () => new Map(creators.map((c) => [c.channelId, c])),
    [creators]
  );

  const toTimestamp = (iso?: string) => {
    const ms = iso ? Date.parse(iso) : NaN;
    return Number.isFinite(ms) ? ms : 0;
  };

  const activeContentLanguages = contentLanguages;

  // Always sort newest courses, practice projects & masterclasses first so new additions always appear in the first slide
  const publishedCourses = useMemo(
    () =>
      courses
        .filter(
          (c) =>
            c.status === 'published' &&
            !isProjectCourse(c) &&
            matchesContentLanguages(c.language, activeContentLanguages)
        )
        .sort(
          (a, b) =>
            (toTimestamp(b.createdAt) || toTimestamp(b.updatedAt)) -
            (toTimestamp(a.createdAt) || toTimestamp(a.updatedAt))
        ),
    [activeContentLanguages, courses]
  );

  const publishedProjects = useMemo(
    () =>
      courses
        .filter(
          (c) =>
            c.status === 'published' &&
            isProjectCourse(c) &&
            matchesContentLanguages(c.language, activeContentLanguages)
        )
        .sort(
          (a, b) =>
            (toTimestamp(b.createdAt) || toTimestamp(b.updatedAt)) -
            (toTimestamp(a.createdAt) || toTimestamp(a.updatedAt))
        ),
    [activeContentLanguages, courses]
  );

  const publishedMasterclasses = useMemo(
    () =>
      masterclasses
        .filter(
          (m) =>
            m.status === 'published' &&
            matchesContentLanguages(m.language, activeContentLanguages)
        )
        .sort(
          (a, b) =>
            (toTimestamp(b.createdAt) || toTimestamp(b.updatedAt)) -
            (toTimestamp(a.createdAt) || toTimestamp(a.updatedAt))
        ),
    [activeContentLanguages, masterclasses]
  );

  const sliderCourses = useMemo(() => publishedCourses.slice(0, 10), [publishedCourses]);
  const sliderProjects = useMemo(() => publishedProjects.slice(0, 10), [publishedProjects]);
  const sliderMasterclasses = useMemo(
    () => publishedMasterclasses.slice(0, 10),
    [publishedMasterclasses]
  );

  const newestCourseId = sliderCourses[0]?.id;
  const newestProjectId = sliderProjects[0]?.id;
  const newestMasterclassId = sliderMasterclasses[0]?.id;

  useEffect(() => {
    if (coursesSliderRef.current) coursesSliderRef.current.scrollLeft = 0;
  }, [newestCourseId]);

  useEffect(() => {
    if (projectsSliderRef.current) projectsSliderRef.current.scrollLeft = 0;
  }, [newestProjectId]);

  useEffect(() => {
    if (masterclassesSliderRef.current) masterclassesSliderRef.current.scrollLeft = 0;
  }, [newestMasterclassId]);

  const totalLessonsCount = useMemo(
    () =>
      publishedCourses.reduce((sum, c) => sum + (c.lessonCount || 0), 0) +
      publishedProjects.reduce((sum, p) => sum + (p.lessonCount || 0), 0) +
      publishedMasterclasses.length,
    [publishedCourses, publishedProjects, publishedMasterclasses]
  );

  const activeCreatorsCount = useMemo(
    () =>
      countPublishedActiveCreators(
        publishedCourses,
        publishedProjects,
        publishedMasterclasses
      ),
    [publishedCourses, publishedProjects, publishedMasterclasses]
  );

  const totalResourcesCount = useMemo(
    () => activeCreatorsCount,
    [activeCreatorsCount]
  );

  const homePlaylistIds = useMemo(
    () =>
      [...sliderCourses, ...sliderProjects]
        .filter((c) => !c.isFixture && c.playlistId)
        .map((c) => c.playlistId),
    [sliderCourses, sliderProjects]
  );
  const homeVideoIds = useMemo(
    () => sliderMasterclasses.filter((m) => !m.isFixture && m.videoId).map((m) => m.videoId),
    [sliderMasterclasses]
  );
  const homeChannelIds = useMemo(
    () =>
      [...sliderCourses, ...sliderProjects, ...sliderMasterclasses]
        .filter((item) => !item.isFixture && item.channelId)
        .map((item) => item.channelId),
    [sliderCourses, sliderProjects, sliderMasterclasses]
  );

  const publicStats = usePublicYouTubeStats({
    playlistIds: homePlaylistIds,
    videoIds: homeVideoIds,
    channelIds: homeChannelIds,
    enabled:
      route === 'welcome' &&
      (homePlaylistIds.length > 0 || homeVideoIds.length > 0 || homeChannelIds.length > 0),
  });

  const scrollSlider = (
    ref: React.RefObject<HTMLDivElement | null>,
    direction: 'prev' | 'next'
  ) => {
    const el = ref.current;
    if (!el) return;
    const step = Math.max(300, Math.round(el.clientWidth * 0.75));
    const delta = (direction === 'next' ? 1 : -1) * (isRtl ? -step : step);
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const formatAuthError = (err: unknown, fallback: string): string => {
    const code = extractFirebaseErrorCode(err);
    if (code === GMAIL_ONLY_ERROR_CODE) {
      return t.auth.gmailOnlyError;
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return t.auth.googlePopupClosed;
    }
    if (code === 'auth/popup-blocked') {
      return 'Your browser blocked the Google sign-in popup. Allow popups for this site or open the app in a new tab and try again.';
    }
    if (code === 'auth/unauthorized-domain') {
      return 'This domain is not authorized for Google sign-in yet. Add it in Firebase Authentication → Settings → Authorized domains.';
    }
    return err instanceof Error ? err.message : fallback;
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isAllowedGmailAddress(email)) {
      setError(t.auth.gmailOnlyError);
      return;
    }
    setBusy(true);
    try {
      await loginWithEmail(email, password);
    } catch (err) {
      setError(formatAuthError(err, 'Unable to sign in'));
    } finally {
      setBusy(false);
    }
  };

  const registrationsDisabled = platformSettings.allowNewRegistrations === false;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (registrationsDisabled) {
      setError(t.admin.registrationsPausedNotice);
      return;
    }
    setError(null);
    if (!isAllowedGmailAddress(email)) {
      setError(t.auth.gmailOnlyError);
      return;
    }
    setBusy(true);
    try {
      await registerWithEmail(fullName, email, password);
      setNotice(t.auth.verificationSent);
    } catch (err) {
      setError(formatAuthError(err, 'Unable to register'));
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!isAllowedGmailAddress(email)) {
      setError(t.auth.gmailOnlyError);
      return;
    }
    setBusy(true);
    try {
      await sendResetPassword(email);
      setNotice(t.auth.resetSent);
    } catch (err) {
      setError(formatAuthError(err, 'Unable to send reset email'));
    } finally {
      setBusy(false);
    }
  };

  const desktopConfig = useMemo(() => validateDesktopRuntimeConfig(), []);

  const handleGoogle = async () => {
    setError(null);
    if (desktopConfig.isPackagedDesktop && !desktopConfig.readyForLearningSession) {
      setError(desktopConfig.blockingError);
      return;
    }
    if (desktopConfig.isPackagedDesktop && !desktopConfig.googleOAuthConfigured) {
      setError(
        'Desktop Google Sign-In is disabled because VITE_GOOGLE_OAUTH_CLIENT_ID is missing or invalid for this build.'
      );
      return;
    }
    setBusy(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(formatAuthError(err, 'Google sign-in failed'));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certQuery.trim()) return;
    setBusy(true);
    try {
      const data = await apiRequestJson<{ certificate?: Certificate }>(
        `/api/certificates/verify/${encodeURIComponent(certQuery.trim())}`
      );
      setCertResult({ searched: true, certificate: data.certificate || null });
      setBusy(false);
      return;
    } catch {
      // Fallback to Firestore client check
    }
    const found = await verifyCertificateById(certQuery.trim());
    setCertResult({ searched: true, certificate: found });
    setBusy(false);
  };

  // Email verification gate when signed in but unverified
  if (firebaseUser && !firebaseUser.emailVerified && route === 'verify-email') {
    return (
      <div className="min-h-[100dvh] relative overflow-hidden flex items-center justify-center p-4 sm:p-6">
        <InteractiveAuthBackground />
        <DesktopFramelessAuthStrip />
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 max-w-md w-full bg-white/85 dark:bg-slate-900/82 backdrop-blur-2xl border border-white/70 dark:border-slate-700/60 rounded-2xl shadow-[0_24px_64px_-16px_rgba(15,23,42,0.2)] dark:shadow-[0_24px_64px_-16px_rgba(0,0,0,0.65)] overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-blue-500 via-indigo-500 to-cyan-500" />
          <div className="p-7 sm:p-8 space-y-5">
            <div className="w-12 h-12 rounded-xl bg-blue-600/10 dark:bg-blue-500/15 border border-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <MailCheck className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                {t.auth.verifyEmailTitle}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t.auth.verifyEmailSubtitle}
              </p>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {firebaseUser.email}
              </p>
            </div>
            {notice && <p className="text-xs text-emerald-600 dark:text-emerald-400">{notice}</p>}
            {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
            <div className="space-y-2.5 pt-2">
              <motion.button
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.99 }}
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const ok = await reloadVerificationStatus();
                  setBusy(false);
                  if (ok) onNavigate('dashboard');
                }}
                className="w-full h-11 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-sm font-semibold shadow-lg shadow-blue-600/25 transition-all"
              >
                {t.auth.checkVerification}
              </motion.button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await resendVerificationEmail();
                  setNotice(t.auth.verificationSent);
                }}
                className="w-full h-10 px-4 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/60 dark:bg-slate-800/60 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
              >
                {t.auth.resendVerification}
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full py-2 text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
              >
                {t.nav.signOut}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  // Public Welcome / Landing + Public Certificate Verification
  if (route === 'welcome' || route === 'verify-certificate') {
    return (
      <div
        className={`min-h-[100dvh] bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col ${
          hasMobileBottomBar ? 'pb-20 md:pb-0' : ''
        }`}
      >
        <ModernNavbar
          activeRoute={route}
          onNavigate={onNavigate}
          onOpenCourse={onOpenCourse}
          onOpenSearch={onOpenSearch}
          onSelectTaxonomyCategory={onSelectTaxonomyCategory}
          showDesktopControls={isElectronEnvironment()}
        />

        {route === 'verify-certificate' ? (
          <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-16 space-y-6 sm:space-y-8">
            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                {t.certificates.verifyHeading}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {t.certificates.subtitle}
              </p>
            </div>
            <form onSubmit={handleVerifyCertificate} className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
                <input
                  type="text"
                  value={certQuery}
                  onChange={(e) => setCertQuery(e.target.value)}
                  placeholder={t.certificates.verifyPlaceholder}
                  className="w-full h-11 ps-10 pe-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="h-11 px-6 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
              >
                {t.certificates.verifyButton}
              </button>
            </form>

            {certResult.searched && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
                {certResult.certificate ? (
                  (() => {
                    const resolvedType = resolveCertificateType(certResult.certificate, courses);
                    const matchedCourse = courses.find(
                      (c) => c.id === certResult.certificate?.courseId
                    );
                    return (
                      <div className="space-y-6">
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              {certResult.certificate.revoked ? (
                                <>
                                  <ShieldAlert className="w-5 h-5 text-red-600" />
                                  <span className="text-sm font-semibold text-red-600">
                                    {t.certificates.revokedBadge}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                  <span className="text-sm font-semibold text-emerald-600">
                                    {t.certificates.validBadge}
                                  </span>
                                </>
                              )}
                            </div>
                            <span className="text-xs font-semibold text-[#D97706] dark:text-[#F59E0B]">
                              {resolvedType === 'project'
                                ? t.certificates.projectCertificateBadge
                                : t.certificates.courseCertificateBadge}
                            </span>
                          </div>
                          <div className="grid sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800 text-sm">
                            <div>
                              <p className="text-xs text-slate-500">{t.certificates.issuedTo}</p>
                              <p className="font-semibold mt-0.5">{certResult.certificate.studentName}</p>
                            </div>
                            <div>
                              <p className="text-xs text-slate-500">{t.certificates.forCompleting}</p>
                              <p className="font-semibold mt-0.5">{certResult.certificate.courseTitle}</p>
                            </div>
                            <div>
                              <p className="text-xs text-slate-500">{t.certificates.certificateId}</p>
                              <p className="font-mono mt-0.5">{certResult.certificate.certificateId}</p>
                            </div>
                            <div>
                              <p className="text-xs text-slate-500">{t.certificates.issuedOn}</p>
                              <p className="font-mono mt-0.5">
                                {new Date(certResult.certificate.issuedAt).toLocaleDateString()}
                              </p>
                            </div>
                          </div>
                        </div>

                        <CertificateTemplateMockup
                          certificateType={resolvedType}
                          studentName={certResult.certificate.studentName}
                          courseTitle={certResult.certificate.courseTitle}
                          creatorName={certResult.certificate.creatorName}
                          issuedAt={certResult.certificate.issuedAt}
                          certificateId={certResult.certificate.certificateId}
                          lessonCount={matchedCourse?.lessonCount}
                          revoked={certResult.certificate.revoked}
                        />
                      </div>
                    );
                  })()
                ) : (
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {t.certificates.invalidBadge}
                  </p>
                )}
              </div>
            )}
          </main>
        ) : (
          <main className="flex-1 w-full">
            {/* Full-Width Enhanced Editorial Hero Section (Responsive Mobile -> Tablet -> Laptop -> Desktop) */}
            <section className="relative w-full overflow-hidden bg-gradient-to-br from-slate-50 via-white to-blue-50/50 dark:from-[#0B1120] dark:via-[#0F172A] dark:to-[#111B33]">
              <div className="relative w-full max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 lg:px-12 xl:px-16 2xl:px-20 pt-6 pb-9 sm:pt-8 sm:pb-11 md:py-10 lg:py-11 xl:py-14 grid grid-cols-1 md:grid-cols-12 gap-7 sm:gap-8 md:gap-7 lg:gap-10 xl:gap-14 items-center">
                {/* Left / Start Copy, Dual CTAs & Live Metrics */}
                <div className="md:col-span-6 xl:col-span-5 space-y-4 sm:space-y-5 lg:space-y-6 max-w-xl mx-auto md:mx-0 text-center md:text-start">
                  <h1 className="font-display text-[1.85rem] min-[390px]:text-[2.1rem] leading-[1.12] sm:text-[2.45rem] md:text-[2.15rem] lg:text-[2.75rem] xl:text-[3.35rem] font-extrabold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
                    {t.auth.heroHeadlineStart}{' '}
                    <span className="text-blue-600 dark:text-blue-400">
                      {t.auth.heroHeadlineHighlight}
                    </span>
                  </h1>

                  <p className="text-sm sm:text-base md:text-[15px] lg:text-[17px] text-slate-600 dark:text-slate-300 leading-relaxed max-w-lg mx-auto md:mx-0">
                    {t.auth.heroSubtitle}
                  </p>

                  <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5 sm:gap-3.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigate(firebaseUser ? 'dashboard' : 'login')}
                      className="min-h-[44px] sm:min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 sm:px-6 md:px-5 lg:px-7 sm:py-3 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-blue-600/25 hover:-translate-y-0.5 transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0B1120]"
                    >
                      <span className="truncate">{firebaseUser ? t.nav.dashboard : t.auth.heroPrimaryCta}</span>
                      <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigate('explore')}
                      className="min-h-[44px] sm:min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 sm:px-6 md:px-5 lg:px-7 sm:py-3 rounded-full border border-slate-300 dark:border-slate-700 bg-white/90 dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <span className="truncate">{t.nav.explore}</span>
                    </button>
                  </div>

                  {/* Clean Live Metrics Strip */}
                  <div className="pt-1 sm:pt-2 flex flex-wrap items-center justify-center md:justify-start gap-5 sm:gap-8">
                    <div className="pe-5 sm:pe-8 border-e border-slate-200 dark:border-slate-800 text-start">
                      <p className="font-display font-mono tabular-nums text-xl sm:text-2xl lg:text-3xl font-extrabold text-slate-900 dark:text-white leading-none">
                        {formatCompactCount(totalLessonsCount)}
                      </p>
                      <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 mt-1.5">
                        {t.auth.heroStatLessons}
                      </p>
                    </div>

                    <div className="text-start">
                      <div className="flex items-center gap-1.5">
                        <p className="font-display font-mono tabular-nums text-xl sm:text-2xl lg:text-3xl font-extrabold text-slate-900 dark:text-white leading-none">
                          {formatCompactCount(totalResourcesCount)}
                        </p>
                        <BadgeCheck
                          aria-hidden="true"
                          className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-blue-600 dark:text-blue-400 shrink-0"
                        />
                      </div>
                      <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 mt-1.5">
                        {t.auth.heroStatResources}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Right / End Responsive 3-Tile Editorial Portrait Collage */}
                <div className="md:col-span-6 xl:col-span-7 relative flex items-center justify-center">
                  {/* Subtle Geometric Canvas Accents (desktop/laptop only so compact viewports stay airy) */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="hidden xl:block absolute -start-2 top-1/2 -translate-y-1/2 w-6 h-6 text-emerald-600 dark:text-emerald-400 pointer-events-none"
                    fill="currentColor"
                  >
                    <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" />
                  </svg>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="hidden xl:block absolute end-14 bottom-12 w-7 h-7 text-emerald-600 dark:text-emerald-400 pointer-events-none"
                    fill="currentColor"
                  >
                    <path d="M12 0L14.8 9.2L24 12L14.8 14.8L12 24L9.2 14.8L0 12L9.2 9.2L12 0Z" />
                  </svg>
                  <span
                    aria-hidden="true"
                    className="hidden xl:block absolute end-5 top-6 w-3.5 h-3.5 rounded-full bg-indigo-500/85 pointer-events-none"
                  />
                  <span
                    aria-hidden="true"
                    className="hidden xl:block absolute end-3 bottom-3 w-7 h-7 rounded-full bg-[#8ED0F6] pointer-events-none"
                  />

                  <div className="relative w-full max-w-[360px] sm:max-w-[440px] md:max-w-[430px] lg:max-w-[500px] xl:max-w-[600px] mx-auto px-1 sm:px-3 lg:px-4 pt-3 pb-1 sm:pt-4 sm:pb-2 xl:pt-5">
                    <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 sm:gap-3.5 xl:gap-5 items-start">
                      {/* Tile 1: Sky Blue Portrait (Tablet) */}
                      <div className="relative col-span-1 sm:col-span-6">
                        <div className="relative aspect-[4/4.1] sm:aspect-square rounded-2xl md:rounded-[22px] lg:rounded-[26px] xl:rounded-[30px] overflow-hidden bg-[#A3D8F4] shadow-xl shadow-slate-900/5 dark:shadow-black/30">
                          <img
                            src={resolveAssetUrl('/src/assets/images/hero_learner_tablet_1796143318617.jpg')}
                            alt="Student studying with digital tablet on SKILLIQ"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top transition-transform duration-500 hover:scale-[1.03]"
                          />
                        </div>

                        {/* Interactive Scroll-to-Courses Circular Arrow Button */}
                        <button
                          type="button"
                          onClick={() => {
                            document
                              .getElementById('popular-courses')
                              ?.scrollIntoView({ behavior: 'smooth' });
                          }}
                          aria-label={t.learning.popularCourses}
                          className="flex absolute top-2 end-2 sm:-top-3 sm:-end-3 lg:-top-4 lg:-end-4 xl:-top-5 xl:-end-5 z-10 w-8 h-8 sm:w-10 sm:h-10 lg:w-12 lg:h-12 xl:w-14 xl:h-14 rounded-full bg-[#8ED0F6] hover:bg-[#73C4F4] text-white items-center justify-center ring-[3px] sm:ring-[5px] xl:ring-[7px] ring-white dark:ring-[#0D1426] shadow-md transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-blue-600"
                        >
                          <ArrowDownLeft className="w-4 h-4 sm:w-4 sm:h-4 lg:w-5 lg:h-5 xl:w-6 xl:h-6 stroke-[2.25]" />
                        </button>
                      </div>

                      {/* Tile 2: Periwinkle Lavender Portrait (Glasses) */}
                      <div className="col-span-1 sm:col-span-6 mt-0 sm:mt-6 md:mt-6 lg:mt-8 xl:mt-11">
                        <div className="relative aspect-[4/4.1] sm:aspect-square rounded-2xl md:rounded-[22px] lg:rounded-[26px] xl:rounded-[30px] overflow-hidden bg-[#9A9CE6] shadow-xl shadow-slate-900/5 dark:shadow-black/30">
                          <img
                            src={resolveAssetUrl('/src/assets/images/hero_learner_glasses_1796143329492.jpg')}
                            alt="Student and educator with laptop on SKILLIQ"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top transition-transform duration-500 hover:scale-[1.03]"
                          />
                        </div>
                      </div>

                      {/* Tile 3: Sage Green Wide Portrait (Notebooks & Megaphone) */}
                      <div className="relative col-span-2 sm:col-span-8 sm:col-start-1 mt-0 sm:-mt-3 xl:-mt-2">
                        <div className="relative aspect-[16/8.5] sm:aspect-[16/10] rounded-2xl md:rounded-[22px] lg:rounded-[26px] xl:rounded-[30px] overflow-hidden bg-[#8AB67A] shadow-xl shadow-slate-900/5 dark:shadow-black/30">
                          <img
                            src={resolveAssetUrl('/src/assets/images/hero_learner_books_1796143291548.jpg')}
                            alt="Learner holding study notebooks and megaphone on SKILLIQ"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top transition-transform duration-500 hover:scale-[1.03]"
                          />
                        </div>

                        {/* Interactive Lavender Masterclasses / SkilliQ Expressive Pill */}
                        <button
                          type="button"
                          onClick={() => onNavigate('masterclasses')}
                          aria-label={`SkilliQ — ${t.nav.masterclasses}`}
                          className="flex absolute -top-3 end-3 sm:-top-4 sm:-end-4 lg:-top-5 lg:-end-5 xl:-top-6 xl:-end-6 z-10 px-3 py-1.5 sm:px-4 sm:py-2 xl:px-5 xl:py-2.5 rounded-full bg-[#A598F2] hover:bg-[#9384EC] text-white items-center justify-center ring-[3px] sm:ring-[5px] xl:ring-[7px] ring-white dark:ring-[#0D1426] shadow-md transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-blue-600"
                        >
                          <span
                            dir="ltr"
                            className="font-crazy text-xs sm:text-sm xl:text-lg tracking-wider leading-none -rotate-2 whitespace-nowrap select-none drop-shadow-xs"
                          >
                            SkilliQ
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {catalogError && (
              <div className="w-full px-4 sm:px-8 md:px-10 lg:px-14 pt-6">
                <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
                  {catalogError}
                </div>
              </div>
            )}

            <div className="w-full px-4 sm:px-8 md:px-10 lg:px-14 pt-6 pb-2 border-t border-slate-200 dark:border-slate-800">
              <ContentLanguageSelector variant="compact" />
            </div>

            {/* Recent Courses Horizontal Slider (Full-Width, Outside Hero) */}
            <section
              id="popular-courses"
              className="w-full px-4 sm:px-8 md:px-10 lg:px-14 py-8 sm:py-12 border-t border-slate-200 dark:border-slate-800 space-y-5 sm:space-y-6"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <h2 className="font-display text-xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                    {t.learning.popularCourses}
                  </h2>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => scrollSlider(coursesSliderRef, 'prev')}
                    aria-label={t.common.previous}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollSlider(coursesSliderRef, 'next')}
                    aria-label={t.common.next}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('explore')}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    <span>{t.common.all}</span>
                    <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                  </button>
                </div>
              </div>

              {isLoadingCatalog ? (
                <div className="flex gap-3 sm:gap-4 overflow-hidden">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <div
                      key={n}
                      className="w-[min(82vw,300px)] sm:w-[320px] shrink-0 h-[330px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
                    />
                  ))}
                </div>
              ) : sliderCourses.length === 0 ? (
                <div className="py-10 text-center space-y-2 text-sm text-slate-500">
                  <p>{t.common.noResults}</p>
                  {activeContentLanguages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void setContentLanguages([])}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {t.settingsExt.contentLanguageReset}
                    </button>
                  )}
                </div>
              ) : (
                <div
                  ref={coursesSliderRef}
                  className="flex gap-3 sm:gap-4 overflow-x-hidden scroll-smooth pb-1"
                >
                  {sliderCourses.map((course) => {
                    const creator =
                      publicStats.channels?.[course.channelId] || creatorById.get(course.channelId);
                    const stats = publicStats.playlists[course.playlistId];
                    const thumbBroken = failedThumbIds[`course:${course.id}`] || !course.thumbnailUrl;
                    const avatarBroken =
                      failedAvatarIds[`creator:${course.channelId}`] || !creator?.thumbnailUrl;

                    return (
                      <article
                        key={course.id}
                        className="group w-[min(82vw,300px)] sm:w-[320px] shrink-0 snap-start rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-300 dark:hover:border-blue-800 overflow-hidden flex flex-col transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCourse ? onOpenCourse(course.id) : onNavigate('explore')
                          }
                          className="relative aspect-video bg-slate-200 dark:bg-slate-800 overflow-hidden block w-full text-start"
                        >
                          {!thumbBroken ? (
                            <img
                              src={resolveAssetUrl(course.thumbnailUrl)}
                              alt={course.title}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedThumbIds((prev) => ({
                                  ...prev,
                                  [`course:${course.id}`]: true,
                                }))
                              }
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-slate-500">
                              <BookOpen className="w-7 h-7 mb-1.5 text-slate-400" />
                              <span className="text-xs font-medium line-clamp-2 text-center">
                                {course.title}
                              </span>
                            </div>
                          )}
                        </button>

                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                          <div className="space-y-2">
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="truncate">{course.categoryName}</span>
                              <span aria-hidden="true">·</span>
                              <span className="uppercase font-mono">{course.language}</span>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                onOpenCourse ? onOpenCourse(course.id) : onNavigate('explore')
                              }
                              className="text-start block w-full"
                            >
                              <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                {course.title}
                              </h3>
                            </button>

                            {/* Original Creator with Blue Verified Checkmark */}
                            <button
                              type="button"
                              onClick={() => onOpenCreator?.(course.channelId)}
                              className="flex items-center gap-2 w-full text-start group/creator"
                              title={`${course.channelName} · ${t.learning.verifiedCreator}`}
                            >
                              <span className="w-6 h-6 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                                {!avatarBroken ? (
                                  <img
                                    src={resolveAssetUrl(creator!.thumbnailUrl)}
                                    alt={course.channelName}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setFailedAvatarIds((prev) => ({
                                        ...prev,
                                        [`creator:${course.channelId}`]: true,
                                      }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  course.channelName.charAt(0).toUpperCase()
                                )}
                              </span>
                              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 group-hover/creator:text-blue-600 dark:group-hover/creator:text-blue-400 truncate">
                                {course.channelName}
                              </span>
                              <BadgeCheck
                                className="w-4 h-4 text-blue-500 shrink-0"
                                aria-label={t.learning.verifiedCreator}
                              />
                              {creator && !creator.subscriberCountHidden && creator.subscriberCount != null && (
                                <span
                                  className="ms-auto text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0"
                                  title={t.learning.subscribersLabel}
                                >
                                  {formatCompactCount(creator.subscriberCount)}
                                </span>
                              )}
                            </button>
                          </div>

                          {/* Playlist Course Count + Real YouTube Views, Likes, Comments */}
                          <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-4 gap-1.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            <span
                              className="inline-flex items-center gap-1 truncate text-slate-900 dark:text-slate-200 font-semibold"
                              title={`${stats?.lessonCount ?? course.lessonCount} ${t.common.lessons}`}
                            >
                              <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                              <span>{stats?.lessonCount ?? course.lessonCount}</span>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 truncate"
                              title={t.learning.views}
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatCompactCount(stats?.viewCount ?? course.viewCount)}</span>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 truncate"
                              title={t.learning.likes}
                            >
                              <ThumbsUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatCompactCount(stats?.likeCount ?? course.likeCount)}</span>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 truncate"
                              title={t.learning.comments}
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatCompactCount(stats?.commentCount ?? course.commentCount)}</span>
                            </span>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Recent Projects Horizontal Slider */}
            <section
              id="popular-projects"
              className="w-full px-4 sm:px-8 md:px-10 lg:px-14 py-8 sm:py-12 border-t border-slate-200 dark:border-slate-800 space-y-5 sm:space-y-6"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <FolderGit2 className="w-5 h-5 sm:w-6 sm:h-6 text-[#F39224] shrink-0" />
                  <h2 className="font-display text-xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                    {t.projects.popularProjects}
                  </h2>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => scrollSlider(projectsSliderRef, 'prev')}
                    aria-label={t.common.previous}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollSlider(projectsSliderRef, 'next')}
                    aria-label={t.common.next}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('projects')}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    <span>{t.common.all}</span>
                    <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                  </button>
                </div>
              </div>

              {isLoadingCatalog ? (
                <div className="flex gap-3 sm:gap-4 overflow-hidden">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <div
                      key={n}
                      className="w-[min(82vw,300px)] sm:w-[320px] shrink-0 h-[330px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
                    />
                  ))}
                </div>
              ) : sliderProjects.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    {t.projects.emptyTitle}
                  </p>
                  <div className="flex items-center justify-center gap-4">
                    {activeContentLanguages.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void setContentLanguages([])}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        {t.settingsExt.contentLanguageReset}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigate('projects')}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {t.nav.projects}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  ref={projectsSliderRef}
                  className="flex gap-3 sm:gap-4 overflow-x-hidden scroll-smooth pb-1"
                >
                  {sliderProjects.map((project) => {
                    const creator =
                      publicStats.channels?.[project.channelId] || creatorById.get(project.channelId);
                    const stats = publicStats.playlists[project.playlistId];
                    const thumbBroken =
                      failedThumbIds[`project:${project.id}`] || !project.thumbnailUrl;
                    const avatarBroken =
                      failedAvatarIds[`creator:${project.channelId}`] || !creator?.thumbnailUrl;

                    return (
                      <article
                        key={project.id}
                        className="group w-[min(82vw,300px)] sm:w-[320px] shrink-0 snap-start rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#F39224]/60 overflow-hidden flex flex-col transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCourse ? onOpenCourse(project.id) : onNavigate('projects')
                          }
                          className="relative aspect-video bg-slate-200 dark:bg-slate-800 overflow-hidden block w-full text-start"
                        >
                          {!thumbBroken ? (
                            <img
                              src={resolveAssetUrl(project.thumbnailUrl)}
                              alt={project.title}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedThumbIds((prev) => ({
                                  ...prev,
                                  [`project:${project.id}`]: true,
                                }))
                              }
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-slate-500">
                              <FolderGit2 className="w-7 h-7 mb-1.5 text-slate-400" />
                              <span className="text-xs font-medium line-clamp-2 text-center">
                                {project.title}
                              </span>
                            </div>
                          )}
                        </button>

                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                          <div className="space-y-2">
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="text-[#D97706] dark:text-[#F59E0B] font-semibold">
                                {t.projects.badgeLabel}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{project.categoryName}</span>
                              <span aria-hidden="true">·</span>
                              <span className="uppercase font-mono">{project.language}</span>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                onOpenCourse ? onOpenCourse(project.id) : onNavigate('projects')
                              }
                              className="text-start block w-full"
                            >
                              <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                {project.title}
                              </h3>
                            </button>

                            <button
                              type="button"
                              onClick={() => onOpenCreator?.(project.channelId)}
                              className="flex items-center gap-2 w-full text-start group/creator"
                              title={`${project.channelName} · ${t.learning.verifiedCreator}`}
                            >
                              <span className="w-6 h-6 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                                {!avatarBroken ? (
                                  <img
                                    src={resolveAssetUrl(creator!.thumbnailUrl)}
                                    alt={project.channelName}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setFailedAvatarIds((prev) => ({
                                        ...prev,
                                        [`creator:${project.channelId}`]: true,
                                      }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  project.channelName.charAt(0).toUpperCase()
                                )}
                              </span>
                              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 group-hover/creator:text-blue-600 dark:group-hover/creator:text-blue-400 truncate">
                                {project.channelName}
                              </span>
                              <BadgeCheck
                                className="w-4 h-4 text-blue-500 shrink-0"
                                aria-label={t.learning.verifiedCreator}
                              />
                              {creator && !creator.subscriberCountHidden && creator.subscriberCount != null && (
                                <span
                                  className="ms-auto text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0"
                                  title={t.learning.subscribersLabel}
                                >
                                  {formatCompactCount(creator.subscriberCount)}
                                </span>
                              )}
                            </button>
                          </div>

                          <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-4 gap-1.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            <span
                              className="inline-flex items-center gap-1 truncate text-slate-900 dark:text-slate-200 font-semibold"
                              title={`${stats?.lessonCount ?? project.lessonCount} ${t.projects.practiceVideosLabel}`}
                            >
                              <FolderGit2 className="w-3.5 h-3.5 text-[#F39224] shrink-0" />
                              <span>{stats?.lessonCount ?? project.lessonCount}</span>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 truncate"
                              title={t.learning.views}
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatCompactCount(stats?.viewCount ?? project.viewCount)}</span>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 truncate"
                              title={t.learning.likes}
                            >
                              <ThumbsUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatCompactCount(stats?.likeCount ?? project.likeCount)}</span>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 truncate"
                              title={t.learning.comments}
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatCompactCount(stats?.commentCount ?? project.commentCount)}</span>
                            </span>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Our Network Section (Full-Width, Directly Above Recent Masterclasses) */}
            <section
              dir="ltr"
              className="w-full py-8 sm:py-12 border-t border-slate-200 dark:border-slate-800 transition-colors overflow-hidden"
            >
              <div className="px-4 sm:px-8 md:px-10 lg:px-14 flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6 sm:mb-8 pb-4 border-b border-slate-200/80 dark:border-slate-800/80">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-2">
                    <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.learning.networkBadge}</span>
                  </div>
                  <h2 className="font-display text-xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                    {t.learning.networkTitle}
                  </h2>
                  <p className="text-xs sm:text-sm md:text-base text-slate-600 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
                    {t.learning.networkSubtitle}
                  </p>
                </div>
              </div>

              <div className="relative w-full py-2" dir="ltr">
                <div className="pointer-events-none absolute inset-y-0 left-0 w-6 sm:w-16 md:w-24 bg-gradient-to-r from-slate-50 dark:from-[#0B1120] to-transparent z-10" />
                <div className="pointer-events-none absolute inset-y-0 right-0 w-6 sm:w-16 md:w-24 bg-gradient-to-l from-slate-50 dark:from-[#0B1120] to-transparent z-10" />

                <div className="flex w-max animate-network-slide hover:[animation-play-state:paused] active:[animation-play-state:paused]">
                  {[0, 1].map((loopIndex) =>
                    NETWORK_COMMUNITIES.map((community) => {
                      const logoKey = `network:${community.name}`;
                      const logoBroken = failedThumbIds[logoKey];
                      return (
                        <div key={`${loopIndex}-${community.name}`} className="px-2 sm:px-3 shrink-0" dir="ltr">
                          <a
                            href={community.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={community.name}
                            className="group relative w-44 sm:w-60 md:w-64 h-full flex flex-col items-center justify-between bg-white dark:bg-slate-900 hover:bg-slate-50/90 dark:hover:bg-slate-800/80 rounded-3xl border border-slate-200 dark:border-slate-800 hover:border-blue-500/40 dark:hover:border-blue-500/40 p-4 sm:p-6 text-center transition-all duration-200 hover:shadow-xl hover:-translate-y-1.5 cursor-pointer"
                          >
                            <div className="absolute top-3 end-3 w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 group-hover:bg-blue-50 dark:group-hover:bg-blue-950/60 text-slate-500 dark:text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 flex items-center justify-center transition-colors">
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            </div>
                            <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-2xl bg-white border border-slate-200/80 p-2.5 sm:p-3 flex items-center justify-center group-hover:scale-105 transition-transform duration-200 shrink-0 mb-3 sm:mb-4 overflow-hidden">
                              {!logoBroken ? (
                                <img
                                  alt={community.name}
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  src={resolveAssetUrl(community.logoUrl)}
                                  onError={() =>
                                    setFailedThumbIds((prev) => ({
                                      ...prev,
                                      [logoKey]: true,
                                    }))
                                  }
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <span className="font-display text-lg font-bold text-slate-700">
                                  {community.name
                                    .split(' ')
                                    .slice(0, 2)
                                    .map((w) => w.charAt(0))
                                    .join('')}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-col items-center justify-center flex-1 w-full">
                              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors line-clamp-2 leading-snug min-h-[2.5rem] flex items-center justify-center">
                                {community.name}
                              </h3>
                              <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                <span>{t.learning.visitCommunity}</span>
                              </span>
                            </div>
                          </a>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </section>

            {/* Recent Masterclasses Horizontal Slider (Full-Width, Below Our Network) */}
            <section className="w-full px-4 sm:px-8 md:px-10 lg:px-14 py-8 sm:py-12 border-t border-slate-200 dark:border-slate-800 space-y-5 sm:space-y-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <h2 className="font-display text-xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                    {t.learning.popularMasterclasses}
                  </h2>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => scrollSlider(masterclassesSliderRef, 'prev')}
                    aria-label={t.common.previous}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollSlider(masterclassesSliderRef, 'next')}
                    aria-label={t.common.next}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('masterclasses')}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    <span>{t.common.all}</span>
                    <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                  </button>
                </div>
              </div>

              {isLoadingCatalog ? (
                <div className="flex gap-3 sm:gap-4 overflow-hidden">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <div
                      key={n}
                      className="w-[min(82vw,300px)] sm:w-[320px] shrink-0 h-[330px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
                    />
                  ))}
                </div>
              ) : sliderMasterclasses.length === 0 ? (
                <div className="py-10 text-center space-y-2 text-sm text-slate-500">
                  <p>{t.common.noResults}</p>
                  {activeContentLanguages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void setContentLanguages([])}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {t.settingsExt.contentLanguageReset}
                    </button>
                  )}
                </div>
              ) : (
                <div
                  ref={masterclassesSliderRef}
                  className="flex gap-3 sm:gap-4 overflow-x-hidden scroll-smooth pb-1"
                >
                  {sliderMasterclasses.map((mc) => {
                    const creator =
                      publicStats.channels?.[mc.channelId] || creatorById.get(mc.channelId);
                    const stats = publicStats.videos[mc.videoId];
                    const views = stats?.viewCount ?? mc.viewCount;
                    const likes = stats?.likeCount ?? mc.likeCount;
                    const comments = stats?.commentCount ?? mc.commentCount;
                    const thumbBroken = failedThumbIds[`mc:${mc.id}`] || !mc.thumbnailUrl;
                    const avatarBroken =
                      failedAvatarIds[`creator:${mc.channelId}`] || !creator?.thumbnailUrl;

                    return (
                      <article
                        key={mc.id}
                        className="group w-[min(82vw,300px)] sm:w-[320px] shrink-0 snap-start rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-300 dark:hover:border-blue-800 overflow-hidden flex flex-col transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onOpenMasterclass
                              ? onOpenMasterclass(mc.id)
                              : onNavigate('masterclasses')
                          }
                          className="relative aspect-video bg-slate-200 dark:bg-slate-800 overflow-hidden block w-full text-start"
                        >
                          {!thumbBroken ? (
                            <img
                              src={resolveAssetUrl(mc.thumbnailUrl)}
                              alt={mc.title}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedThumbIds((prev) => ({
                                  ...prev,
                                  [`mc:${mc.id}`]: true,
                                }))
                              }
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-slate-500">
                              <PlayCircle className="w-7 h-7 mb-1.5 text-slate-400" />
                              <span className="text-xs font-medium line-clamp-2 text-center">
                                {mc.title}
                              </span>
                            </div>
                          )}
                        </button>

                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                          <div className="space-y-2">
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="truncate">{mc.categoryName}</span>
                              <span aria-hidden="true">·</span>
                              <span className="uppercase font-mono">{mc.language}</span>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                onOpenMasterclass
                                  ? onOpenMasterclass(mc.id)
                                  : onNavigate('masterclasses')
                              }
                              className="text-start block w-full"
                            >
                              <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                {mc.title}
                              </h3>
                            </button>

                            {/* Original Creator with Blue Verified Checkmark */}
                            <button
                              type="button"
                              onClick={() => onOpenCreator?.(mc.channelId)}
                              className="flex items-center gap-2 w-full text-start group/creator"
                              title={`${mc.channelName} · ${t.learning.verifiedCreator}`}
                            >
                              <span className="w-6 h-6 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                                {!avatarBroken ? (
                                  <img
                                    src={resolveAssetUrl(creator!.thumbnailUrl)}
                                    alt={mc.channelName}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setFailedAvatarIds((prev) => ({
                                        ...prev,
                                        [`creator:${mc.channelId}`]: true,
                                      }))
                                    }
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  mc.channelName.charAt(0).toUpperCase()
                                )}
                              </span>
                              <span className="text-xs font-medium text-slate-700 dark:text-slate-300 group-hover/creator:text-blue-600 dark:group-hover/creator:text-blue-400 truncate">
                                {mc.channelName}
                              </span>
                              <BadgeCheck
                                className="w-4 h-4 text-blue-500 shrink-0"
                                aria-label={t.learning.verifiedCreator}
                              />
                              {creator && !creator.subscriberCountHidden && creator.subscriberCount != null && (
                                <span
                                  className="ms-auto text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0"
                                  title={t.learning.subscribersLabel}
                                >
                                  {formatCompactCount(creator.subscriberCount)}
                                </span>
                              )}
                            </button>
                          </div>

                          {/* Masterclass Duration + Real YouTube Views, Likes, Comments */}
                          <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-4 gap-1.5 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            <span
                              className="inline-flex items-center gap-1 truncate text-slate-900 dark:text-slate-200 font-semibold"
                              title={formatDuration(mc.durationSeconds)}
                            >
                              <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                              <span>{formatDuration(mc.durationSeconds)}</span>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 truncate"
                              title={t.learning.views}
                            >
                              <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatCompactCount(views)}</span>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 truncate"
                              title={t.learning.likes}
                            >
                              <ThumbsUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatCompactCount(likes)}</span>
                            </span>
                            <span
                              className="inline-flex items-center gap-1 truncate"
                              title={t.learning.comments}
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{formatCompactCount(comments)}</span>
                            </span>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </main>
        )}

        <SiteFooter activeRoute={route} onNavigate={onNavigate} />
      </div>
    );
  }

  // Login / Register / Forgot Password Card
  const switchAuthMode = (nextRoute: 'login' | 'register' | 'forgot-password') => {
    setError(null);
    setNotice(null);
    setShowPassword(false);
    onNavigate(nextRoute);
  };

  return (
    <div className="min-h-[100dvh] relative overflow-hidden flex flex-col justify-center items-center px-4 py-6 sm:p-6">
      <InteractiveAuthBackground />
      <DesktopFramelessAuthStrip />

      <div className="relative z-10 w-full max-w-[440px] lg:max-w-5xl space-y-5">
        {/* Top Bar: Back Button Only */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="flex items-center justify-start"
        >
          <motion.button
            type="button"
            whileHover={{ x: isRtl ? 3 : -3 }}
            whileTap={{ scale: 0.97 }}
            onClick={() => {
              setError(null);
              setNotice(null);
              onNavigate(route === 'forgot-password' ? 'login' : 'welcome');
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/80 dark:bg-slate-900/75 backdrop-blur-xl border border-white/70 dark:border-slate-700/70 shadow-sm hover:shadow-md text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            <span>{t.common.back}</span>
          </motion.button>
        </motion.div>

        <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Editorial Learning Illustration (Desktop / Laptop) */}
          <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col items-center justify-center text-center">
            <AnimatePresence mode="wait">
              <motion.div
                key={`auth-art-${route === 'register' ? 'signup' : 'signin'}`}
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -12, scale: 0.97 }}
                transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                className="w-full max-w-[460px] flex flex-col items-center gap-5"
              >
                <div className="w-full max-w-[440px] aspect-square flex items-center justify-center dark:bg-[radial-gradient(circle,rgba(255,255,255,0.92)_0%,rgba(226,232,240,0.42)_48%,transparent_72%)] dark:p-6">
                  <motion.img
                    animate={{ y: [0, -6, 0] }}
                    transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                    src={resolveAssetUrl(
                      route === 'register'
                        ? '/src/assets/images/auth_signup_transparent.webp'
                        : '/src/assets/images/auth_signin_transparent.webp'
                    )}
                    alt={
                      route === 'register'
                        ? t.auth.registerTitle
                        : t.auth.loginTitle
                    }
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain drop-shadow-[0_12px_28px_rgba(15,23,42,0.08)] select-none pointer-events-none"
                  />
                </div>

                <div className="max-w-sm space-y-1">
                  <p className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                    {route === 'register' ? t.auth.registerTitle : t.auth.loginTitle}
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {t.tagline}
                  </p>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Auth Form Card */}
          <div className="lg:col-span-6 xl:col-span-5 w-full max-w-[440px] mx-auto lg:ms-auto lg:me-0">
        <AnimatePresence mode="wait">
          <motion.div
            key={route}
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.98 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="bg-white/85 dark:bg-slate-900/82 backdrop-blur-2xl border border-white/75 dark:border-slate-700/65 rounded-2xl shadow-[0_24px_64px_-16px_rgba(15,23,42,0.2)] dark:shadow-[0_24px_64px_-16px_rgba(0,0,0,0.65)] overflow-hidden"
          >
            <div className="h-1 w-full bg-gradient-to-r from-blue-500 via-violet-500 to-cyan-500" />

            <div className="p-6 sm:p-8 space-y-6">
              {/* Header Icon + Title */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <motion.div
                    initial={{ scale: 0.8, rotate: -6 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 20 }}
                    className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-600/25 flex items-center justify-center"
                  >
                    {route === 'register' ? (
                      <UserPlus className="w-5 h-5" />
                    ) : route === 'forgot-password' ? (
                      <KeyRound className="w-5 h-5" />
                    ) : (
                      <LogIn className="w-5 h-5" />
                    )}
                  </motion.div>

                  {route !== 'forgot-password' && (
                    <div
                      role="tablist"
                      aria-label="Authentication mode"
                      className="inline-flex p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/60"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={route === 'login'}
                        onClick={() => switchAuthMode('login')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          route === 'login'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {t.nav.signIn}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={route === 'register'}
                        onClick={() => switchAuthMode('register')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          route === 'register'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {t.nav.register}
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                    {route === 'register'
                      ? t.auth.registerTitle
                      : route === 'forgot-password'
                      ? t.auth.forgotTitle
                      : t.auth.loginTitle}
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {route === 'register'
                      ? t.auth.registerSubtitle
                      : route === 'forgot-password'
                      ? t.auth.forgotSubtitle
                      : t.auth.loginSubtitle}
                  </p>
                </div>
              </div>

              {route === 'register' && registrationsDisabled && (
                <div className="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{t.admin.registrationsPausedNotice}</span>
                </div>
              )}

              {desktopConfig.isPackagedDesktop && desktopConfig.blockingError && (
                <div className="p-3 rounded-xl bg-red-50/90 dark:bg-red-950/60 border border-red-200 dark:border-red-800/70 text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{desktopConfig.blockingError}</span>
                </div>
              )}

              {route !== 'forgot-password' && !(route === 'register' && registrationsDisabled) && (
                <>
                  <motion.button
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.99 }}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGoogle()}
                    className="w-full h-11 px-4 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white/90 dark:bg-slate-800/85 hover:bg-white dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-2.5 shadow-sm hover:shadow transition-all disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>{t.auth.continueWithGoogle}</span>
                  </motion.button>

                  <div className="relative flex items-center justify-center">
                    <span className="border-t border-slate-200/80 dark:border-slate-700/70 w-full" />
                    <span className="px-3 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500 whitespace-nowrap">
                      {t.auth.orEmail}
                    </span>
                    <span className="border-t border-slate-200/80 dark:border-slate-700/70 w-full" />
                  </div>
                </>
              )}

              <AnimatePresence mode="popLayout">
                {error && (
                  <motion.div
                    key="auth-error"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="p-3 rounded-xl bg-red-50/90 dark:bg-red-950/60 border border-red-200 dark:border-red-800/70 text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </motion.div>
                )}
                {notice && (
                  <motion.div
                    key="auth-notice"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="p-3 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2.5"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{notice}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <form
                onSubmit={
                  route === 'register'
                    ? handleRegister
                    : route === 'forgot-password'
                    ? handleForgot
                    : handleLogin
                }
                className="space-y-4"
              >
                {route === 'register' && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.04 }}
                    className="space-y-1.5"
                  >
                    <label
                      htmlFor="auth-fullname"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      {t.auth.fullNameLabel}
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full h-11 ps-10 pe-3.5 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white/75 dark:bg-slate-800/75 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/80 focus:border-blue-500 transition-all"
                      />
                    </div>
                  </motion.div>
                )}

                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.08 }}
                  className="space-y-1.5"
                >
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {t.auth.emailLabel}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="name@gmail.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full h-11 ps-10 pe-3.5 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white/75 dark:bg-slate-800/75 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/80 focus:border-blue-500 transition-all"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t.auth.gmailOnlyHint}
                  </p>
                </motion.div>

                {route !== 'forgot-password' && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.12 }}
                    className="space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        {t.auth.passwordLabel}
                      </label>
                      {route === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchAuthMode('forgot-password')}
                          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                        >
                          {t.auth.forgotPasswordLink}
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete={route === 'register' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full h-11 ps-10 pe-11 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white/75 dark:bg-slate-800/75 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/80 focus:border-blue-500 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </motion.div>
                )}

                <motion.button
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.99 }}
                  type="submit"
                  disabled={busy || (route === 'register' && registrationsDisabled)}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-sm font-semibold shadow-lg shadow-blue-600/25 transition-all disabled:opacity-60 inline-flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
                >
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : route === 'register' ? (
                    <UserPlus className="w-4 h-4" />
                  ) : route === 'forgot-password' ? (
                    <KeyRound className="w-4 h-4" />
                  ) : (
                    <LogIn className="w-4 h-4" />
                  )}
                  <span>
                    {route === 'register'
                      ? t.nav.register
                      : route === 'forgot-password'
                      ? t.auth.sendResetLink
                      : t.nav.signIn}
                  </span>
                </motion.button>
              </form>

              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/80 text-center text-xs text-slate-600 dark:text-slate-400">
                {route === 'register' ? (
                  <button
                    type="button"
                    onClick={() => switchAuthMode('login')}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                  >
                    {t.auth.haveAccount} {t.nav.signIn}
                  </button>
                ) : route === 'forgot-password' ? (
                  <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
                    <button
                      type="button"
                      onClick={() => switchAuthMode('login')}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                    >
                      {t.auth.haveAccount} {t.nav.signIn}
                    </button>
                    <button
                      type="button"
                      onClick={() => switchAuthMode('register')}
                      className="text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:underline font-medium"
                    >
                      {t.auth.noAccount} {t.nav.register}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => switchAuthMode('register')}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                  >
                    {t.auth.noAccount} {t.nav.register}
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
