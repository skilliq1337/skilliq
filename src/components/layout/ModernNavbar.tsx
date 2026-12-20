import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Download,
  FolderGit2,
  GraduationCap,
  Heart,
  History,
  Home,
  Layers,
  LayoutDashboard,
  LogIn,
  LogOut,
  Maximize2,
  Menu,
  Minimize2,
  Minus,
  MonitorDown,
  Moon,
  PlaySquare,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Trophy,
  User,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useTheme } from '../../contexts/ThemeContext.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { useViewport } from '../../hooks/useViewport.ts';
import { computeSmartStudentMetrics } from '../../shared/studyMetrics.ts';
import { isProjectCourse, matchesContentLanguages } from '../../shared/learning.ts';
import {
  buildTaxonomyTree,
  filterCategoriesForSection,
  flattenTaxonomyTree,
  getCategoryWithDescendantIds,
  type TaxonomyTreeNode,
} from '../../shared/telemetry.ts';
import {
  formatPublicHandle,
  sanitizePublicDisplayName,
} from '../../shared/publicProfile.ts';
import { BrandLogo } from '../common/BrandLogo.tsx';
import { CountryFlag, LANGUAGE_OPTIONS } from '../common/LanguageFlag.tsx';
import { triggerOpenUpdatePopup } from '../common/UpdateWhatsNewSystem.tsx';
import {
  closeDesktopWindow,
  getDesktopInfo,
  isElectronEnvironment,
  isWebBrowserEnvironment,
  minimizeDesktopWindow,
  onDesktopFullscreenChange,
  toggleDesktopFullscreen,
  toggleMaximizeDesktopWindow,
} from '../../lib/desktopBridge.ts';
import { isPublicInfoRoute } from '../../shared/routes.ts';
import type { AppLanguage, AppRoute, CategorySection } from '../../shared/types.ts';

interface ModernNavbarProps {
  activeRoute: AppRoute;
  activeCourseIsProject?: boolean;
  onNavigate: (route: AppRoute) => void;
  onOpenCourse?: (courseId: string) => void;
  onOpenSearch?: () => void;
  onSelectTaxonomyCategory?: (
    categoryId: string,
    targetRoute?: 'explore' | 'projects' | 'masterclasses'
  ) => void;
  showDesktopControls?: boolean;
}

type OpenMenu = 'taxonomy' | 'lang' | 'favorites' | 'notifications' | 'account' | null;
type MegaTargetRoute = 'explore' | 'projects' | 'masterclasses';

export function ModernNavbar({
  activeRoute,
  activeCourseIsProject = false,
  onNavigate,
  onOpenCourse,
  onOpenSearch,
  onSelectTaxonomyCategory,
  showDesktopControls = false,
}: ModernNavbarProps) {
  const { language, setLanguage, t } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();
  const {
    firebaseUser,
    profile,
    account,
    isAdmin,
    contentLanguages,
    updateStudentProfile,
    logout,
  } = useAuth();
  const {
    courses,
    masterclasses,
    categories,
    enrollments,
    lessonProgress,
    courseProgress,
    certificates,
    xpTransactions,
    bookmarks,
    lessonNotes,
    dailyStudyLog,
    platformSettings,
    notifications,
    isOnline,
    syncStatus,
    markNotificationRead,
    unseenFavoriteCoursesCount,
    unreadNotificationsCount,
    acknowledgeFavoriteCourses,
    acknowledgeNotifications,
  } = usePlatform();
  const viewport = useViewport();

  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [megaTarget, setMegaTarget] = useState<MegaTargetRoute>('explore');
  const [megaActiveMainId, setMegaActiveMainId] = useState<string>('');
  const [megaSearch, setMegaSearch] = useState('');
  const [mobileTaxonomyOpen, setMobileTaxonomyOpen] = useState(false);
  const [mobileExpandedTaxIds, setMobileExpandedTaxIds] = useState<Set<string>>(() => new Set());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inElectron = isElectronEnvironment();
  const showWebDownload = isWebBrowserEnvironment();
  const showNavbarSearch = Boolean(onOpenSearch) && !isPublicInfoRoute(activeRoute);

  const isDark = resolvedTheme === 'dark';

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

  useEffect(() => {
    if (viewport.isDesktop && mobileNavOpen) {
      setMobileNavOpen(false);
    }
  }, [mobileNavOpen, viewport.isDesktop]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileNavOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (inElectron) {
      void getDesktopInfo().then((info) => {
        if (active) setIsFullscreen(info.isFullScreen);
      });
    } else {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    const unsubFs = onDesktopFullscreenChange((fs) => setIsFullscreen(fs));
    return () => {
      active = false;
      unsubFs();
    };
  }, [inElectron]);

  const publishedCourses = useMemo(
    () =>
      courses
        .filter((c) => c.status === 'published')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [courses]
  );

  const favoriteCourses = useMemo(
    () =>
      bookmarks
        .filter((b) => b.itemType === 'course')
        .map((b) => publishedCourses.find((c) => c.id === b.itemId) || courses.find((c) => c.id === b.itemId))
        .filter((c): c is NonNullable<typeof c> => Boolean(c)),
    [bookmarks, publishedCourses, courses]
  );

  const activeContentLangs = contentLanguages;

  const latestCourses = useMemo(
    () =>
      publishedCourses
        .filter((c) => matchesContentLanguages(c.language, activeContentLangs))
        .slice(0, 4),
    [activeContentLangs, publishedCourses]
  );
  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read),
    [notifications]
  );

  useEffect(() => {
    if (activeRoute === 'projects' || (activeRoute === 'course-details' && activeCourseIsProject)) {
      setMegaTarget('projects');
    } else if (activeRoute === 'masterclasses') {
      setMegaTarget('masterclasses');
    } else if (activeRoute === 'explore' || activeRoute === 'categories') {
      setMegaTarget('explore');
    }
  }, [activeRoute, activeCourseIsProject]);

  const megaSection: CategorySection =
    megaTarget === 'projects'
      ? 'projects'
      : megaTarget === 'masterclasses'
      ? 'masterclasses'
      : 'courses';

  const megaSectionItems = useMemo(
    () =>
      megaTarget === 'masterclasses'
        ? masterclasses.filter(
            (m) =>
              m.status === 'published' && matchesContentLanguages(m.language, activeContentLangs)
          )
        : courses.filter(
            (c) =>
              c.status === 'published' &&
              (megaTarget === 'projects' ? isProjectCourse(c) : !isProjectCourse(c)) &&
              matchesContentLanguages(c.language, activeContentLangs)
          ),
    [activeContentLangs, courses, masterclasses, megaTarget]
  );

  const scopedMegaCategories = useMemo(
    () =>
      filterCategoriesForSection(
        categories,
        megaSection,
        megaSectionItems.map((item) => item.categoryId)
      ),
    [categories, megaSection, megaSectionItems]
  );

  const taxonomyTree = useMemo(
    () => buildTaxonomyTree(scopedMegaCategories),
    [scopedMegaCategories]
  );
  const allTopTaxonomyNodes = useMemo(
    () => [...taxonomyTree.roots, ...taxonomyTree.orphans],
    [taxonomyTree]
  );
  const flattenedTaxonomy = useMemo(
    () => flattenTaxonomyTree(scopedMegaCategories),
    [scopedMegaCategories]
  );

  useEffect(() => {
    if (
      allTopTaxonomyNodes.length > 0 &&
      (!megaActiveMainId || !allTopTaxonomyNodes.some((n) => n.category.id === megaActiveMainId))
    ) {
      setMegaActiveMainId(allTopTaxonomyNodes[0].category.id);
    } else if (allTopTaxonomyNodes.length === 0 && megaActiveMainId) {
      setMegaActiveMainId('');
    }
  }, [allTopTaxonomyNodes, megaActiveMainId]);

  const taxonomyItemCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const cat of scopedMegaCategories) {
      const ids = getCategoryWithDescendantIds(categories, cat.id);
      counts.set(cat.id, megaSectionItems.filter((item) => ids.has(item.categoryId)).length);
    }
    return counts;
  }, [categories, megaSectionItems, scopedMegaCategories]);

  const activeMainNode = useMemo(
    () =>
      allTopTaxonomyNodes.find((n) => n.category.id === megaActiveMainId) ||
      allTopTaxonomyNodes[0] ||
      null,
    [allTopTaxonomyNodes, megaActiveMainId]
  );

  const megaSearchMatches = useMemo(() => {
    const q = megaSearch.trim().toLowerCase();
    if (!q) return [];
    return flattenedTaxonomy.filter(
      (node) =>
        node.category.name.toLowerCase().includes(q) ||
        node.breadcrumb.toLowerCase().includes(q)
    );
  }, [flattenedTaxonomy, megaSearch]);

  const handlePickTaxonomyCategory = (categoryId: string, targetOverride?: MegaTargetRoute) => {
    const dest = targetOverride || megaTarget;
    setOpenMenu(null);
    setMobileNavOpen(false);
    setMegaSearch('');
    if (onSelectTaxonomyCategory) {
      onSelectTaxonomyCategory(categoryId, dest);
    } else {
      onNavigate(dest);
    }
  };

  const toggleMobileTaxExpand = (id: string) => {
    setMobileExpandedTaxIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderMobileTaxonomyBranch = (node: TaxonomyTreeNode): React.ReactNode => {
    const hasChildren = node.children.length > 0;
    const isExpanded = mobileExpandedTaxIds.has(node.category.id);
    const count = taxonomyItemCounts.get(node.category.id) || 0;
    const padStart = 12 + Math.min(node.depth, 4) * 14;

    return (
      <div key={node.category.id}>
        <div
          className="flex items-center justify-between gap-1 pe-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/70"
          style={{ paddingInlineStart: `${padStart}px` }}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {hasChildren ? (
              <button
                type="button"
                onClick={() => toggleMobileTaxExpand(node.category.id)}
                aria-label={isExpanded ? 'Collapse' : 'Expand'}
                className="w-8 h-11 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
              >
                {isExpanded ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                )}
              </button>
            ) : node.depth > 0 ? (
              <CornerDownRight className="w-3.5 h-3.5 text-slate-400 shrink-0 me-1" />
            ) : (
              <span className="w-4 shrink-0" />
            )}

            <button
              type="button"
              onClick={() => handlePickTaxonomyCategory(node.category.id)}
              className={`flex-1 min-w-0 min-h-[44px] flex items-center justify-between gap-2 text-start ${
                node.depth === 0 ? 'text-xs font-semibold' : 'text-xs font-medium'
              } text-slate-700 dark:text-slate-200`}
            >
              <span className="truncate">{node.category.name}</span>
              <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                {count}
              </span>
            </button>
          </div>
        </div>
        {hasChildren && isExpanded && (
          <div className="space-y-0.5">{node.children.map((ch) => renderMobileTaxonomyBranch(ch))}</div>
        )}
      </div>
    );
  };

  const currentLang = LANGUAGE_OPTIONS.find((l) => l.code === language) || LANGUAGE_OPTIONS[0];
  const displayName = sanitizePublicDisplayName(
    profile?.fullName || account?.displayName || t.nav.account
  );
  const publicHandle = firebaseUser
    ? formatPublicHandle(profile?.privacy?.username, displayName, firebaseUser.uid)
    : '';

  const handleCheckUpdates = () => {
    setOpenMenu(null);
    triggerOpenUpdatePopup({ checkNow: true });
  };

  const navLinks: Array<{
    route: AppRoute;
    label: string;
    icon: React.ReactNode;
    activeMatch: boolean;
  }> = [
    {
      route: 'welcome',
      label: t.nav.home,
      icon: <Home className="w-4 h-4" />,
      activeMatch: activeRoute === 'welcome',
    },
    {
      route: 'explore',
      label: t.nav.courses,
      icon: <BookOpen className="w-4 h-4" />,
      activeMatch:
        activeRoute === 'explore' ||
        activeRoute === 'categories' ||
        (activeRoute === 'course-details' && !activeCourseIsProject),
    },
    {
      route: 'projects',
      label: t.nav.projects,
      icon: <FolderGit2 className="w-4 h-4" />,
      activeMatch:
        activeRoute === 'projects' ||
        (activeRoute === 'course-details' && activeCourseIsProject),
    },
    {
      route: 'masterclasses',
      label: t.nav.masterclasses,
      icon: <PlaySquare className="w-4 h-4" />,
      activeMatch: activeRoute === 'masterclasses',
    },
  ];

  const handleNavClick = (nextRoute: AppRoute) => {
    setOpenMenu(null);
    setMobileNavOpen(false);
    onNavigate(nextRoute);
  };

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
      ref={containerRef}
      className={`sticky top-0 z-40 shrink-0 border-b border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md select-none ${
        inElectron ? 'desktop-drag-region' : ''
      }`}
    >
      <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 xl:px-8 h-14 sm:h-[68px] flex items-center justify-between gap-2 lg:gap-3 xl:gap-4">
        {/* Zone 1: Clear Brand Logo (never shrinks/overlaps) */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('welcome')}
            title={t.nav.home}
            aria-label="SKILLIQ Home"
            className="inline-flex items-center py-1 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg"
          >
            <BrandLogo className="h-6 min-[380px]:h-7 sm:h-8 w-auto" />
          </button>
        </div>

        {/* Zone 2: Primary Navigation Pages + Learning Taxonomy Mega Menu Trigger (Laptop/Desktop >= 1024px) */}
        <nav
          className="hidden lg:flex items-center justify-center gap-0.5 xl:gap-1 min-w-0 shrink-0"
          aria-label="Primary navigation"
        >
          {navLinks.map((item) => (
            <button
              key={item.route}
              type="button"
              onClick={() => handleNavClick(item.route)}
              className={`inline-flex items-center gap-1.5 px-2 xl:px-2.5 2xl:px-3.5 py-1.5 xl:py-2 rounded-xl text-xs xl:text-[13px] 2xl:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                item.activeMatch
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span className="hidden xl:inline-flex shrink-0">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}

          {categories.length > 0 && (
            <button
              type="button"
              aria-expanded={openMenu === 'taxonomy'}
              onClick={() => setOpenMenu(openMenu === 'taxonomy' ? null : 'taxonomy')}
              className={`inline-flex items-center gap-1.5 px-2 xl:px-2.5 2xl:px-3.5 py-1.5 xl:py-2 rounded-xl text-xs xl:text-[13px] 2xl:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                openMenu === 'taxonomy'
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="hidden xl:inline-block w-4 h-4 shrink-0" />
              <span>{t.learning.taxonomyMenuLabel}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform shrink-0 ${
                  openMenu === 'taxonomy' ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
        </nav>

        {/* Zone 3: Search, Web Download, Theme Switch, Multi-Language Flag Dropdown, Favorites, Notifications, User/Login Dropdown */}
        <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
          {!isOnline ? (
            <span
              title={t.common.offlineBanner}
              className="hidden 2xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-medium"
            >
              <WifiOff className="w-3.5 h-3.5" />
              <span>{t.common.offline}</span>
            </span>
          ) : syncStatus === 'syncing' ? (
            <span
              title={t.common.syncing}
              className="hidden 2xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 text-xs font-medium"
            >
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>{t.common.syncing}</span>
            </span>
          ) : syncStatus === 'synced' ? (
            <span
              title={t.common.synced}
              className="hidden 2xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-medium"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{t.common.synced}</span>
            </span>
          ) : null}

          {showNavbarSearch && (
            <button
              type="button"
              onClick={onOpenSearch}
              title={`${t.common.search} (Ctrl+K)`}
              aria-label={t.common.search}
              className="hidden sm:inline-flex w-9 h-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 transition-colors shrink-0"
            >
              <Search className="w-4 h-4" />
            </button>
          )}

          {showWebDownload && (
            <button
              type="button"
              onClick={() => handleNavClick('desktop-app')}
              title={t.publicPages.desktopAppBtn}
              aria-label={t.publicPages.desktopAppBtn}
              className={`hidden md:inline-flex h-9 px-2.5 xl:px-3 rounded-xl border text-xs font-semibold items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                activeRoute === 'desktop-app'
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              <MonitorDown className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="hidden xl:inline">{t.publicPages.desktopAppBtn}</span>
            </button>
          )}

          {/* Compact Theme button on Mobile/Tablet/Compact Laptop, Full Switch on Desktop >= 1280px */}
          <button
            type="button"
            role="switch"
            aria-checked={isDark}
            aria-label={isDark ? t.desktop.themeLight : t.desktop.themeDark}
            title={isDark ? t.desktop.themeLight : t.desktop.themeDark}
            onClick={handleToggleTheme}
            className="hidden min-[480px]:inline-flex xl:hidden w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 items-center justify-center text-slate-600 dark:text-slate-300 transition-colors shrink-0"
          >
            {isDark ? (
              <Moon className="w-4 h-4 text-blue-400" />
            ) : (
              <Sun className="w-4 h-4 text-amber-500" />
            )}
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={isDark}
            aria-label={isDark ? t.desktop.themeLight : t.desktop.themeDark}
            title={isDark ? t.desktop.themeLight : t.desktop.themeDark}
            onClick={handleToggleTheme}
            className="hidden xl:inline-flex relative items-center w-14 h-8 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0 cursor-pointer"
          >
            <span className="w-full flex items-center justify-between px-2 text-slate-400 dark:text-slate-500 pointer-events-none">
              <Sun className={`w-3.5 h-3.5 transition-colors ${!isDark ? 'text-amber-500' : ''}`} />
              <Moon className={`w-3.5 h-3.5 transition-colors ${isDark ? 'text-blue-400' : ''}`} />
            </span>
            <span
              className={`absolute top-[3px] w-6 h-6 rounded-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 shadow-sm flex items-center justify-center transition-all duration-200 pointer-events-none ${
                isDark ? 'start-[27px]' : 'start-[3px]'
              }`}
            >
              {isDark ? (
                <Moon className="w-3.5 h-3.5 text-blue-400" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-500" />
              )}
            </span>
          </button>

          {/* Modern Multi-Language Button with Country Flags */}
          <div className="relative hidden min-[480px]:block">
            <button
              type="button"
              aria-expanded={openMenu === 'lang'}
              aria-label={t.desktop.languageLabel}
              onClick={() => setOpenMenu(openMenu === 'lang' ? null : 'lang')}
              className="h-9 px-2 sm:px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <CountryFlag code={currentLang.code} />
              <span className="hidden sm:inline lg:hidden xl:inline">{currentLang.short}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {openMenu === 'lang' && (
              <div className="absolute end-0 mt-2 w-56 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 shadow-lg z-50">
                <p className="px-2.5 py-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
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
                        <span className="text-[11px] text-slate-400 dark:text-slate-500">
                          {opt.region}
                        </span>
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Favorites Courses Heart Button */}
          <div className="relative">
            <button
              type="button"
              aria-expanded={openMenu === 'favorites'}
              aria-label={t.nav.favorites}
              title={t.nav.favorites}
              onClick={() => {
                const next = openMenu === 'favorites' ? null : 'favorites';
                setOpenMenu(next);
                if (next === 'favorites') {
                  acknowledgeFavoriteCourses();
                }
              }}
              className="relative w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 dark:hover:text-rose-400 transition-colors shrink-0"
            >
              <Heart
                className={`w-4 h-4 ${
                  favoriteCourses.length > 0 ? 'fill-rose-500 text-rose-500' : ''
                }`}
              />
              {unseenFavoriteCoursesCount > 0 && (
                <span className="absolute -top-1 -end-1 min-w-[16px] h-[16px] px-1 rounded-full font-mono text-[10px] leading-[16px] text-center border border-white dark:border-slate-900 bg-rose-500 text-white">
                  {unseenFavoriteCoursesCount > 9 ? '9+' : unseenFavoriteCoursesCount}
                </span>
              )}
            </button>

            {openMenu === 'favorites' && (
              <div className="absolute end-0 mt-2 w-72 sm:w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <Heart className="w-3.5 h-3.5 text-rose-500" />
                    <span>{t.nav.favorites}</span>
                    {unseenFavoriteCoursesCount > 0 && (
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300">
                        {unseenFavoriteCoursesCount}
                      </span>
                    )}
                  </span>
                  {firebaseUser && (
                    <button
                      type="button"
                      onClick={() => handleNavClick('bookmarks')}
                      className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {t.common.all}
                    </button>
                  )}
                </div>

                {!firebaseUser ? (
                  <div className="p-4 space-y-3 text-center">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {t.learning.signInToLearn}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleNavClick('login')}
                      className="w-full h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>{t.nav.signIn}</span>
                    </button>
                  </div>
                ) : favoriteCourses.length === 0 ? (
                  <div className="p-4 space-y-3 text-center">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t.common.noResults}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleNavClick('explore')}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {t.nav.courses}
                    </button>
                  </div>
                ) : (
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {favoriteCourses.slice(0, 5).map((course) => (
                      <button
                        key={course.id}
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          if (onOpenCourse) {
                            onOpenCourse(course.id);
                          } else {
                            handleNavClick('bookmarks');
                          }
                        }}
                        className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-start transition-colors"
                      >
                        <img
                          src={course.thumbnailUrl}
                          alt={course.title}
                          referrerPolicy="no-referrer"
                          className="w-12 h-8 rounded object-cover shrink-0 bg-slate-100 dark:bg-slate-800"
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
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Notifications Bell Button for New Courses */}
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
              className="relative w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors shrink-0"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -end-1 min-w-[16px] h-[16px] px-1 rounded-full font-mono text-[10px] leading-[16px] text-center border border-white dark:border-slate-900 bg-blue-600 text-white">
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </span>
              )}
            </button>

            {openMenu === 'notifications' && (
              <div className="absolute end-0 mt-2 w-72 sm:w-96 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{t.nav.newCourses}</span>
                    {unreadNotificationsCount > 0 && (
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300">
                        {unreadNotificationsCount}
                      </span>
                    )}
                  </span>
                  {firebaseUser && (
                    <button
                      type="button"
                      onClick={() => handleNavClick('notifications')}
                      className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {t.nav.notifications}
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {latestCourses.length === 0 && unreadNotifications.length === 0 ? (
                    <p className="p-5 text-center text-xs text-slate-500">{t.common.noResults}</p>
                  ) : (
                    <>
                      {unreadNotifications.slice(0, 3).map((notif) => (
                        <button
                          key={notif.id}
                          type="button"
                          onClick={() => {
                            void markNotificationRead(notif.id);
                            handleNavClick('notifications');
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
                              handleNavClick('explore');
                            }
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-start transition-colors"
                        >
                          <img
                            src={course.thumbnailUrl}
                            alt={course.title}
                            referrerPolicy="no-referrer"
                            className="w-12 h-8 rounded object-cover shrink-0 bg-slate-100 dark:bg-slate-800"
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

          {/* Account / Login Dropdown Button */}
          <div className="relative">
            {firebaseUser ? (
              <button
                type="button"
                aria-expanded={openMenu === 'account'}
                onClick={() => setOpenMenu(openMenu === 'account' ? null : 'account')}
                className="h-9 ps-1.5 pe-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                <span className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center text-[11px] font-bold overflow-hidden shrink-0">
                  {profile?.avatarUrl ? (
                    <img
                      src={profile.avatarUrl}
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    displayName.charAt(0).toUpperCase()
                  )}
                </span>
                <span className="hidden sm:inline lg:hidden min-[1400px]:inline max-w-[110px] truncate">
                  {displayName}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                aria-expanded={openMenu === 'account'}
                onClick={() => setOpenMenu(openMenu === 'account' ? null : 'account')}
                className="h-9 px-2.5 sm:px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 sm:gap-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden min-[380px]:inline">{t.nav.signIn}</span>
                <ChevronDown className="hidden sm:block w-3.5 h-3.5 opacity-80 shrink-0" />
              </button>
            )}

            {openMenu === 'account' && (
              <div className="absolute end-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg z-50 overflow-hidden">
                {firebaseUser ? (
                  <>
                    <div className="px-3.5 py-3 border-b border-slate-100 dark:border-slate-800">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {displayName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {publicHandle}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-blue-600 dark:text-blue-400 mt-0.5 truncate">
                        {t.common.level} {liveMetrics.levelInfo.level} · {liveMetrics.totalXp} {t.common.xp}
                      </p>
                    </div>
                    <div className="p-1.5 space-y-0.5">
                      {[
                        { route: 'dashboard' as AppRoute, label: t.nav.dashboard, icon: <LayoutDashboard className="w-4 h-4 text-blue-600 dark:text-blue-400" /> },
                        { route: 'my-learning' as AppRoute, label: t.nav.myLearning, icon: <GraduationCap className="w-4 h-4 text-slate-500" /> },
                        { route: 'bookmarks' as AppRoute, label: t.nav.favorites, icon: <Heart className="w-4 h-4 text-rose-500" /> },
                        { route: 'certificates' as AppRoute, label: t.nav.certificates, icon: <Award className="w-4 h-4 text-amber-500" /> },
                        { route: 'history' as AppRoute, label: t.nav.history, icon: <History className="w-4 h-4 text-slate-500" /> },
                        { route: 'achievements' as AppRoute, label: t.nav.achievements, icon: <Trophy className="w-4 h-4 text-emerald-500" /> },
                        { route: 'profile' as AppRoute, label: t.nav.profile, icon: <User className="w-4 h-4 text-slate-500" /> },
                        { route: 'settings' as AppRoute, label: t.nav.settings, icon: <Settings className="w-4 h-4 text-slate-500" /> },
                      ].map((item) => (
                        <button
                          key={item.route}
                          type="button"
                          onClick={() => handleNavClick(item.route)}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-start ${
                            activeRoute === item.route
                              ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="shrink-0">{item.icon}</span>
                          <span className="truncate">{item.label}</span>
                        </button>
                      ))}

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleNavClick('admin')}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-start ${
                            activeRoute === 'admin'
                              ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                              : 'text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                          <span className="truncate">{t.nav.admin}</span>
                        </button>
                      )}
                    </div>
                    <div className="p-1.5 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          void logout();
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors text-start"
                      >
                        <LogOut className="w-4 h-4 shrink-0" />
                        <span>{t.nav.signOut}</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="p-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => handleNavClick('login')}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors text-start"
                    >
                      <LogIn className="w-4 h-4 shrink-0" />
                      <span>{t.nav.signIn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavClick('register')}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-start"
                    >
                      <UserPlus className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>{t.nav.register}</span>
                    </button>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <button
                      type="button"
                      onClick={() => handleNavClick('explore')}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-start"
                    >
                      <BookOpen className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>{t.nav.courses}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavClick('projects')}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-start"
                    >
                      <FolderGit2 className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>{t.nav.projects}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavClick('masterclasses')}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-start"
                    >
                      <PlaySquare className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>{t.nav.masterclasses}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Electron App Controls */}
          {inElectron && (
            <div className="flex items-center gap-0.5 ps-1.5 border-s border-slate-200 dark:border-slate-800">
              {showDesktopControls && (
                <button
                  type="button"
                  onClick={handleCheckUpdates}
                  title={t.desktop.checkUpdates}
                  aria-label={t.desktop.checkUpdates}
                  className="inline-flex w-8 h-8 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Download className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  void toggleDesktopFullscreen().then(setIsFullscreen);
                }}
                title={t.desktop.fullscreen}
                aria-label={t.desktop.fullscreen}
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>
          )}

          {showDesktopControls && inElectron && !viewport.isMobile && (
            <div className="flex items-center gap-0.5 ps-1.5 border-s border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => void minimizeDesktopWindow()}
                aria-label="Minimize window"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void toggleMaximizeDesktopWindow()}
                aria-label="Maximize window"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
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
          )}

          {/* Mobile & Tablet Menu Toggle (< 1024px) */}
          <button
            type="button"
            aria-expanded={mobileNavOpen}
            aria-label="Menu"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            className="lg:hidden w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 inline-flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0"
          >
            {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

          {/* Responsive Learning Taxonomy Mega Menu Panel (Laptop/Desktop >= 1024px) */}
      {openMenu === 'taxonomy' && categories.length > 0 && (
        <div className="desktop-no-drag hidden lg:block absolute inset-x-4 xl:inset-x-8 top-full mt-2 mx-auto max-w-[1060px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl z-50 overflow-hidden">
          {/* Mega Menu Header: Title, Destination Switcher & Topic Search */}
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                  {t.learning.taxonomyMenuTitle}
                </span>
              </div>

              <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                {(
                  [
                    { id: 'explore', label: t.nav.courses },
                    { id: 'projects', label: t.nav.projects },
                    { id: 'masterclasses', label: t.nav.masterclasses },
                  ] as const
                ).map((dest) => (
                  <button
                    key={dest.id}
                    type="button"
                    onClick={() => setMegaTarget(dest.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                      megaTarget === dest.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {dest.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-1 justify-end min-w-[220px]">
              <div className="relative w-full max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={megaSearch}
                  onChange={(e) => setMegaSearch(e.target.value)}
                  placeholder={t.learning.searchTopicsPlaceholder}
                  className="w-full h-8 ps-8 pe-7 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {megaSearch && (
                  <button
                    type="button"
                    onClick={() => setMegaSearch('')}
                    aria-label={t.common.close}
                    className="absolute end-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => handlePickTaxonomyCategory('all')}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 whitespace-nowrap shrink-0"
              >
                {t.learning.allCategoriesShortcut}
              </button>
            </div>
          </div>

          {megaSearch.trim() ? (
            <div className="p-4 max-h-[380px] overflow-y-auto">
              {megaSearchMatches.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">{t.common.noResults}</p>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {megaSearchMatches.map((node) => (
                    <button
                      key={node.category.id}
                      type="button"
                      onClick={() => handlePickTaxonomyCategory(node.category.id)}
                      className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-blue-500/60 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 text-start transition-colors flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {node.category.name}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 truncate">
                          {node.breadcrumb}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                        {taxonomyItemCounts.get(node.category.id) || 0}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : allTopTaxonomyNodes.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.admin.noCategoriesInSectionHint}
            </div>
          ) : (
            <div className="grid grid-cols-12 min-h-[300px] max-h-[430px]">
              {/* Left Rail: Main Categories */}
              <div className="col-span-4 xl:col-span-3 border-e border-slate-200 dark:border-slate-800 overflow-y-auto p-2 space-y-0.5 bg-slate-50/50 dark:bg-slate-950/20">
                {allTopTaxonomyNodes.map((mainNode) => {
                  const active = activeMainNode?.category.id === mainNode.category.id;
                  const count = taxonomyItemCounts.get(mainNode.category.id) || 0;
                  return (
                    <button
                      key={mainNode.category.id}
                      type="button"
                      onMouseEnter={() => setMegaActiveMainId(mainNode.category.id)}
                      onFocus={() => setMegaActiveMainId(mainNode.category.id)}
                      onClick={() => handlePickTaxonomyCategory(mainNode.category.id)}
                      className={`w-full px-3 py-2.5 rounded-xl text-start flex items-center justify-between gap-2 transition-colors ${
                        active
                          ? 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 text-blue-600 dark:text-blue-400 font-semibold shadow-2xs'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="text-xs truncate">{mainNode.category.name}</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                        <span>{count}</span>
                        <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Right Columns: Subcategories & Nested Topics */}
              <div className="col-span-8 xl:col-span-9 overflow-y-auto p-5 space-y-4">
                {activeMainNode && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                          {activeMainNode.category.name}
                        </h3>
                        {activeMainNode.category.description && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {activeMainNode.category.description}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePickTaxonomyCategory(activeMainNode.category.id)}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                      >
                        <span>
                          {t.learning.exploreBranchCta} {activeMainNode.category.name}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                      </button>
                    </div>

                    {activeMainNode.children.length === 0 ? (
                      <p className="text-xs text-slate-500 py-6">
                        {t.learning.exploreBranchCta} {activeMainNode.category.name}
                      </p>
                    ) : (
                      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
                        {activeMainNode.children.map((subNode) => {
                          const subCount = taxonomyItemCounts.get(subNode.category.id) || 0;
                          const collectDeepTopics = (n: TaxonomyTreeNode): TaxonomyTreeNode[] => {
                            const out: TaxonomyTreeNode[] = [];
                            for (const ch of n.children) {
                              out.push(ch, ...collectDeepTopics(ch));
                            }
                            return out;
                          };
                          const deepTopics = collectDeepTopics(subNode);
                          return (
                            <div key={subNode.category.id} className="space-y-2">
                              <button
                                type="button"
                                onClick={() => handlePickTaxonomyCategory(subNode.category.id)}
                                className="w-full flex items-center justify-between gap-2 text-start text-xs font-bold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors pb-1 border-b border-slate-100 dark:border-slate-800"
                              >
                                <span className="truncate">{subNode.category.name}</span>
                                <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                                  {subCount}
                                </span>
                              </button>

                              {deepTopics.length > 0 && (
                                <ul className="space-y-1">
                                  {deepTopics.map((topicNode) => (
                                    <li key={topicNode.category.id}>
                                      <button
                                        type="button"
                                        onClick={() => handlePickTaxonomyCategory(topicNode.category.id)}
                                        style={{
                                          paddingInlineStart: `${Math.max(0, topicNode.depth - 2) * 10}px`,
                                        }}
                                        className="w-full flex items-center justify-between gap-2 py-1 text-start text-xs text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                                      >
                                        <span className="truncate inline-flex items-center gap-1.5 min-w-0">
                                          <CornerDownRight className="w-3 h-3 text-slate-400 shrink-0" />
                                          <span className="truncate">{topicNode.category.name}</span>
                                        </span>
                                        <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
                                          {taxonomyItemCounts.get(topicNode.category.id) || 0}
                                        </span>
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Responsive Mobile & Tablet Navigation Drawer (< 1024px) */}
      {mobileNavOpen && (
        <div className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 space-y-3 max-h-[calc(100dvh-3.5rem)] overflow-y-auto">
          {showNavbarSearch && (
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                onOpenSearch?.();
              }}
              className="sm:hidden w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-2"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span>{t.common.search}</span>
            </button>
          )}
          <div className="space-y-1">
            {navLinks.map((item) => (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNavClick(item.route)}
                className={`w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-start ${
                  item.activeMatch
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}

            {/* Tablet & Mobile Collapsible Learning Taxonomy Explorer */}
            {categories.length > 0 && (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 overflow-hidden">
                <button
                  type="button"
                  aria-expanded={mobileTaxonomyOpen}
                  onClick={() => setMobileTaxonomyOpen((prev) => !prev)}
                  className="w-full min-h-[44px] px-3 py-2.5 flex items-center justify-between gap-2 text-sm font-medium text-slate-800 dark:text-slate-100 bg-slate-50/70 dark:bg-slate-800/40"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>{t.learning.taxonomyMenuTitle}</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform ${
                      mobileTaxonomyOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {mobileTaxonomyOpen && (
                  <div className="p-3 space-y-2.5 border-t border-slate-200/70 dark:border-slate-800/70">
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'explore', label: t.nav.courses },
                          { id: 'projects', label: t.nav.projects },
                          { id: 'masterclasses', label: t.nav.masterclasses },
                        ] as const
                      ).map((dest) => (
                        <button
                          key={dest.id}
                          type="button"
                          onClick={() => setMegaTarget(dest.id)}
                          className={`min-h-[38px] px-2 rounded-lg text-xs font-medium transition-colors ${
                            megaTarget === dest.id
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {dest.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => handlePickTaxonomyCategory('all')}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-blue-600 dark:text-blue-400 text-start flex items-center justify-between"
                    >
                      <span>{t.learning.allCategoriesShortcut}</span>
                      <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                    </button>

                    <div className="max-h-72 overflow-y-auto space-y-0.5">
                      {allTopTaxonomyNodes.length === 0 ? (
                        <p className="py-4 px-2 text-xs text-slate-500 text-center">
                          {t.admin.noCategoriesInSectionHint}
                        </p>
                      ) : (
                        allTopTaxonomyNodes.map((rootNode) => renderMobileTaxonomyBranch(rootNode))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {firebaseUser && (
              <button
                type="button"
                onClick={() => {
                  acknowledgeFavoriteCourses();
                  handleNavClick('bookmarks');
                }}
                className={`w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-start ${
                  activeRoute === 'bookmarks'
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Heart className="w-4 h-4 text-rose-500" />
                  <span>{t.nav.favorites}</span>
                </span>
                {unseenFavoriteCoursesCount > 0 && (
                  <span className="font-mono text-xs px-1.5 py-0.5 rounded-full bg-rose-500 text-white">
                    {unseenFavoriteCoursesCount}
                  </span>
                )}
              </button>
            )}

            {showWebDownload && (
              <button
                type="button"
                onClick={() => handleNavClick('desktop-app')}
                className={`w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium text-start ${
                  activeRoute === 'desktop-app'
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <MonitorDown className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{t.publicPages.desktopAppBtn}</span>
              </button>
            )}
          </div>

          <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {t.desktop.themeLabel}
              </span>
              <button
                type="button"
                onClick={handleToggleTheme}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold inline-flex items-center gap-2 text-slate-700 dark:text-slate-200"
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
                    className={`h-9 px-2 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <CountryFlag code={opt.code} />
                    <span>{opt.short}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
