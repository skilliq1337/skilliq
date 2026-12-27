export type AppTheme = 'light' | 'dark' | 'system';
export type AppLanguage = 'en' | 'fr' | 'es' | 'ar';
export type UserRole = 'student' | 'partner' | 'admin';
export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';
export type PublishStatus = 'draft' | 'pending_review' | 'published' | 'rejected' | 'hidden';
export type LessonLockState = 'locked' | 'unlocked' | 'completed' | 'unavailable';
export type CourseTrackType = 'course' | 'project';
export type CertificateDesignType = 'course' | 'project';
export type ClientOs = 'windows' | 'linux' | 'macos' | 'android' | 'ios' | 'other';
export type ClientType = 'desktop' | 'web';

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  emailVerified: boolean;
  role: UserRole;
  createdAt: string;
  updatedAt?: string;
}

export type UserWebsiteIcon =
  | 'globe'
  | 'code'
  | 'briefcase'
  | 'book'
  | 'video'
  | 'sparkles'
  | 'link';

export interface UserWebsiteLink {
  id: string;
  label: string;
  url: string;
  icon?: UserWebsiteIcon;
}

export interface UserSocialLinks {
  github?: string;
  linkedin?: string;
  twitter?: string;
  youtube?: string;
  reddit?: string;
  discord?: string;
  telegram?: string;
  whatsapp?: string;
  kick?: string;
  twitch?: string;
  website?: string;
  websites?: UserWebsiteLink[];
}

export interface UserSchoolEntry {
  id: string;
  institution: string;
  fieldOfStudy?: string;
  degreeLevel?: string;
  graduationYear?: string;
}

export interface UserSchoolInfo {
  institution?: string;
  fieldOfStudy?: string;
  degreeLevel?: string;
  graduationYear?: string;
  entries?: UserSchoolEntry[];
}

export interface UserCareerEntry {
  id: string;
  jobTitle: string;
  company?: string;
  yearsExperience?: string;
  summary?: string;
}

export interface UserCareerInfo {
  jobTitle?: string;
  company?: string;
  yearsExperience?: string;
  careerGoal?: string;
  skills?: string;
  entries?: UserCareerEntry[];
}

export interface UserCertificateEntry {
  id: string;
  title: string;
  issuer?: string;
  issuedYear?: string;
  credentialUrl?: string;
}

export interface UserCertificatesInfo {
  headline?: string;
  showcaseNote?: string;
  externalCertificates?: string;
  entries?: UserCertificateEntry[];
}

export interface PersonalPrivateNote {
  id: string;
  title: string;
  content: string;
  tag?: LessonNoteTag;
  updatedAt: string;
}

export interface UserNoteSettings {
  defaultTag?: LessonNoteTag;
  autoTimestamp?: boolean;
  personalScratchpad?: string;
  personalNotes?: PersonalPrivateNote[];
}

export interface UserStudyPreferences {
  dailyGoalMinutes?: number;
  autoFullscreenOnFocus?: boolean;
  defaultPlaybackSpeed?: 1 | 1.25 | 1.5;
  contentLanguages?: AppLanguage[];
  reminderTime?: string;
  removedLearningCourseIds?: string[];
}

export interface UserPrivacySettings {
  username?: string;
  showLearningProgress: boolean;
  showCurrentlyLearning: boolean;
  showCertificates: boolean;
  showBioAndCareer: boolean;
  showSchoolInfo: boolean;
  showSocialLinks: boolean;
  allowDirectMessages: boolean;
}

export const DEFAULT_USER_PRIVACY: UserPrivacySettings = {
  showLearningProgress: true,
  showCurrentlyLearning: true,
  showCertificates: true,
  showBioAndCareer: true,
  showSchoolInfo: true,
  showSocialLinks: true,
  allowDirectMessages: true,
};

export interface UserProfile {
  uid: string;
  fullName: string;
  avatarUrl?: string;
  bannerUrl?: string;
  bio?: string;
  description?: string;
  preferredTheme: AppTheme;
  preferredLanguage: AppLanguage;
  desktopNotifications: boolean;
  totalXp: number;
  level: number;
  streakDays: number;
  lastActiveDate?: string;
  enrolledCount: number;
  completedCoursesCount: number;
  certificatesCount: number;
  socialLinks?: UserSocialLinks;
  schoolInfo?: UserSchoolInfo;
  careerInfo?: UserCareerInfo;
  certificatesInfo?: UserCertificatesInfo;
  noteSettings?: UserNoteSettings;
  studyPreferences?: UserStudyPreferences;
  privacy?: UserPrivacySettings;
  createdAt: string;
  updatedAt?: string;
}

export interface PublicLearnerProfile {
  uid: string;
  fullName: string;
  avatarUrl?: string;
  bannerUrl?: string;
  role?: UserRole;
  bio?: string;
  description?: string;
  privacy: UserPrivacySettings;
  level?: number;
  totalXp?: number;
  streakDays?: number;
  enrolledCoursesCount?: number;
  completedCoursesCount?: number;
  completedLessonsCount?: number;
  overallProgressPercent?: number;
  totalFocusMinutes?: number;
  currentCourseId?: string;
  currentCourseTitle?: string;
  currentLessonTitle?: string;
  certificatesCount?: number;
  certificateTitles?: string[];
  certificatesInfo?: UserCertificatesInfo;
  schoolInfo?: UserSchoolInfo;
  careerInfo?: UserCareerInfo;
  socialLinks?: UserSocialLinks;
  updatedAt: string;
}

export type ChatRoomType = 'direct' | 'group';

export interface ChatRoom {
  id: string;
  type: ChatRoomType;
  name: string;
  description?: string;
  participantIds: string[];
  participantNames?: Record<string, string>;
  createdBy: string;
  lastMessageText?: string;
  lastMessageSenderId?: string;
  lastMessageSenderName?: string;
  lastMessageAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserFeatureUnlocks {
  uid: string;
  vip?: boolean;
  directMessages?: boolean;
  groupChats?: boolean;
  note?: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string;
  text: string;
  reactions?: Record<string, string[]>;
  attachmentDataUrl?: string;
  attachmentMimeType?: 'image/webp' | 'image/jpeg' | 'image/png';
  attachmentExpiresAt?: string;
  attachmentExpiresAtMs?: number;
  attachmentExpired?: boolean;
  createdAt: string;
}

export type SupportTicketCategory =
  | 'technical'
  | 'course_content'
  | 'certificate'
  | 'account'
  | 'other';

export type SupportTicketPriority = 'low' | 'medium' | 'high';
export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  userEmail?: string;
  subject: string;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  description: string;
  status: SupportTicketStatus;
  adminResponderId?: string;
  adminResponderName?: string;
  lastReplyText?: string;
  lastReplyAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportTicketReply {
  id: string;
  ticketId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  message: string;
  createdAt: string;
}

export type ContactMessageTopic = 'general' | 'creator' | 'copyright' | 'technical';
export type ContactMessageStatus = 'new' | 'in_progress' | 'replied' | 'archived';

export interface ContactMessage {
  id: string;
  senderName: string;
  senderEmail: string;
  topic: ContactMessageTopic;
  message: string;
  status: ContactMessageStatus;
  userId?: string;
  adminNote?: string;
  handledByUid?: string;
  handledByName?: string;
  createdAt: string;
  updatedAt: string;
}

export type CategorySection = 'courses' | 'projects' | 'masterclasses';

export interface Category {
  id: string;
  name: string;
  slug: string;
  parentId?: string;
  orderIndex?: number;
  description?: string;
  sections?: CategorySection[];
  createdAt: string;
  updatedAt?: string;
}

export interface CreatorChannel {
  channelId: string;
  channelName: string;
  customUrl?: string;
  description: string;
  thumbnailUrl: string;
  bannerUrl?: string;
  subscriberCount: number | null;
  subscriberCountHidden: boolean;
  videoCount: number | null;
  channelUrl: string;
  syncedAt: string;
}

export interface Course {
  id: string;
  title: string;
  description: string;
  playlistId: string;
  categoryId: string;
  categoryName: string;
  channelId: string;
  channelName: string;
  thumbnailUrl: string;
  difficulty: DifficultyLevel;
  language: AppLanguage;
  status: PublishStatus;
  lessonCount: number;
  totalDurationSeconds: number;
  requiredWatchPercent: number;
  enrollmentCount: number;
  rating: number;
  viewCount?: number | null;
  likeCount?: number | null;
  commentCount?: number | null;
  statsSyncedAt?: string;
  courseType?: CourseTrackType;
  isFixture?: boolean;
  submittedByUid?: string;
  submittedByName?: string;
  submittedByEmail?: string;
  reviewNote?: string;
  reviewedByUid?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface VideoLesson {
  id: string;
  courseId: string;
  playlistId: string;
  videoId: string;
  orderIndex: number;
  title: string;
  description: string;
  thumbnailUrl: string;
  durationSeconds: number;
  channelId: string;
  channelName: string;
  publishedAt?: string;
  viewCount: number | null;
  likeCount: number | null;
  commentCount?: number | null;
  isAvailable: boolean;
}

export interface Masterclass {
  id: string;
  videoId: string;
  title: string;
  description: string;
  categoryId: string;
  categoryName: string;
  channelId: string;
  channelName: string;
  thumbnailUrl: string;
  durationSeconds: number;
  language: AppLanguage;
  status: PublishStatus;
  viewCount: number | null;
  likeCount: number | null;
  commentCount?: number | null;
  issuesCertificate: false;
  isFixture?: boolean;
  submittedByUid?: string;
  submittedByName?: string;
  submittedByEmail?: string;
  reviewNote?: string;
  reviewedByUid?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Enrollment {
  id: string;
  userId: string;
  courseId: string;
  enrolledAt: string;
  lastAccessedAt: string;
  currentLessonId?: string;
}

export interface WatchedInterval {
  start: number;
  end: number;
}

export interface DailyStudyItemEntry {
  itemType: 'course' | 'masterclass';
  itemId: string;
  title: string;
  seconds: number;
  lessonIds?: string[];
  lastUpdatedAt: string;
}

export interface DailyStudyLogEntry {
  dateKey: string;
  seconds: number;
  items: Record<string, DailyStudyItemEntry>;
}

export interface LessonProgress {
  id: string;
  userId: string;
  courseId: string;
  lessonId: string;
  lastPositionSeconds: number;
  watchedSeconds: number;
  watchedPercent: number;
  completed: boolean;
  completedAt?: string;
  updatedAt: string;
}

export interface CourseProgress {
  id: string;
  userId: string;
  courseId: string;
  completedLessonIds: string[];
  totalLessons: number;
  progressPercent: number;
  completed: boolean;
  completedAt?: string;
  updatedAt: string;
}

export interface Certificate {
  certificateId: string;
  userId: string;
  studentName: string;
  courseId: string;
  courseTitle: string;
  creatorName: string;
  certificateType?: CertificateDesignType;
  issuedAt: string;
  revoked: boolean;
}

export interface XpTransaction {
  id: string;
  userId: string;
  amount: number;
  reason: 'lesson_completed' | 'course_completed' | 'streak_bonus' | 'milestone';
  sourceId: string;
  description?: string;
  createdAt: string;
}

export interface Achievement {
  id: string;
  userId: string;
  code: string;
  title: string;
  description: string;
  unlockedAt: string;
}

export interface Bookmark {
  id: string;
  userId: string;
  itemType: 'course' | 'masterclass';
  itemId: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
  kind?: 'info' | 'update' | 'announcement' | 'course';
  targetPlatform?: 'all' | 'web' | 'desktop' | 'android';
  sentByAdmin?: boolean;
}

export interface PlatformSettings {
  requiredWatchPercent: number;
  xpPerLesson: number;
  xpPerCourse: number;
  xpStreakBonus: number;
  allowPublicCatalogPreview: boolean;
  requireAdminApprovalForPartners?: boolean;
  allowNewRegistrations?: boolean;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  enableCommunityChat?: boolean;
  enableSupportTickets?: boolean;
  enableProjectsCertificates?: boolean;
  strictSequentialUnlock?: boolean;
  maxPlaybackSpeed?: number;
  minAppVersionDesktop?: string;
  minAppVersionAndroid?: string;
  featuredAnnouncement?: string;
  updatedAt: string;
  updatedBy?: string;
}

export type PlatformKey = 'web' | 'desktop' | 'android';

export interface PlatformUsageSnapshot {
  version: string;
  lastSeenAt: string;
  os?: ClientOs;
}

export interface UserTelemetryRouteEntry {
  route: AppRoute;
  label: string;
  courseId?: string;
  courseTitle?: string;
  timestamp: string;
}

export interface UserTelemetryCourseStats {
  title: string;
  seconds: number;
  isProject: boolean;
  lastVisitedAt: string;
}

export interface UserTelemetry {
  uid: string;
  os: ClientOs;
  clientType: ClientType;
  appVersion: string;
  platformRaw: string;
  platformVersions?: Partial<Record<PlatformKey, PlatformUsageSnapshot>>;
  currentRoute: AppRoute;
  activeCourseId?: string;
  activeCourseTitle?: string;
  activeProjectId?: string;
  activeProjectTitle?: string;
  recentRoutes: UserTelemetryRouteEntry[];
  totalStudySeconds: number;
  projectStudySeconds: Record<string, UserTelemetryCourseStats>;
  lastSeenAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface YouTubePlaylistImportResult {
  playlist: {
    playlistId: string;
    title: string;
    description: string;
    thumbnailUrl: string;
    itemCount: number;
  };
  channel: CreatorChannel;
  videos: Array<{
    videoId: string;
    orderIndex: number;
    title: string;
    description: string;
    thumbnailUrl: string;
    durationSeconds: number;
    publishedAt?: string;
    viewCount: number | null;
    likeCount: number | null;
    commentCount?: number | null;
    isAvailable: boolean;
  }>;
}

export interface YouTubeVideoImportResult {
  video: {
    videoId: string;
    title: string;
    description: string;
    thumbnailUrl: string;
    durationSeconds: number;
    publishedAt?: string;
    viewCount: number | null;
    likeCount: number | null;
    commentCount?: number | null;
  };
  channel: CreatorChannel;
}

export interface YouTubePublicStatsItem {
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  lessonCount?: number | null;
  totalDurationSeconds?: number | null;
}

export interface YouTubePublicStatsResponse {
  videos: Record<string, YouTubePublicStatsItem>;
  playlists: Record<string, YouTubePublicStatsItem>;
  channels?: Record<string, CreatorChannel>;
}

export type LessonNoteTag = 'concept' | 'question' | 'code' | 'summary';

export interface LessonNote {
  id: string;
  userId: string;
  courseId: string;
  lessonId: string;
  lessonTitle?: string;
  videoId: string;
  timestampSeconds: number;
  content: string;
  tag: LessonNoteTag;
  createdAt: string;
  updatedAt: string;
}

export type VideoIssueType =
  | 'broken_video'
  | 'broken_link'
  | 'audio_subtitles'
  | 'wrong_order'
  | 'other';

export type VideoIssueStatus = 'open' | 'in_review' | 'resolved' | 'dismissed';

export interface VideoIssueReport {
  id: string;
  reporterUid: string;
  reporterName: string;
  reporterEmail?: string;
  itemType: 'course' | 'masterclass';
  courseId?: string;
  courseTitle: string;
  lessonId?: string;
  lessonTitle: string;
  videoId: string;
  channelId?: string;
  channelName?: string;
  issueType: VideoIssueType;
  description: string;
  status: VideoIssueStatus;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface YouTubeCommentItem {
  id: string;
  authorName: string;
  authorAvatarUrl: string;
  text: string;
  likeCount: number;
  publishedAt: string;
}

export interface YouTubeVideoDetailsResponse {
  stats: YouTubePublicStatsItem;
  channel: CreatorChannel | null;
  comments: YouTubeCommentItem[];
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
}

export type AppRoute =
  | 'welcome'
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'verify-email'
  | 'verify-certificate'
  | 'about'
  | 'copyright'
  | 'privacy'
  | 'terms'
  | 'cookies'
  | 'accessibility'
  | 'contact'
  | 'help-desk'
  | 'creator-program'
  | 'desktop-app'
  | 'dashboard'
  | 'explore'
  | 'projects'
  | 'categories'
  | 'course-details'
  | 'masterclass-details'
  | 'learning-player'
  | 'masterclasses'
  | 'my-learning'
  | 'certificates'
  | 'bookmarks'
  | 'history'
  | 'achievements'
  | 'notifications'
  | 'community'
  | 'support'
  | 'profile'
  | 'settings'
  | 'creator'
  | 'admin';
