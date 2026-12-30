/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useEffect, useState } from 'react';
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
import {
  AppBootLoader,
  DesktopReloadOverlay,
  MIN_RELOAD_DISPLAY_MS,
  triggerDesktopReload,
  wasRecentlyReloaded,
} from './components/common/AppBootLoader.tsx';
import { SiteFooter } from './components/layout/SiteFooter.tsx';
import { SlowCustomCursor } from './components/common/SlowCustomCursor.tsx';
import type { ContactTopic } from './components/public/ContactPage.tsx';
import { isElectronEnvironment, isNativeAppEnvironment } from './lib/desktopBridge.ts';
import { isProjectCourse } from './shared/learning.ts';
import {
  getPathForCourse,
  getPathForCreator,
  getPathForMasterclass,
  getPathForRoute,
  isGuestAllowedRoute,
  isPublicInfoRoute,
  resolveRouteTargetFromLocation,
} from './shared/routes.ts';
import type { AppRoute } from './shared/types.ts';

// Route-level code splitting: load heavy views & overlays strictly on demand
const DashboardView = lazy(() =>
  import('./components/student/DashboardView.tsx').then((m) => ({ default: m.DashboardView }))
);
const ExploreView = lazy(() =>
  import('./components/student/ExploreView.tsx').then((m) => ({ default: m.ExploreView }))
);
const ProjectsView = lazy(() =>
  import('./components/student/ProjectsView.tsx').then((m) => ({ default: m.ProjectsView }))
);
const CourseDetailsView = lazy(() =>
  import('./components/student/CourseLearningViews.tsx').then((m) => ({
    default: m.CourseDetailsView,
  }))
);
const LearningPlayerView = lazy(() =>
  import('./components/student/CourseLearningViews.tsx').then((m) => ({
    default: m.LearningPlayerView,
  }))
);
const MasterclassesView = lazy(() =>
  import('./components/student/CourseLearningViews.tsx').then((m) => ({
    default: m.MasterclassesView,
  }))
);
const MasterclassDetailsView = lazy(() =>
  import('./components/student/MasterclassDetailsView.tsx').then((m) => ({
    default: m.MasterclassDetailsView,
  }))
);
const CreatorProfileView = lazy(() =>
  import('./components/student/CreatorProfileView.tsx').then((m) => ({
    default: m.CreatorProfileView,
  }))
);
const StudentPersonalViews = lazy(() =>
  import('./components/student/CertificatesAndProfileViews.tsx').then((m) => ({
    default: m.StudentPersonalViews,
  }))
);
const CommunityView = lazy(() =>
  import('./components/student/CommunityAndSupportViews.tsx').then((m) => ({
    default: m.CommunityView,
  }))
);
const SupportTicketsView = lazy(() =>
  import('./components/student/CommunityAndSupportViews.tsx').then((m) => ({
    default: m.SupportTicketsView,
  }))
);
const AdminDashboardView = lazy(() =>
  import('./components/admin/AdminDashboardView.tsx').then((m) => ({
    default: m.AdminDashboardView,
  }))
);
const MobileAuthBridgePage = lazy(() =>
  import('./components/auth/MobileAuthBridgePage.tsx').then((m) => ({
    default: m.MobileAuthBridgePage,
  }))
);
const SearchCommandModal = lazy(() =>
  import('./components/common/SearchCommandModal.tsx').then((m) => ({
    default: m.SearchCommandModal,
  }))
);
const AboutPage = lazy(() =>
  import('./components/public/AboutPage.tsx').then((m) => ({ default: m.AboutPage }))
);
const CreatorProgramPage = lazy(() =>
  import('./components/public/CreatorProgramPage.tsx').then((m) => ({
    default: m.CreatorProgramPage,
  }))
);
const CopyrightPage = lazy(() =>
  import('./components/public/CopyrightPage.tsx').then((m) => ({ default: m.CopyrightPage }))
);
const SupportHelpDeskPage = lazy(() =>
  import('./components/public/SupportHelpDeskPage.tsx').then((m) => ({
    default: m.SupportHelpDeskPage,
  }))
);
const ContactPage = lazy(() =>
  import('./components/public/ContactPage.tsx').then((m) => ({ default: m.ContactPage }))
);
const LegalPolicyPage = lazy(() =>
  import('./components/public/LegalPolicyPage.tsx').then((m) => ({ default: m.LegalPolicyPage }))
);
const DesktopLandingPage = lazy(() =>
  import('./components/desktop/DesktopLandingPage.tsx').then((m) => ({
    default: m.DesktopLandingPage,
  }))
);
const DesktopWelcomeOnboarding = lazy(() =>
  import('./components/desktop/DesktopWelcomeOnboarding.tsx').then((m) => ({
    default: m.DesktopWelcomeOnboarding,
  }))
);
const UpdateWhatsNewSystem = lazy(() =>
  import('./components/common/UpdateWhatsNewSystem.tsx').then((m) => ({
    default: m.UpdateWhatsNewSystem,
  }))
);

function RouteLoadingFallback() {
  return (
    <div className="w-full min-h-[40vh] flex items-center justify-center p-8" aria-busy="true">
      <div className="w-7 h-7 rounded-full border-2 border-slate-200 dark:border-slate-700 border-t-blue-600 animate-spin" />
    </div>
  );
}

function SkillIqShell() {
  const { t } = useI18n();
  const { firebaseUser, isAuthReady, isStaff, isVerified, logout } = useAuth();
  const {
    courses,
    masterclasses,
    creators,
    platformSettings,
    isOnline,
    syncStatus,
    syncNow,
    trackTelemetryMovement,
  } = usePlatform();
  const viewport = useViewport();

  const initialTarget =
    typeof window !== 'undefined'
      ? resolveRouteTargetFromLocation(window.location.pathname, window.location.search)
      : null;

  const [route, setRoute] = useState<AppRoute>(() => {
    const resolved = initialTarget?.route || 'welcome';
    if (resolved === 'desktop-app' && isNativeAppEnvironment()) {
      return 'welcome';
    }
    return resolved;
  });
  const [lastBrowseRoute, setLastBrowseRoute] = useState<AppRoute>('welcome');
  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    () => initialTarget?.courseId || ''
  );
  const [selectedMasterclassId, setSelectedMasterclassId] = useState<string | null>(
    () => initialTarget?.masterclassId || null
  );
  const [selectedLessonId, setSelectedLessonId] = useState<string | undefined>(undefined);
  const [selectedCreatorId, setSelectedCreatorId] = useState<string>(
    () => initialTarget?.creatorId || ''
  );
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

  // Support browser back/forward history across clean web paths and dynamic course/masterclass/creator URLs
  useEffect(() => {
    if (!window.location.protocol.startsWith('http')) return;
    const onPopState = () => {
      const matched = resolveRouteTargetFromLocation(
        window.location.pathname,
        window.location.search
      );
      if (!matched) return;
      if (matched.courseId) setSelectedCourseId(matched.courseId);
      if (matched.masterclassId) setSelectedMasterclassId(matched.masterclassId);
      if (matched.creatorId) setSelectedCreatorId(matched.creatorId);
      setRoute(
        matched.route === 'desktop-app' && isNativeAppEnvironment() ? 'welcome' : matched.route
      );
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
        setSearchOpen((prev) => !prev);
      } else if (
        isElectronEnvironment() &&
        (((e.metaKey || e.ctrlKey) &&
          !e.shiftKey &&
          !e.altKey &&
          e.key.toLowerCase() === 'r') ||
          (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.key === 'F5'))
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
      if (cmd === 'open-search') setSearchOpen(true);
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
    } else if (
      (route === 'masterclasses' || route === 'masterclass-details') &&
      selectedMasterclassId
    ) {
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

  // Dynamic route-aware SEO meta tags & Schema.org JSON-LD (canonical defaults to https://skilliq1337.online)
  useEffect(() => {
    let customTitle: string | undefined;
    let customDescription: string | undefined;
    let canonicalPath: string | undefined;
    let imageUrl: string | undefined;
    let ogType: 'website' | 'article' | 'video.other' | 'profile' = 'website';
    let jsonLd: Record<string, unknown> | null = null;

    if ((route === 'course-details' || route === 'learning-player') && selectedCourseId) {
      const course = courses.find((c) => c.id === selectedCourseId);
      const isProj = course ? isProjectCourse(course) : false;
      canonicalPath = getPathForCourse(selectedCourseId, isProj);
      if (course) {
        customTitle = `${course.title} — SKILLIQ`;
        customDescription =
          course.description?.trim().slice(0, 155) ||
          `Learn ${course.title} by ${course.channelName} with ${course.lessonCount} sequential lessons and a verified certificate on SKILLIQ.`;
        imageUrl = course.thumbnailUrl;
        ogType = 'article';
        jsonLd = {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'Course',
              name: course.title,
              description: customDescription,
              url: `https://skilliq1337.online${canonicalPath}`,
              image: course.thumbnailUrl || undefined,
              inLanguage: course.language || 'en',
              provider: {
                '@type': 'EducationalOrganization',
                name: 'SKILLIQ',
                sameAs: 'https://skilliq1337.online/',
              },
              instructor: {
                '@type': 'Person',
                name: course.channelName,
                url: `https://skilliq1337.online${getPathForCreator(course.channelId)}`,
              },
              hasCourseInstance: {
                '@type': 'CourseInstance',
                courseMode: 'online',
                courseWorkload: `PT${Math.max(1, Math.round((course.totalDurationSeconds || 3600) / 60))}M`,
              },
              offers: {
                '@type': 'Offer',
                price: '0',
                priceCurrency: 'USD',
                category: 'Free',
              },
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                {
                  '@type': 'ListItem',
                  position: 1,
                  name: 'SKILLIQ',
                  item: 'https://skilliq1337.online/',
                },
                {
                  '@type': 'ListItem',
                  position: 2,
                  name: isProj ? 'Projects' : 'Courses',
                  item: `https://skilliq1337.online/${isProj ? 'projects' : 'courses'}`,
                },
                {
                  '@type': 'ListItem',
                  position: 3,
                  name: course.title,
                  item: `https://skilliq1337.online${canonicalPath}`,
                },
              ],
            },
          ],
        };
      }
    } else if (
      (route === 'masterclasses' || route === 'masterclass-details') &&
      selectedMasterclassId
    ) {
      const mc = masterclasses.find((m) => m.id === selectedMasterclassId);
      canonicalPath = getPathForMasterclass(selectedMasterclassId);
      if (mc) {
        customTitle = `${mc.title} — SKILLIQ Masterclass`;
        customDescription =
          mc.description?.trim().slice(0, 155) ||
          `Watch ${mc.title} by ${mc.channelName} on SKILLIQ Masterclasses.`;
        imageUrl = mc.thumbnailUrl;
        ogType = 'video.other';
        jsonLd = {
          '@context': 'https://schema.org',
          '@type': 'VideoObject',
          name: mc.title,
          description: customDescription,
          thumbnailUrl: mc.thumbnailUrl || undefined,
          uploadDate: mc.createdAt || undefined,
          duration: `PT${Math.max(1, Math.round((mc.durationSeconds || 60) / 60))}M`,
          embedUrl: mc.videoId ? `https://www.youtube.com/embed/${mc.videoId}` : undefined,
          author: {
            '@type': 'Person',
            name: mc.channelName,
            url: `https://skilliq1337.online${getPathForCreator(mc.channelId)}`,
          },
        };
      }
    } else if (route === 'creator' && selectedCreatorId) {
      const cr = creators.find((c) => c.channelId === selectedCreatorId);
      canonicalPath = getPathForCreator(selectedCreatorId);
      if (cr) {
        customTitle = `${cr.channelName} — Original YouTube Creator | SKILLIQ`;
        customDescription =
          cr.description?.trim().slice(0, 155) ||
          `Explore structured courses, hands-on projects, and masterclasses by ${cr.channelName} on SKILLIQ.`;
        imageUrl = cr.thumbnailUrl;
        ogType = 'profile';
        jsonLd = {
          '@context': 'https://schema.org',
          '@type': 'Person',
          name: cr.channelName,
          description: customDescription,
          image: cr.thumbnailUrl || undefined,
          url: `https://skilliq1337.online${canonicalPath}`,
          sameAs: cr.channelUrl ? [cr.channelUrl] : undefined,
        };
      }
    }

    const meta = resolveSeoMeta({
      route,
      canonicalPath,
      customTitle,
      customDescription,
      imageUrl,
      ogType,
      jsonLd,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
    applyDocumentSeo(meta);
  }, [courses, masterclasses, creators, route, selectedCourseId, selectedMasterclassId, selectedCreatorId]);

  const navigate = (nextRoute: AppRoute, options?: { preserveTaxonomy?: boolean }) => {
    const safeRoute: AppRoute =
      nextRoute === 'desktop-app' && isNativeAppEnvironment() ? 'welcome' : nextRoute;
    if (
      safeRoute !== 'course-details' &&
      safeRoute !== 'masterclass-details' &&
      safeRoute !== 'creator' &&
      safeRoute !== 'learning-player' &&
      !isPublicInfoRoute(safeRoute)
    ) {
      setLastBrowseRoute(safeRoute);
    }
    if (safeRoute !== 'masterclasses' && safeRoute !== 'masterclass-details') {
      setSelectedMasterclassId(null);
    }
    if (!options?.preserveTaxonomy) {
      setSelectedTaxonomyFilter(null);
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
      route !== 'masterclass-details' &&
      route !== 'creator' &&
      route !== 'learning-player'
    ) {
      setLastBrowseRoute(route);
    }
    setSelectedCourseId(courseId);
    if (window.location.protocol.startsWith('http')) {
      const course = courses.find((c) => c.id === courseId);
      const nextPath = getPathForCourse(courseId, course ? isProjectCourse(course) : false);
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setRoute('course-details');
  };

  const openMasterclass = (masterclassId: string) => {
    if (
      route !== 'course-details' &&
      route !== 'masterclass-details' &&
      route !== 'creator' &&
      route !== 'learning-player'
    ) {
      setLastBrowseRoute(route);
    }
    setSelectedMasterclassId(masterclassId);
    if (window.location.protocol.startsWith('http')) {
      const nextPath = getPathForMasterclass(masterclassId);
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setRoute('masterclass-details');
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
    if (window.location.protocol.startsWith('http')) {
      const nextPath = getPathForCreator(channelId);
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setRoute('creator');
  };

  const handleSelectTaxonomyCategory = (
    categoryId: string,
    targetRoute: 'explore' | 'projects' | 'masterclasses' = 'explore'
  ) => {
    setSelectedTaxonomyFilter({ categoryId, nonce: Date.now() });
    navigate(targetRoute, { preserveTaxonomy: true });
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
    route === 'masterclass-details' ||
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
          onOpenSearch={!isPublicInfoRoute(route) ? () => setSearchOpen(true) : undefined}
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
          <Suspense fallback={<RouteLoadingFallback />}>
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
              onOpenMasterclass={openMasterclass}
              onOpenCreator={openCreator}
              initialCategoryFilter={selectedTaxonomyFilter}
            />
          )}

          {route === 'masterclass-details' && selectedMasterclassId && (
            <MasterclassDetailsView
              masterclassId={selectedMasterclassId}
              onBack={() =>
                navigate(
                  lastBrowseRoute === 'masterclass-details' ? 'masterclasses' : lastBrowseRoute
                )
              }
              onOpenMasterclass={openMasterclass}
              onOpenCreator={openCreator}
              onRequireLogin={() => setRoute('login')}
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
              onOpenMasterclass={openMasterclass}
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

          {(route === 'privacy' ||
            route === 'terms' ||
            route === 'cookies' ||
            route === 'accessibility') && (
            <LegalPolicyPage
              kind={route}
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
          </Suspense>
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

        {searchOpen && (
          <Suspense fallback={null}>
            <SearchCommandModal
              open={searchOpen}
              onClose={() => setSearchOpen(false)}
              onOpenCourse={openCourse}
              onOpenMasterclass={openMasterclass}
              onOpenCreator={openCreator}
              onOpenMasterclasses={() => navigate('masterclasses')}
              onSelectCategory={handleSelectTaxonomyCategory}
              onNavigate={navigate}
            />
          </Suspense>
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
          onOpenMasterclass={openMasterclass}
          onOpenCreator={openCreator}
          onOpenSearch={isPublicShowcaseRoute ? () => setSearchOpen(true) : undefined}
          onSelectTaxonomyCategory={handleSelectTaxonomyCategory}
          hasMobileBottomBar={showMobileBottomBar && isPublicShowcaseRoute}
        />
        {isPublicShowcaseRoute && searchOpen && (
          <Suspense fallback={null}>
            <SearchCommandModal
              open={searchOpen}
              onClose={() => setSearchOpen(false)}
              onOpenCourse={openCourse}
              onOpenMasterclass={openMasterclass}
              onOpenCreator={openCreator}
              onOpenMasterclasses={() => navigate('masterclasses')}
              onSelectCategory={handleSelectTaxonomyCategory}
              onNavigate={navigate}
            />
          </Suspense>
        )}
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

          <Suspense fallback={<RouteLoadingFallback />}>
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
          </Suspense>
        </div>
      </main>

      {showMobileBottomBar && (
        <MobileBottomNav
          activeRoute={route}
          onNavigate={navigate}
          onOpenMenu={() => setMobileSidebarOpen(true)}
        />
      )}

      {searchOpen && (
        <Suspense fallback={null}>
          <SearchCommandModal
            open={searchOpen}
            onClose={() => setSearchOpen(false)}
            onOpenCourse={openCourse}
            onOpenMasterclass={openMasterclass}
            onOpenCreator={openCreator}
            onOpenMasterclasses={() => navigate('masterclasses')}
            onSelectCategory={handleSelectTaxonomyCategory}
            onNavigate={navigate}
          />
        </Suspense>
      )}
    </div>
  );
}

function InitialBootOverlay() {
  const { isAuthReady } = useAuth();
  const [skippedAfterReload] = useState<boolean>(() => wasRecentlyReloaded());
  const [minElapsed, setMinElapsed] = useState<boolean>(() => skippedAfterReload);

  useEffect(() => {
    if (skippedAfterReload) return;
    const timer = window.setTimeout(() => {
      setMinElapsed(true);
    }, MIN_RELOAD_DISPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [skippedAfterReload]);

  if (skippedAfterReload) {
    return null;
  }

  return (
    <AnimatePresence>
      {(!isAuthReady || !minElapsed) && (
        <AppBootLoader key="initial-boot-loader" mode="boot" />
      )}
    </AnimatePresence>
  );
}

export default function App() {
  const isMobileAuthBridge =
    typeof window !== 'undefined' && window.location.pathname === '/mobile-auth';

  if (isMobileAuthBridge) {
    return (
      <ErrorBoundary>
        <Suspense
          fallback={
            <div className="min-h-screen bg-[#060913] flex items-center justify-center text-slate-400 text-sm">
              Loading Google Sign-In...
            </div>
          }
        >
          <MobileAuthBridgePage />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <I18nProvider>
          <AuthProvider>
            <PlatformProvider>
              <SkillIqShell />
              <InitialBootOverlay />
              {isElectronEnvironment() && (
                <Suspense fallback={null}>
                  <DesktopWelcomeOnboarding
                    onGoHome={() => window.dispatchEvent(new CustomEvent('skilliq:open-home'))}
                  />
                </Suspense>
              )}
              {isElectronEnvironment() && (
                <Suspense fallback={null}>
                  <UpdateWhatsNewSystem />
                </Suspense>
              )}
              <DesktopReloadOverlay />
              <SlowCustomCursor />
            </PlatformProvider>
          </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
