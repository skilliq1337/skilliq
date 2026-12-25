import { describe, expect, it } from 'vitest';
import {
  buildCreatorDirectoryEntries,
  calculateLevelFromXp,
  calculateSmartWatchedPercentage,
  calculateWatchedPercentage,
  canCompleteLesson,
  computeLessonStates,
  countPublishedActiveCreators,
  filterPlayableLessons,
  findOrphanCreatorIds,
  generateCertificateId,
  getCourseTrackType,
  isEligibleForCourseCertificate,
  isPlayableLesson,
  isProjectCourse,
  matchesContentLanguages,
  normalizeContentLanguages,
  resolveCertificateType,
  toggleContentLanguageSelection,
} from '../src/shared/learning.ts';
import type { Certificate, LessonProgress, VideoLesson } from '../src/shared/types.ts';

const sampleLessons: VideoLesson[] = [
  {
    id: 'l1',
    courseId: 'c1',
    playlistId: 'PL1234567890',
    videoId: 'aaaaaaaaaaa',
    orderIndex: 0,
    title: 'Lesson 1',
    description: '',
    thumbnailUrl: '',
    durationSeconds: 100,
    channelId: 'UC1',
    channelName: 'Creator',
    viewCount: null,
    likeCount: null,
    isAvailable: true,
  },
  {
    id: 'l2',
    courseId: 'c1',
    playlistId: 'PL1234567890',
    videoId: 'bbbbbbbbbbb',
    orderIndex: 1,
    title: 'Lesson 2 (Unavailable)',
    description: '',
    thumbnailUrl: '',
    durationSeconds: 100,
    channelId: 'UC1',
    channelName: 'Creator',
    viewCount: null,
    likeCount: null,
    isAvailable: false,
  },
  {
    id: 'l3',
    courseId: 'c1',
    playlistId: 'PL1234567890',
    videoId: 'ccccccccccc',
    orderIndex: 2,
    title: 'Lesson 3',
    description: '',
    thumbnailUrl: '',
    durationSeconds: 100,
    channelId: 'UC1',
    channelName: 'Creator',
    viewCount: null,
    likeCount: null,
    isAvailable: true,
  },
];

describe('Sequential Learning Engine & Gamification', () => {
  it('enforces sequential unlocking while skipping unavailable videos safely', () => {
    const initialStates = computeLessonStates(sampleLessons, {});
    expect(initialStates.map((s) => s.state)).toEqual(['unlocked', 'unavailable', 'locked']);

    const afterL1: Record<string, LessonProgress> = {
      l1: {
        id: 'u1_l1',
        userId: 'u1',
        courseId: 'c1',
        lessonId: 'l1',
        lastPositionSeconds: 100,
        watchedSeconds: 95,
        watchedPercent: 95,
        completed: true,
        updatedAt: '2026-12-01T00:00:00Z',
      },
    };
    const nextStates = computeLessonStates(sampleLessons, afterL1);
    expect(nextStates.map((s) => s.state)).toEqual(['completed', 'unavailable', 'unlocked']);
  });

  it('merges overlapping intervals so seeking or replaying the same segment cannot inflate percentage', () => {
    const pct = calculateWatchedPercentage(
      [
        { start: 0, end: 20 },
        { start: 10, end: 30 },
        { start: 0, end: 15 },
      ],
      100
    );
    expect(pct).toBe(30);
    expect(canCompleteLesson(pct, 80)).toBe(false);
    expect(canCompleteLesson(82, 80)).toBe(true);
  });

  it('grants certificates only for completed regular Courses and NEVER for Masterclasses', () => {
    expect(
      isEligibleForCourseCertificate('masterclass', { status: 'published' }, sampleLessons, ['l1', 'l3'])
    ).toBe(false);

    expect(
      isEligibleForCourseCertificate('course', { status: 'published' }, sampleLessons, ['l1'])
    ).toBe(false);

    expect(
      isEligibleForCourseCertificate('course', { status: 'published' }, sampleLessons, ['l1', 'l3'])
    ).toBe(true);
  });

  it('calculates progressive XP levels and deterministic Certificate IDs', () => {
    expect(calculateLevelFromXp(0).level).toBe(1);
    expect(calculateLevelFromXp(250).level).toBe(2);
    expect(generateCertificateId('course1', 'user1', 2026)).toMatch(/^SKQ-2026-[A-Z0-9]{7}$/);
  });

  it('distinguishes practice projects from regular courses and resolves project certificate design', () => {
    expect(isProjectCourse({ id: 'proj_react_practice', courseType: undefined })).toBe(true);
    expect(isProjectCourse({ id: 'PL123', courseType: 'project' })).toBe(true);
    expect(isProjectCourse({ id: 'PL123', courseType: 'course' })).toBe(false);

    expect(getCourseTrackType({ id: 'proj_demo' })).toBe('project');
    expect(getCourseTrackType({ id: 'PL_demo' })).toBe('course');

    expect(
      isEligibleForCourseCertificate('course', { status: 'published' }, sampleLessons, ['l1', 'l3'])
    ).toBe(true);

    const explicitProjCert: Pick<Certificate, 'certificateType' | 'courseId'> = {
      certificateType: 'project',
      courseId: 'PL123',
    };
    const prefixProjCert: Pick<Certificate, 'certificateType' | 'courseId'> = {
      courseId: 'proj_playlist_1',
    };
    const lookupProjCert: Pick<Certificate, 'certificateType' | 'courseId'> = {
      courseId: 'custom_proj_id',
    };
    const regularCert: Pick<Certificate, 'certificateType' | 'courseId'> = {
      courseId: 'PL_regular',
    };

    expect(resolveCertificateType(explicitProjCert)).toBe('project');
    expect(resolveCertificateType(prefixProjCert)).toBe('project');
    expect(
      resolveCertificateType(lookupProjCert, [
        { id: 'custom_proj_id', courseType: 'project' },
      ])
    ).toBe('project');
    expect(
      resolveCertificateType(regularCert, [{ id: 'PL_regular', courseType: 'course' }])
    ).toBe('course');
  });

  it('normalizes, toggles, and filters multi-select content languages independently of UI language', () => {
    expect(normalizeContentLanguages(undefined)).toEqual([]);
    expect(normalizeContentLanguages(['ar', 'en', 'ar', 'invalid' as any])).toEqual(['en', 'ar']);

    // Selecting from "All" picks a single language
    expect(toggleContentLanguageSelection([], 'en')).toEqual(['en']);
    // Adding multiple languages accumulates in canonical order
    expect(toggleContentLanguageSelection(['en'], 'fr')).toEqual(['en', 'fr']);
    expect(toggleContentLanguageSelection(['en', 'fr'], 'ar')).toEqual(['en', 'fr', 'ar']);
    // Selecting all 4 languages collapses back to [] ("All Languages")
    expect(toggleContentLanguageSelection(['en', 'fr', 'ar'], 'es')).toEqual([]);
    // Deselecting the only language returns [] ("All Languages")
    expect(toggleContentLanguageSelection(['en'], 'en')).toEqual([]);

    // Filtering matches everything when [] ("All")
    expect(matchesContentLanguages('en', [])).toBe(true);
    expect(matchesContentLanguages('ar', [])).toBe(true);
    // Single content language matches only that language
    expect(matchesContentLanguages('en', ['en'])).toBe(true);
    expect(matchesContentLanguages('fr', ['en'])).toBe(false);
    // Multi-select matches any chosen content language
    expect(matchesContentLanguages('ar', ['ar', 'es', 'fr'])).toBe(true);
    expect(matchesContentLanguages('es', ['ar', 'es', 'fr'])).toBe(true);
    expect(matchesContentLanguages('fr', ['ar', 'es', 'fr'])).toBe(true);
    expect(matchesContentLanguages('en', ['ar', 'es', 'fr'])).toBe(false);
  });

  it('counts only unique active creators from published content and detects orphaned creator docs', () => {
    expect(countPublishedActiveCreators([], [], [])).toBe(0);

    expect(
      countPublishedActiveCreators(
        [{ channelId: 'UC_A' }, { channelId: 'UC_A' }],
        [{ channelId: 'UC_B' }],
        [{ channelId: 'UC_A' }, { channelId: 'UC_C' }]
      )
    ).toBe(3);

    expect(
      findOrphanCreatorIds(
        [{ channelId: 'UC_ACTIVE_COURSE' }, { channelId: 'UC_ACTIVE_MC' }, { channelId: 'UC_DELETED' }],
        [{ channelId: 'UC_ACTIVE_COURSE' }],
        [{ channelId: 'UC_ACTIVE_MC' }]
      )
    ).toEqual(['UC_DELETED']);

    expect(
      findOrphanCreatorIds(
        [{ channelId: 'UC_1' }, { channelId: 'UC_2' }],
        [],
        []
      )
    ).toEqual(['UC_1', 'UC_2']);
  });

  it('builds live Original Creators directory entries with published Course/Project/MasterClass counts', () => {
    const creatorsList = [
      {
        channelId: 'UC_ZERO',
        channelName: 'Alpha New Channel',
        description: 'Freshly added creator profile',
        thumbnailUrl: '',
        subscriberCount: 5000,
        subscriberCountHidden: false,
        videoCount: null,
        channelUrl: 'https://youtube.com/@alpha',
        syncedAt: '2026-12-06T00:00:00Z',
      },
      {
        channelId: 'UC_ACTIVE',
        channelName: 'Elzero Web School',
        description: 'Web engineering tutorials',
        thumbnailUrl: '',
        subscriberCount: 1400000,
        subscriberCountHidden: false,
        videoCount: 40,
        channelUrl: 'https://youtube.com/@elzero',
        syncedAt: '2026-12-06T00:00:00Z',
      },
    ];

    const coursesList = [
      {
        id: 'c1',
        title: 'JS Course',
        description: '',
        playlistId: 'PL1',
        categoryId: 'cat1',
        categoryName: 'Web',
        channelId: 'UC_ACTIVE',
        channelName: 'Elzero Web School',
        thumbnailUrl: '',
        difficulty: 'beginner' as const,
        language: 'ar' as const,
        status: 'published' as const,
        courseType: 'course' as const,
        lessonCount: 10,
        totalDurationSeconds: 1000,
        requiredWatchPercent: 100,
        enrollmentCount: 0,
        rating: 5,
        createdAt: '2026-12-06T00:00:00Z',
      },
      {
        id: 'proj_1',
        title: 'Portfolio Project',
        description: '',
        playlistId: 'PL2',
        categoryId: 'cat1',
        categoryName: 'Web',
        channelId: 'UC_ACTIVE',
        channelName: 'Elzero Web School',
        thumbnailUrl: '',
        difficulty: 'intermediate' as const,
        language: 'ar' as const,
        status: 'published' as const,
        courseType: 'project' as const,
        lessonCount: 5,
        totalDurationSeconds: 500,
        requiredWatchPercent: 100,
        enrollmentCount: 0,
        rating: 5,
        createdAt: '2026-12-06T00:00:00Z',
      },
      {
        id: 'c_draft',
        title: 'Draft Course',
        description: '',
        playlistId: 'PL3',
        categoryId: 'cat1',
        categoryName: 'Web',
        channelId: 'UC_ZERO',
        channelName: 'Alpha New Channel',
        thumbnailUrl: '',
        difficulty: 'beginner' as const,
        language: 'en' as const,
        status: 'draft' as const,
        courseType: 'course' as const,
        lessonCount: 3,
        totalDurationSeconds: 300,
        requiredWatchPercent: 100,
        enrollmentCount: 0,
        rating: 5,
        createdAt: '2026-12-06T00:00:00Z',
      },
    ];

    const masterclassesList = [
      {
        id: 'mc1',
        videoId: 'vid1',
        title: 'Architecture Deep Dive',
        description: '',
        categoryId: 'cat1',
        categoryName: 'Web',
        channelId: 'UC_ACTIVE',
        channelName: 'Elzero Web School',
        thumbnailUrl: '',
        durationSeconds: 3600,
        language: 'ar' as const,
        status: 'published' as const,
        viewCount: null,
        likeCount: null,
        commentCount: null,
        issuesCertificate: false as const,
        createdAt: '2026-12-06T00:00:00Z',
      },
    ];

    const entries = buildCreatorDirectoryEntries(creatorsList, coursesList, masterclassesList);
    expect(entries).toHaveLength(2);
    expect(entries[0].creator.channelId).toBe('UC_ACTIVE');
    expect(entries[0].publishedCoursesCount).toBe(1);
    expect(entries[0].publishedProjectsCount).toBe(1);
    expect(entries[0].publishedMasterclassesCount).toBe(1);
    expect(entries[0].totalPublishedCount).toBe(3);

    expect(entries[1].creator.channelId).toBe('UC_ZERO');
    expect(entries[1].totalPublishedCount).toBe(0);
    expect(entries[1].totalLinkedCount).toBe(1);

    // Deleting a creator removes it cleanly
    const afterDelete = buildCreatorDirectoryEntries([creatorsList[1]], coursesList, masterclassesList);
    expect(afterDelete.map((e) => e.creator.channelId)).toEqual(['UC_ACTIVE']);
  });

  it('filters out private, deleted, unavailable, and zero-duration videos automatically', () => {
    const mixed: VideoLesson[] = [
      ...sampleLessons,
      {
        id: 'l_private',
        courseId: 'c1',
        playlistId: 'PL1234567890',
        videoId: 'ddddddddddd',
        orderIndex: 3,
        title: 'Private video',
        description: '',
        thumbnailUrl: '',
        durationSeconds: 120,
        channelId: 'UC1',
        channelName: 'Creator',
        viewCount: null,
        likeCount: null,
        isAvailable: true,
      },
      {
        id: 'l_zero',
        courseId: 'c1',
        playlistId: 'PL1234567890',
        videoId: 'eeeeeeeeeee',
        orderIndex: 4,
        title: 'Deleted video',
        description: '',
        thumbnailUrl: '',
        durationSeconds: 0,
        channelId: 'UC1',
        channelName: 'Creator',
        viewCount: null,
        likeCount: null,
        isAvailable: true,
      },
    ];
    expect(isPlayableLesson(mixed[3])).toBe(false);
    expect(isPlayableLesson(mixed[4])).toBe(false);
    expect(filterPlayableLessons(mixed).map((l) => l.id)).toEqual(['l1', 'l3']);
    // Certificates still unlock once all playable lessons are done even if private/deleted placeholders exist
    expect(
      isEligibleForCourseCertificate('course', { status: 'published' }, mixed, ['l1', 'l3'])
    ).toBe(true);
  });

  it('handles smart watch verification with buffering ticks, resumed progress, and trailing rounding', () => {
    // 1) Small 2-second buffering gap inside continuous playback still counts cleanly
    const withBufferGap = calculateSmartWatchedPercentage(
      [
        { start: 0, end: 40 },
        { start: 42, end: 100 },
      ],
      100
    );
    expect(withBufferGap.watchedPercent).toBe(100);

    // 2) Trailing rounding gap (60s watched of 61s duration) completes at 100%
    const trailing = calculateSmartWatchedPercentage([{ start: 0, end: 60 }], 61);
    expect(trailing.watchedPercent).toBe(100);

    // 3) Combines previously persisted progress with current session intervals
    const resumed = calculateSmartWatchedPercentage([{ start: 45, end: 100 }], 100, {
      persistedWatchedSeconds: 48,
    });
    expect(resumed.watchedPercent).toBe(100);

    // 4) Skipping ahead still cannot cheat verification
    const skipped = calculateSmartWatchedPercentage([{ start: 90, end: 100 }], 100);
    expect(skipped.watchedPercent).toBe(10);
    expect(canCompleteLesson(skipped.watchedPercent, 100)).toBe(false);
  });
});


