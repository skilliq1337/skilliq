import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bookmark,
  Compass,
  FolderGit2,
  GraduationCap,
  History,
  Home,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PlaySquare,
  Settings,
  ShieldCheck,
  Sun,
  Trophy,
  User,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useTheme } from '../../contexts/ThemeContext.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { useViewport } from '../../hooks/useViewport.ts';
import { BrandLogo } from '../common/BrandLogo.tsx';
import { CountryFlag, LANGUAGE_OPTIONS } from '../common/LanguageFlag.tsx';
import { computeSmartStudentMetrics } from '../../shared/studyMetrics.ts';
import { sanitizePublicDisplayName } from '../../shared/publicProfile.ts';
import { formatUnreadBadge } from '../../shared/chatUnread.ts';
import type { AppLanguage, AppRoute } from '../../shared/types.ts';

interface SidebarProps {
  activeRoute: AppRoute;
  activeCourseIsProject?: boolean;
  onNavigate: (route: AppRoute) => void;
  mobileOpen?: boolean;
  onOpenMobile?: () => void;
  onCloseMobile?: () => void;
}

interface NavItem {
  route: AppRoute;
  label: string;
  icon: React.ReactNode;
  activeMatch?: boolean;
  badge?: number;
}

export function Sidebar({
  activeRoute,
  activeCourseIsProject = false,
  onNavigate,
  mobileOpen = false,
  onOpenMobile,
  onCloseMobile,
}: SidebarProps) {
  const { language, setLanguage, t } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();
  const {
    firebaseUser,
    profile,
    account,
    isAdmin,
    isPartner,
    isStaff,
    updateStudentProfile,
    logout,
  } = useAuth();
  const {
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
    unreadChatRoomsCount,
    isOnline,
  } = usePlatform();

  const viewport = useViewport();
  const [collapsed, setCollapsed] = useState(() => viewport.isCompactDesktop);
  const userToggledCollapseRef = useRef(false);
  const isDark = resolvedTheme === 'dark';

  useEffect(() => {
    if (!userToggledCollapseRef.current && viewport.isDesktop) {
      setCollapsed(viewport.isCompactDesktop);
    }
    if (viewport.isDesktop && mobileOpen) {
      onCloseMobile?.();
    }
  }, [mobileOpen, onCloseMobile, viewport.isCompactDesktop, viewport.isDesktop]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileOpen) {
        onCloseMobile?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  const liveMetrics = useMemo(
    () =>
      computeSmartStudentMetrics({
        uid: firebaseUser?.uid,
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
      }),
    [
      bookmarks,
      certificates,
      courseProgress,
      courses,
      dailyStudyLog,
      enrollments,
      firebaseUser?.uid,
      lessonNotes,
      lessonProgress,
      platformSettings,
      profile,
      xpTransactions,
    ]
  );

  const handleToggleTheme = () => {
    const nextTheme = isDark ? 'light' : 'dark';
    setTheme(nextTheme);
    if (firebaseUser && profile) {
      void updateStudentProfile({ preferredTheme: nextTheme });
    }
  };

  const handleSelectLanguage = (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    if (firebaseUser && profile) {
      void updateStudentProfile({ preferredLanguage: nextLang });
    }
  };

  const handleNavigate = (nextRoute: AppRoute) => {
    onNavigate(nextRoute);
    onCloseMobile?.();
  };

  const discoverItems: NavItem[] = [
    {
      route: 'welcome',
      label: t.nav.home,
      icon: <Home className="w-[18px] h-[18px]" />,
    },
    {
      route: 'dashboard',
      label: t.nav.dashboard,
      icon: <LayoutDashboard className="w-[18px] h-[18px]" />,
    },
    {
      route: 'explore',
      label: t.nav.explore,
      icon: <Compass className="w-[18px] h-[18px]" />,
      activeMatch:
        activeRoute === 'explore' ||
        activeRoute === 'categories' ||
        (activeRoute === 'course-details' && !activeCourseIsProject),
    },
    {
      route: 'projects',
      label: t.nav.exploreProjects,
      icon: <FolderGit2 className="w-[18px] h-[18px]" />,
      activeMatch:
        activeRoute === 'projects' ||
        (activeRoute === 'course-details' && activeCourseIsProject),
    },
    {
      route: 'masterclasses',
      label: t.nav.exploreMasterclasses,
      icon: <PlaySquare className="w-[18px] h-[18px]" />,
    },
  ];

  const learningItems: NavItem[] = [
    {
      route: 'my-learning',
      label: t.nav.myLearning,
      icon: <GraduationCap className="w-[18px] h-[18px]" />,
    },
    {
      route: 'certificates',
      label: t.nav.certificates,
      icon: <Award className="w-[18px] h-[18px]" />,
    },
    {
      route: 'bookmarks',
      label: t.nav.bookmarks,
      icon: <Bookmark className="w-[18px] h-[18px]" />,
    },
    {
      route: 'history',
      label: t.nav.history,
      icon: <History className="w-[18px] h-[18px]" />,
    },
    {
      route: 'achievements',
      label: t.nav.achievements,
      icon: <Trophy className="w-[18px] h-[18px]" />,
    },
  ];

  const accountItems: NavItem[] = [
    ...(platformSettings.enableCommunityChat !== false
      ? [
          {
            route: 'community' as AppRoute,
            label: t.nav.community,
            icon: <Users className="w-[18px] h-[18px]" />,
            badge: unreadChatRoomsCount,
          },
        ]
      : []),
    ...(platformSettings.enableSupportTickets !== false
      ? [
          {
            route: 'support' as AppRoute,
            label: t.nav.support,
            icon: <LifeBuoy className="w-[18px] h-[18px]" />,
          },
        ]
      : []),
    {
      route: 'profile',
      label: t.nav.profile,
      icon: <User className="w-[18px] h-[18px]" />,
    },
    {
      route: 'settings',
      label: t.nav.settings,
      icon: <Settings className="w-[18px] h-[18px]" />,
    },
  ];

  const displayName = sanitizePublicDisplayName(profile?.fullName || account?.displayName);

  const renderSidebarBody = (mode: 'desktop' | 'tablet-rail' | 'drawer') => {
    const isRail = mode === 'tablet-rail' || (mode === 'desktop' && collapsed);

    const renderNavButton = (item: NavItem, isAdminAccent = false) => {
      const active = item.activeMatch ?? activeRoute === item.route;
      return (
        <button
          key={item.route}
          type="button"
          title={item.label}
          aria-current={active ? 'page' : undefined}
          onClick={() => handleNavigate(item.route)}
          className={`group relative w-full flex items-center ${
            isRail ? 'justify-center px-2 h-10' : 'gap-3 px-3 min-h-[38px] py-1.5'
          } rounded-xl text-[13px] transition-all text-start whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            active
              ? isAdminAccent
                ? 'bg-slate-900 dark:bg-blue-500/20 text-white dark:text-blue-300 font-semibold border border-slate-900 dark:border-blue-500/30'
                : 'bg-blue-50/90 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200/80 dark:border-blue-500/25'
              : 'text-slate-600 dark:text-slate-400 font-medium border border-transparent hover:bg-slate-100/85 dark:hover:bg-slate-800/75 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <span
            className={`relative shrink-0 transition-colors ${
              active
                ? isAdminAccent
                  ? 'text-white dark:text-blue-400'
                  : 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-800 dark:group-hover:text-slate-200'
            }`}
          >
            {item.icon}
            {isRail && (item.badge || 0) > 0 && (
              <span
                aria-label={`${item.badge} ${t.community.unreadMessagesLabel}`}
                className="absolute -top-1.5 -end-1.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center leading-none shadow-xs"
              >
                {formatUnreadBadge(item.badge || 0)}
              </span>
            )}
          </span>
          {!isRail && <span className="truncate flex-1">{item.label}</span>}
          {!isRail && (item.badge || 0) > 0 && (
            <span
              aria-label={`${item.badge} ${t.community.unreadMessagesLabel}`}
              className="ms-auto min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold inline-flex items-center justify-center leading-none shrink-0"
            >
              {formatUnreadBadge(item.badge || 0)}
            </span>
          )}
        </button>
      );
    };

    return (
      <aside
        aria-label="Workspace navigation"
        className={`h-full bg-white dark:bg-slate-900 border-e border-slate-200/85 dark:border-slate-800/85 flex flex-col justify-between transition-[width] duration-200 select-none ${
          mode === 'drawer'
            ? 'w-[min(86vw,292px)] shadow-2xl'
            : isRail
            ? 'w-[72px]'
            : 'w-[252px]'
        }`}
      >
        {/* Clean Brand Header */}
        <div className="h-14 shrink-0 px-3 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2">
          {isRail ? (
            <div className="w-full flex items-center justify-center">
              <button
                type="button"
                onClick={() => {
                  if (mode === 'tablet-rail' && onOpenMobile) {
                    onOpenMobile();
                  } else {
                    userToggledCollapseRef.current = true;
                    setCollapsed(false);
                  }
                }}
                title="Expand navigation"
                aria-label="Expand navigation"
                className="w-10 h-10 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <BrandLogo iconOnly className="w-7 h-7" />
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                className="inline-flex items-center rounded-lg px-1 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                aria-label="SKILLIQ Dashboard"
              >
                <BrandLogo className="h-7 w-auto" />
              </button>

              {mode === 'desktop' ? (
                <button
                  type="button"
                  onClick={() => {
                    userToggledCollapseRef.current = true;
                    setCollapsed(true);
                  }}
                  title="Collapse sidebar"
                  aria-label="Collapse sidebar"
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors"
                >
                  <PanelLeftClose className="w-4 h-4 rtl:rotate-180" />
                </button>
              ) : (
                onCloseMobile && (
                  <button
                    type="button"
                    onClick={onCloseMobile}
                    aria-label={t.common.close}
                    className="w-9 h-9 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )
              )}
            </>
          )}
        </div>

        {/* Scrollable Navigation Groups */}
        <div className="flex-1 px-2.5 py-3 overflow-y-auto space-y-3">
          {isRail && (
            <div className="flex justify-center pb-1">
              <button
                type="button"
                onClick={() => {
                  if (mode === 'tablet-rail' && onOpenMobile) {
                    onOpenMobile();
                  } else {
                    userToggledCollapseRef.current = true;
                    setCollapsed(false);
                  }
                }}
                title="Expand navigation"
                aria-label="Expand navigation"
                className="w-10 h-9 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-600 dark:hover:text-blue-400 inline-flex items-center justify-center transition-colors"
              >
                <PanelLeftOpen className="w-4 h-4 rtl:rotate-180" />
              </button>
            </div>
          )}

          {!isOnline && !isRail && (
            <div className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-900/60 text-amber-700 dark:text-amber-300 text-[11px] font-medium flex items-center gap-2">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.common.offline}</span>
            </div>
          )}

          {/* Group 1: Discover */}
          <nav className="space-y-0.5" aria-label="Discover navigation">
            {discoverItems.map((item) => renderNavButton(item))}
          </nav>

          {/* Group 2: Learning & Library */}
          <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800/70 space-y-1">
            {!isRail && (
              <p className="px-3 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {t.nav.myLearning}
              </p>
            )}
            <nav className="space-y-0.5" aria-label="Learning library navigation">
              {learningItems.map((item) => renderNavButton(item))}
            </nav>
          </div>

          {/* Group 3: Account & Admin */}
          <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800/70 space-y-1">
            {!isRail && (
              <p className="px-3 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {t.nav.account}
              </p>
            )}
            <nav className="space-y-0.5" aria-label="Account navigation">
              {accountItems.map((item) => renderNavButton(item))}
              {isStaff &&
                renderNavButton(
                  {
                    route: 'admin',
                    label: isAdmin ? t.nav.admin : t.admin.partnerStudio,
                    icon: <ShieldCheck className="w-[18px] h-[18px]" />,
                  },
                  true
                )}
            </nav>
          </div>

          {/* Mobile / Tablet Drawer Quick Theme & Language Controls */}
          {mode === 'drawer' && (
            <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800/70 space-y-2.5 px-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t.desktop.themeLabel}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isDark}
                  onClick={handleToggleTheme}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold inline-flex items-center gap-2 text-slate-700 dark:text-slate-200"
                >
                  {isDark ? (
                    <>
                      <Moon className="w-3.5 h-3.5 text-blue-400" />
                      <span>{t.desktop.themeDark}</span>
                    </>
                  ) : (
                    <>
                      <Sun className="w-3.5 h-3.5 text-amber-500" />
                      <span>{t.desktop.themeLight}</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {LANGUAGE_OPTIONS.map((opt) => {
                  const selected = language === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => handleSelectLanguage(opt.code)}
                      className={`h-9 px-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <CountryFlag code={opt.code} />
                      <span>{opt.short}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Compact Student Profile & Sign-Out Footer */}
        <div className="shrink-0 p-2.5 border-t border-slate-200/80 dark:border-slate-800/80">
          {isRail ? (
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => handleNavigate('profile')}
                title={`${displayName} · ${t.common.level} ${liveMetrics.levelInfo.level}`}
                className="w-10 h-10 rounded-full bg-blue-600/10 dark:bg-blue-500/15 border border-blue-500/20 flex items-center justify-center text-xs font-bold text-blue-700 dark:text-blue-300 overflow-hidden hover:ring-2 hover:ring-blue-500/40 transition-all"
              >
                {profile?.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{displayName.charAt(0).toUpperCase()}</span>
                )}
              </button>
              <button
                type="button"
                title={t.nav.signOut}
                aria-label={t.nav.signOut}
                onClick={() => void logout()}
                className="w-9 h-9 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50/90 dark:bg-slate-800/60 border border-slate-200/75 dark:border-slate-700/60 p-2 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleNavigate('profile')}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-start rounded-lg hover:opacity-90 transition-opacity"
              >
                <span className="w-9 h-9 rounded-full bg-blue-600/10 dark:bg-blue-500/20 border border-blue-500/25 flex items-center justify-center text-xs font-bold text-blue-700 dark:text-blue-300 shrink-0 overflow-hidden">
                  {profile?.avatarUrl ? (
                    <img
                      src={profile.avatarUrl}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{displayName.charAt(0).toUpperCase()}</span>
                  )}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {displayName}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate leading-none">
                    {t.common.level} {liveMetrics.levelInfo.level} · {liveMetrics.totalXp}{' '}
                    {t.common.xp}
                  </p>
                  <div className="h-1 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{ width: `${Math.min(100, liveMetrics.levelInfo.progressPercent)}%` }}
                    />
                  </div>
                </div>
              </button>

              <button
                type="button"
                title={t.nav.signOut}
                aria-label={t.nav.signOut}
                onClick={() => void logout()}
                className="w-8 h-8 rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 inline-flex items-center justify-center shrink-0 transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>
    );
  };

  return (
    <>
      {/* Laptop & Desktop Persistent Sidebar (auto-collapses to rail 1024-1199px) */}
      <div className="hidden lg:block h-full shrink-0">{renderSidebarBody('desktop')}</div>

      {/* Tablet Docked Icon Rail (768px - 1023px) */}
      <div className="hidden md:block lg:hidden h-full shrink-0">
        {renderSidebarBody('tablet-rail')}
      </div>

      {/* Mobile & Tablet Expanded Slide-Over Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{renderSidebarBody('drawer')}</div>
        </div>
      )}
    </>
  );
}
