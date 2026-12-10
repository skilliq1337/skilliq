import type { AppRoute } from './types.ts';

export const PUBLIC_INFO_ROUTES = [
  'about',
  'copyright',
  'contact',
  'help-desk',
  'creator-program',
  'desktop-app',
] as const satisfies readonly AppRoute[];

export type PublicInfoRoute = (typeof PUBLIC_INFO_ROUTES)[number];

const PATH_TO_ROUTE: Record<string, AppRoute> = {
  '/': 'welcome',
  '/about': 'about',
  '/copyright': 'copyright',
  '/contact': 'contact',
  '/support': 'help-desk',
  '/help-desk': 'help-desk',
  '/creator': 'creator-program',
  '/creator-program': 'creator-program',
  '/desktop': 'desktop-app',
  '/download': 'desktop-app',
  '/courses': 'explore',
  '/projects': 'projects',
  '/masterclasses': 'masterclasses',
  '/verify': 'verify-certificate',
};

const ROUTE_TO_PATH: Partial<Record<AppRoute, string>> = {
  welcome: '/',
  about: '/about',
  copyright: '/copyright',
  contact: '/contact',
  'help-desk': '/support',
  'creator-program': '/creator',
  'desktop-app': '/desktop',
  explore: '/courses',
  projects: '/projects',
  masterclasses: '/masterclasses',
  'verify-certificate': '/verify',
};

export function isPublicInfoRoute(route: AppRoute): route is PublicInfoRoute {
  return (PUBLIC_INFO_ROUTES as readonly string[]).includes(route);
}

export function isGuestAllowedRoute(route: AppRoute): boolean {
  return (
    route === 'welcome' ||
    route === 'login' ||
    route === 'register' ||
    route === 'forgot-password' ||
    route === 'verify-certificate' ||
    route === 'explore' ||
    route === 'categories' ||
    route === 'projects' ||
    route === 'masterclasses' ||
    route === 'course-details' ||
    route === 'creator' ||
    isPublicInfoRoute(route)
  );
}

export function resolveRouteFromLocation(pathname: string, search = ''): AppRoute | null {
  try {
    const params = new URLSearchParams(search);
    if (params.get('verify')) {
      return 'verify-certificate';
    }
  } catch {
    // ignore malformed query strings
  }

  const normalized = (pathname || '/').trim().toLowerCase().replace(/\/+$/, '') || '/';
  return PATH_TO_ROUTE[normalized] || null;
}

export function getPathForRoute(route: AppRoute): string | null {
  return ROUTE_TO_PATH[route] || null;
}
