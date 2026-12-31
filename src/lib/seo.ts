import { getPathForRoute, isGuestAllowedRoute } from '../shared/routes.ts';
import type { AppRoute } from '../shared/types.ts';

export const PRIMARY_SITE_ORIGIN = 'https://skilliq1337.online';
export const DEFAULT_OG_IMAGE_URL = `${PRIMARY_SITE_ORIGIN}/img/og-image.jpg`;

export interface RouteSeoMeta {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  ogType?: 'website' | 'article' | 'video.other' | 'profile';
  imageUrl?: string;
  jsonLd?: Record<string, unknown> | null;
}

const DEFAULT_DESCRIPTION =
  'Transform curated playlists and masterclasses into sequential courses with progress tracking, smart notes, XP, and verified certificates on SKILLIQ.';

const ROUTE_META: Partial<Record<AppRoute, { title: string; description: string }>> = {
  welcome: {
    title: 'SKILLIQ — Structured Courses & Verified Certificates',
    description: DEFAULT_DESCRIPTION,
  },
  explore: {
    title: 'Explore Courses — SKILLIQ',
    description:
      'Browse structured multi-lesson courses organized by skill track and language, with sequential progress tracking and certificates on SKILLIQ.',
  },
  categories: {
    title: 'Course Categories — SKILLIQ',
    description:
      'Discover curated learning tracks organized by category on SKILLIQ and start a sequential path toward a verified certificate.',
  },
  projects: {
    title: 'Hands-On Projects — SKILLIQ',
    description:
      'Build real-world guided projects through structured video playlists, track every milestone, and earn project certificates on SKILLIQ.',
  },
  masterclasses: {
    title: 'Masterclasses — SKILLIQ',
    description:
      'Watch deep-dive masterclasses from trusted educators and creators inside a distraction-free learning workspace on SKILLIQ.',
  },
  'masterclass-details': {
    title: 'Masterclass — SKILLIQ',
    description:
      'Watch a deep-dive masterclass lecture with full creator attribution, metrics, and community comments on SKILLIQ.',
  },
  'course-details': {
    title: 'Course Details — SKILLIQ',
    description:
      'Follow a structured sequential video course with progress tracking, smart notes, and verified certificates on SKILLIQ.',
  },
  creator: {
    title: 'Original YouTube Creator — SKILLIQ',
    description:
      'Explore structured courses, hands-on projects, and masterclasses curated from this verified YouTube educator on SKILLIQ.',
  },
  'desktop-app': {
    title: 'Download SKILLIQ — Windows, macOS, Linux & Android',
    description:
      'Download SKILLIQ for Windows, macOS (Apple Silicon & Intel), Linux (AppImage & .deb), and Android (APK) with progress sync and verified checksums.',
  },
  'verify-certificate': {
    title: 'Verify Certificate — SKILLIQ',
    description:
      'Instantly verify the authenticity of any SKILLIQ course or project certificate by its unique verification ID.',
  },
  about: {
    title: 'About SKILLIQ — Structured Digital Learning',
    description:
      'Learn how SKILLIQ turns open educational video playlists into structured courses, practical projects, and verifiable certificates.',
  },
  'creator-program': {
    title: 'Creator Program — SKILLIQ',
    description:
      'Partner with SKILLIQ to structure your educational playlists into sequential courses while keeping full attribution and creator credit.',
  },
  'help-desk': {
    title: 'Help Desk & Support — SKILLIQ',
    description:
      'Find answers about courses, certificates, offline desktop mode, and account settings in the SKILLIQ Help Desk.',
  },
  contact: {
    title: 'Contact SKILLIQ',
    description:
      'Reach the SKILLIQ team for creator partnerships, copyright inquiries, technical help, or general questions.',
  },
  copyright: {
    title: 'Copyright & Attribution Policy — SKILLIQ',
    description:
      'Review SKILLIQ content attribution, creator rights, and copyright takedown policies.',
  },
  privacy: {
    title: 'Privacy Policy — SKILLIQ',
    description:
      'Read how SKILLIQ collects, protects, and deletes account data, learning records, offline caches, and YouTube API metadata.',
  },
  terms: {
    title: 'Terms of Service — SKILLIQ',
    description:
      'Review the Terms of Service governing SKILLIQ courses, projects, masterclasses, certificates, community conduct, and desktop software.',
  },
  cookies: {
    title: 'Cookie & Local Storage Policy — SKILLIQ',
    description:
      'Learn how SKILLIQ uses essential authentication storage, theme/language preferences, offline caches, and embedded YouTube player cookies.',
  },
  accessibility: {
    title: 'Accessibility Statement — SKILLIQ',
    description:
      'Learn about SKILLIQ accessibility standards including keyboard navigation, contrast, captions, RTL Arabic layout, and reduced motion.',
  },
  'my-learning': {
    title: 'My Learning — SKILLIQ',
    description: 'Resume enrolled courses and track completed lessons inside your SKILLIQ workspace.',
  },
  bookmarks: {
    title: 'Saved Bookmarks — SKILLIQ',
    description: 'Access your bookmarked courses, projects, and masterclasses on SKILLIQ.',
  },
  achievements: {
    title: 'Learning Achievements — SKILLIQ',
    description: 'Track XP milestones, badges, streaks, and feature unlocks on SKILLIQ.',
  },
  certificates: {
    title: 'My Certificates — SKILLIQ',
    description: 'View, download, and share your verified SKILLIQ completion certificates.',
  },
  community: {
    title: 'Learners Community — SKILLIQ',
    description: 'Connect with learners, view public progress showcases, and join study groups on SKILLIQ.',
  },
  dashboard: {
    title: 'Dashboard — SKILLIQ',
    description: 'Overview of your learning streaks, active courses, saved bookmarks, and XP progress.',
  },
  login: {
    title: 'Sign In — SKILLIQ',
    description: 'Sign in to your SKILLIQ account to continue learning and sync your progress.',
  },
  register: {
    title: 'Create Account — SKILLIQ',
    description: 'Create a free SKILLIQ account to track courses, earn XP, and collect verified certificates.',
  },
};

export function resolveSeoMeta(params: {
  route: AppRoute;
  canonicalPath?: string;
  customTitle?: string;
  customDescription?: string;
  imageUrl?: string;
  ogType?: RouteSeoMeta['ogType'];
  jsonLd?: Record<string, unknown> | null;
  origin?: string;
}): RouteSeoMeta {
  const {
    route,
    canonicalPath,
    customTitle,
    customDescription,
    imageUrl,
    ogType,
    jsonLd,
    origin,
  } = params;
  const base = ROUTE_META[route];
  const rawPath = canonicalPath || getPathForRoute(route) || '/';
  const normalizedPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const isCanonicalCustomDomain =
    !origin || origin.includes('skilliq1337.online') || origin.includes('vercel.app');
  const canonicalOrigin = isCanonicalCustomDomain ? PRIMARY_SITE_ORIGIN : origin;
  const canonicalUrl = `${canonicalOrigin}${normalizedPath === '/' ? '/' : normalizedPath}`;
  const isIndexable =
    isGuestAllowedRoute(route) &&
    route !== 'login' &&
    route !== 'register' &&
    route !== 'forgot-password';

  return {
    title: customTitle || base?.title || 'SKILLIQ — Structured Courses & Verified Certificates',
    description: customDescription || base?.description || DEFAULT_DESCRIPTION,
    canonicalUrl,
    robots: isIndexable
      ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
      : 'noindex, nofollow',
    ogType: ogType || 'website',
    imageUrl:
      imageUrl && /^https?:\/\//i.test(imageUrl) ? imageUrl : DEFAULT_OG_IMAGE_URL,
    jsonLd: jsonLd || null,
  };
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

const DYNAMIC_JSON_LD_ID = 'skilliq-dynamic-jsonld';

function upsertDynamicJsonLd(data: Record<string, unknown> | null | undefined): void {
  const existing = document.getElementById(DYNAMIC_JSON_LD_ID);
  if (!data) {
    existing?.remove();
    return;
  }
  const script =
    existing instanceof HTMLScriptElement
      ? existing
      : (() => {
          const el = document.createElement('script');
          el.id = DYNAMIC_JSON_LD_ID;
          el.type = 'application/ld+json';
          document.head.appendChild(el);
          return el;
        })();
  script.textContent = JSON.stringify(data);
}

export function applyDocumentSeo(meta: RouteSeoMeta): void {
  if (typeof document === 'undefined') return;
  document.title = meta.title;
  upsertCanonical(meta.canonicalUrl);
  upsertMeta('name', 'description', meta.description);
  upsertMeta('name', 'robots', meta.robots);
  upsertMeta('property', 'og:type', meta.ogType || 'website');
  upsertMeta('property', 'og:title', meta.title);
  upsertMeta('property', 'og:description', meta.description);
  upsertMeta('property', 'og:url', meta.canonicalUrl);
  upsertMeta('property', 'og:image', meta.imageUrl || DEFAULT_OG_IMAGE_URL);
  upsertMeta('property', 'og:image:alt', meta.title);
  upsertMeta('name', 'twitter:url', meta.canonicalUrl);
  upsertMeta('name', 'twitter:title', meta.title);
  upsertMeta('name', 'twitter:description', meta.description);
  upsertMeta('name', 'twitter:image', meta.imageUrl || DEFAULT_OG_IMAGE_URL);
  upsertMeta('name', 'twitter:image:alt', meta.title);
  upsertDynamicJsonLd(meta.jsonLd);
}
