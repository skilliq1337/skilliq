import { describe, expect, it } from 'vitest';
import {
  computeLearningHistoryEntries,
  computeRecentCourseSummaries,
  computeSmartStudentMetrics,
  formatFocusDuration,
} from '../src/shared/studyMetrics.ts';
import type { Course, Enrollment, LessonProgress } from '../src/shared/types.ts';

const sampleCourses: Course[] = [
  {
    id: 'c1',
    title: 'TypeScript Mastery',
    description: 'Deep dive',
    playlistId: 'PL1',
    categoryId: 'cat1',
    categoryName: 'Programming',
    channelId: 'ch1',
    channelName: 'Dev Academy',
    thumbnailUrl: '',
    difficulty: 'intermediate',
    language: 'en',
    status: 'published',
    lessonCount: 4,
    totalDurationSeconds: 1200,
    requiredWatchPercent: 80,
    enrollmentCount: 12,
    rating: 4.9,
    createdAt: '2026-11-01T10:00:00Z',
  },
  {
    id: 'c2',
    title: 'React Architecture',
    description: 'Components & patterns',
    playlistId: 'PL2',
    categoryId: 'cat1',
    categoryName: 'Programming',
    channelId: 'ch1',
    channelName: 'Dev Academy',
    thumbnailUrl: '',
    difficulty: 'advanced',
    language: 'en',
    status: 'published',
    lessonCount: 5,
    totalDurationSeconds: 1800,
    requiredWatchPercent: 80,
    enrollmentCount: 8,
    rating: 4.8,
    createdAt: '2026-11-10T10:00:00Z',
  },
];

describe('Smart Student Study Metrics', () => {
  it('reconciles XP, streak, focus duration, and daily goal from real study events', () => {
    const now = new Date(2026, 11, 2, 14, 0, 0); // Dec 2, 2026 local
    const enrollments: Enrollment[] = [
      {
        id: 'u1_c1',
        userId: 'u1',
        courseId: 'c1',
        enrolledAt: '2026-11-30T09:00:00',
        lastAccessedAt: '2026-12-02T11:00:00',
        currentLessonId: 'l2',
      },
    ];
    const lessonProgress: LessonProgress[] = [
      {
        id: 'u1_l1',
        userId: 'u1',
        courseId: 'c1',
        lessonId: 'l1',
        lastPositionSeconds: 300,
        watchedSeconds: 300,
        watchedPercent: 100,
        completed: true,
        completedAt: '2026-12-01T10:00:00',
        updatedAt: '2026-12-01T10:00:00',
      },
    ];

    const metrics = computeSmartStudentMetrics({
      uid: 'u1',
      profile: {
        uid: 'u1',
        fullName: 'Student One',
        preferredTheme: 'light',
        preferredLanguage: 'en',
        desktopNotifications: true,
        totalXp: 0, // stale profile field
        level: 1,
        streakDays: 0, // stale profile field
        enrolledCount: 0,
        completedCoursesCount: 0,
        certificatesCount: 0,
        createdAt: '2026-11-01T00:00:00Z',
      },
      courses: sampleCourses,
      enrollments,
      lessonProgress,
      courseProgress: [],
      certificates: [],
      xpTransactions: [
        {
          id: 'xp1',
          userId: 'u1',
          amount: 250,
          reason: 'lesson_completed',
          sourceId: 'c1:l1',
          createdAt: '2026-12-01T10:00:00',
        },
      ],
      bookmarks: [],
      lessonNotes: [],
      dailyStudyLog: {
        '2026-12-02': {
          dateKey: '2026-12-02',
          seconds: 900, // 15 min today
          items: {
            'course:c1': {
              itemType: 'course',
              itemId: 'c1',
              title: 'TypeScript Mastery',
              seconds: 900,
              lastUpdatedAt: '2026-12-02T11:00:00',
            },
          },
        },
      },
      now,
    });

    expect(metrics.totalXp).toBe(250);
    expect(metrics.levelInfo.level).toBe(2);
    expect(metrics.currentStreak).toBe(3); // Nov 30, Dec 1, Dec 2
    expect(metrics.bestStreak).toBe(3);
    expect(metrics.todayFocusSeconds).toBe(900);
    expect(metrics.totalFocusSeconds).toBe(1200);
    expect(metrics.dailyGoalPercent).toBe(50); // 15m / 30m
    expect(metrics.enrolledCoursesCount).toBe(1);
    expect(metrics.completedLessonsCount).toBe(1);
    expect(formatFocusDuration(metrics.totalFocusSeconds)).toBe('20m');
  });

  it('orders recent courses by latest activity and builds unified history', () => {
    const recent = computeRecentCourseSummaries({
      courses: sampleCourses,
      enrollments: [
        {
          id: 'u1_c1',
          userId: 'u1',
          courseId: 'c1',
          enrolledAt: '2026-11-28T09:00:00Z',
          lastAccessedAt: '2026-11-29T09:00:00Z',
        },
        {
          id: 'u1_c2',
          userId: 'u1',
          courseId: 'c2',
          enrolledAt: '2026-12-01T09:00:00Z',
          lastAccessedAt: '2026-12-02T09:00:00Z',
        },
      ],
      lessonProgress: [
        {
          id: 'u1_l1',
          userId: 'u1',
          courseId: 'c1',
          lessonId: 'l1',
          lastPositionSeconds: 100,
          watchedSeconds: 100,
          watchedPercent: 100,
          completed: true,
          completedAt: '2026-11-29T09:00:00Z',
          updatedAt: '2026-11-29T09:00:00Z',
        },
      ],
      courseProgress: [],
      dailyStudyLog: {},
      lessonsByCourseId: {},
    });

    expect(recent.map((r) => r.course.id)).toEqual(['c2', 'c1']);
    expect(recent[1].progressPercent).toBe(25); // 1 / 4 lessons completed

    const history = computeLearningHistoryEntries({
      courses: sampleCourses,
      masterclasses: [],
      lessonProgress: [
        {
          id: 'u1_l1',
          userId: 'u1',
          courseId: 'c1',
          lessonId: 'l1',
          lastPositionSeconds: 100,
          watchedSeconds: 100,
          watchedPercent: 100,
          completed: true,
          completedAt: '2026-11-29T09:00:00Z',
          updatedAt: '2026-11-29T09:00:00Z',
        },
      ],
      dailyStudyLog: {
        '2026-12-02': {
          dateKey: '2026-12-02',
          seconds: 600,
          items: {
            'masterclass:mc1': {
              itemType: 'masterclass',
              itemId: 'mc1',
              title: 'System Design Talk',
              seconds: 600,
              lastUpdatedAt: '2026-12-02T10:00:00Z',
            },
          },
        },
      },
      lessonsByCourseId: {},
    });

    expect(history).toHaveLength(2);
    expect(history[0].itemType).toBe('masterclass');
    expect(history[1].itemType).toBe('course');
  });
});
