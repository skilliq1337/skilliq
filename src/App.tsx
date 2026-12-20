/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';
import { I18nProvider, useI18n } from './i18n/index.tsx';
import { ThemeProvider } from './contexts/ThemeContext.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { PlatformProvider, usePlatform } from './contexts/PlatformContext.tsx';
import { useViewport } from './hooks/useViewport.ts';
import { applyDocumentSeo, resolveSeoMeta } from './lib/seo.ts';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import { ModernNavbar } from './components/layout/ModernNavbar.tsx';
import { Sidebar } from './components/layout/Sidebar.tsx';
import { WorkspaceHeader } from './components/layout/WorkspaceHeader.tsx';
import { MobileBottomNav } from './components/layout/MobileBottomNav.tsx';
import { AuthViews } from './components/auth/AuthViews.tsx';
import { DashboardView } from './components/student/DashboardView.tsx';
import { ExploreView } from './components/student/ExploreView.tsx';
import { ProjectsView } from './components/student/ProjectsView.tsx';
import {
  CourseDetailsView,
  CreatorProfileView,
  LearningPlayerView,
  MasterclassesView,
} from './components/student/CourseLearningViews.tsx';
import { StudentPersonalViews } from './components/student/CertificatesAndProfileViews.tsx';
import { CommunityView, SupportTicketsView } from './components/student/CommunityAndSupportViews.tsx';
import { AdminDashboardView } from './components/admin/AdminDashboardView.tsx';
import { SearchCommandModal } from './components/common/SearchCommandModal.tsx';
import {
  AppBootLoader,
  DesktopReloadOverlay,
  MIN_RELOAD_DISPLAY_MS,
  triggerDesktopReload,
  wasRecentlyReloaded,
} from './components/common/AppBootLoader.tsx';
import { AboutPage } from './components/public/AboutPage.tsx';
import { CreatorProgramPage } from './components/public/CreatorProgramPage.tsx';
import { CopyrightPage } from './components/public/CopyrightPage.tsx';
import { SupportHelpDeskPage } from './components/public/SupportHelpDeskPage.tsx';
import { ContactPage, type ContactTopic } from './components/public/ContactPage.tsx';
import { DesktopLandingPage } from './components/desktop/DesktopLandingPage.tsx';
import { DesktopWelcomeOnboarding } from './components/desktop/DesktopWelcomeOnboarding.tsx';
import { SiteFooter } from './components/layout/SiteFooter.tsx';
import { UpdateWhatsNewSystem } from './components/common/UpdateWhatsNewSystem.tsx';
import { isElectronEnvironment, isNativeAppEnvironment } from './lib/desktopBridge.ts';
import { isProjectCourse } from './shared/learning.ts';
import {
  getPathForRoute,
  isGuestAllowedRoute,
  isPublicInfoRoute,
  resolveRouteFromLocation,
} from './shared/routes.ts';
import type { AppRoute } from './shared/types.ts';

function SkillIqShell() {
  const { t } = useI18n();
  const { firebaseUser, isAuthReady, isStaff, isVerified, logout } = useAuth();
  const {
    courses,
    masterclasses,
    platformSettings,
    isOnline,
    syncStatus,
    syncNow,
    trackTelemetryMovement,
  } = usePlatform();
  const viewport = useViewport();

  const [route, setRoute] = useState<AppRoute>(() => {
    const resolved =
      resolveRouteFromLocation(window.location.pathname, window.location.search) || 'welcome';
    if (resolved === 'desktop-app' && isNativeAppEnvironment()) {
      return 'welcome';
    }
    return resolved;
  });
  const [lastBrowseRoute, setLastBrowseRoute] = useState<AppRoute>('welcome');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedMasterclassId, setSelectedMasterclassId] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | undefined>(undefined);
  const [selectedCreatorId, setSelectedCreatorId] = useState<string>('');
  const [pendingCourseId, setPendingCourseId] = useState<string | null>(null);
  const [selectedTaxonomyFilter, setSelectedTaxonomyFilter] = useState<{
    categoryId: string;
    nonce: number;
  } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [contactPrefill, setContactPrefill] = useState<{
    topic: ContactTopic;
    message: string;
    nonce: number;
  } | null>(null);

  // Support browser back/forward history across clean web paths (/about, /copyright, /contact, /support, /creator)
  useEffect(() => {
    if (!window.location.protocol.startsWith('http')) return;
    const onPopState = () => {
      const matched = resolveRouteFromLocation(window.location.pathname, window.location.search);
      if (matched) {
        setRoute(matched === 'desktop-app' && isNativeAppEnvironment() ? 'welcome' : matched);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Route newly authenticated users away from auth screens (or to Email Verification if unverified)
  useEffect(() => {
    if (!isAuthReady) return;
    if (firebaseUser) {
      if (!isVerified && firebaseUser.providerData[0]?.providerId === 'password') {
        setRoute('verify-email');
      } else if (
        route === 'login' ||
        route === 'register' ||
        route === 'forgot-password' ||
        route === 'verify-email'
      ) {
        if (pendingCourseId) {
          setSelectedCourseId(pendingCourseId);
          setPendingCourseId(null);
          setRoute('course-details');
        } else {
          setRoute('dashboard');
        }
      }
    } else if (!isGuestAllowedRoute(route)) {
      setRoute('welcome');
    }
  }, [firebaseUser, isAuthReady, isVerified, route, pendingCourseId]);

  // Global keyboard shortcuts (Ctrl/Cmd+K Search, Ctrl/Cmd+R Desktop Reload, Electron IPC menu actions)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (firebaseUser) setSearchOpen((prev) => !prev);
      } else if (
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'r'
      ) {
        e.preventDefault();
        triggerDesktopReload();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const unsubNav = window.skilliqDesktop?.onNavigate((nextRoute) => {
      if (firebaseUser) setRoute(nextRoute as AppRoute);
    });
    const unsubCmd = window.skilliqDesktop?.onCommand((cmd) => {
      if (cmd === 'open-search' && firebaseUser) setSearchOpen(true);
      if (cmd === 'reload-app') triggerDesktopReload();
    });

    const onOpenHomeEvent = () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (window.location.protocol.startsWith('http') && window.location.pathname !== '/') {
        window.history.pushState({}, '', '/');
      }
      setRoute('welcome');
    };
    window.addEventListener('skilliq:open-home', onOpenHomeEvent);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('skilliq:open-home', onOpenHomeEvent);
      unsubNav?.();
      unsubCmd?.();
    };
  }, [firebaseUser]);

  // Real-time client movement & active course/project telemetry
  useEffect(() => {
    if (!firebaseUser) return;
    if (route === 'course-details' || route === 'learning-player') {
      const course = courses.find((c) => c.id === selectedCourseId);
      trackTelemetryMovement(route, {
        courseId: selectedCourseId || undefined,
        courseTitle: course?.title,
        isProject: course ? isProjectCourse(course) : undefined,
      });
    } else if (route === 'masterclasses' && selectedMasterclassId) {
      const mc = masterclasses.find((m) => m.id === selectedMasterclassId);
      trackTelemetryMovement(route, {
        courseId: selectedMasterclassId,
        courseTitle: mc?.title,
        isProject: false,
      });
    } else {
      trackTelemetryMovement(route);
    }
  }, [courses, firebaseUser, masterclasses, route, selectedCourseId, selectedMasterclassId, trackTelemetryMovement]);

  // Dynamic route-aware SEO meta tags (canonical defaults to https://skilliq1337.online)
  useEffect(() => {
    let customTitle: string | undefined;
    let customDescription: string | undefined;
    if (route === 'course-details' || route === 'learning-player') {
      const course = courses.find((c) => c.id === selectedCourseId);
      if (course) {
        customTitle = `${course.title} — SKILLIQ`;
        customDescription = course.description?.trim().slice(0, 155) || undefined;
      }
    } else if (route === 'masterclasses' && selectedMasterclassId) {
      const mc = masterclasses.find((m) => m.id === selectedMasterclassId);
      if (mc) {
        customTitle = `${mc.title} — SKILLIQ Masterclass`;
        customDescription = mc.description?.trim().slice(0, 155) || undefined;
      }
    }
    const meta = resolveSeoMeta({
      route,
      customTitle,
      customDescription,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
    applyDocumentSeo(meta);
  }, [courses, masterclasses, route, selectedCourseId, selectedMasterclassId]);

  const navigate = (nextRoute: AppRoute) => {
    const safeRoute: AppRoute =
      nextRoute === 'desktop-app' && isNativeAppEnvironment() ? 'welcome' : nextRoute;
    if (
      safeRoute !== 'course-details' &&
      safeRoute !== 'creator' &&
      safeRoute !== 'learning-player' &&
      !isPublicInfoRoute(safeRoute)
    ) {
      setLastBrowseRoute(safeRoute);
    }
    if (safeRoute !== 'masterclasses') {
      setSelectedMasterclassId(null);
    }
    if (window.location.protocol.startsWith('http')) {
      const targetPath = getPathForRoute(safeRoute);
      if (targetPath && window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setRoute(safeRoute);
  };

  const openCourse = (courseId: string) => {
    if (
      route !== 'course-details' &&
      route !== 'creator' &&
      route !== 'learning-player'
    ) {
      setLastBrowseRoute(route);
    }
    setSelectedCourseId(courseId);
    setRoute('course-details');
  };

  const openMasterclass = (masterclassId: string) => {
    if (
      route !== 'course-details' &&
      route !== 'creator' &&
      route !== 'learning-player'
    ) {
      setLastBrowseRoute(route);
    }
    setSelectedMasterclassId(masterclassId);
    setRoute('masterclasses');
  };

  const startLearning = (courseId: string, lessonId?: string) => {
    if (!firebaseUser) {
      setPendingCourseId(courseId);
      setRoute('login');
      return;
    }
    setSelectedCourseId(courseId);
    setSelectedLessonId(lessonId);
    setRoute('learning-player');
  };

  const openCreator = (channelId: string) => {
    setSelectedCreatorId(channelId);
    setRoute('creator');
  };

  const handleSelectTaxonomyCategory = (
    categoryId: string,
    targetRoute: 'explore' | 'projects' | 'masterclasses' = 'explore'
  ) => {
    setSelectedTaxonomyFilter({ categoryId, nonce: Date.now() });
    navigate(targetRoute);
  };

  const openContactWithTopic = (topic: ContactTopic, starterMessage = '') => {
    setContactPrefill({ topic, message: starterMessage, nonce: Date.now() });
    navigate('contact');
  };

  if (!isAuthReady) {
    return null;
  }

  const showMobileBottomBar =
    route !== 'learning-player' &&
    !(viewport.isCompactHeight && viewport.isLandscape);

  const activeCourseIsProject = Boolean(
    selectedCourseId && isProjectCourse(courses.find((c) => c.id === selectedCourseId))
  );

  // Maintenance mode gate for non-staff visitors and students (admins/partners bypass to configure)
  if (
    platformSettings.maintenanceMode &&
    !isStaff &&
    route !== 'login' &&
    route !== 'forgot-password' &&
    route !== 'verify-certificate'
  ) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-4">
          <h1 className="font-display text-2xl font-bold">{t.admin.maintenanceBannerTitle}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {platformSettings.maintenanceMessage || t.common.unavailable}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {firebaseUser ? (
              <button
                type="button"
                onClick={() => void logout()}
                className="h-9 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {t.nav.signOut}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setRoute('login')}
                className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                {t.nav.signIn}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Dedicated standalone pages for Courses, Categories, Projects, MasterClasses, Course Details, Creator Profile, and Public Info Pages
  if (
    route === 'explore' ||
    route === 'categories' ||
    route === 'projects' ||
    route === 'masterclasses' ||
    route === 'course-details' ||
    route === 'creator' ||
    isPublicInfoRoute(route)
  ) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
        <ModernNavbar
          activeRoute={route}
          activeCourseIsProject={activeCourseIsProject}
          onNavigate={navigate}
          onOpenCourse={openCourse}
          onOpenSearch={
            firebaseUser && !isPublicInfoRoute(route) ? () => setSearchOpen(true) : undefined
          }
          onSelectTaxonomyCategory={handleSelectTaxonomyCategory}
          showDesktopControls={isElectronEnvironment()}
        />

        {(!isOnline || syncStatus !== 'idle') && (
          <div
            role="status"
            aria-live="polite"
            className={`px-3 sm:px-6 py-2 text-xs font-medium flex items-center justify-center gap-2 border-b ${
              !isOnline
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-200/80 dark:border-amber-900/60'
                : syncStatus === 'syncing'
                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 border-blue-200/80 dark:border-blue-900/60'
                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200/80 dark:border-emerald-900/60'
            }`}
          >
            {!isOnline ? (
              <>
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span>{t.common.offlineBanner}</span>
              </>
            ) : syncStatus === 'syncing' ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
                <span>{t.common.syncing}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{t.common.synced}</span>
              </>
            )}
          </div>
        )}

        <main
          className={
            isPublicInfoRoute(route)
              ? 'flex-1 w-full min-w-0 p-0'
              : 'flex-1 w-full min-w-0 px-3 sm:px-6 md:px-8 lg:px-10 pt-5 sm:pt-8 pb-10'
          }
        >
          {(route === 'explore' || route === 'categories') && (
            <ExploreView
              mode={route}
              initialCategoryFilter={selectedTaxonomyFilter}
              onOpenCourse={openCourse}
              onOpenCreator={openCreator}
            />
          )}

          {route === 'projects' && (
            <ProjectsView
              initialCategoryFilter={selectedTaxonomyFilter}
              onOpenCourse={openCourse}
              onOpenCreator={openCreator}
            />
          )}

          {route === 'masterclasses' && (
            <MasterclassesView
              onOpenCreator={openCreator}
              onRequireLogin={() => setRoute('login')}
              initialMasterclassId={selectedMasterclassId}
              onClearInitialMasterclass={() => setSelectedMasterclassId(null)}
              initialCategoryFilter={selectedTaxonomyFilter}
            />
          )}

          {route === 'course-details' && (
            <CourseDetailsView
              courseId={selectedCourseId}
              onBack={() => navigate(lastBrowseRoute)}
              onStartLearning={startLearning}
              onOpenCreator={openCreator}
              onRequireLogin={(cid) => {
                setPendingCourseId(cid);
                setRoute('login');
              }}
            />
          )}

          {route === 'creator' && (
            <CreatorProfileView
              channelId={selectedCreatorId}
              onBack={() => navigate(lastBrowseRoute)}
              onOpenCourse={openCourse}
            />
          )}

          {route === 'desktop-app' && (
            <DesktopLandingPage
              onNavigate={navigate}
              onBack={() => navigate(lastBrowseRoute)}
            />
          )}

          {route === 'about' && (
            <AboutPage
              onNavigate={navigate}
              onBack={() => navigate(lastBrowseRoute)}
            />
          )}

          {route === 'creator-program' && (
            <CreatorProgramPage
              onNavigate={navigate}
              onOpenCreator={openCreator}
              onOpenContact={openContactWithTopic}
              onBack={() => navigate(lastBrowseRoute)}
            />
          )}

          {route === 'copyright' && (
            <CopyrightPage
              onNavigate={navigate}
              onOpenContact={openContactWithTopic}
              onBack={() => navigate(lastBrowseRoute)}
            />
          )}

          {route === 'help-desk' && (
            <SupportHelpDeskPage
              onNavigate={navigate}
              onOpenContact={openContactWithTopic}
              onBack={() => navigate(lastBrowseRoute)}
            />
          )}

          {route === 'contact' && (
            <ContactPage
              onNavigate={navigate}
              onBack={() => navigate(lastBrowseRoute)}
              initialTopic={contactPrefill?.topic}
              initialMessage={contactPrefill?.message}
              prefillNonce={contactPrefill?.nonce}
            />
          )}
        </main>

        <SiteFooter
          activeRoute={route}
          onNavigate={navigate}
          hasMobileBottomBar={showMobileBottomBar}
        />

        {showMobileBottomBar && (
          <>
            <MobileBottomNav
              activeRoute={route}
              activeCourseIsProject={activeCourseIsProject}
              onNavigate={navigate}
              onOpenMenu={firebaseUser ? () => setMobileSidebarOpen(true) : undefined}
            />
            {firebaseUser && mobileSidebarOpen && (
              <Sidebar
                activeRoute={route}
                activeCourseIsProject={activeCourseIsProject}
                onNavigate={navigate}
                mobileOpen={mobileSidebarOpen}
                onOpenMobile={() => setMobileSidebarOpen(true)}
                onCloseMobile={() => setMobileSidebarOpen(false)}
              />
            )}
          </>
        )}

        {firebaseUser && (
          <SearchCommandModal
            open={searchOpen}
            onClose={() => setSearchOpen(false)}
            onOpenCourse={openCourse}
            onOpenCreator={openCreator}
            onOpenMasterclasses={() => navigate('masterclasses')}
          />
        )}
      </div>
    );
  }

  if (
    !firebaseUser ||
    route === 'welcome' ||
    route === 'login' ||
    route === 'register' ||
    route === 'forgot-password' ||
    route === 'verify-email' ||
    route === 'verify-certificate'
  ) {
    const isPublicShowcaseRoute = route === 'welcome' || route === 'verify-certificate';
    return (
      <>
        <AuthViews
          route={route}
          onNavigate={navigate}
          onOpenCourse={openCourse}
          onOpenCreator={openCreator}
          onSelectTaxonomyCategory={handleSelectTaxonomyCategory}
          hasMobileBottomBar={showMobileBottomBar && isPublicShowcaseRoute}
        />
        {showMobileBottomBar && isPublicShowcaseRoute && (
          <>
            <MobileBottomNav
              activeRoute={route}
              onNavigate={navigate}
              onOpenMenu={firebaseUser ? () => setMobileSidebarOpen(true) : undefined}
            />
            {firebaseUser && mobileSidebarOpen && (
              <Sidebar
                activeRoute={route}
                onNavigate={navigate}
                mobileOpen={mobileSidebarOpen}
                onOpenMobile={() => setMobileSidebarOpen(true)}
                onCloseMobile={() => setMobileSidebarOpen(false)}
              />
            )}
          </>
        )}
      </>
    );
  }

  return (
    <div className="h-[100dvh] flex bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 overflow-hidden">
      <Sidebar
        activeRoute={route}
        onNavigate={navigate}
        mobileOpen={mobileSidebarOpen}
        onOpenMobile={() => setMobileSidebarOpen(true)}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <main className="flex-1 min-w-0 overflow-y-auto overflow-x-clip flex flex-col">
        <WorkspaceHeader
          activeRoute={route}
          onNavigate={navigate}
          onOpenCourse={openCourse}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenMenu={() => setMobileSidebarOpen(true)}
        />

        <div
          className={`w-full min-w-0 flex-1 p-3.5 sm:p-5 md:p-6 lg:p-8 ${
            showMobileBottomBar ? 'pb-20 md:pb-6 lg:pb-8' : ''
          }`}
        >
          {(!isOnline || syncStatus !== 'idle') && (
            <div
              role="status"
              aria-live="polite"
              className={`mb-4 px-3.5 py-2 rounded-xl border text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
                !isOnline
                  ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200/80 dark:border-amber-900/60 text-amber-800 dark:text-amber-200'
                  : syncStatus === 'syncing'
                  ? 'bg-blue-50/90 dark:bg-blue-950/40 border-blue-200/80 dark:border-blue-900/60 text-blue-800 dark:text-blue-200'
                  : 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                {!isOnline ? (
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                ) : syncStatus === 'syncing' ? (
                  <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {!isOnline
                    ? t.common.offlineBanner
                    : syncStatus === 'syncing'
                    ? t.common.syncing
                    : t.common.synced}
                </span>
              </span>
              {isOnline && syncStatus === 'synced' && (
                <button
                  type="button"
                  onClick={() => void syncNow()}
                  className="text-[11px] underline underline-offset-2 hover:opacity-80"
                >
                  {t.common.syncNow}
                </button>
              )}
            </div>
          )}

          {platformSettings.featuredAnnouncement?.trim() && route !== 'learning-player' && (
            <div className="mb-5 px-4 py-2.5 rounded-xl bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/70 text-xs font-medium text-blue-800 dark:text-blue-200">
              {platformSettings.featuredAnnouncement}
            </div>
          )}

          {route === 'dashboard' && (
            <DashboardView
              onNavigate={navigate}
              onOpenCourse={openCourse}
              onStartLearning={startLearning}
              onOpenMasterclass={openMasterclass}
              onOpenCreator={openCreator}
            />
          )}

          {route === 'learning-player' && (
            <LearningPlayerView
              courseId={selectedCourseId}
              initialLessonId={selectedLessonId}
              onBackToCourse={openCourse}
              onNavigate={navigate}
              onOpenCreator={openCreator}
            />
          )}

          {(route === 'my-learning' ||
            route === 'certificates' ||
            route === 'bookmarks' ||
            route === 'history' ||
            route === 'achievements' ||
            route === 'notifications' ||
            route === 'profile' ||
            route === 'settings') && (
            <StudentPersonalViews
              section={route}
              onNavigate={navigate}
              onOpenCourse={openCourse}
              onStartLearning={startLearning}
              onOpenMasterclass={openMasterclass}
              onOpenCreator={openCreator}
            />
          )}

          {route === 'community' &&
            (platformSettings.enableCommunityChat === false ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500">
                {t.admin.featureDisabledNotice}
              </div>
            ) : (
              <CommunityView onNavigate={navigate} />
            ))}

          {route === 'support' &&
            (platformSettings.enableSupportTickets === false ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500">
                {t.admin.featureDisabledNotice}
              </div>
            ) : (
              <SupportTicketsView />
            ))}

          {route === 'admin' &&
            (isStaff ? (
              <AdminDashboardView />
            ) : (
              <DashboardView
                onNavigate={navigate}
                onOpenCourse={openCourse}
                onStartLearning={startLearning}
                onOpenMasterclass={openMasterclass}
                onOpenCreator={openCreator}
              />
            ))}
        </div>
      </main>

      {showMobileBottomBar && (
        <MobileBottomNav
          activeRoute={route}
          onNavigate={navigate}
          onOpenMenu={() => setMobileSidebarOpen(true)}
        />
      )}

      <SearchCommandModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpenCourse={openCourse}
        onOpenCreator={openCreator}
        onOpenMasterclasses={() => navigate('masterclasses')}
      />
    </div>
  );
}

function InitialBootOverlay() {
  const { isAuthReady } = useAuth();
  const [skippedAfterReload] = useState<boolean>(() => wasRecentlyReloaded());
  const [minDelayElapsed, setMinDelayElapsed] = useState<boolean>(skippedAfterReload);

  useEffect(() => {
    if (minDelayElapsed) return;
    const timer = window.setTimeout(() => {
      setMinDelayElapsed(true);
    }, MIN_RELOAD_DISPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [minDelayElapsed]);

  if (skippedAfterReload) {
    return null;
  }

  const showBoot = !isAuthReady || !minDelayElapsed;

  return (
    <AnimatePresence>
      {showBoot && <AppBootLoader key="initial-boot-loader" mode="boot" />}
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <I18nProvider>
          <AuthProvider>
            <PlatformProvider>
              <SkillIqShell />
              <InitialBootOverlay />
              <DesktopWelcomeOnboarding
                onGoHome={() => window.dispatchEvent(new CustomEvent('skilliq:open-home'))}
              />
              <UpdateWhatsNewSystem />
              <DesktopReloadOverlay />
            </PlatformProvider>
          </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
