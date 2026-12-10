import { describe, expect, it } from 'vitest';
import {
  buildSanitizedPublicProfile,
  formatPublicHandle,
  resolvePrivacySettings,
  sanitizePublicDisplayName,
  sanitizeSafeUrl,
  sanitizeSocialLinks,
  sanitizeUsername,
} from '../src/shared/publicProfile.ts';
import { computeSmartStudentMetrics } from '../src/shared/studyMetrics.ts';
import type { Certificate, Course, UserProfile } from '../src/shared/types.ts';

const baseProfile: UserProfile = {
  uid: 'student_1',
  fullName: 'Amina Benali',
  avatarUrl: 'https://example.com/avatar.png',
  bannerUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  bio: 'Cloud & TypeScript Engineer',
  description: 'Focusing on distributed backends and React systems.',
  preferredTheme: 'dark',
  preferredLanguage: 'en',
  desktopNotifications: true,
  totalXp: 420,
  level: 3,
  streakDays: 5,
  enrolledCount: 2,
  completedCoursesCount: 1,
  certificatesCount: 1,
  schoolInfo: {
    institution: '1337 Coding School',
    fieldOfStudy: 'Computer Science',
    degreeLevel: 'Engineering',
    graduationYear: '2027',
    entries: [
      {
        id: 'sch_2',
        institution: 'UM6P Benguerir',
        fieldOfStudy: 'Distributed Systems',
        degreeLevel: 'Certificate',
        graduationYear: '2026',
      },
    ],
  },
  careerInfo: {
    jobTitle: 'Full-Stack Developer',
    company: 'SKILLIQ Labs',
    yearsExperience: '2 years',
    careerGoal: 'Principal Systems Architect',
    skills: 'TypeScript, React, Firebase',
    entries: [
      {
        id: 'car_2',
        jobTitle: 'Backend Intern',
        company: 'CloudNode',
        yearsExperience: '6 months',
        summary: 'Built telemetry APIs',
      },
    ],
  },
  certificatesInfo: {
    headline: 'AWS & SKILLIQ Verified',
    showcaseNote: 'Completed full-stack web core',
    entries: [
      {
        id: 'cert_2',
        title: 'AWS Cloud Practitioner',
        issuer: 'Amazon Web Services',
        issuedYear: '2026',
        credentialUrl: 'https://aws.amazon.com/verify/123',
      },
      {
        id: 'cert_bad',
        title: 'Unsafe Link Cert',
        credentialUrl: 'javascript:alert(1)',
      },
    ],
  },
  socialLinks: {
    github: 'github.com/amina',
    linkedin: 'https://linkedin.com/in/amina',
    reddit: 'u/amina_dev',
    discord: 'discord.gg/skilliq',
    telegram: '@amina_tg',
    whatsapp: '+212600000000',
    kick: '@aminakick',
    twitch: 'amina_live',
    website: 'javascript:alert(1)',
    websites: [
      { id: 'w1', label: 'Portfolio', url: 'amina.dev', icon: 'briefcase' },
      { id: 'w_bad', label: 'XSS', url: 'javascript:alert(2)', icon: 'code' },
    ],
  },
  noteSettings: {
    defaultTag: 'code',
    autoTimestamp: true,
    personalScratchpad: 'Private study checklist',
    personalNotes: [
      {
        id: 'pn_1',
        title: 'Raft Consensus Private Note',
        content: 'Do not share this study note.',
        tag: 'concept',
        updatedAt: '2026-12-02T10:00:00Z',
      },
    ],
  },
  studyPreferences: {
    dailyGoalMinutes: 60,
    autoFullscreenOnFocus: true,
    defaultPlaybackSpeed: 1,
  },
  createdAt: '2026-10-01T10:00:00Z',
};

const sampleCourse: Course = {
  id: 'c_sys',
  title: 'Distributed Systems Architecture',
  description: 'Core distributed principles',
  playlistId: 'PL_SYS',
  categoryId: 'cat_1',
  categoryName: 'Engineering',
  channelId: 'ch_1',
  channelName: 'Systems Lab',
  thumbnailUrl: '',
  difficulty: 'advanced',
  language: 'en',
  status: 'published',
  lessonCount: 4,
  totalDurationSeconds: 2400,
  requiredWatchPercent: 80,
  enrollmentCount: 25,
  rating: 4.9,
  createdAt: '2026-10-15T10:00:00Z',
};

const sampleCert: Certificate = {
  certificateId: 'SKQ-2026-ABC123',
  userId: 'student_1',
  studentName: 'Amina Benali',
  courseId: 'c_sys',
  courseTitle: 'Distributed Systems Architecture',
  creatorName: 'Systems Lab',
  issuedAt: '2026-11-20T10:00:00Z',
  revoked: false,
};

describe('Public Learner Profile Sanitization & Privacy Redaction', () => {
  it('blocks unsafe javascript/data-html URLs and normalizes extended social platforms & websites', () => {
    expect(sanitizeSafeUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>', { allowDataImage: true })).toBe('');
    expect(
      sanitizeSafeUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==', { allowDataImage: true })
    ).toBe('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
    expect(sanitizeSafeUrl('github.com/amina')).toBe('https://github.com/amina');
    expect(sanitizeSafeUrl('https://linkedin.com/in/amina')).toBe('https://linkedin.com/in/amina');

    const socials = sanitizeSocialLinks(baseProfile.socialLinks);
    expect(socials?.github).toBe('https://github.com/amina');
    expect(socials?.linkedin).toBe('https://linkedin.com/in/amina');
    expect(socials?.reddit).toBe('https://reddit.com/u/amina_dev');
    expect(socials?.discord).toBe('https://discord.gg/skilliq');
    expect(socials?.telegram).toBe('https://t.me/amina_tg');
    expect(socials?.whatsapp).toBe('https://wa.me/212600000000');
    expect(socials?.kick).toBe('https://kick.com/aminakick');
    expect(socials?.twitch).toBe('https://twitch.tv/amina_live');
    expect(socials?.website).toBeUndefined();
    expect(socials?.websites).toEqual([
      { id: 'w1', label: 'Portfolio', url: 'https://amina.dev', icon: 'briefcase' },
    ]);
  });

  it('publishes all permitted multi-entry attributes while strictly isolating private notes', () => {
    const metrics = computeSmartStudentMetrics({
      uid: 'student_1',
      profile: baseProfile,
      courses: [sampleCourse],
      enrollments: [
        {
          id: 'student_1_c_sys',
          userId: 'student_1',
          courseId: 'c_sys',
          enrolledAt: '2026-12-01T10:00:00Z',
          lastAccessedAt: '2026-12-02T10:00:00Z',
        },
      ],
      lessonProgress: [],
      courseProgress: [],
      certificates: [sampleCert],
      xpTransactions: [],
      bookmarks: [],
      lessonNotes: [],
      dailyStudyLog: {
        '2026-12-02': {
          dateKey: '2026-12-02',
          seconds: 1800,
          items: {},
        },
      },
      now: new Date(2026, 11, 2, 12, 0, 0),
    });

    expect(metrics.dailyGoalMinutes).toBe(60);
    expect(metrics.dailyGoalPercent).toBe(50);

    const publicDoc = buildSanitizedPublicProfile({
      profile: baseProfile,
      role: 'student',
      metrics,
      recentCourses: [
        {
          course: sampleCourse,
          progressPercent: 50,
          completedLessons: 2,
          totalLessons: 4,
          completed: false,
          watchedSeconds: 1200,
          lastStudiedAt: '2026-12-02T10:00:00Z',
          lastLessonTitle: 'Consensus & Raft',
        },
      ],
      certificates: [sampleCert],
    });

    expect(publicDoc.bio).toBe('Cloud & TypeScript Engineer');
    expect(publicDoc.overallProgressPercent).toBe(50);
    expect(publicDoc.currentCourseTitle).toBe('Distributed Systems Architecture');
    expect(publicDoc.currentLessonTitle).toBe('Consensus & Raft');
    expect(publicDoc.schoolInfo?.institution).toBe('1337 Coding School');
    expect(publicDoc.schoolInfo?.entries).toHaveLength(1);
    expect(publicDoc.careerInfo?.entries).toHaveLength(1);
    expect(publicDoc.certificatesInfo?.entries?.[0]?.credentialUrl).toBe(
      'https://aws.amazon.com/verify/123'
    );
    expect(publicDoc.certificatesInfo?.entries?.[1]?.credentialUrl).toBeUndefined();
    expect(publicDoc.certificatesCount).toBe(1);
    expect(publicDoc.certificateTitles).toEqual(['Distributed Systems Architecture']);
    expect(publicDoc.socialLinks?.github).toBe('https://github.com/amina');
    expect(publicDoc.socialLinks?.websites).toHaveLength(1);
    // Private personal notes must never exist on public profile
    expect((publicDoc as unknown as Record<string, unknown>).noteSettings).toBeUndefined();
    expect(JSON.stringify(publicDoc)).not.toContain('Raft Consensus Private Note');
    expect(JSON.stringify(publicDoc)).not.toContain('Private study checklist');
  });

  it('physically omits hidden fields when user disables privacy toggles', () => {
    const privateProfile: UserProfile = {
      ...baseProfile,
      privacy: resolvePrivacySettings({
        showLearningProgress: false,
        showCurrentlyLearning: false,
        showCertificates: false,
        showBioAndCareer: false,
        showSchoolInfo: false,
        showSocialLinks: false,
        allowDirectMessages: false,
      }),
    };

    const metrics = computeSmartStudentMetrics({
      uid: 'student_1',
      profile: privateProfile,
      courses: [sampleCourse],
      enrollments: [],
      lessonProgress: [],
      courseProgress: [],
      certificates: [sampleCert],
      xpTransactions: [],
      bookmarks: [],
      lessonNotes: [],
      dailyStudyLog: {},
    });

    const publicDoc = buildSanitizedPublicProfile({
      profile: privateProfile,
      role: 'student',
      metrics,
      recentCourses: [
        {
          course: sampleCourse,
          progressPercent: 75,
          completedLessons: 3,
          totalLessons: 4,
          completed: false,
          watchedSeconds: 1800,
          lastStudiedAt: '2026-12-02T10:00:00Z',
          lastLessonTitle: 'Replication',
        },
      ],
      certificates: [sampleCert],
    });

    expect(publicDoc.bio).toBeUndefined();
    expect(publicDoc.description).toBeUndefined();
    expect(publicDoc.careerInfo).toBeUndefined();
    expect(publicDoc.schoolInfo).toBeUndefined();
    expect(publicDoc.socialLinks).toBeUndefined();
    expect(publicDoc.totalXp).toBeUndefined();
    expect(publicDoc.overallProgressPercent).toBeUndefined();
    expect(publicDoc.currentCourseTitle).toBeUndefined();
    expect(publicDoc.certificatesCount).toBeUndefined();
    expect(publicDoc.certificateTitles).toBeUndefined();
    expect(publicDoc.privacy.allowDirectMessages).toBe(false);
  });

  it('sanitizes handles and prevents email addresses from leaking in public profiles or display names', () => {
    expect(sanitizeUsername('@skilliq1337@gmail.com')).toBe('skilliq1337');
    expect(sanitizeUsername('@@John.Doe_99!!')).toBe('john.doe_99');
    expect(sanitizePublicDisplayName('skilliq1337@gmail.com')).toBe('skilliq1337');
    expect(sanitizePublicDisplayName('Amina Benali')).toBe('Amina Benali');
    expect(formatPublicHandle('skilliq_dev', 'Amina Benali', 'uid_1')).toBe('@skilliq_dev');
    expect(formatPublicHandle(undefined, 'skilliq1337@gmail.com', 'uid_1')).toBe('@skilliq1337');
    expect(formatPublicHandle(undefined, undefined, 'uid987654')).toBe('@learner_uid987');

    const leakyProfile: UserProfile = {
      ...baseProfile,
      fullName: 'skilliq1337@gmail.com',
      privacy: resolvePrivacySettings({
        username: 'secret.user@gmail.com',
      }),
    };

    const metrics = computeSmartStudentMetrics({
      uid: 'student_1',
      profile: leakyProfile,
      courses: [sampleCourse],
      enrollments: [],
      lessonProgress: [],
      courseProgress: [],
      certificates: [],
      xpTransactions: [],
      bookmarks: [],
      lessonNotes: [],
      dailyStudyLog: {},
    });

    const publicDoc = buildSanitizedPublicProfile({
      profile: leakyProfile,
      role: 'student',
      metrics,
      recentCourses: [],
      certificates: [],
    });

    expect(publicDoc.fullName).toBe('skilliq1337');
    expect(publicDoc.privacy.username).toBe('secret.user');
    expect(JSON.stringify(publicDoc)).not.toContain('@gmail.com');
  });
});
