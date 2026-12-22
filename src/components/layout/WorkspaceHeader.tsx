import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Maximize2,
  Menu,
  Minimize2,
  Minus,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  WifiOff,
  X,
} from 'lucide-react';
import { ThemeToggle } from '../common/ThemeToggle.tsx';
import { useI18n } from '../../i18n/index.tsx';
import { useTheme } from '../../contexts/ThemeContext.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { useViewport } from '../../hooks/useViewport.ts';
import { BrandLogo } from '../common/BrandLogo.tsx';
import { CountryFlag, LANGUAGE_OPTIONS } from '../common/LanguageFlag.tsx';
import { triggerOpenUpdatePopup, triggerOpenWhatsNewModal } from '../common/UpdateWhatsNewSystem.tsx';
import {
  APP_VERSION,
  closeDesktopWindow,
  getDesktopInfo,
  isElectronEnvironment,
  minimizeDesktopWindow,
  onDesktopFullscreenChange,
  toggleDesktopFullscreen,
  toggleMaximizeDesktopWindow,
} from '../../lib/desktopBridge.ts';
import { isProjectCourse, matchesContentLanguages } from '../../shared/learning.ts';
import type { AppLanguage, AppRoute } from '../../shared/types.ts';

interface WorkspaceHeaderProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenCourse?: (courseId: string) => void;
  onOpenSearch: () => void;
  onOpenMenu: () => void;
}

export function WorkspaceHeader({
  activeRoute,
  onNavigate,
  onOpenCourse,
  onOpenSearch,
  onOpenMenu,
}: WorkspaceHeaderProps) {
  const { language, setLanguage, t } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();
  const { firebaseUser, profile, contentLanguages, updateStudentProfile } = useAuth();
  const {
    notifications,
    courses,
    isOnline,
    syncStatus,
    syncNow,
    markNotificationRead,
    unreadNotificationsCount,
    acknowledgeNotifications,
  } = usePlatform();
  const viewport = useViewport();

  const [openMenu, setOpenMenu] = useState<'lang' | 'notifications' | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [desktopVersion, setDesktopVersion] = useState(APP_VERSION);
  const headerRef = useRef<HTMLElement | null>(null);
  const inElectron = isElectronEnvironment();
  const isDark = resolvedTheme === 'dark';

  const currentLang = LANGUAGE_OPTIONS.find((l) => l.code === language) || LANGUAGE_OPTIONS[0];
  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read),
    [notifications]
  );
  const activeContentLangs = contentLanguages;

  const latestCourses = useMemo(
    () =>
      courses
        .filter(
          (c) =>
            c.status === 'published' && matchesContentLanguages(c.language, activeContentLangs)
        )
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 3),
    [activeContentLangs, courses]
  );

  useEffect(() => {
    let active = true;
    const onDocClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    if (inElectron) {
      void getDesktopInfo().then((info) => {
        if (active) {
          setIsFullscreen(info.isFullScreen);
          if (info.version) setDesktopVersion(info.version);
        }
      });
    } else {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    const unsubFs = onDesktopFullscreenChange((fs) => setIsFullscreen(fs));
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      active = false;
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
      unsubFs();
    };
  }, [inElectron]);

  const routeTitle = useMemo(() => {
    switch (activeRoute) {
      case 'dashboard':
        return t.nav.dashboard;
      case 'projects':
        return t.nav.projects;
      case 'my-learning':
        return t.nav.myLearning;
      case 'certificates':
        return t.nav.certificates;
      case 'bookmarks':
        return t.nav.bookmarks;
      case 'history':
        return t.nav.history;
      case 'achievements':
        return t.nav.achievements;
      case 'notifications':
        return t.nav.notifications;
      case 'community':
        return t.nav.community;
      case 'support':
        return t.nav.support;
      case 'profile':
        return t.nav.profile;
      case 'settings':
        return t.nav.settings;
      case 'admin':
        return t.nav.admin;
      case 'learning-player':
        return t.nav.myLearning;
      default:
        return t.nav.dashboard;
    }
  }, [activeRoute, t.nav]);

  const handleToggleTheme = () => {
    const nextTheme = isDark ? 'light' : 'dark';
    setTheme(nextTheme);
    if (firebaseUser && profile) {
      void updateStudentProfile({ preferredTheme: nextTheme });
    }
  };

  const handleSelectLanguage = (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    setOpenMenu(null);
    if (firebaseUser && profile) {
      void updateStudentProfile({ preferredLanguage: nextLang });
    }
  };

  return (
    <header
      ref={headerRef}
      className={`sticky top-0 z-30 h-14 shrink-0 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 sm:px-5 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 select-none ${
        inElectron ? 'desktop-drag-region' : ''
      }`}
    >
      {/* Left: Mobile Menu + Logo, or Tablet/Desktop Route Title */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open navigation menu"
          className="md:hidden w-10 h-10 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center shrink-0 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <Menu className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          aria-label="SKILLIQ Dashboard"
          className="md:hidden inline-flex items-center shrink-0"
        >
          <BrandLogo className="h-7 w-auto" />
        </button>

        <h1 className="hidden md:block font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
          {routeTitle}
        </h1>
      </div>

      {/* Right: Search + Theme + Language + Notifications + Electron Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {!isOnline ? (
          <span
            title={t.common.offlineBanner}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-medium"
          >
            <WifiOff className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t.common.offline}</span>
          </span>
        ) : syncStatus === 'syncing' ? (
          <span
            title={t.common.syncing}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-medium"
          >
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            <span className="hidden md:inline">{t.common.syncing}</span>
          </span>
        ) : syncStatus === 'synced' ? (
          <button
            type="button"
            onClick={() => void syncNow()}
            title={t.common.synced}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-medium"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t.common.synced}</span>
          </button>
        ) : null}

        {/* Spotlight Search Trigger */}
        <button
          type="button"
          onClick={onOpenSearch}
          title={`${t.common.search} (Ctrl+K)`}
          aria-label={t.common.search}
          className="lg:hidden w-9 h-9 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center transition-colors"
        >
          <Search className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          className="hidden lg:inline-flex items-center justify-between gap-3 h-9 w-52 xl:w-64 px-3 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/60 hover:bg-slate-100/80 dark:hover:bg-slate-800 text-xs text-slate-500 dark:text-slate-400 transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t.common.search}</span>
          </span>
          <kbd className="font-mono text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
            Ctrl+K
          </kbd>
        </button>

        {/* Modern Theme Switch (hidden on <480px where drawer provides it cleanly) */}
        <ThemeToggle
          variant="switch"
          isDark={isDark}
          onToggle={handleToggleTheme}
          lightLabel={t.desktop.themeLight}
          darkLabel={t.desktop.themeDark}
          className={viewport.isExtraSmall ? 'hidden sm:inline-flex' : 'inline-flex'}
        />

        {/* Multi-Language Flag Dropdown (hidden on <480px where drawer provides it cleanly) */}
        <div className={`relative ${viewport.isExtraSmall ? 'hidden sm:block' : ''}`}>
          <button
            type="button"
            aria-expanded={openMenu === 'lang'}
            aria-label={t.desktop.languageLabel}
            onClick={() => setOpenMenu(openMenu === 'lang' ? null : 'lang')}
            className="h-9 px-2 sm:px-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
          >
            <CountryFlag code={currentLang.code} />
            <span className="hidden md:inline">{currentLang.short}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {openMenu === 'lang' && (
            <div className="absolute end-0 mt-2 w-52 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 shadow-xl z-50">
              <p className="px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t.desktop.languageLabel}
              </p>
              {LANGUAGE_OPTIONS.map((opt) => {
                const selected = language === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => handleSelectLanguage(opt.code)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                      selected
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <CountryFlag code={opt.code} />
                      <span>{opt.label}</span>
                    </span>
                    {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Notifications Quick Popover */}
        <div className="relative">
          <button
            type="button"
            aria-expanded={openMenu === 'notifications'}
            aria-label={t.nav.notifications}
            title={t.nav.notifications}
            onClick={() => {
              const next = openMenu === 'notifications' ? null : 'notifications';
              setOpenMenu(next);
              if (next === 'notifications') {
                void acknowledgeNotifications();
              }
            }}
            className={`relative w-9 h-9 rounded-xl border inline-flex items-center justify-center transition-colors ${
              activeRoute === 'notifications'
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/20 text-blue-600 dark:text-blue-300'
                : 'border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Bell className="w-4 h-4" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute -top-1 -end-1 min-w-[16px] h-[16px] px-1 rounded-full font-mono text-[10px] leading-[16px] text-center border border-white dark:border-slate-900 bg-blue-600 text-white">
                {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
              </span>
            )}
          </button>

          {openMenu === 'notifications' && (
            <div className="absolute end-0 mt-2 w-72 sm:w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl z-50 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{t.nav.notifications}</span>
                  {unreadNotificationsCount > 0 && (
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300">
                      {unreadNotificationsCount}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onNavigate('notifications');
                  }}
                  className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {t.common.all}
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {unreadNotifications.length === 0 && latestCourses.length === 0 ? (
                  <p className="p-5 text-center text-xs text-slate-500">{t.common.noResults}</p>
                ) : (
                  <>
                    {unreadNotifications.slice(0, 4).map((notif) => (
                      <button
                        key={notif.id}
                        type="button"
                        onClick={() => {
                          void markNotificationRead(notif.id);
                          setOpenMenu(null);
                          onNavigate('notifications');
                        }}
                        className="w-full px-4 py-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
                      >
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {notif.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                          {notif.body}
                        </p>
                      </button>
                    ))}
                    {latestCourses.map((course) => (
                      <button
                        key={course.id}
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          if (onOpenCourse) {
                            onOpenCourse(course.id);
                          } else {
                            onNavigate('explore');
                          }
                        }}
                        className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-start transition-colors"
                      >
                        <img
                          src={course.thumbnailUrl}
                          alt={course.title}
                          referrerPolicy="no-referrer"
                          className="w-11 h-7 rounded object-cover shrink-0 bg-slate-100 dark:bg-slate-800"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {course.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {course.categoryName} · {course.lessonCount}{' '}
                            {isProjectCourse(course) ? t.projects.practiceVideosLabel : t.common.lessons}
                          </p>
                        </div>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Electron Controls */}
        {inElectron && (
          <div className="flex items-center gap-1 ps-1.5 border-s border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => triggerOpenWhatsNewModal({ version: desktopVersion })}
              title={`${t.desktop.versionLabel}: v${desktopVersion} — ${t.desktop.whatsNew}`}
              aria-label={`${t.desktop.versionLabel} v${desktopVersion}`}
              className="inline-flex h-8 px-2 items-center justify-center rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/70 text-[11px] font-mono font-medium tabular-nums text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              v{desktopVersion}
            </button>
            <button
              type="button"
              onClick={() => triggerOpenUpdatePopup({ checkNow: true })}
              title={t.desktop.checkUpdates}
              aria-label={t.desktop.checkUpdates}
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void toggleDesktopFullscreen().then(setIsFullscreen)}
              title={t.desktop.fullscreen}
              aria-label={t.desktop.fullscreen}
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
            {!viewport.isMobile && (
              <>
                <button
                  type="button"
                  onClick={() => void minimizeDesktopWindow()}
                  aria-label="Minimize window"
                  className="hidden md:inline-flex w-8 h-8 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void toggleMaximizeDesktopWindow()}
                  aria-label="Maximize window"
                  className="hidden md:inline-flex w-8 h-8 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Square className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => void closeDesktopWindow()}
                  aria-label="Close window"
                  className="hidden md:inline-flex w-8 h-8 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-red-600 hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
