import type { AppRoute } from './types.ts';

export const PUBLIC_INFO_ROUTES = [
  'about',
  'copyright',
  'privacy',
  'terms',
  'cookies',
  'accessibility',
  'contact',
  'help-desk',
  'creator-program',
  'desktop-app',
] as const satisfies readonly AppRoute[];

export type PublicInfoRoute = (typeof PUBLIC_INFO_ROUTES)[number];

export interface ResolvedRouteTarget {
  route: AppRoute;
  courseId?: string;
  masterclassId?: string;
  creatorId?: string;
  verifyId?: string;
}

const PATH_TO_ROUTE: Record<string, AppRoute> = {
  '/': 'welcome',
  '/about': 'about',
  '/copyright': 'copyright',
  '/dmca': 'copyright',
  '/privacy': 'privacy',
  '/privacy-policy': 'privacy',
  '/terms': 'terms',
  '/terms-of-service': 'terms',
  '/cookies': 'cookies',
  '/cookie-policy': 'cookies',
  '/accessibility': 'accessibility',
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
  privacy: '/privacy',
  terms: '/terms',
  cookies: '/cookies',
  accessibility: '/accessibility',
  contact: '/contact',
  'help-desk': '/support',
  'creator-program': '/creator',
  'desktop-app': '/download',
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
    route === 'masterclass-details' ||
    route === 'course-details' ||
    route === 'creator' ||
    isPublicInfoRoute(route)
  );
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment).trim();
  } catch {
    return segment.trim();
  }
}

export function resolveRouteTargetFromLocation(
  pathname: string,
  search = ''
): ResolvedRouteTarget | null {
  try {
    const params = new URLSearchParams(search);
    const verify = params.get('verify');
    if (verify) {
      return { route: 'verify-certificate', verifyId: verify };
    }
  } catch {
    // ignore malformed query strings
  }

  const rawPath = (pathname || '/').trim().replace(/\/+$/, '') || '/';
  const lower = rawPath.toLowerCase();

  const exact = PATH_TO_ROUTE[lower];
  if (exact) return { route: exact };

  // Dynamic crawlable entity URLs: /courses/:id, /projects/:id, /masterclasses/:id, /creators/:channelId
  const segments = rawPath.split('/').filter(Boolean);
  if (segments.length === 2) {
    const [section, rawId] = segments;
    const id = decodeSegment(rawId);
    if (id) {
      const key = section.toLowerCase();
      if (key === 'courses' || key === 'projects') {
        return { route: 'course-details', courseId: id };
      }
      if (key === 'masterclasses') {
        return { route: 'masterclass-details', masterclassId: id };
      }
      if (key === 'creators') {
        return { route: 'creator', creatorId: id };
      }
    }
  }

  return null;
}

export function resolveRouteFromLocation(pathname: string, search = ''): AppRoute | null {
  return resolveRouteTargetFromLocation(pathname, search)?.route || null;
}

export function getPathForRoute(route: AppRoute): string | null {
  return ROUTE_TO_PATH[route] || null;
}

export function getPathForCourse(courseId: string, isProject = false): string {
  return `/${isProject ? 'projects' : 'courses'}/${encodeURIComponent(courseId)}`;
}

export function getPathForMasterclass(masterclassId: string): string {
  return `/masterclasses/${encodeURIComponent(masterclassId)}`;
}

export function getPathForCreator(channelId: string): string {
  return `/creators/${encodeURIComponent(channelId)}`;
}
