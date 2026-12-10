import type {
  Category,
  CategorySection,
  ClientOs,
  ClientType,
  PublishStatus,
  UserAccount,
  UserRole,
  UserTelemetry,
} from './types.ts';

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
    appVersion: (input.appVersion || '1.0.0').slice(0, 32),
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

    const ver = (item.appVersion || '1.0.0').trim() || '1.0.0';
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
