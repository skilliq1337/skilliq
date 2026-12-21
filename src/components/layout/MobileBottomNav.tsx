import React from 'react';
import {
  Compass,
  FolderGit2,
  Home,
  LayoutDashboard,
  LogIn,
  Menu,
  PlaySquare,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import type { AppRoute } from '../../shared/types.ts';

interface MobileBottomNavProps {
  activeRoute: AppRoute;
  activeCourseIsProject?: boolean;
  onNavigate: (route: AppRoute) => void;
  onOpenMenu?: () => void;
}

export function MobileBottomNav({
  activeRoute,
  activeCourseIsProject = false,
  onNavigate,
  onOpenMenu,
}: MobileBottomNavProps) {
  const { t } = useI18n();
  const { firebaseUser } = useAuth();

  const items: Array<{
    key: string;
    label: string;
    icon: React.ReactNode;
    active: boolean;
    onPress: () => void;
  }> = firebaseUser
    ? [
        {
          key: 'dashboard',
          label: t.nav.dashboard,
          icon: <LayoutDashboard className="w-[18px] h-[18px]" />,
          active: activeRoute === 'dashboard',
          onPress: () => onNavigate('dashboard'),
        },
        {
          key: 'explore',
          label: t.nav.courses,
          icon: <Compass className="w-[18px] h-[18px]" />,
          active:
            activeRoute === 'explore' ||
            activeRoute === 'categories' ||
            (activeRoute === 'course-details' && !activeCourseIsProject),
          onPress: () => onNavigate('explore'),
        },
        {
          key: 'projects',
          label: t.nav.projects,
          icon: <FolderGit2 className="w-[18px] h-[18px]" />,
          active:
            activeRoute === 'projects' ||
            (activeRoute === 'course-details' && activeCourseIsProject),
          onPress: () => onNavigate('projects'),
        },
        {
          key: 'masterclasses',
          label: t.nav.masterclasses,
          icon: <PlaySquare className="w-[18px] h-[18px]" />,
          active: activeRoute === 'masterclasses' || activeRoute === 'masterclass-details',
          onPress: () => onNavigate('masterclasses'),
        },
        {
          key: 'menu',
          label: t.nav.account,
          icon: <Menu className="w-[18px] h-[18px]" />,
          active:
            activeRoute === 'my-learning' ||
            activeRoute === 'certificates' ||
            activeRoute === 'bookmarks' ||
            activeRoute === 'history' ||
            activeRoute === 'achievements' ||
            activeRoute === 'notifications' ||
            activeRoute === 'community' ||
            activeRoute === 'support' ||
            activeRoute === 'profile' ||
            activeRoute === 'settings' ||
            activeRoute === 'admin',
          onPress: () => (onOpenMenu ? onOpenMenu() : onNavigate('profile')),
        },
      ]
    : [
        {
          key: 'welcome',
          label: t.nav.home,
          icon: <Home className="w-[18px] h-[18px]" />,
          active: activeRoute === 'welcome' || activeRoute === 'verify-certificate',
          onPress: () => onNavigate('welcome'),
        },
        {
          key: 'explore',
          label: t.nav.courses,
          icon: <Compass className="w-[18px] h-[18px]" />,
          active:
            activeRoute === 'explore' ||
            activeRoute === 'categories' ||
            (activeRoute === 'course-details' && !activeCourseIsProject),
          onPress: () => onNavigate('explore'),
        },
        {
          key: 'projects',
          label: t.nav.projects,
          icon: <FolderGit2 className="w-[18px] h-[18px]" />,
          active:
            activeRoute === 'projects' ||
            (activeRoute === 'course-details' && activeCourseIsProject),
          onPress: () => onNavigate('projects'),
        },
        {
          key: 'masterclasses',
          label: t.nav.masterclasses,
          icon: <PlaySquare className="w-[18px] h-[18px]" />,
          active: activeRoute === 'masterclasses' || activeRoute === 'masterclass-details',
          onPress: () => onNavigate('masterclasses'),
        },
        {
          key: 'login',
          label: t.nav.signIn,
          icon: <LogIn className="w-[18px] h-[18px]" />,
          active: activeRoute === 'login' || activeRoute === 'register',
          onPress: () => onNavigate('login'),
        },
      ];

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200/85 dark:border-slate-800/85 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className={`grid ${items.length === 4 ? 'grid-cols-4' : 'grid-cols-5'} h-[58px]`}>
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={item.onPress}
            aria-current={item.active ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 px-1 transition-colors min-w-0 ${
              item.active
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {item.active && (
              <span
                aria-hidden="true"
                className="absolute top-0 w-7 h-[2.5px] rounded-b-full bg-blue-600 dark:bg-blue-400"
              />
            )}
            <span className="shrink-0">{item.icon}</span>
            <span className="text-[10px] font-medium truncate max-w-full leading-tight">
              {item.label}
            </span>
          </button>
        ))}
      </div>
    </nav>
  );
}
