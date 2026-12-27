import type {
  Category,
  CategorySection,
  Certificate,
  ClientOs,
  ClientType,
  Enrollment,
  PlatformKey,
  PlatformUsageSnapshot,
  PublishStatus,
  UserAccount,
  UserProfile,
  UserRole,
  UserTelemetry,
} from './types.ts';
import { compareSemver, parseSemver } from './versioning.ts';

export interface ClientEnvInput {
  isElectron: boolean;
  platform?: string;
  userAgent?: string;
  userAgentPlatform?: string;
  appVersion: string;
}

export interface DetectedClientEnv {
  os: ClientOs;
  clientType: ClientType;
  appVersion: string;
  platformRaw: string;
}

export function detectClientEnvironment(input: ClientEnvInput): DetectedClientEnv {
  const clientType: ClientType = input.isElectron ? 'desktop' : 'web';
  const raw = (
    input.platform ||
    input.userAgentPlatform ||
    input.userAgent ||
    'unknown'
  ).slice(0, 80);
  const probe = `${input.platform || ''} ${input.userAgentPlatform || ''} ${input.userAgent || ''}`.toLowerCase();

  let os: ClientOs = 'other';
  if (probe.includes('android')) {
    os = 'android';
  } else if (probe.includes('iphone') || probe.includes('ipad') || probe.includes('ipod') || probe.includes('ios')) {
    os = 'ios';
  } else if (probe.includes('win32') || probe.includes('windows') || probe.includes('win64')) {
    os = 'windows';
  } else if (probe.includes('darwin') || probe.includes('macintosh') || probe.includes('macintel') || probe.includes('macos') || probe.includes('mac os')) {
    os = 'macos';
  } else if (probe.includes('linux') || probe.includes('x11')) {
    os = 'linux';
  }

  return {
    os,
    clientType,
    appVersion: (input.appVersion || 'unknown').slice(0, 32),
    platformRaw: raw || 'unknown',
  };
}

export interface PlatformTelemetrySummary {
  totalTrackedUsers: number;
  activeLast24h: number;
  activeLast7d: number;
  osCounts: Record<ClientOs, number>;
  clientCounts: Record<ClientType, number>;
  versionBreakdown: Array<{
    key: string;
    clientType: ClientType;
    appVersion: string;
    count: number;
  }>;
  totalStudySeconds: number;
  totalProjectStudySeconds: number;
}

export function summarizePlatformTelemetry(
  telemetries: UserTelemetry[],
  students: UserAccount[],
  nowMs: number = Date.now()
): PlatformTelemetrySummary {
  const osCounts: Record<ClientOs, number> = {
    windows: 0,
    linux: 0,
    macos: 0,
    android: 0,
    ios: 0,
    other: 0,
  };
  const clientCounts: Record<ClientType, number> = {
    desktop: 0,
    web: 0,
  };
  const versionMap = new Map<string, { clientType: ClientType; appVersion: string; count: number }>();

  let activeLast24h = 0;
  let activeLast7d = 0;
  let totalStudySeconds = 0;
  let totalProjectStudySeconds = 0;

  const dayMs = 24 * 60 * 60 * 1000;
  const knownUids = new Set(students.map((s) => s.uid));

  for (const item of telemetries) {
    if (knownUids.size > 0 && !knownUids.has(item.uid)) {
      // still count valid telemetry records if users slice hasn't loaded all yet
    }
    const osKey: ClientOs = item.os && osCounts[item.os] !== undefined ? item.os : 'other';
    osCounts[osKey] += 1;

    const cType: ClientType = item.clientType === 'desktop' ? 'desktop' : 'web';
    clientCounts[cType] += 1;

    const ver = (item.appVersion || 'unknown').trim() || 'unknown';
    const vKey = `${cType}:${ver}`;
    const prevV = versionMap.get(vKey);
    if (prevV) {
      prevV.count += 1;
    } else {
      versionMap.set(vKey, { clientType: cType, appVersion: ver, count: 1 });
    }

    const seenTs = Date.parse(item.lastSeenAt || item.updatedAt || '');
    if (Number.isFinite(seenTs)) {
      const diff = nowMs - seenTs;
      if (diff <= dayMs) activeLast24h += 1;
      if (diff <= 7 * dayMs) activeLast7d += 1;
    }

    totalStudySeconds += Math.max(0, Number(item.totalStudySeconds || 0));
    if (item.projectStudySeconds && typeof item.projectStudySeconds === 'object') {
      for (const entry of Object.values(item.projectStudySeconds)) {
        if (entry?.isProject) {
          totalProjectStudySeconds += Math.max(0, Number(entry.seconds || 0));
        }
      }
    }
  }

  const versionBreakdown = Array.from(versionMap.entries())
    .map(([key, val]) => ({ key, ...val }))
    .sort((a, b) => b.count - a.count);

  return {
    totalTrackedUsers: telemetries.length,
    activeLast24h,
    activeLast7d,
    osCounts,
    clientCounts,
    versionBreakdown,
    totalStudySeconds,
    totalProjectStudySeconds,
  };
}

export interface CategoryHierarchyTree {
  mainCategories: Category[];
  subCategoriesByParent: Record<string, Category[]>;
  orphanSubCategories: Category[];
}

export interface TaxonomyTreeNode {
  category: Category;
  depth: number;
  pathIds: string[];
  pathNames: string[];
  breadcrumb: string;
  children: TaxonomyTreeNode[];
}

export interface TaxonomyTreeResult {
  roots: TaxonomyTreeNode[];
  orphans: TaxonomyTreeNode[];
}

function sortCategoriesByOrderAndName(categories: Category[]): Category[] {
  return [...categories].sort((a, b) => {
    const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : 9999;
    const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : 9999;
    if (orderA !== orderB) return orderA - orderB;
    return a.name.localeCompare(b.name);
  });
}

export function buildTaxonomyTree(categories: Category[]): TaxonomyTreeResult {
  const sorted = sortCategoriesByOrderAndName(categories);
  const byId = new Map(sorted.map((c) => [c.id, c]));
  const childrenMap = new Map<string, Category[]>();
  const rootCats: Category[] = [];
  const orphanCats: Category[] = [];

  for (const cat of sorted) {
    if (!cat.parentId || cat.parentId === cat.id) {
      rootCats.push(cat);
    } else if (byId.has(cat.parentId)) {
      const list = childrenMap.get(cat.parentId) || [];
      list.push(cat);
      childrenMap.set(cat.parentId, list);
    } else {
      orphanCats.push(cat);
    }
  }

  const visited = new Set<string>();

  const buildNode = (
    cat: Category,
    depth: number,
    ancestorIds: string[],
    ancestorNames: string[]
  ): TaxonomyTreeNode => {
    visited.add(cat.id);
    const pathIds = [...ancestorIds, cat.id];
    const pathNames = [...ancestorNames, cat.name];
    const rawChildren = childrenMap.get(cat.id) || [];
    const children: TaxonomyTreeNode[] = [];

    for (const child of rawChildren) {
      if (visited.has(child.id)) continue;
      children.push(buildNode(child, depth + 1, pathIds, pathNames));
    }

    return {
      category: cat,
      depth,
      pathIds,
      pathNames,
      breadcrumb: pathNames.join(' → '),
      children,
    };
  };

  const roots = rootCats
    .filter((cat) => !visited.has(cat.id))
    .map((cat) => buildNode(cat, 0, [], []));

  const orphans = orphanCats
    .filter((cat) => !visited.has(cat.id))
    .map((cat) => buildNode(cat, 0, [], []));

  // Catch any disconnected cycles cleanly so no category is ever hidden
  for (const cat of sorted) {
    if (!visited.has(cat.id)) {
      orphans.push(buildNode(cat, 0, [], []));
    }
  }

  return { roots, orphans };
}

export function flattenTaxonomyTree(categories: Category[]): TaxonomyTreeNode[] {
  const { roots, orphans } = buildTaxonomyTree(categories);
  const flat: TaxonomyTreeNode[] = [];

  const visit = (nodes: TaxonomyTreeNode[]) => {
    for (const node of nodes) {
      flat.push(node);
      if (node.children.length > 0) {
        visit(node.children);
      }
    }
  };

  visit(roots);
  visit(orphans);
  return flat;
}

export function getCategoryBreadcrumb(
  categories: Category[],
  categoryId: string
): Category[] {
  if (!categoryId || categoryId === 'all') return [];
  const byId = new Map(categories.map((c) => [c.id, c]));
  const chain: Category[] = [];
  const seen = new Set<string>();
  let current = byId.get(categoryId);

  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    current =
      current.parentId && current.parentId !== current.id
        ? byId.get(current.parentId)
        : undefined;
  }

  return chain;
}

export function buildCategoryTree(categories: Category[]): CategoryHierarchyTree {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const mainCategories: Category[] = [];
  const subCategoriesByParent: Record<string, Category[]> = {};
  const orphanSubCategories: Category[] = [];

  const sorted = sortCategoriesByOrderAndName(categories);

  for (const cat of sorted) {
    if (!cat.parentId || cat.parentId === cat.id) {
      mainCategories.push(cat);
    } else if (byId.has(cat.parentId)) {
      if (!subCategoriesByParent[cat.parentId]) {
        subCategoriesByParent[cat.parentId] = [];
      }
      subCategoriesByParent[cat.parentId].push(cat);
    } else {
      orphanSubCategories.push(cat);
    }
  }

  return {
    mainCategories,
    subCategoriesByParent,
    orphanSubCategories,
  };
}

export function getCategoryWithDescendantIds(
  categories: Category[],
  categoryId: string
): Set<string> {
  const ids = new Set<string>();
  if (!categoryId || categoryId === 'all') return ids;
  ids.add(categoryId);

  let added = true;
  while (added) {
    added = false;
    for (const cat of categories) {
      if (cat.parentId && ids.has(cat.parentId) && !ids.has(cat.id)) {
        ids.add(cat.id);
        added = true;
      }
    }
  }
  return ids;
}

export function formatCategoryDisplayLabel(
  category: Category,
  categories: Category[],
  separator = ' / '
): string {
  const chain = getCategoryBreadcrumb(categories, category.id);
  if (chain.length > 0) {
    return chain.map((c) => c.name).join(separator);
  }
  if (!category.parentId) return category.name;
  const parent = categories.find((c) => c.id === category.parentId);
  return parent ? `${parent.name}${separator}${category.name}` : category.name;
}

export const ALL_CATEGORY_SECTIONS: CategorySection[] = [
  'courses',
  'projects',
  'masterclasses',
];

export function getCategorySections(category: Category): CategorySection[] {
  if (!Array.isArray(category.sections) || category.sections.length === 0) {
    return [...ALL_CATEGORY_SECTIONS];
  }
  const valid = category.sections.filter(
    (s): s is CategorySection =>
      s === 'courses' || s === 'projects' || s === 'masterclasses'
  );
  if (valid.length === 0) {
    return [...ALL_CATEGORY_SECTIONS];
  }
  return Array.from(new Set(valid));
}

export function categorySupportsSection(
  category: Category,
  section: CategorySection
): boolean {
  return getCategorySections(category).includes(section);
}

export function filterCategoriesForSection(
  categories: Category[],
  section: CategorySection,
  itemCategoryIds?: Iterable<string>
): Category[] {
  const scoped = categories.filter((c) => categorySupportsSection(c, section));
  if (!itemCategoryIds) {
    return scoped;
  }
  const directIds = new Set(itemCategoryIds);
  if (directIds.size === 0) {
    return [];
  }
  return scoped.filter((cat) => {
    const descendantIds = getCategoryWithDescendantIds(categories, cat.id);
    for (const id of descendantIds) {
      if (directIds.has(id)) return true;
    }
    return false;
  });
}

export const PRIMARY_ADMIN_EMAIL = 'skilliq1337@gmail.com';

export function isPrimaryAdminEmail(email?: string | null): boolean {
  return typeof email === 'string' && email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
}

export function canAssignUserRole(
  targetEmail: string | null | undefined,
  nextRole: UserRole
): { allowed: boolean; reason?: string } {
  const isOwner = isPrimaryAdminEmail(targetEmail);
  if (nextRole === 'admin') {
    return isOwner
      ? { allowed: true }
      : { allowed: false, reason: `Only ${PRIMARY_ADMIN_EMAIL} can hold the Admin role.` };
  }
  if (isOwner) {
    return { allowed: false, reason: `Primary Admin (${PRIMARY_ADMIN_EMAIL}) cannot be reassigned.` };
  }
  return { allowed: true };
}

export function canActorDirectPublish(role: UserRole): boolean {
  return role === 'admin';
}

export function resolveEffectiveSaveStatus(
  role: UserRole,
  requestedStatus: PublishStatus,
  requireAdminApprovalForPartners = true
): PublishStatus {
  if (role === 'admin') {
    return requestedStatus;
  }
  if (role === 'partner') {
    if (requestedStatus === 'draft') return 'draft';
    return requireAdminApprovalForPartners ? 'pending_review' : 'pending_review';
  }
  return 'draft';
}

export function formatStudySecondsCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours === 0) return `${mins}m`;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

const PLATFORM_META_MARKER = '||skq:';

export function encodePlatformMetadata(
  rawBase: string,
  platforms: Partial<Record<PlatformKey, PlatformUsageSnapshot>>
): string {
  const base = (rawBase || 'unknown').split(PLATFORM_META_MARKER)[0].trim().slice(0, 60) || 'unknown';
  const compact: Partial<Record<PlatformKey, { v: string; t: string; o?: ClientOs }>> = {};
  for (const key of ['web', 'desktop', 'android'] as const) {
    const snap = platforms[key];
    if (snap?.version) {
      compact[key] = {
        v: String(snap.version).slice(0, 24),
        t: String(snap.lastSeenAt || '').slice(0, 32),
        ...(snap.os ? { o: snap.os } : {}),
      };
    }
  }
  if (Object.keys(compact).length === 0) return base;
  return `${base}${PLATFORM_META_MARKER}${JSON.stringify(compact)}`;
}

export function decodePlatformMetadata(
  platformRaw?: string
): Partial<Record<PlatformKey, PlatformUsageSnapshot>> {
  if (!platformRaw || typeof platformRaw !== 'string') return {};
  const idx = platformRaw.indexOf(PLATFORM_META_MARKER);
  if (idx === -1) return {};
  const jsonText = platformRaw.slice(idx + PLATFORM_META_MARKER.length).trim();
  if (!jsonText) return {};
  try {
    const parsed = JSON.parse(jsonText) as Record<string, { v?: string; t?: string; o?: ClientOs }>;
    const out: Partial<Record<PlatformKey, PlatformUsageSnapshot>> = {};
    for (const key of ['web', 'desktop', 'android'] as const) {
      const entry = parsed?.[key];
      if (entry && typeof entry.v === 'string' && entry.v.trim()) {
        out[key] = {
          version: entry.v.trim().slice(0, 32),
          lastSeenAt: typeof entry.t === 'string' ? entry.t : '',
          ...(entry.o ? { os: entry.o } : {}),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function parseUserPlatforms(
  telemetry?: Partial<UserTelemetry> | null
): Partial<Record<PlatformKey, PlatformUsageSnapshot>> {
  if (!telemetry) return {};
  const merged: Partial<Record<PlatformKey, PlatformUsageSnapshot>> = {};

  const fromMeta = decodePlatformMetadata(telemetry.platformRaw);
  for (const key of ['web', 'desktop', 'android'] as const) {
    if (fromMeta[key]) merged[key] = fromMeta[key];
  }

  const fromField = telemetry.platformVersions;
  if (fromField && typeof fromField === 'object') {
    for (const key of ['web', 'desktop', 'android'] as const) {
      const entry = fromField[key];
      if (entry && typeof entry.version === 'string' && entry.version.trim()) {
        const existingTs = Date.parse(merged[key]?.lastSeenAt || '') || 0;
        const nextTs = Date.parse(entry.lastSeenAt || '') || 0;
        if (!merged[key] || nextTs >= existingTs) {
          merged[key] = {
            version: entry.version.trim().slice(0, 32),
            lastSeenAt: entry.lastSeenAt || merged[key]?.lastSeenAt || '',
            ...(entry.os ? { os: entry.os } : {}),
          };
        }
      }
    }
  }

  // Infer from legacy top-level fields if that platform isn't present yet
  const legacyVersion = (telemetry.appVersion || '').trim();
  const legacyTs = telemetry.lastSeenAt || telemetry.updatedAt || '';
  if (legacyVersion) {
    const inferredKey: PlatformKey =
      telemetry.clientType === 'desktop'
        ? 'desktop'
        : telemetry.os === 'android'
        ? 'android'
        : 'web';
    const existingTs = Date.parse(merged[inferredKey]?.lastSeenAt || '') || 0;
    const nextTs = Date.parse(legacyTs) || 0;
    if (!merged[inferredKey] || nextTs >= existingTs) {
      merged[inferredKey] = {
        version: legacyVersion,
        lastSeenAt: legacyTs || merged[inferredKey]?.lastSeenAt || '',
        ...(telemetry.os ? { os: telemetry.os } : {}),
      };
    }
  }

  return merged;
}

export function mergeUserPlatformSnapshot(
  existing: Partial<UserTelemetry> | null | undefined,
  platform: PlatformKey,
  version: string,
  nowIso: string,
  os?: ClientOs
): Partial<Record<PlatformKey, PlatformUsageSnapshot>> {
  const current = parseUserPlatforms(existing);
  return {
    ...current,
    [platform]: {
      version: (version || '1.0.0').trim().slice(0, 32),
      lastSeenAt: nowIso,
      ...(os ? { os } : {}),
    },
  };
}

export function isVersionOutdated(
  currentVersion: string | undefined | null,
  latestVersion: string | undefined | null
): boolean {
  if (!currentVersion || !latestVersion) return false;
  const cur = currentVersion.trim();
  const lat = latestVersion.trim();
  if (!cur || !lat || cur === lat) return false;
  const pCur = parseSemver(cur);
  const pLat = parseSemver(lat);
  if (pCur && pLat) {
    return compareSemver(pCur.normalized, pLat.normalized) < 0;
  }
  return cur.replace(/^v/i, '') !== lat.replace(/^v/i, '');
}

export interface SmartUserPlatformRow {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  language: string;
  platforms: Partial<Record<PlatformKey, PlatformUsageSnapshot>>;
  platformCount: number;
  isAllThree: boolean;
  isOutdatedDesktop: boolean;
  isOutdatedAndroid: boolean;
  isOutdated: boolean;
  lastSeenAt: string;
  lastSeenMs: number;
  isActive24h: boolean;
  isActive7d: boolean;
  isActive30d: boolean;
  totalStudySeconds: number;
  certificatesCount: number;
  currentRoute: string;
}

export interface SmartAnalyticsReport {
  platformCounts: {
    web: number;
    desktop: number;
    android: number;
    allThree: number;
    twoPlatforms: number;
    onePlatform: number;
    untracked: number;
  };
  versionCompliance: {
    latestDesktopVersion: string;
    latestAndroidVersion: string;
    desktopTotal: number;
    desktopUpToDate: number;
    desktopOutdated: number;
    desktopCompliancePct: number;
    androidTotal: number;
    androidUpToDate: number;
    androidOutdated: number;
    androidCompliancePct: number;
    outdatedAnyCount: number;
  };
  versionBuckets: {
    web: Array<{ version: string; count: number; outdated: boolean }>;
    desktop: Array<{ version: string; count: number; outdated: boolean }>;
    android: Array<{ version: string; count: number; outdated: boolean }>;
  };
  engagement: {
    active24h: number;
    active7d: number;
    active30d: number;
    dormantUsers: number;
    totalStudySeconds: number;
    totalProjectStudySeconds: number;
    avgStudyMinutesPerActive: number;
  };
  funnel: {
    totalAccounts: number;
    enrolledLearners: number;
    certifiedLearners: number;
    activeCertificates: number;
    courseCertificates: number;
    projectCertificates: number;
    revokedCertificates: number;
    enrollmentRatePct: number;
    certificationRatePct: number;
  };
  osCounts: Record<ClientOs, number>;
  languageCounts: Record<string, number>;
  topTracks: Array<{
    id: string;
    title: string;
    isProject: boolean;
    seconds: number;
    learners: number;
  }>;
  userRows: SmartUserPlatformRow[];
}

export function buildSmartAnalytics(input: {
  students: UserAccount[];
  profiles?: UserProfile[];
  telemetries: UserTelemetry[];
  certificates: Certificate[];
  enrollments?: Enrollment[];
  latestDesktopVersion: string;
  latestAndroidVersion: string;
  nowMs?: number;
}): SmartAnalyticsReport {
  const nowMs = input.nowMs ?? Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  const profileByUid = new Map<string, UserProfile>();
  for (const p of input.profiles || []) {
    if (p.uid) profileByUid.set(p.uid, p);
  }

  const telemetryByUid = new Map<string, UserTelemetry>();
  for (const t of input.telemetries || []) {
    if (t.uid) telemetryByUid.set(t.uid, t);
  }

  const certsByUid = new Map<string, number>();
  let activeCertificates = 0;
  let courseCertificates = 0;
  let projectCertificates = 0;
  let revokedCertificates = 0;
  for (const c of input.certificates || []) {
    if (c.revoked) {
      revokedCertificates += 1;
      continue;
    }
    activeCertificates += 1;
    const isProj = c.certificateType === 'project' || String(c.courseId || '').startsWith('proj_');
    if (isProj) projectCertificates += 1;
    else courseCertificates += 1;
    if (c.userId) certsByUid.set(c.userId, (certsByUid.get(c.userId) || 0) + 1);
  }

  const enrolledUids = new Set<string>();
  for (const e of input.enrollments || []) {
    if (e.userId) enrolledUids.add(e.userId);
  }

  const allUids = new Set<string>();
  for (const s of input.students) if (s.uid) allUids.add(s.uid);
  for (const t of input.telemetries) if (t.uid) allUids.add(t.uid);

  const studentByUid = new Map<string, UserAccount>();
  for (const s of input.students) if (s.uid) studentByUid.set(s.uid, s);

  const osCounts: Record<ClientOs, number> = {
    windows: 0,
    linux: 0,
    macos: 0,
    android: 0,
    ios: 0,
    other: 0,
  };
  const languageCounts: Record<string, number> = {};
  const trackAgg = new Map<string, { id: string; title: string; isProject: boolean; seconds: number; learners: Set<string> }>();

  const verCounts: Record<PlatformKey, Map<string, number>> = {
    web: new Map(),
    desktop: new Map(),
    android: new Map(),
  };

  let web = 0;
  let desktop = 0;
  let android = 0;
  let allThree = 0;
  let twoPlatforms = 0;
  let onePlatform = 0;
  let untracked = 0;

  let desktopUpToDate = 0;
  let desktopOutdated = 0;
  let androidUpToDate = 0;
  let androidOutdated = 0;
  let outdatedAnyCount = 0;

  let active24h = 0;
  let active7d = 0;
  let active30d = 0;
  let totalStudySeconds = 0;
  let totalProjectStudySeconds = 0;

  const userRows: SmartUserPlatformRow[] = [];

  for (const uid of allUids) {
    const account = studentByUid.get(uid);
    const profile = profileByUid.get(uid);
    const tel = telemetryByUid.get(uid);
    const platforms = parseUserPlatforms(tel);
    const presentKeys = (['web', 'desktop', 'android'] as const).filter((k) => Boolean(platforms[k]));
    const platformCount = presentKeys.length;
    const isAllThree = platformCount === 3;

    if (platforms.web) {
      web += 1;
      verCounts.web.set(platforms.web.version, (verCounts.web.get(platforms.web.version) || 0) + 1);
    }
    if (platforms.desktop) {
      desktop += 1;
      verCounts.desktop.set(
        platforms.desktop.version,
        (verCounts.desktop.get(platforms.desktop.version) || 0) + 1
      );
    }
    if (platforms.android) {
      android += 1;
      verCounts.android.set(
        platforms.android.version,
        (verCounts.android.get(platforms.android.version) || 0) + 1
      );
    }

    if (platformCount === 3) allThree += 1;
    else if (platformCount === 2) twoPlatforms += 1;
    else if (platformCount === 1) onePlatform += 1;
    else untracked += 1;

    const isOutdatedDesktop = Boolean(
      platforms.desktop && isVersionOutdated(platforms.desktop.version, input.latestDesktopVersion)
    );
    const isOutdatedAndroid = Boolean(
      platforms.android && isVersionOutdated(platforms.android.version, input.latestAndroidVersion)
    );
    const isOutdated = isOutdatedDesktop || isOutdatedAndroid;

    if (platforms.desktop) {
      if (isOutdatedDesktop) desktopOutdated += 1;
      else desktopUpToDate += 1;
    }
    if (platforms.android) {
      if (isOutdatedAndroid) androidOutdated += 1;
      else androidUpToDate += 1;
    }
    if (isOutdated) outdatedAnyCount += 1;

    if (tel) {
      const osKey: ClientOs = tel.os && osCounts[tel.os] !== undefined ? tel.os : 'other';
      osCounts[osKey] += 1;
      totalStudySeconds += Math.max(0, Number(tel.totalStudySeconds || 0));
      if (tel.projectStudySeconds && typeof tel.projectStudySeconds === 'object') {
        for (const [trackId, entry] of Object.entries(tel.projectStudySeconds)) {
          const secs = Math.max(0, Number(entry?.seconds || 0));
          if (entry?.isProject) totalProjectStudySeconds += secs;
          if (secs > 0) {
            const existing = trackAgg.get(trackId);
            if (existing) {
              existing.seconds += secs;
              existing.learners.add(uid);
            } else {
              trackAgg.set(trackId, {
                id: trackId,
                title: entry?.title || trackId,
                isProject: Boolean(entry?.isProject),
                seconds: secs,
                learners: new Set([uid]),
              });
            }
          }
        }
      }
    }

    const lang = (profile?.preferredLanguage || 'en').toLowerCase();
    languageCounts[lang] = (languageCounts[lang] || 0) + 1;

    const lastSeenCandidates = [
      tel?.lastSeenAt,
      tel?.updatedAt,
      platforms.web?.lastSeenAt,
      platforms.desktop?.lastSeenAt,
      platforms.android?.lastSeenAt,
      account?.updatedAt,
      account?.createdAt,
    ].filter(Boolean) as string[];
    let lastSeenAt = '';
    let lastSeenMs = 0;
    for (const ts of lastSeenCandidates) {
      const parsed = Date.parse(ts);
      if (Number.isFinite(parsed) && parsed > lastSeenMs) {
        lastSeenMs = parsed;
        lastSeenAt = ts;
      }
    }

    const diff = lastSeenMs > 0 ? nowMs - lastSeenMs : Number.POSITIVE_INFINITY;
    const isActive24h = diff <= dayMs;
    const isActive7d = diff <= 7 * dayMs;
    const isActive30d = diff <= 30 * dayMs;
    if (isActive24h) active24h += 1;
    if (isActive7d) active7d += 1;
    if (isActive30d) active30d += 1;

    userRows.push({
      uid,
      displayName: profile?.fullName || account?.displayName || account?.email || uid.slice(0, 8),
      email: account?.email || '',
      role: account?.role || 'student',
      language: lang,
      platforms,
      platformCount,
      isAllThree,
      isOutdatedDesktop,
      isOutdatedAndroid,
      isOutdated,
      lastSeenAt,
      lastSeenMs,
      isActive24h,
      isActive7d,
      isActive30d,
      totalStudySeconds: Math.max(0, Number(tel?.totalStudySeconds || 0)),
      certificatesCount: certsByUid.get(uid) || 0,
      currentRoute: tel?.currentRoute || '',
    });
  }

  userRows.sort((a, b) => {
    if (b.lastSeenMs !== a.lastSeenMs) return b.lastSeenMs - a.lastSeenMs;
    return b.platformCount - a.platformCount;
  });

  const makeBuckets = (platform: PlatformKey, latestVersion: string) =>
    Array.from(verCounts[platform].entries())
      .map(([version, count]) => ({
        version,
        count,
        outdated:
          platform === 'web' ? false : isVersionOutdated(version, latestVersion),
      }))
      .sort((a, b) => b.count - a.count);

  const topTracks = Array.from(trackAgg.values())
    .map((t) => ({
      id: t.id,
      title: t.title,
      isProject: t.isProject,
      seconds: t.seconds,
      learners: t.learners.size,
    }))
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 6);

  const totalAccounts = Math.max(input.students.length, allUids.size);
  const desktopTotal = desktopUpToDate + desktopOutdated;
  const androidTotal = androidUpToDate + androidOutdated;
  const dormantUsers = Math.max(0, allUids.size - active30d);

  return {
    platformCounts: {
      web,
      desktop,
      android,
      allThree,
      twoPlatforms,
      onePlatform,
      untracked,
    },
    versionCompliance: {
      latestDesktopVersion: input.latestDesktopVersion,
      latestAndroidVersion: input.latestAndroidVersion,
      desktopTotal,
      desktopUpToDate,
      desktopOutdated,
      desktopCompliancePct:
        desktopTotal > 0 ? Math.round((desktopUpToDate / desktopTotal) * 100) : 100,
      androidTotal,
      androidUpToDate,
      androidOutdated,
      androidCompliancePct:
        androidTotal > 0 ? Math.round((androidUpToDate / androidTotal) * 100) : 100,
      outdatedAnyCount,
    },
    versionBuckets: {
      web: makeBuckets('web', input.latestDesktopVersion),
      desktop: makeBuckets('desktop', input.latestDesktopVersion),
      android: makeBuckets('android', input.latestAndroidVersion),
    },
    engagement: {
      active24h,
      active7d,
      active30d,
      dormantUsers,
      totalStudySeconds,
      totalProjectStudySeconds,
      avgStudyMinutesPerActive:
        active30d > 0 ? Math.round(totalStudySeconds / 60 / active30d) : 0,
    },
    funnel: {
      totalAccounts,
      enrolledLearners: enrolledUids.size,
      certifiedLearners: certsByUid.size,
      activeCertificates,
      courseCertificates,
      projectCertificates,
      revokedCertificates,
      enrollmentRatePct:
        totalAccounts > 0 ? Math.min(100, Math.round((enrolledUids.size / totalAccounts) * 100)) : 0,
      certificationRatePct:
        enrolledUids.size > 0
          ? Math.min(100, Math.round((certsByUid.size / enrolledUids.size) * 100))
          : 0,
    },
    osCounts,
    languageCounts,
    topTracks,
    userRows,
  };
}
