import {
  DEFAULT_USER_PRIVACY,
  type Certificate,
  type PublicLearnerProfile,
  type UserCareerEntry,
  type UserCareerInfo,
  type UserCertificateEntry,
  type UserCertificatesInfo,
  type UserPrivacySettings,
  type UserProfile,
  type UserRole,
  type UserSchoolEntry,
  type UserSchoolInfo,
  type UserSocialLinks,
  type UserWebsiteIcon,
  type UserWebsiteLink,
} from './types.ts';
import type { RecentCourseSummary, SmartStudentMetrics } from './studyMetrics.ts';

const VALID_WEBSITE_ICONS = new Set<UserWebsiteIcon>([
  'globe',
  'code',
  'briefcase',
  'book',
  'video',
  'sparkles',
  'link',
]);

export function sanitizeSafeUrl(
  raw: string | undefined,
  options?: { allowDataImage?: boolean; maxLength?: number }
): string {
  const value = (raw || '').trim();
  if (!value) return '';
  const maxLen = options?.maxLength ?? 512;
  if (value.length > maxLen) return '';

  if (options?.allowDataImage) {
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(value)) {
      return value;
    }
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Allow shorthand https domain like github.com/username
    if (!value.includes(':') && /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(value)) {
      return `https://${value}`;
    }
  }
  return '';
}

function normalizePlatformUrl(
  platform: Exclude<keyof UserSocialLinks, 'websites'>,
  raw: string | undefined
): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';

  const direct = sanitizeSafeUrl(trimmed, { allowDataImage: false, maxLength: 320 });
  if (direct) return direct;

  if (trimmed.includes(':')) return '';

  const cleanHandle = trimmed.replace(/^@+/, '').replace(/^\/+/, '');
  if (!cleanHandle || /\s/.test(cleanHandle)) {
    if (platform === 'whatsapp') {
      const digits = trimmed.replace(/[^\d]/g, '');
      if (digits.length >= 6 && digits.length <= 16) {
        return `https://wa.me/${digits}`;
      }
    }
    return '';
  }

  switch (platform) {
    case 'github':
      return sanitizeSafeUrl(`https://github.com/${cleanHandle}`, { maxLength: 320 });
    case 'linkedin':
      return sanitizeSafeUrl(
        cleanHandle.startsWith('in/') || cleanHandle.startsWith('company/')
          ? `https://linkedin.com/${cleanHandle}`
          : `https://linkedin.com/in/${cleanHandle}`,
        { maxLength: 320 }
      );
    case 'twitter':
      return sanitizeSafeUrl(`https://x.com/${cleanHandle}`, { maxLength: 320 });
    case 'youtube':
      return sanitizeSafeUrl(
        trimmed.startsWith('@')
          ? `https://youtube.com/${trimmed}`
          : `https://youtube.com/@${cleanHandle}`,
        { maxLength: 320 }
      );
    case 'reddit': {
      const normalized = cleanHandle.replace(/^u\//i, '').replace(/^r\//i, '');
      const prefix = /^r\//i.test(cleanHandle) ? 'r' : 'u';
      return sanitizeSafeUrl(`https://reddit.com/${prefix}/${normalized}`, { maxLength: 320 });
    }
    case 'discord':
      return sanitizeSafeUrl(`https://discord.gg/${cleanHandle}`, { maxLength: 320 });
    case 'telegram':
      return sanitizeSafeUrl(`https://t.me/${cleanHandle}`, { maxLength: 320 });
    case 'whatsapp': {
      const digits = cleanHandle.replace(/[^\d]/g, '');
      return digits.length >= 6 && digits.length <= 16 ? `https://wa.me/${digits}` : '';
    }
    case 'kick':
      return sanitizeSafeUrl(`https://kick.com/${cleanHandle}`, { maxLength: 320 });
    case 'twitch':
      return sanitizeSafeUrl(`https://twitch.tv/${cleanHandle}`, { maxLength: 320 });
    default:
      return '';
  }
}

export function sanitizeUsername(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/^@+/, '');
  if (!trimmed) return '';
  // Never preserve an email domain if a user pastes an email address
  const beforeAt = trimmed.includes('@') ? trimmed.split('@')[0] : trimmed;
  return beforeAt
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
    .slice(0, 32);
}

export function sanitizePublicDisplayName(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return 'Student';
  // Never expose an email address as a public display name
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return trimmed.split('@')[0].slice(0, 120) || 'Student';
  }
  return trimmed.slice(0, 120) || 'Student';
}

export function formatPublicHandle(username?: string, fullName?: string, uid?: string): string {
  const explicit = sanitizeUsername(username);
  if (explicit) return `@${explicit}`;
  const rawName = (fullName || '').trim();
  if (rawName) {
    const safeName = sanitizePublicDisplayName(rawName);
    const fromName = sanitizeUsername(safeName.replace(/\s+/g, ''));
    if (fromName && fromName !== 'student') return `@${fromName}`;
  }
  const safeUid = (uid || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 6);
  return safeUid ? `@learner_${safeUid}` : '@learner';
}

export function resolvePrivacySettings(privacy?: Partial<UserPrivacySettings>): UserPrivacySettings {
  const cleanUsername = sanitizeUsername(privacy?.username);
  return {
    ...(cleanUsername ? { username: cleanUsername } : {}),
    showLearningProgress: privacy?.showLearningProgress ?? DEFAULT_USER_PRIVACY.showLearningProgress,
    showCurrentlyLearning:
      privacy?.showCurrentlyLearning ?? DEFAULT_USER_PRIVACY.showCurrentlyLearning,
    showCertificates: privacy?.showCertificates ?? DEFAULT_USER_PRIVACY.showCertificates,
    showBioAndCareer: privacy?.showBioAndCareer ?? DEFAULT_USER_PRIVACY.showBioAndCareer,
    showSchoolInfo: privacy?.showSchoolInfo ?? DEFAULT_USER_PRIVACY.showSchoolInfo,
    showSocialLinks: privacy?.showSocialLinks ?? DEFAULT_USER_PRIVACY.showSocialLinks,
    allowDirectMessages: privacy?.allowDirectMessages ?? DEFAULT_USER_PRIVACY.allowDirectMessages,
  };
}

export function sanitizeWebsiteLinks(websites?: UserWebsiteLink[]): UserWebsiteLink[] | undefined {
  if (!Array.isArray(websites)) return undefined;
  const cleaned: UserWebsiteLink[] = [];
  for (let i = 0; i < websites.length && cleaned.length < 10; i++) {
    const item = websites[i];
    if (!item || typeof item !== 'object') continue;
    const url = sanitizeSafeUrl(item.url, { allowDataImage: false, maxLength: 320 });
    if (!url) continue;
    const label = (item.label || '').trim().slice(0, 60) || 'Website';
    const icon: UserWebsiteIcon =
      item.icon && VALID_WEBSITE_ICONS.has(item.icon) ? item.icon : 'globe';
    cleaned.push({
      id: (item.id || `site_${i + 1}`).slice(0, 64),
      label,
      url,
      icon,
    });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

export function sanitizeSocialLinks(links?: UserSocialLinks): UserSocialLinks | undefined {
  if (!links) return undefined;
  const clean: UserSocialLinks = {};
  const keys: Array<Exclude<keyof UserSocialLinks, 'websites'>> = [
    'github',
    'linkedin',
    'twitter',
    'youtube',
    'reddit',
    'discord',
    'telegram',
    'whatsapp',
    'kick',
    'twitch',
    'website',
  ];
  for (const k of keys) {
    const safe = normalizePlatformUrl(k, links[k]);
    if (safe) clean[k] = safe;
  }
  const cleanWebsites = sanitizeWebsiteLinks(links.websites);
  if (cleanWebsites) {
    clean.websites = cleanWebsites;
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

export function sanitizeSchoolInfo(info?: UserSchoolInfo): UserSchoolInfo | undefined {
  if (!info) return undefined;
  const clean: UserSchoolInfo = {};
  if (info.institution?.trim()) clean.institution = info.institution.trim().slice(0, 160);
  if (info.fieldOfStudy?.trim()) clean.fieldOfStudy = info.fieldOfStudy.trim().slice(0, 160);
  if (info.degreeLevel?.trim()) clean.degreeLevel = info.degreeLevel.trim().slice(0, 80);
  if (info.graduationYear?.trim()) clean.graduationYear = info.graduationYear.trim().slice(0, 24);

  if (Array.isArray(info.entries)) {
    const entries: UserSchoolEntry[] = [];
    for (let i = 0; i < info.entries.length && entries.length < 15; i++) {
      const e = info.entries[i];
      if (!e || typeof e !== 'object') continue;
      const institution = (e.institution || '').trim().slice(0, 160);
      const fieldOfStudy = (e.fieldOfStudy || '').trim().slice(0, 160);
      const degreeLevel = (e.degreeLevel || '').trim().slice(0, 80);
      const graduationYear = (e.graduationYear || '').trim().slice(0, 24);
      if (!institution && !fieldOfStudy && !degreeLevel) continue;
      entries.push({
        id: (e.id || `sch_${i + 1}`).slice(0, 64),
        institution: institution || 'Institution',
        ...(fieldOfStudy ? { fieldOfStudy } : {}),
        ...(degreeLevel ? { degreeLevel } : {}),
        ...(graduationYear ? { graduationYear } : {}),
      });
    }
    if (entries.length > 0) clean.entries = entries;
  }

  return Object.keys(clean).length > 0 ? clean : undefined;
}

export function sanitizeCareerInfo(info?: UserCareerInfo): UserCareerInfo | undefined {
  if (!info) return undefined;
  const clean: UserCareerInfo = {};
  if (info.jobTitle?.trim()) clean.jobTitle = info.jobTitle.trim().slice(0, 140);
  if (info.company?.trim()) clean.company = info.company.trim().slice(0, 140);
  if (info.yearsExperience?.trim()) clean.yearsExperience = info.yearsExperience.trim().slice(0, 40);
  if (info.careerGoal?.trim()) clean.careerGoal = info.careerGoal.trim().slice(0, 200);
  if (info.skills?.trim()) clean.skills = info.skills.trim().slice(0, 400);

  if (Array.isArray(info.entries)) {
    const entries: UserCareerEntry[] = [];
    for (let i = 0; i < info.entries.length && entries.length < 15; i++) {
      const e = info.entries[i];
      if (!e || typeof e !== 'object') continue;
      const jobTitle = (e.jobTitle || '').trim().slice(0, 140);
      const company = (e.company || '').trim().slice(0, 140);
      const yearsExperience = (e.yearsExperience || '').trim().slice(0, 40);
      const summary = (e.summary || '').trim().slice(0, 300);
      if (!jobTitle && !company && !summary) continue;
      entries.push({
        id: (e.id || `car_${i + 1}`).slice(0, 64),
        jobTitle: jobTitle || 'Role',
        ...(company ? { company } : {}),
        ...(yearsExperience ? { yearsExperience } : {}),
        ...(summary ? { summary } : {}),
      });
    }
    if (entries.length > 0) clean.entries = entries;
  }

  return Object.keys(clean).length > 0 ? clean : undefined;
}

export function sanitizeCertificatesInfo(
  info?: UserCertificatesInfo
): UserCertificatesInfo | undefined {
  if (!info) return undefined;
  const clean: UserCertificatesInfo = {};
  if (info.headline?.trim()) clean.headline = info.headline.trim().slice(0, 200);
  if (info.showcaseNote?.trim()) clean.showcaseNote = info.showcaseNote.trim().slice(0, 600);
  if (info.externalCertificates?.trim()) {
    clean.externalCertificates = info.externalCertificates.trim().slice(0, 1000);
  }

  if (Array.isArray(info.entries)) {
    const entries: UserCertificateEntry[] = [];
    for (let i = 0; i < info.entries.length && entries.length < 20; i++) {
      const e = info.entries[i];
      if (!e || typeof e !== 'object') continue;
      const title = (e.title || '').trim().slice(0, 160);
      const issuer = (e.issuer || '').trim().slice(0, 140);
      const issuedYear = (e.issuedYear || '').trim().slice(0, 24);
      const credentialUrl = sanitizeSafeUrl(e.credentialUrl, {
        allowDataImage: false,
        maxLength: 320,
      });
      if (!title && !issuer) continue;
      entries.push({
        id: (e.id || `cert_${i + 1}`).slice(0, 64),
        title: title || 'Certificate',
        ...(issuer ? { issuer } : {}),
        ...(issuedYear ? { issuedYear } : {}),
        ...(credentialUrl ? { credentialUrl } : {}),
      });
    }
    if (entries.length > 0) clean.entries = entries;
  }

  return Object.keys(clean).length > 0 ? clean : undefined;
}

export function buildSanitizedPublicProfile(params: {
  profile: UserProfile;
  role: UserRole;
  metrics: SmartStudentMetrics;
  recentCourses: RecentCourseSummary[];
  certificates: Certificate[];
}): PublicLearnerProfile {
  const { profile, role, metrics, recentCourses, certificates } = params;
  const privacy = resolvePrivacySettings(profile.privacy);

  const safeAvatar = sanitizeSafeUrl(profile.avatarUrl, { allowDataImage: true, maxLength: 118000 });
  const safeBanner = sanitizeSafeUrl(profile.bannerUrl, { allowDataImage: true, maxLength: 178000 });

  const safeFullName = sanitizePublicDisplayName(profile.fullName);

  const doc: PublicLearnerProfile = {
    uid: profile.uid,
    fullName: safeFullName,
    ...(safeAvatar ? { avatarUrl: safeAvatar } : {}),
    ...(safeBanner ? { bannerUrl: safeBanner } : {}),
    role,
    privacy,
    updatedAt: new Date().toISOString(),
  };

  if (privacy.showBioAndCareer) {
    const bio = profile.bio?.trim().slice(0, 240);
    const description = profile.description?.trim().slice(0, 2000);
    const careerInfo = sanitizeCareerInfo(profile.careerInfo);
    if (bio) doc.bio = bio;
    if (description) doc.description = description;
    if (careerInfo) doc.careerInfo = careerInfo;
  }

  if (privacy.showLearningProgress) {
    const activeCourses = recentCourses.filter((c) => c.progressPercent > 0 || c.watchedSeconds > 0);
    const avgPct =
      activeCourses.length > 0
        ? Math.min(
            100,
            Math.round(
              activeCourses.reduce((sum, item) => sum + item.progressPercent, 0) /
                activeCourses.length
            )
          )
        : metrics.completedCoursesCount > 0
        ? 100
        : 0;

    doc.level = metrics.levelInfo.level;
    doc.totalXp = metrics.totalXp;
    doc.streakDays = metrics.currentStreak;
    doc.enrolledCoursesCount = metrics.enrolledCoursesCount;
    doc.completedCoursesCount = metrics.completedCoursesCount;
    doc.completedLessonsCount = metrics.completedLessonsCount;
    doc.overallProgressPercent = avgPct;
    doc.totalFocusMinutes = Math.round(metrics.totalFocusSeconds / 60);
  }

  if (privacy.showCurrentlyLearning) {
    const activeCourse =
      recentCourses.find((c) => !c.completed) || recentCourses[0];
    if (activeCourse) {
      doc.currentCourseId = activeCourse.course.id;
      doc.currentCourseTitle = activeCourse.course.title.slice(0, 200);
      if (activeCourse.lastLessonTitle) {
        doc.currentLessonTitle = activeCourse.lastLessonTitle.slice(0, 200);
      }
    }
  }

  if (privacy.showCertificates) {
    const validCerts = certificates.filter((c) => !c.revoked);
    doc.certificatesCount = validCerts.length;
    if (validCerts.length > 0) {
      doc.certificateTitles = validCerts.slice(0, 6).map((c) => c.courseTitle.slice(0, 160));
    }
    const certInfo = sanitizeCertificatesInfo(profile.certificatesInfo);
    if (certInfo) doc.certificatesInfo = certInfo;
  }

  if (privacy.showSchoolInfo) {
    const school = sanitizeSchoolInfo(profile.schoolInfo);
    if (school) doc.schoolInfo = school;
  }

  if (privacy.showSocialLinks) {
    const socials = sanitizeSocialLinks(profile.socialLinks);
    if (socials) doc.socialLinks = socials;
  }

  return doc;
}
