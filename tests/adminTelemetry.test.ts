import { describe, expect, it } from 'vitest';
import {
  buildCategoryTree,
  buildSmartAnalytics,
  buildTaxonomyTree,
  canActorDirectPublish,
  canAssignUserRole,
  categorySupportsSection,
  decodePlatformMetadata,
  detectClientEnvironment,
  encodePlatformMetadata,
  filterCategoriesForSection,
  flattenTaxonomyTree,
  formatCategoryDisplayLabel,
  formatStudySecondsCompact,
  getCategoryBreadcrumb,
  getCategorySections,
  getCategoryWithDescendantIds,
  isPrimaryAdminEmail,
  isVersionOutdated,
  resolveEffectiveSaveStatus,
  summarizePlatformTelemetry,
} from '../src/shared/telemetry.ts';
import { computeLessonStates } from '../src/shared/learning.ts';
import { DEFAULT_PLATFORM_SETTINGS } from '../src/lib/firestoreService.ts';
import type { Category, UserAccount, UserTelemetry, VideoLesson } from '../src/shared/types.ts';

describe('detectClientEnvironment', () => {
  it('detects Windows Desktop App accurately', () => {
    const res = detectClientEnvironment({
      isElectron: true,
      platform: 'win32',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      appVersion: '1.2.4',
    });
    expect(res.os).toBe('windows');
    expect(res.clientType).toBe('desktop');
    expect(res.appVersion).toBe('1.2.4');
  });

  it('detects Linux Web accurately', () => {
    const res = detectClientEnvironment({
      isElectron: false,
      platform: 'Linux x86_64',
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
      appVersion: '1.0.0',
    });
    expect(res.os).toBe('linux');
    expect(res.clientType).toBe('web');
  });

  it('detects macOS Desktop App accurately', () => {
    const res = detectClientEnvironment({
      isElectron: true,
      platform: 'darwin',
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)',
      appVersion: '1.3.0',
    });
    expect(res.os).toBe('macos');
    expect(res.clientType).toBe('desktop');
  });
});

describe('summarizePlatformTelemetry', () => {
  it('aggregates OS, client type, versions, active windows, and project study seconds', () => {
    const now = Date.parse('2026-12-04T12:00:00Z');
    const telemetries: UserTelemetry[] = [
      {
        uid: 'u1',
        os: 'windows',
        clientType: 'desktop',
        appVersion: '1.2.0',
        platformRaw: 'win32',
        currentRoute: 'projects',
        recentRoutes: [],
        totalStudySeconds: 3600,
        projectStudySeconds: {
          proj_1: { title: 'React App', seconds: 1800, isProject: true, lastVisitedAt: '2026-12-04T10:00:00Z' },
          course_1: { title: 'JS Core', seconds: 1800, isProject: false, lastVisitedAt: '2026-12-04T09:00:00Z' },
        },
        lastSeenAt: '2026-12-04T11:30:00Z',
        updatedAt: '2026-12-04T11:30:00Z',
      },
      {
        uid: 'u2',
        os: 'linux',
        clientType: 'web',
        appVersion: '1.0.0',
        platformRaw: 'Linux x86_64',
        currentRoute: 'explore',
        recentRoutes: [],
        totalStudySeconds: 900,
        projectStudySeconds: {},
        lastSeenAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      },
      {
        uid: 'u3',
        os: 'macos',
        clientType: 'desktop',
        appVersion: '1.2.0',
        platformRaw: 'darwin',
        currentRoute: 'dashboard',
        recentRoutes: [],
        totalStudySeconds: 600,
        projectStudySeconds: {},
        lastSeenAt: '2026-11-10T10:00:00Z',
        updatedAt: '2026-11-10T10:00:00Z',
      },
    ];
    const students: UserAccount[] = [
      { uid: 'u1', email: 'a@x.com', displayName: 'A', emailVerified: true, role: 'student', createdAt: '' },
      { uid: 'u2', email: 'b@x.com', displayName: 'B', emailVerified: true, role: 'partner', createdAt: '' },
    ];

    const summary = summarizePlatformTelemetry(telemetries, students, now);
    expect(summary.totalTrackedUsers).toBe(3);
    expect(summary.osCounts.windows).toBe(1);
    expect(summary.osCounts.linux).toBe(1);
    expect(summary.osCounts.macos).toBe(1);
    expect(summary.clientCounts.desktop).toBe(2);
    expect(summary.clientCounts.web).toBe(1);
    expect(summary.activeLast24h).toBe(1);
    expect(summary.activeLast7d).toBe(2);
    expect(summary.totalStudySeconds).toBe(5100);
    expect(summary.totalProjectStudySeconds).toBe(1800);
    expect(summary.versionBreakdown[0]).toEqual({
      key: 'desktop:1.2.0',
      clientType: 'desktop',
      appVersion: '1.2.0',
      count: 2,
    });
  });
});

describe('hierarchical categories', () => {
  const categories: Category[] = [
    { id: 'cat_dev', name: 'Development', slug: 'dev', orderIndex: 1, createdAt: '' },
    { id: 'cat_design', name: 'Design', slug: 'design', orderIndex: 2, createdAt: '' },
    { id: 'cat_react', name: 'React', slug: 'react', parentId: 'cat_dev', orderIndex: 1, createdAt: '' },
    { id: 'cat_node', name: 'Node.js', slug: 'node', parentId: 'cat_dev', orderIndex: 2, createdAt: '' },
  ];

  it('builds main and sub category trees', () => {
    const tree = buildCategoryTree(categories);
    expect(tree.mainCategories.map((c) => c.id)).toEqual(['cat_dev', 'cat_design']);
    expect(tree.subCategoriesByParent['cat_dev']?.map((c) => c.id)).toEqual(['cat_react', 'cat_node']);
    expect(tree.orphanSubCategories).toEqual([]);
  });

  it('collects main category with all descendant subcategories', () => {
    const devSet = getCategoryWithDescendantIds(categories, 'cat_dev');
    expect(Array.from(devSet).sort()).toEqual(['cat_dev', 'cat_node', 'cat_react']);

    const reactSet = getCategoryWithDescendantIds(categories, 'cat_react');
    expect(Array.from(reactSet)).toEqual(['cat_react']);
  });

  it('formats hierarchy display labels', () => {
    expect(formatCategoryDisplayLabel(categories[2], categories)).toBe('Development / React');
    expect(formatCategoryDisplayLabel(categories[0], categories)).toBe('Development');
  });

  it('builds arbitrary-depth 4-level Learning Taxonomy trees with full breadcrumbs and cycle safety', () => {
    const deepCats: Category[] = [
      { id: 'c_tech', name: 'Technology', slug: 'tech', orderIndex: 1, createdAt: '' },
      { id: 'c_cyber', name: 'Cybersecurity', slug: 'cyber', parentId: 'c_tech', orderIndex: 1, createdAt: '' },
      { id: 'c_hack', name: 'Ethical Hacking', slug: 'hack', parentId: 'c_cyber', orderIndex: 1, createdAt: '' },
      { id: 'c_net', name: 'Network Penetration Testing', slug: 'net-pentest', parentId: 'c_hack', orderIndex: 1, createdAt: '' },
      { id: 'c_cycle_a', name: 'Cycle A', slug: 'cycle-a', parentId: 'c_cycle_b', orderIndex: 2, createdAt: '' },
      { id: 'c_cycle_b', name: 'Cycle B', slug: 'cycle-b', parentId: 'c_cycle_a', orderIndex: 3, createdAt: '' },
    ];

    const tree = buildTaxonomyTree(deepCats);
    expect(tree.roots.map((n) => n.category.id)).toEqual(['c_tech']);
    const flat = flattenTaxonomyTree(deepCats);
    const netNode = flat.find((n) => n.category.id === 'c_net');
    expect(netNode?.depth).toBe(3);
    expect(netNode?.breadcrumb).toBe(
      'Technology → Cybersecurity → Ethical Hacking → Network Penetration Testing'
    );
    expect(getCategoryBreadcrumb(deepCats, 'c_net').map((c) => c.name)).toEqual([
      'Technology',
      'Cybersecurity',
      'Ethical Hacking',
      'Network Penetration Testing',
    ]);
    expect(Array.from(getCategoryWithDescendantIds(deepCats, 'c_tech')).sort()).toEqual([
      'c_cyber',
      'c_hack',
      'c_net',
      'c_tech',
    ]);
    // Ensure cyclic nodes never infinite-loop and remain recoverable
    expect(flat.some((n) => n.category.id === 'c_cycle_a')).toBe(true);
    expect(flat.some((n) => n.category.id === 'c_cycle_b')).toBe(true);
  });

  it('defaults required lesson watch percentage to 100%', () => {
    expect(DEFAULT_PLATFORM_SETTINGS.requiredWatchPercent).toBe(100);
  });

  it('scopes categories to assigned sections and hides 0-count branches on learner views', () => {
    const scopedCats: Category[] = [
      { id: 'c_tech', name: 'Technology', slug: 'tech', sections: ['courses', 'projects'], createdAt: '' },
      { id: 'c_sec', name: 'Cybersecurity', slug: 'sec', parentId: 'c_tech', sections: ['projects'], createdAt: '' },
      { id: 'c_react', name: 'React', slug: 'react', parentId: 'c_tech', sections: ['courses'], createdAt: '' },
      { id: 'c_talk', name: 'Industry Talks', slug: 'talks', sections: ['masterclasses'], createdAt: '' },
      { id: 'c_legacy', name: 'Legacy All', slug: 'legacy', createdAt: '' },
    ];

    expect(getCategorySections(scopedCats[4])).toEqual(['courses', 'projects', 'masterclasses']);
    expect(categorySupportsSection(scopedCats[1], 'courses')).toBe(false);
    expect(categorySupportsSection(scopedCats[1], 'projects')).toBe(true);

    // Without item counts: admin scoping only
    expect(filterCategoriesForSection(scopedCats, 'courses').map((c) => c.id)).toEqual([
      'c_tech',
      'c_react',
      'c_legacy',
    ]);
    expect(filterCategoriesForSection(scopedCats, 'projects').map((c) => c.id)).toEqual([
      'c_tech',
      'c_sec',
      'c_legacy',
    ]);
    expect(filterCategoriesForSection(scopedCats, 'masterclasses').map((c) => c.id)).toEqual([
      'c_talk',
      'c_legacy',
    ]);

    // With published item category IDs: keeps ancestors of non-empty leaves and hides 0-count branches
    const nonEmptyProjects = filterCategoriesForSection(scopedCats, 'projects', ['c_sec']);
    expect(nonEmptyProjects.map((c) => c.id)).toEqual(['c_tech', 'c_sec']);
  });
});

describe('partner approval governance', () => {
  it('never allows partners to self-publish directly', () => {
    expect(canActorDirectPublish('admin')).toBe(true);
    expect(canActorDirectPublish('partner')).toBe(false);
    expect(canActorDirectPublish('student')).toBe(false);

    expect(resolveEffectiveSaveStatus('admin', 'published', true)).toBe('published');
    expect(resolveEffectiveSaveStatus('partner', 'published', true)).toBe('pending_review');
    expect(resolveEffectiveSaveStatus('partner', 'published', false)).toBe('pending_review');
    expect(resolveEffectiveSaveStatus('partner', 'draft', true)).toBe('draft');
    expect(resolveEffectiveSaveStatus('student', 'published', true)).toBe('draft');
  });

  it('locks the Admin role exclusively to skilliq1337@gmail.com', () => {
    expect(isPrimaryAdminEmail('skilliq1337@gmail.com')).toBe(true);
    expect(isPrimaryAdminEmail('SKILLIQ1337@GMAIL.COM')).toBe(true);
    expect(isPrimaryAdminEmail('other@example.com')).toBe(false);

    expect(canAssignUserRole('other@example.com', 'admin').allowed).toBe(false);
    expect(canAssignUserRole('other@example.com', 'partner').allowed).toBe(true);
    expect(canAssignUserRole('other@example.com', 'student').allowed).toBe(true);
    expect(canAssignUserRole('skilliq1337@gmail.com', 'student').allowed).toBe(false);
    expect(canAssignUserRole('skilliq1337@gmail.com', 'partner').allowed).toBe(false);
  });
});

describe('study formatting and lesson unlock setting', () => {
  it('formats durations cleanly', () => {
    expect(formatStudySecondsCompact(45)).toBe('45s');
    expect(formatStudySecondsCompact(180)).toBe('3m');
    expect(formatStudySecondsCompact(5400)).toBe('1h 30m');
  });

  it('respects strictSequentialUnlock toggle', () => {
    const lessons: VideoLesson[] = [
      {
        id: 'l1',
        courseId: 'c1',
        playlistId: 'PL1',
        videoId: 'v1',
        orderIndex: 0,
        title: 'L1',
        description: '',
        thumbnailUrl: '',
        durationSeconds: 100,
        channelId: 'UC1',
        channelName: 'C',
        viewCount: null,
        likeCount: null,
        isAvailable: true,
      },
      {
        id: 'l2',
        courseId: 'c1',
        playlistId: 'PL1',
        videoId: 'v2',
        orderIndex: 1,
        title: 'L2',
        description: '',
        thumbnailUrl: '',
        durationSeconds: 100,
        channelId: 'UC1',
        channelName: 'C',
        viewCount: null,
        likeCount: null,
        isAvailable: true,
      },
    ];

    const strict = computeLessonStates(lessons, {}, true);
    expect(strict.find((s) => s.lesson.id === 'l1')?.state).toBe('unlocked');
    expect(strict.find((s) => s.lesson.id === 'l2')?.state).toBe('locked');

    const flexible = computeLessonStates(lessons, {}, false);
    expect(flexible.find((s) => s.lesson.id === 'l1')?.state).toBe('unlocked');
    expect(flexible.find((s) => s.lesson.id === 'l2')?.state).toBe('unlocked');
  });
});

describe('multi-platform smart analytics', () => {
  it('encodes/decodes platform metadata cleanly and flags outdated desktop & android versions', () => {
    const encoded = encodePlatformMetadata('win32', {
      web: { version: '1.0.6', lastSeenAt: '2026-12-25T10:00:00Z' },
      desktop: { version: '1.0.5', lastSeenAt: '2026-12-25T09:00:00Z', os: 'windows' },
      android: { version: '1.0.3', lastSeenAt: '2026-12-25T08:00:00Z', os: 'android' },
    });
    const decoded = decodePlatformMetadata(encoded);
    expect(decoded.web?.version).toBe('1.0.6');
    expect(decoded.desktop?.version).toBe('1.0.5');
    expect(decoded.android?.version).toBe('1.0.3');

    expect(isVersionOutdated('1.0.5', '1.0.6')).toBe(true);
    expect(isVersionOutdated('1.0.6', '1.0.6')).toBe(false);
    expect(isVersionOutdated('1.0.3', '1.0.4')).toBe(true);
    expect(isVersionOutdated('1.0.4', '1.0.4')).toBe(false);

    const report = buildSmartAnalytics({
      nowMs: Date.parse('2026-12-25T12:00:00Z'),
      latestDesktopVersion: '1.0.6',
      latestAndroidVersion: '1.0.4',
      students: [
        { uid: 'u1', email: 'power@x.com', displayName: 'Power Learner', emailVerified: true, role: 'student', createdAt: '' },
        { uid: 'u2', email: 'web@x.com', displayName: 'Web Only', emailVerified: true, role: 'student', createdAt: '' },
      ],
      certificates: [
        {
          certificateId: 'SKQ-2026-1',
          userId: 'u1',
          studentName: 'Power Learner',
          courseId: 'proj_react',
          courseTitle: 'React Build',
          creatorName: 'SKILLIQ',
          certificateType: 'project',
          issuedAt: '2026-12-24T12:00:00Z',
          revoked: false,
        },
      ],
      telemetries: [
        {
          uid: 'u1',
          os: 'android',
          clientType: 'web',
          appVersion: '1.0.3',
          platformRaw: encoded,
          currentRoute: 'dashboard',
          recentRoutes: [],
          totalStudySeconds: 7200,
          projectStudySeconds: {
            proj_react: { title: 'React Build', seconds: 7200, isProject: true, lastVisitedAt: '2026-12-25T08:00:00Z' },
          },
          lastSeenAt: '2026-12-25T10:00:00Z',
          updatedAt: '2026-12-25T10:00:00Z',
        },
        {
          uid: 'u2',
          os: 'windows',
          clientType: 'web',
          appVersion: '1.0.6',
          platformRaw: 'Win32',
          currentRoute: 'explore',
          recentRoutes: [],
          totalStudySeconds: 600,
          projectStudySeconds: {},
          lastSeenAt: '2026-12-20T10:00:00Z',
          updatedAt: '2026-12-20T10:00:00Z',
        },
      ],
    });

    expect(report.platformCounts.web).toBe(2);
    expect(report.platformCounts.desktop).toBe(1);
    expect(report.platformCounts.android).toBe(1);
    expect(report.platformCounts.allThree).toBe(1);
    expect(report.platformCounts.onePlatform).toBe(1);
    expect(report.versionCompliance.desktopOutdated).toBe(1);
    expect(report.versionCompliance.androidOutdated).toBe(1);
    expect(report.versionCompliance.outdatedAnyCount).toBe(1);
    expect(report.funnel.projectCertificates).toBe(1);
    expect(report.topTracks[0]?.id).toBe('proj_react');
  });
});
