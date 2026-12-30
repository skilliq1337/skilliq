import type { TextStyle } from 'react-native';
import type { MobileLanguageCode } from './theme.ts';

export interface MobileStrings {
  tabs: {
    courses: string;
    projects: string;
    masterclass: string;
    profile: string;
    settings: string;
  };
  common: {
    all: string;
    search: string;
    cancel: string;
    ok: string;
    save: string;
    saved: string;
    delete: string;
    close: string;
    back: string;
    next: string;
    prev: string;
    skip: string;
    retry: string;
    verify: string;
    online: string;
    offline: string;
    loading: string;
    reset: string;
    noResults: string;
    signIn: string;
    signOut: string;
    continue: string;
    review: string;
    open: string;
    send: string;
    resend: string;
    refresh: string;
    showingRange: (from: number, to: number, total: number, page: number, totalPages: number) => string;
  };
  explore: {
    coursesTitle: string;
    coursesSubtitle: string;
    projectsTitle: string;
    projectsSubtitle: string;
    masterclassTitle: string;
    masterclassSubtitle: string;
    searchPlaceholder: (section: string) => string;
    filters: string;
    subCategories: string;
    level: string;
    language: string;
    sortBy: string;
    allLevels: string;
    beginner: string;
    intermediate: string;
    advanced: string;
    allLanguages: string;
    sortNewest: string;
    sortViews: string;
    sortLikes: string;
    sortDuration: string;
    resetFilters: string;
    favoritesFilter: string;
  };
  player: {
    emptyMessage: string;
    policyNote: string;
    watchProgress: (reqPct: number) => string;
    timeLeft: (time: string) => string;
    completedVerified: string;
    verifyComplete: string;
    watchToComplete: (reqPct: number) => string;
    nextLesson: string;
    prevLesson: string;
    speed: string;
    play: string;
    pause: string;
    rewind10: string;
    forward10: string;
    playbackInterrupted: (code: number) => string;
    playbackInterruptedSub: string;
    alternatePlayer: string;
    syllabus: (count: number) => string;
    notes: (count: number) => string;
    notePlaceholder: (time: string) => string;
    signInForNotes: string;
    masterclassDefaultDesc: string;
    certificateBadge: string;
    finalLessonCertHint: string;
    courseIncludesTitle: string;
    projectIncludesTitle: string;
    includesCrossPlatform: string;
    includesCertificate: string;
    editNote: string;
    deleteNote: string;
    deleteNoteTitle: string;
    deleteNoteMsg: string;
    noteUpdated: string;
    noteDeleted: string;
    deleteAction: string;
    lessonVerifiedTitle: string;
    lessonVerifiedMsg: (xp: number) => string;
    courseCompletedTitle: string;
    courseCompletedMsg: (xp: number, certId?: string | null) => string;
    completionFailedTitle: string;
    signInRequiredTitle: string;
    signInRequiredReportMsg: string;
    reportTitle: string;
    reportMsg: string;
    reportConfirm: string;
    reportedTitle: string;
    reportedMsg: string;
    reportErrorMsg: string;
    lockedLessonTitle: string;
    lockedLessonMsg: (reqPct: number) => string;
    autoAdvancing: string;
    focusMode: string;
    exitFocusMode: string;
    rotateView: string;
    quality: string;
    qualityAuto: string;
    qualityHint: (label: string) => string;
    cc: string;
    subtitlesOn: string;
    subtitlesOff: string;
    favorite: string;
    favorited: string;
    addedFavoriteToast: string;
    removedFavoriteToast: string;
    reportIssueBtn: string;
    reportSubtitle: string;
    reportTypeLabel: string;
    reportDetailsPlaceholder: string;
    submitReport: string;
    congratsTitle: string;
    congratsSubtitle: (courseTitle: string) => string;
    certificateReady: string;
    levelUpBadge: (level: number) => string;
    viewCertificates: string;
    keepLearning: string;
  };
  auth: {
    tagline: string;
    signInTitle: string;
    signInSubtitle: string;
    registerTitle: string;
    resetTitle: string;
    resetSubtitle: string;
    continueWithGoogle: string;
    orWithEmail: string;
    gmailLabel: string;
    fullNamePlaceholder: string;
    signInBtn: string;
    createAccountBtn: string;
    sendResetBtn: string;
    forgotPassword: string;
    createAccount: string;
    backToSignIn: string;
    viewWelcomeGuide: string;
    googleBrowserNotice: string;
    googleLaunchFallback: string;
    enterGmailError: string;
    passwordLengthError: string;
    invalidCredsError: string;
    emailInUseError: string;
    authFailedError: string;
  };
  welcome: {
    skip: string;
    back: string;
    next: string;
    getStarted: string;
    builtBy: string;
    steps: Array<{
      eyebrow: string;
      title: string;
      lead: string;
      items: Array<{ title: string; desc: string }>;
    }>;
    readyNotesTitle: string;
    readyNotes: string[];
  };
  settings: {
    guestName: string;
    guestSubtitle: string;
    learningHub: string;
    myLearningTitle: string;
    myLearningMeta: (enrolled: number, saved: number, certs: number) => string;
    communityTitle: string;
    communityMeta: string;
    appearance: string;
    dark: string;
    light: string;
    language: string;
    studyPreferences: string;
    dailyGoal: (mins: number) => string;
    learningReminders: string;
    learningRemindersSub: string;
    reminderTime: string;
    testReminder: string;
    testReminderTitle: string;
    testReminderMsg: (mins: number) => string;
    dailyReminderTitle: string;
    dailyReminderMsg: (mins: number) => string;
    keepLearningTitle: string;
    keepLearningMsg: (courseTitle: string, pct: number, streakDays: number) => string;
    resumeCourseBtn: string;
    importantPages: string;
    welcomeGuideTitle: string;
    welcomeGuideSub: string;
    about: string;
    creators: string;
    support: string;
    contact: string;
    privacy: string;
    terms: string;
    copyright: string;
    website: string;
    appInfo: string;
    androidVersion: string;
    connection: string;
    videoPolicy: string;
    embedOnly: string;
    signOutTitle: string;
    signOutConfirmMsg: string;
    saveErrorTitle: string;
    goalSaveError: string;
    notifSaveError: string;
    prefSavedTitle: string;
    prefSavedMsg: string;
    notificationsDeniedTitle: string;
    notificationsDeniedMsg: string;
    reminderScheduledMsg: (time: string, mins: number) => string;
    reminderDisabledMsg: string;
    editAccountHint: string;
    deleteAccountTitle: string;
    deleteAccountBtn: string;
    deleteAccountHint: string;
    deleteAccountConfirmMsg: string;
    deleteAccountPasswordHint: string;
    deleteAccountPasswordPlaceholder: string;
    deleteAccountDeleting: string;
    deleteAccountSuccessTitle: string;
    deleteAccountSuccessMsg: string;
    deleteAccountWrongPassword: string;
    deleteAccountOfflineError: string;
    deleteAccountCancelledError: string;
    deleteAccountFailed: string;
    deleteAccountAdminProtected: string;
  };
  profile: {
    authSub: string;
    editProfile: string;
    firstNameLabel: string;
    firstNamePlaceholder: string;
    lastNameLabel: string;
    lastNamePlaceholder: string;
    certificateNameHint: string;
    certificateNamePreview: (name: string) => string;
    bioPlaceholder: string;
    privacy: string;
    showProgress: string;
    showActiveCourse: string;
    showCertificates: string;
    allowDirectMessages: string;
    invalidNameTitle: string;
    invalidNameMsg: string;
    savedTitle: string;
    savedMsg: string;
    saveFailedTitle: string;
    tabCertificates: string;
    tabAchievements: string;
    tabFavorites: string;
    tabEdit: string;
    xpToNextLevel: (remaining: number, nextLevel: number) => string;
    certificatesTitle: string;
    achievementsTitle: string;
    favoritesTitle: string;
    badgesUnlocked: (unlocked: number, total: number) => string;
    filterAll: string;
    filterUnlocked: string;
    filterLocked: string;
    noFavorites: string;
    noCerts: string;
    viewAll: string;
  };
  myLearning: {
    authSub: string;
    noEnrolled: string;
    noSaved: string;
    noCerts: string;
    verifiedCertTitle: string;
    invalidCertTitle: string;
    verifiedCertMsg: (id: string) => string;
    invalidCertMsg: string;
    verifyUnavailableTitle: string;
    removeCourseTitle: string;
    removeCourseConfirm: (title: string) => string;
    removeCourseBtn: string;
    courseRemovedTitle: string;
    courseRemovedMsg: string;
    removeCourseFailed: string;
  };
  community: {
    authSub: string;
    verifyEmailBanner: string;
    verifyEmailRequiredTitle: string;
    verifyEmailRequiredMsg: string;
    dmLockedMsg: (req: number, cur: number) => string;
    groupLockedMsg: (req: number, cur: number) => string;
    cannotStartChat: string;
    sendFailed: string;
    sendTooFastError: string;
    deleteMsgTitle: string;
    deleteMsgConfirm: string;
    participantOnly: (count: number) => string;
    writeMessagePlaceholder: string;
    messageBtn: string;
    closedBtn: string;
    hiddenByLearner: string;
    learnerFallback: string;
    participantsCount: (count: number) => string;
    attachmentDesktopOnly: string;
    attachmentExpired: string;
    newGroupBtn: string;
    groupNamePlaceholder: string;
    groupDescPlaceholder: string;
    createGroupBtn: string;
    selectMembersHint: string;
    membersLabel: string;
    addMembersTitle: string;
    addMembersBtn: string;
    removeMemberBtn: string;
    leaveGroupBtn: string;
    leaveGroupTitle: string;
    leaveGroupConfirm: string;
    deleteGroupBtn: string;
    deleteGroupTitle: string;
    deleteGroupConfirm: string;
    clearChatBtn: string;
    clearChatTitle: string;
    clearChatConfirm: string;
    deleteChatBtn: string;
    deleteChatTitle: string;
    deleteChatConfirm: string;
    privateRoomBadge: string;
    groupBadge: string;
    directBadge: string;
    ownerBadge: string;
    viewProfileBtn: string;
    overallProgressLabel: string;
    learningNowLabel: string;
    sortRecent: string;
    sortXp: string;
    sortName: string;
    unreadLabel: string;
    groupCreatedTitle: string;
    membersAddedTitle: string;
    groupLeftTitle: string;
    groupDeletedTitle: string;
    chatClearedTitle: string;
    chatDeletedTitle: string;
  };
}

const EN: MobileStrings = {
  tabs: {
    courses: 'Courses',
    projects: 'Projects',
    masterclass: 'MasterClass',
    profile: 'Profile',
    settings: 'Settings',
  },
  common: {
    all: 'All',
    search: 'Search',
    cancel: 'Cancel',
    ok: 'OK',
    save: 'Save',
    saved: 'Saved',
    delete: 'Delete',
    close: 'Close',
    back: 'Back',
    next: 'Next',
    prev: 'Prev',
    skip: 'Skip',
    retry: 'Retry',
    verify: 'Verify',
    online: 'Online',
    offline: 'Offline',
    loading: 'Loading...',
    reset: 'Reset',
    noResults: 'No matching items found.',
    signIn: 'Sign In',
    signOut: 'Sign Out',
    continue: 'Continue',
    review: 'Review',
    open: 'Open',
    send: 'Send',
    resend: 'Resend',
    refresh: 'Refresh',
    showingRange: (from, to, total, page, totalPages) =>
      `Showing ${from}–${to} of ${total} · Page ${page} of ${totalPages}`,
  },
  explore: {
    coursesTitle: 'Courses',
    coursesSubtitle: 'Structured sequential playlists built for mastery',
    projectsTitle: 'Projects',
    projectsSubtitle: 'Hands-on portfolio tracks with verified certificates',
    masterclassTitle: 'MasterClass',
    masterclassSubtitle: 'Standalone deep-dive sessions from top creators',
    searchPlaceholder: (section) => `Search ${section.toLowerCase()}, creators...`,
    filters: 'Filters',
    subCategories: 'Sub-categories',
    level: 'Level',
    language: 'Language',
    sortBy: 'Sort by',
    allLevels: 'All Levels',
    beginner: 'Beginner',
    intermediate: 'Intermediate',
    advanced: 'Advanced',
    allLanguages: 'All Languages',
    sortNewest: 'Newest',
    sortViews: 'Most Viewed',
    sortLikes: 'Most Liked',
    sortDuration: 'Longest',
    resetFilters: 'Reset Filters',
    favoritesFilter: 'Favorites',
  },
  player: {
    emptyMessage: 'Select a course, project, or masterclass to start watching.',
    policyNote: 'Official streaming embed · Offline video download disabled',
    watchProgress: (reqPct) => `Watch progress (${reqPct}% required)`,
    timeLeft: (time) => `${time} left to verify`,
    completedVerified: 'Completed & Verified',
    verifyComplete: 'Verify & Complete Lesson',
    watchToComplete: (reqPct) => `Watch ${reqPct}% to Complete`,
    nextLesson: 'Next Lesson',
    prevLesson: 'Prev Lesson',
    speed: 'Speed',
    play: 'Play',
    pause: 'Pause',
    rewind10: '-10s',
    forward10: '+10s',
    playbackInterrupted: (code) => `Playback interrupted (code ${code})`,
    playbackInterruptedSub:
      'Tap retry to reload the embedded player or switch to the alternate embed host.',
    alternatePlayer: 'Alternate Player',
    syllabus: (count) => `Syllabus (${count})`,
    notes: (count) => `Notes (${count})`,
    notePlaceholder: (time) => `Note at ${time}...`,
    signInForNotes: 'Sign in to save personal lesson notes.',
    masterclassDefaultDesc: 'Standalone MasterClass session (no certificate issued).',
    certificateBadge: 'Certificate',
    finalLessonCertHint: 'Complete all lessons & this final video to automatically unlock your certificate in your profile.',
    courseIncludesTitle: 'This course includes:',
    projectIncludesTitle: 'This project includes:',
    includesCrossPlatform: 'Access on mobile, web, and desktop',
    includesCertificate: 'Certificate of completion',
    editNote: 'Edit note',
    deleteNote: 'Delete note',
    deleteNoteTitle: 'Delete note?',
    deleteNoteMsg: 'This lesson note will be permanently removed.',
    noteUpdated: 'Note updated',
    noteDeleted: 'Note deleted',
    deleteAction: 'Delete',
    lessonVerifiedTitle: 'Lesson Verified!',
    lessonVerifiedMsg: (xp) => `Great progress! You earned +${xp} XP. Next lesson is unlocked.`,
    courseCompletedTitle: 'Certificate Issued!',
    courseCompletedMsg: (xp, certId) =>
      certId
        ? `Congratulations! +${xp} XP earned. Certificate ID: ${certId}`
        : `Congratulations! Track completed (+${xp} XP earned).`,
    completionFailedTitle: 'Completion Not Verified',
    signInRequiredTitle: 'Sign In Required',
    signInRequiredReportMsg: 'Sign in to submit a video issue report.',
    reportTitle: 'Report Video Issue',
    reportMsg: 'Report this video as unavailable or broken?',
    reportConfirm: 'Report',
    reportedTitle: 'Report Submitted',
    reportedMsg: 'Thank you. Our team will review this video shortly.',
    reportErrorMsg: 'Could not submit report right now.',
    lockedLessonTitle: 'Lesson Locked',
    lockedLessonMsg: (reqPct) =>
      `Complete ${reqPct}% of the current lesson and tap Verify to unlock the next lesson.`,
    autoAdvancing: 'Lesson finished — verifying your progress...',
    focusMode: 'Focus Mode',
    exitFocusMode: 'Exit Focus',
    rotateView: 'Rotate',
    quality: 'Quality',
    qualityAuto: 'Auto',
    qualityHint: (label) => `Requested ${label} quality (depends on stream availability).`,
    cc: 'CC',
    subtitlesOn: 'Subtitles On',
    subtitlesOff: 'Subtitles Off',
    favorite: 'Favorite',
    favorited: 'Favorited',
    addedFavoriteToast: 'Added to your favorites',
    removedFavoriteToast: 'Removed from favorites',
    reportIssueBtn: 'Report Issue',
    reportSubtitle: 'Tell us what went wrong with this lesson video.',
    reportTypeLabel: 'Issue Type',
    reportDetailsPlaceholder: 'Add details to help us fix it faster (optional)...',
    submitReport: 'Submit Report',
    congratsTitle: 'Congratulations!',
    congratsSubtitle: (courseTitle) =>
      `You should be proud — you completed "${courseTitle}" from start to finish!`,
    certificateReady: 'Official Verified Certificate',
    levelUpBadge: (level) => `LEVEL UP · LVL ${level}!`,
    viewCertificates: 'My Certificates',
    keepLearning: 'Keep Learning',
  },
  auth: {
    tagline: 'Structured Virtual School · Courses, Projects & MasterClasses',
    signInTitle: 'Sign in to SKILLIQ',
    signInSubtitle:
      'Sign in to unlock Courses, Projects, MasterClasses, progress sync, and certificates.',
    registerTitle: 'Create Student Account',
    resetTitle: 'Reset Password',
    resetSubtitle: 'Enter your registered @gmail.com address to receive a password reset link.',
    continueWithGoogle: 'Continue with Google (Gmail)',
    orWithEmail: 'or with email',
    gmailLabel: 'Gmail Address',
    fullNamePlaceholder: 'Alex Learner',
    signInBtn: 'Sign In',
    createAccountBtn: 'Create Account',
    sendResetBtn: 'Send Reset Link',
    forgotPassword: 'Forgot password?',
    createAccount: 'Create Account',
    backToSignIn: 'Back to Sign In',
    viewWelcomeGuide: 'How SKILLIQ works · View Welcome Guide',
    googleBrowserNotice:
      'Complete Google sign-in in your browser, then you will return automatically to SKILLIQ.',
    googleLaunchFallback:
      'Unable to launch Google sign-in. You can also sign in with your @gmail.com email and password below.',
    enterGmailError: 'Please enter your @gmail.com email address.',
    passwordLengthError: 'Password must be at least 6 characters.',
    invalidCredsError: 'Incorrect email or password.',
    emailInUseError: 'This @gmail.com address is already registered.',
    authFailedError: 'Authentication failed.',
  },
  welcome: {
    skip: 'Skip',
    back: 'Back',
    next: 'Next',
    getStarted: 'Get Started & Sign In',
    builtBy: 'built by :',
    steps: [
      {
        eyebrow: 'FREE VIRTUAL SCHOOL',
        title: 'Welcome to SKILLIQ',
        lead: 'Courses, Projects, and MasterClasses with verified certificates — free.',
        items: [
          {
            title: 'Free',
            desc: 'Open access to every track. Zero paywalls.',
          },
          {
            title: 'Creator-first',
            desc: 'Official embeds keep 100% creator credit.',
          },
          {
            title: 'Focused',
            desc: 'Built to finish, without distractions.',
          },
        ],
      },
      {
        eyebrow: 'HOW IT WORKS',
        title: 'Learn Step by Step',
        lead: 'Four clear habits guide you from your very first lesson to a verified certificate.',
        items: [
          {
            title: 'Pick Your Track',
            desc: 'Browse Courses, hands-on Projects, and deep-dive MasterClasses with smart filters.',
          },
          {
            title: 'Control Your Playback',
            desc: 'Use speed controls, -10s rewind, mute, and next/prev lesson controls right under the video.',
          },
          {
            title: 'Timestamped Study Notes',
            desc: 'Capture notes tied to the exact second so revision stays effortless.',
          },
          {
            title: 'Verify & Earn Certificates',
            desc: 'Complete every lesson in a Course or Project to earn XP and a shareable certificate.',
          },
        ],
      },
      {
        eyebrow: 'BUILT FOR YOU',
        title: 'Sync Everywhere',
        lead: 'Your progress, notes, streaks, and certificates stay linked across Android, Desktop, and Web.',
        items: [
          {
            title: 'Smart Offline Queue',
            desc: 'Progress saved offline automatically syncs when your connection returns.',
          },
          {
            title: 'Study Goals & Reminders',
            desc: 'Set daily study targets and choose when you want mobile study reminders.',
          },
          {
            title: 'Community Discussions',
            desc: 'Connect with verified learners in safe participant-only conversations.',
          },
          {
            title: '4 Languages & RTL',
            desc: 'Switch anytime between English, Français, Español, and العربية (RTL).',
          },
        ],
      },
      {
        eyebrow: 'READY TO START',
        title: 'Sign In & Begin',
        lead: 'Sign in with Google (Gmail) or your @gmail.com email to unlock your learning dashboard.',
        items: [],
      },
    ],
    readyNotesTitle: 'Good to Know',
    readyNotes: [
      'Stay signed in automatically across app restarts.',
      'Videos stream via official embeds (offline video downloading is disabled).',
      'Watch each lesson fully to verify completion and unlock the next one.',
      'Need support? Open Help Desk directly from Settings.',
    ],
  },
  settings: {
    guestName: 'Guest',
    guestSubtitle: 'Sign in with Google (Gmail) to sync progress',
    learningHub: 'Learning Hub',
    myLearningTitle: 'My Learning & Progress',
    myLearningMeta: (enrolled, saved, certs) =>
      `${enrolled} enrolled · ${saved} saved · ${certs} certs`,
    communityTitle: 'Community & Learner Chat',
    communityMeta: 'Verified peer discussions',
    appearance: 'Appearance',
    dark: 'Dark',
    light: 'Light',
    language: 'Language',
    studyPreferences: 'Study Preferences',
    dailyGoal: (mins) => `Daily Study Goal (${mins} min/day)`,
    learningReminders: 'Learning Reminders',
    learningRemindersSub: 'Show a daily reminder when it is time to study',
    reminderTime: 'Reminder Time',
    testReminder: 'Test Notification',
    testReminderTitle: 'Study Reminder Active',
    testReminderMsg: (mins) =>
      `Your daily goal is ${mins} minutes. Open a Course or Project to keep your streak going!`,
    dailyReminderTitle: 'Time for Your Daily Study',
    dailyReminderMsg: (mins) =>
      `Spend ${mins} minutes on SKILLIQ today to stay on track and grow your XP.`,
    keepLearningTitle: 'Keep Your Momentum Going!',
    keepLearningMsg: (courseTitle, pct, streakDays) =>
      streakDays > 0
        ? `${streakDays}-day streak! You are ${pct}% through "${courseTitle}".`
        : `Pick up where you left off — ${pct}% done in "${courseTitle}".`,
    resumeCourseBtn: 'Continue',
    importantPages: 'Important Pages & Help',
    welcomeGuideTitle: 'Welcome Guide & How to Use',
    welcomeGuideSub: 'Replay the onboarding walkthrough',
    about: 'About SKILLIQ',
    creators: 'Creator Program',
    support: 'Help Desk & Support',
    contact: 'Contact Us',
    privacy: 'Privacy Policy',
    terms: 'Terms of Service',
    copyright: 'Copyright & DMCA',
    website: 'Official Website',
    appInfo: 'App & Compliance',
    androidVersion: 'Android Version',
    connection: 'Connection',
    videoPolicy: 'Video Policy',
    embedOnly: 'Official Embed Only',
    signOutTitle: 'Sign Out',
    signOutConfirmMsg: 'Sign out of SKILLIQ on this Android device?',
    saveErrorTitle: 'Unable to Save',
    goalSaveError: 'Could not update your daily study goal right now.',
    notifSaveError: 'Could not update notification preference right now.',
    prefSavedTitle: 'Preferences Updated',
    prefSavedMsg: 'Your study preferences are now saved and synced.',
    notificationsDeniedTitle: 'Permission Required',
    notificationsDeniedMsg: 'Allow notifications in Android system settings to receive daily reminders when the app is closed.',
    reminderScheduledMsg: (time, mins) => `Daily notification scheduled for ${time} (${mins}m goal) — works even when closed.`,
    reminderDisabledMsg: 'Daily study notifications are now turned off.',
    editAccountHint: 'Edit First & Last Name (Certificate), bio & privacy',
    deleteAccountTitle: 'Delete Account',
    deleteAccountBtn: 'Delete Account',
    deleteAccountHint: 'Permanently delete your account, profile, enrollments, bookmarks, and notes.',
    deleteAccountConfirmMsg: 'Permanently delete your SKILLIQ account and learning records? This action cannot be undone.',
    deleteAccountPasswordHint: 'For your security, enter your current password to confirm deleting your account.',
    deleteAccountPasswordPlaceholder: 'Enter current password',
    deleteAccountDeleting: 'Deleting...',
    deleteAccountSuccessTitle: 'Account Deleted',
    deleteAccountSuccessMsg: 'Your account and personal learning records have been removed.',
    deleteAccountWrongPassword: 'Incorrect password. Please check your password and try again.',
    deleteAccountOfflineError: 'You are currently offline. Connect to the internet to delete your account.',
    deleteAccountCancelledError: 'Verification was cancelled. Your account has not been deleted.',
    deleteAccountFailed: 'Could not delete your account right now. Please try again.',
    deleteAccountAdminProtected: 'Administrator accounts are protected and cannot be deleted. Only standard learner accounts can be deleted.',
  },
  profile: {
    authSub: 'Sign in to view your XP, level, study streak, and public profile settings.',
    editProfile: 'Edit Profile',
    firstNameLabel: 'First Name',
    firstNamePlaceholder: 'First name',
    lastNameLabel: 'Last Name',
    lastNamePlaceholder: 'Last name',
    certificateNameHint: 'Your First and Last Name appear directly on your verified SKILLIQ certificates.',
    certificateNamePreview: (name) => `Certificate name: ${name}`,
    bioPlaceholder: 'Short learning bio...',
    privacy: 'Privacy',
    showProgress: 'Show learning progress',
    showActiveCourse: 'Show active course',
    showCertificates: 'Show earned certificates',
    allowDirectMessages: 'Allow direct messages',
    invalidNameTitle: 'Invalid Name',
    invalidNameMsg: 'Please enter your first name (or full name).',
    savedTitle: 'Profile Saved',
    savedMsg: 'Your profile and privacy settings have been updated.',
    saveFailedTitle: 'Save Failed',
    tabCertificates: 'Certificates',
    tabAchievements: 'Achievements',
    tabFavorites: 'Favorites',
    tabEdit: 'Edit',
    xpToNextLevel: (remaining, nextLevel) => `${remaining} XP to Level ${nextLevel}`,
    certificatesTitle: 'My Certificates',
    achievementsTitle: 'Achievements & Badges',
    favoritesTitle: 'Favorite Courses',
    badgesUnlocked: (unlocked, total) => `${unlocked} / ${total} Unlocked`,
    filterAll: 'All',
    filterUnlocked: 'Unlocked',
    filterLocked: 'Locked',
    noFavorites: 'Tap the heart on any course, project, or masterclass to save it here.',
    noCerts: 'Complete all lessons in a Course or Project to earn your first verified certificate.',
    viewAll: 'View All',
  },
  myLearning: {
    authSub: 'Sign in to sync your enrolled courses, lesson progress, XP, and verified certificates.',
    noEnrolled: 'No enrolled courses yet. Start a course from Courses or Projects.',
    noSaved: 'No bookmarked courses or masterclasses yet.',
    noCerts: 'Complete all lessons in a Course or Project to earn a verified certificate.',
    verifiedCertTitle: 'Verified Certificate',
    invalidCertTitle: 'Not Valid',
    verifiedCertMsg: (id) => `ID ${id} is verified on SKILLIQ.`,
    invalidCertMsg: 'This certificate could not be verified.',
    verifyUnavailableTitle: 'Verification Unavailable',
    removeCourseTitle: 'Remove from My Learning?',
    removeCourseConfirm: (title) => `Remove "${title}" from My Learning? Your earned certificates will remain safe.`,
    removeCourseBtn: 'Remove',
    courseRemovedTitle: 'Course Removed',
    courseRemovedMsg: 'Removed from My Learning.',
    removeCourseFailed: 'Unable to remove course right now.',
  },
  community: {
    authSub: 'Sign in with a verified account to join participant-only learner conversations.',
    verifyEmailBanner: 'Email verification is required for private conversations.',
    verifyEmailRequiredTitle: 'Email Verification Required',
    verifyEmailRequiredMsg: 'Verify your email before starting conversations.',
    dmLockedMsg: (req, cur) =>
      `Earn ${req} certificates (or VIP unlock) to start direct messages (${cur}/${req}).`,
    groupLockedMsg: (req, cur) =>
      `Earn ${req} certificates (or VIP unlock) to create group chats (${cur}/${req}).`,
    cannotStartChat: 'Cannot Start Chat',
    sendFailed: 'Send Failed',
    sendTooFastError: 'Please wait a moment before sending another message.',
    deleteMsgTitle: 'Delete Message',
    deleteMsgConfirm: 'Delete your message from this conversation?',
    participantOnly: (count) => `Participant-only · ${count} members`,
    writeMessagePlaceholder: 'Write a message...',
    messageBtn: 'Message',
    closedBtn: 'Closed',
    hiddenByLearner: 'Hidden by learner',
    learnerFallback: 'Learner',
    participantsCount: (count) => `${count} participants`,
    attachmentDesktopOnly: '[Screenshot attachment — view on desktop/web]',
    attachmentExpired: 'Screenshot expired (24h limit)',
    newGroupBtn: 'New Group',
    groupNamePlaceholder: 'Group name',
    groupDescPlaceholder: 'Short topic or description (optional)',
    createGroupBtn: 'Create Group',
    selectMembersHint: 'Select learners to add:',
    membersLabel: 'Members',
    addMembersTitle: 'Add Members',
    addMembersBtn: 'Add Members',
    removeMemberBtn: 'Remove',
    leaveGroupBtn: 'Leave Group',
    leaveGroupTitle: 'Leave Group?',
    leaveGroupConfirm: 'You will no longer see messages in this group chat.',
    deleteGroupBtn: 'Delete Group',
    deleteGroupTitle: 'Delete Group?',
    deleteGroupConfirm: 'This will permanently delete the group chat for everyone.',
    clearChatBtn: 'Clear Chat History',
    clearChatTitle: 'Clear Chat?',
    clearChatConfirm: 'Clear visible messages in this chat on your device?',
    deleteChatBtn: 'Delete Conversation',
    deleteChatTitle: 'Delete Conversation?',
    deleteChatConfirm: 'Hide this conversation from your list? New messages will bring it back.',
    privateRoomBadge: 'Private',
    groupBadge: 'Group',
    directBadge: 'Direct',
    ownerBadge: 'Owner',
    viewProfileBtn: 'View Profile',
    overallProgressLabel: 'Overall progress',
    learningNowLabel: 'Learning now',
    sortRecent: 'Recently active',
    sortXp: 'Most XP',
    sortName: 'Name A–Z',
    unreadLabel: 'Unread',
    groupCreatedTitle: 'Group Created',
    membersAddedTitle: 'Members Added',
    groupLeftTitle: 'Left Group',
    groupDeletedTitle: 'Group Deleted',
    chatClearedTitle: 'Chat Cleared',
    chatDeletedTitle: 'Conversation Removed',
  },
};

const FR: MobileStrings = {
  tabs: {
    courses: 'Cours',
    projects: 'Projets',
    masterclass: 'MasterClass',
    profile: 'Profil',
    settings: 'Paramètres',
  },
  common: {
    all: 'Tout',
    search: 'Rechercher',
    cancel: 'Annuler',
    ok: 'OK',
    save: 'Enregistrer',
    saved: 'Enregistré',
    delete: 'Supprimer',
    close: 'Fermer',
    back: 'Retour',
    next: 'Suivant',
    prev: 'Préc.',
    skip: 'Passer',
    retry: 'Réessayer',
    verify: 'Vérifier',
    online: 'En ligne',
    offline: 'Hors ligne',
    loading: 'Chargement...',
    reset: 'Réinitialiser',
    noResults: 'Aucun résultat trouvé.',
    signIn: 'Connexion',
    signOut: 'Déconnexion',
    continue: 'Continuer',
    review: 'Revoir',
    open: 'Ouvrir',
    send: 'Envoyer',
    resend: 'Renvoyer',
    refresh: 'Actualiser',
    showingRange: (from, to, total, page, totalPages) =>
      `${from}–${to} sur ${total} · Page ${page}/${totalPages}`,
  },
  explore: {
    coursesTitle: 'Cours',
    coursesSubtitle: 'Playlists séquentielles structurées pour maîtriser chaque sujet',
    projectsTitle: 'Projets',
    projectsSubtitle: 'Parcours pratiques avec certificats vérifiés',
    masterclassTitle: 'MasterClass',
    masterclassSubtitle: 'Sessions approfondies par des créateurs experts',
    searchPlaceholder: (section) => `Rechercher ${section.toLowerCase()}, créateurs...`,
    filters: 'Filtres',
    subCategories: 'Sous-catégories',
    level: 'Niveau',
    language: 'Langue',
    sortBy: 'Trier par',
    allLevels: 'Tous niveaux',
    beginner: 'Débutant',
    intermediate: 'Intermédiaire',
    advanced: 'Avancé',
    allLanguages: 'Toutes langues',
    sortNewest: 'Plus récents',
    sortViews: 'Plus vus',
    sortLikes: 'Plus aimés',
    sortDuration: 'Plus longs',
    resetFilters: 'Réinitialiser les filtres',
    favoritesFilter: 'Favoris',
  },
  player: {
    emptyMessage: 'Sélectionnez un cours, projet ou masterclass pour commencer.',
    policyNote: 'Intégration officielle · Téléchargement vidéo désactivé',
    watchProgress: (reqPct) => `Progression (${reqPct}% requis)`,
    timeLeft: (time) => `${time} restant`,
    completedVerified: 'Terminé et vérifié',
    verifyComplete: 'Vérifier et terminer la leçon',
    watchToComplete: (reqPct) => `Regarder ${reqPct}% pour terminer`,
    nextLesson: 'Leçon suivante',
    prevLesson: 'Précédente',
    speed: 'Vitesse',
    play: 'Lire',
    pause: 'Pause',
    rewind10: '-10s',
    forward10: '+10s',
    playbackInterrupted: (code) => `Lecture interrompue (code ${code})`,
    playbackInterruptedSub:
      'Appuyez sur Réessayer pour recharger le lecteur ou changer d’hôte.',
    alternatePlayer: 'Lecteur alternatif',
    syllabus: (count) => `Programme (${count})`,
    notes: (count) => `Notes (${count})`,
    notePlaceholder: (time) => `Note à ${time}...`,
    signInForNotes: 'Connectez-vous pour enregistrer vos notes.',
    masterclassDefaultDesc: 'Session MasterClass autonome (sans certificat).',
    certificateBadge: 'Certificat',
    finalLessonCertHint: 'Terminez toutes les leçons et cette dernière vidéo pour recevoir automatiquement votre certificat dans votre profil.',
    courseIncludesTitle: 'Ce cours comprend :',
    projectIncludesTitle: 'Ce projet comprend :',
    includesCrossPlatform: 'Accès sur mobile, web et ordinateur',
    includesCertificate: 'Certificat d’accomplissement',
    editNote: 'Modifier la note',
    deleteNote: 'Supprimer la note',
    deleteNoteTitle: 'Supprimer cette note ?',
    deleteNoteMsg: 'Cette note de leçon sera définitivement supprimée.',
    noteUpdated: 'Note mise à jour',
    noteDeleted: 'Note supprimée',
    deleteAction: 'Supprimer',
    lessonVerifiedTitle: 'Leçon vérifiée !',
    lessonVerifiedMsg: (xp) => `Bravo ! +${xp} XP gagnés. La leçon suivante est débloquée.`,
    courseCompletedTitle: 'Certificat délivré !',
    courseCompletedMsg: (xp, certId) =>
      certId
        ? `Félicitations ! +${xp} XP gagnés. Certificat : ${certId}`
        : `Félicitations ! Parcours terminé (+${xp} XP).`,
    completionFailedTitle: 'Validation impossible',
    signInRequiredTitle: 'Connexion requise',
    signInRequiredReportMsg: 'Connectez-vous pour signaler un problème vidéo.',
    reportTitle: 'Signaler la vidéo',
    reportMsg: 'Signaler cette vidéo comme indisponible ou cassée ?',
    reportConfirm: 'Signaler',
    reportedTitle: 'Signalement envoyé',
    reportedMsg: 'Merci. Notre équipe va vérifier cette vidéo.',
    reportErrorMsg: 'Impossible d’envoyer le signalement.',
    lockedLessonTitle: 'Leçon verrouillée',
    lockedLessonMsg: (reqPct) =>
      `Regardez ${reqPct}% de la leçon actuelle puis appuyez sur Vérifier.`,
    autoAdvancing: 'Leçon terminée — vérification en cours...',
    focusMode: 'Mode Focus',
    exitFocusMode: 'Quitter Focus',
    rotateView: 'Pivoter',
    quality: 'Qualité',
    qualityAuto: 'Auto',
    qualityHint: (label) => `Qualité ${label} demandée (selon le flux disponible).`,
    cc: 'CC',
    subtitlesOn: 'Sous-titres activés',
    subtitlesOff: 'Sous-titres désactivés',
    favorite: 'Favori',
    favorited: 'En favori',
    addedFavoriteToast: 'Ajouté à vos favoris',
    removedFavoriteToast: 'Retiré de vos favoris',
    reportIssueBtn: 'Signaler un problème',
    reportSubtitle: 'Indiquez le problème rencontré sur cette leçon.',
    reportTypeLabel: 'Type de problème',
    reportDetailsPlaceholder: 'Ajoutez des détails pour nous aider (optionnel)...',
    submitReport: 'Envoyer le signalement',
    congratsTitle: 'Félicitations !',
    congratsSubtitle: (courseTitle) =>
      `Bravo ! Vous avez terminé « ${courseTitle} » du début à la fin !`,
    certificateReady: 'Certificat officiel vérifié',
    levelUpBadge: (level) => `NIVEAU SUPÉRIEUR · NIV. ${level} !`,
    viewCertificates: 'Mes certificats',
    keepLearning: 'Continuer',
  },
  auth: {
    tagline: 'École virtuelle structurée · Cours, Projets & MasterClass',
    signInTitle: 'Connexion à SKILLIQ',
    signInSubtitle:
      'Connectez-vous pour accéder aux Cours, Projets, MasterClass, notes et certificats.',
    registerTitle: 'Créer un compte étudiant',
    resetTitle: 'Réinitialiser le mot de passe',
    resetSubtitle: 'Entrez votre adresse @gmail.com pour recevoir un lien de réinitialisation.',
    continueWithGoogle: 'Continuer avec Google (Gmail)',
    orWithEmail: 'ou par e-mail',
    gmailLabel: 'Adresse Gmail',
    fullNamePlaceholder: 'Votre nom complet',
    signInBtn: 'Se connecter',
    createAccountBtn: 'Créer le compte',
    sendResetBtn: 'Envoyer le lien',
    forgotPassword: 'Mot de passe oublié ?',
    createAccount: 'Créer un compte',
    backToSignIn: 'Retour à la connexion',
    viewWelcomeGuide: 'Comment ça marche · Voir le guide',
    googleBrowserNotice:
      'Terminez la connexion Google dans votre navigateur pour revenir automatiquement.',
    googleLaunchFallback:
      'Impossible d’ouvrir Google. Utilisez votre e-mail @gmail.com et mot de passe ci-dessous.',
    enterGmailError: 'Veuillez saisir votre adresse @gmail.com.',
    passwordLengthError: 'Le mot de passe doit contenir au moins 6 caractères.',
    invalidCredsError: 'E-mail ou mot de passe incorrect.',
    emailInUseError: 'Cette adresse @gmail.com est déjà utilisée.',
    authFailedError: 'Échec de l’authentification.',
  },
  welcome: {
    skip: 'Passer',
    back: 'Retour',
    next: 'Suivant',
    getStarted: 'Commencer et se connecter',
    builtBy: 'développé par :',
    steps: [
      {
        eyebrow: 'ÉCOLE VIRTUELLE GRATUITE',
        title: 'Bienvenue sur SKILLIQ',
        lead: 'Cours, Projets et MasterClass avec certificats vérifiés — gratuit.',
        items: [
          {
            title: 'Gratuit',
            desc: 'Accès ouvert à chaque parcours, sans abonnement.',
          },
          {
            title: 'Respect des créateurs',
            desc: 'Lecteurs officiels, 100% du crédit préservé.',
          },
          {
            title: 'Concentré',
            desc: 'Conçu pour terminer, sans distractions.',
          },
        ],
      },
      {
        eyebrow: 'MODE D’EMPLOI',
        title: 'Apprenez étape par étape',
        lead: 'Quatre habitudes simples pour progresser jusqu’à votre certificat vérifié.',
        items: [
          {
            title: 'Choisissez un parcours',
            desc: 'Explorez Cours, Projets et MasterClass avec nos filtres intelligents.',
          },
          {
            title: 'Contrôlez la lecture',
            desc: 'Vitesse, retour -10s, son et passage entre les leçons juste sous la vidéo.',
          },
          {
            title: 'Notes horodatées',
            desc: 'Enregistrez vos notes à la seconde exacte pour réviser efficacement.',
          },
          {
            title: 'Certificats vérifiés',
            desc: 'Terminez chaque leçon d’un Cours ou Projet pour obtenir XP et certificat.',
          },
        ],
      },
      {
        eyebrow: 'POUR VOUS',
        title: 'Synchronisé partout',
        lead: 'Vos progrès, notes, séries et certificats suivent votre compte Android, Desktop et Web.',
        items: [
          {
            title: 'File hors ligne',
            desc: 'Vos progrès hors ligne se synchronisent automatiquement dès la reconnexion.',
          },
          {
            title: 'Objectifs & rappels',
            desc: 'Fixez un objectif quotidien et choisissez l’heure de vos rappels mobiles.',
          },
          {
            title: 'Communauté vérifiée',
            desc: 'Échangez avec d’autres apprenants dans des discussions privées sécurisées.',
          },
          {
            title: '4 langues & RTL',
            desc: 'Basculez entre English, Français, Español et العربية (RTL).',
          },
        ],
      },
      {
        eyebrow: 'PRÊT À COMMENCER',
        title: 'Connectez-vous',
        lead: 'Utilisez Google (Gmail) ou votre adresse @gmail.com pour débloquer votre espace.',
        items: [],
      },
    ],
    readyNotesTitle: 'Bon à savoir',
    readyNotes: [
      'Votre session reste connectée automatiquement.',
      'Lecture officielle en streaming uniquement (pas de téléchargement vidéo).',
      'Regardez chaque leçon en entier pour débloquer la suivante.',
      'Besoin d’aide ? Ouvrez le support depuis Paramètres.',
    ],
  },
  settings: {
    guestName: 'Invité',
    guestSubtitle: 'Connectez-vous avec Google (Gmail) pour synchroniser',
    learningHub: 'Espace d’apprentissage',
    myLearningTitle: 'Mon apprentissage et progrès',
    myLearningMeta: (enrolled, saved, certs) =>
      `${enrolled} inscrits · ${saved} enregistrés · ${certs} cert.`,
    communityTitle: 'Communauté & chat',
    communityMeta: 'Discussions entre apprenants vérifiés',
    appearance: 'Apparence',
    dark: 'Sombre',
    light: 'Clair',
    language: 'Langue',
    studyPreferences: 'Préférences d’étude',
    dailyGoal: (mins) => `Objectif quotidien (${mins} min/jour)`,
    learningReminders: 'Rappels d’étude',
    learningRemindersSub: 'Afficher un rappel quotidien pour étudier',
    reminderTime: 'Heure du rappel',
    testReminder: 'Tester la notification',
    testReminderTitle: 'Rappel d’étude actif',
    testReminderMsg: (mins) =>
      `Votre objectif est de ${mins} min aujourd’hui. Lancez un cours pour garder votre série !`,
    dailyReminderTitle: 'C’est l’heure d’étudier',
    dailyReminderMsg: (mins) =>
      `Consacrez ${mins} minutes sur SKILLIQ aujourd’hui pour gagner de l’XP.`,
    keepLearningTitle: 'Gardez le rythme !',
    keepLearningMsg: (courseTitle, pct, streakDays) =>
      streakDays > 0
        ? `Série de ${streakDays} jours ! Vous êtes à ${pct}% de « ${courseTitle} ».`
        : `Reprenez « ${courseTitle} » — déjà ${pct}% complété.`,
    resumeCourseBtn: 'Reprendre',
    importantPages: 'Pages importantes & aide',
    welcomeGuideTitle: 'Guide de bienvenue',
    welcomeGuideSub: 'Revoir la présentation de l’application',
    about: 'À propos de SKILLIQ',
    creators: 'Programme créateurs',
    support: 'Aide & support',
    contact: 'Nous contacter',
    privacy: 'Confidentialité',
    terms: 'Conditions d’utilisation',
    copyright: 'Droits d’auteur & DMCA',
    website: 'Site officiel',
    appInfo: 'Application & conformité',
    androidVersion: 'Version Android',
    connection: 'Connexion',
    videoPolicy: 'Politique vidéo',
    embedOnly: 'Intégration officielle uniquement',
    signOutTitle: 'Déconnexion',
    signOutConfirmMsg: 'Se déconnecter de SKILLIQ sur cet appareil Android ?',
    saveErrorTitle: 'Échec de l’enregistrement',
    goalSaveError: 'Impossible de mettre à jour votre objectif quotidien.',
    notifSaveError: 'Impossible de mettre à jour vos notifications.',
    prefSavedTitle: 'Préférences enregistrées',
    prefSavedMsg: 'Vos préférences d’étude sont sauvegardées et synchronisées.',
    notificationsDeniedTitle: 'Autorisation requise',
    notificationsDeniedMsg: 'Autorisez les notifications dans les réglages Android pour recevoir vos rappels même app fermée.',
    reminderScheduledMsg: (time, mins) => `Rappel quotidien programmé à ${time} (${mins} min) — actif même app fermée.`,
    reminderDisabledMsg: 'Les rappels quotidiens sont désactivés.',
    editAccountHint: 'Modifier prénom et nom (certificat), bio et confidentialité',
    deleteAccountTitle: 'Supprimer le compte',
    deleteAccountBtn: 'Supprimer le compte',
    deleteAccountHint: 'Supprime définitivement votre compte, profil, inscriptions, favoris et notes.',
    deleteAccountConfirmMsg: 'Supprimer définitivement votre compte SKILLIQ et votre historique ? Action irréversible.',
    deleteAccountPasswordHint: 'Pour votre sécurité, saisissez votre mot de passe actuel pour confirmer.',
    deleteAccountPasswordPlaceholder: 'Mot de passe actuel',
    deleteAccountDeleting: 'Suppression...',
    deleteAccountSuccessTitle: 'Compte supprimé',
    deleteAccountSuccessMsg: 'Votre compte et vos données personnelles ont été supprimés.',
    deleteAccountWrongPassword: 'Mot de passe incorrect. Veuillez réessayer.',
    deleteAccountOfflineError: 'Vous êtes hors ligne. Connectez-vous à Internet pour supprimer votre compte.',
    deleteAccountCancelledError: 'La vérification a été annulée. Votre compte n’a pas été supprimé.',
    deleteAccountFailed: 'Impossible de supprimer votre compte pour le moment.',
    deleteAccountAdminProtected: 'Les comptes administrateur sont protégés et ne peuvent pas être supprimés.',
  },
  profile: {
    authSub: 'Connectez-vous pour voir votre XP, niveau, série et confidentialité.',
    editProfile: 'Modifier le profil',
    firstNameLabel: 'Prénom',
    firstNamePlaceholder: 'Votre prénom',
    lastNameLabel: 'Nom',
    lastNamePlaceholder: 'Votre nom',
    certificateNameHint: 'Votre prénom et nom apparaissent directement sur vos certificats vérifiés SKILLIQ.',
    certificateNamePreview: (name) => `Nom sur le certificat : ${name}`,
    bioPlaceholder: 'Courte biographie d’apprentissage...',
    privacy: 'Confidentialité',
    showProgress: 'Afficher ma progression',
    showActiveCourse: 'Afficher le cours actif',
    showCertificates: 'Afficher mes certificats',
    allowDirectMessages: 'Autoriser les messages privés',
    invalidNameTitle: 'Nom invalide',
    invalidNameMsg: 'Veuillez saisir votre prénom (ou nom complet).',
    savedTitle: 'Profil enregistré',
    savedMsg: 'Votre profil et vos préférences de confidentialité sont à jour.',
    saveFailedTitle: 'Échec',
    tabCertificates: 'Certificats',
    tabAchievements: 'Succès',
    tabFavorites: 'Favoris',
    tabEdit: 'Profil',
    xpToNextLevel: (remaining, nextLevel) => `${remaining} XP avant le niveau ${nextLevel}`,
    certificatesTitle: 'Mes certificats',
    achievementsTitle: 'Succès & badges',
    favoritesTitle: 'Cours favoris',
    badgesUnlocked: (unlocked, total) => `${unlocked} / ${total} débloqués`,
    filterAll: 'Tous',
    filterUnlocked: 'Débloqués',
    filterLocked: 'Verrouillés',
    noFavorites: 'Appuyez sur le cœur d’un cours, projet ou masterclass pour le retrouver ici.',
    noCerts: 'Terminez un Cours ou Projet complet pour obtenir votre premier certificat.',
    viewAll: 'Tout voir',
  },
  myLearning: {
    authSub: 'Connectez-vous pour synchroniser vos cours, progrès et certificats vérifiés.',
    noEnrolled: 'Aucun cours inscrit pour le moment.',
    noSaved: 'Aucun cours ou masterclass enregistré.',
    noCerts: 'Terminez toutes les leçons d’un Cours ou Projet pour obtenir un certificat.',
    verifiedCertTitle: 'Certificat vérifié',
    invalidCertTitle: 'Non valide',
    verifiedCertMsg: (id) => `L’identifiant ${id} est vérifié sur SKILLIQ.`,
    invalidCertMsg: 'Ce certificat n’a pas pu être vérifié.',
    verifyUnavailableTitle: 'Vérification indisponible',
    removeCourseTitle: 'Retirer de Mon apprentissage ?',
    removeCourseConfirm: (title) => `Retirer « ${title} » de Mon apprentissage ? Vos certificats obtenus restent conservés.`,
    removeCourseBtn: 'Retirer',
    courseRemovedTitle: 'Cours retiré',
    courseRemovedMsg: 'Retiré de Mon apprentissage.',
    removeCourseFailed: 'Impossible de retirer ce cours pour le moment.',
  },
  community: {
    authSub: 'Connectez-vous avec un compte vérifié pour rejoindre la communauté.',
    verifyEmailBanner: 'La vérification de l’e-mail est requise pour les discussions privées.',
    verifyEmailRequiredTitle: 'Vérification requise',
    verifyEmailRequiredMsg: 'Vérifiez votre e-mail avant de démarrer une conversation.',
    dmLockedMsg: (req, cur) =>
      `Obtenez ${req} certificats (ou accès VIP) pour les messages privés (${cur}/${req}).`,
    groupLockedMsg: (req, cur) =>
      `Obtenez ${req} certificats (ou accès VIP) pour créer des groupes (${cur}/${req}).`,
    cannotStartChat: 'Impossible de démarrer',
    sendFailed: 'Échec d’envoi',
    sendTooFastError: 'Patientez un instant avant d’envoyer un autre message.',
    deleteMsgTitle: 'Supprimer le message',
    deleteMsgConfirm: 'Supprimer votre message de cette conversation ?',
    participantOnly: (count) => `Participants uniquement · ${count} membres`,
    writeMessagePlaceholder: 'Écrire un message...',
    messageBtn: 'Message',
    closedBtn: 'Fermé',
    hiddenByLearner: 'Masqué par l’apprenant',
    learnerFallback: 'Apprenant',
    participantsCount: (count) => `${count} participants`,
    attachmentDesktopOnly: '[Capture d’écran — voir sur desktop/web]',
    attachmentExpired: 'Capture expirée (limite 24h)',
    newGroupBtn: 'Nouveau groupe',
    groupNamePlaceholder: 'Nom du groupe',
    groupDescPlaceholder: 'Sujet ou description (optionnel)',
    createGroupBtn: 'Créer le groupe',
    selectMembersHint: 'Choisir les membres à ajouter :',
    membersLabel: 'Membres',
    addMembersTitle: 'Ajouter des membres',
    addMembersBtn: 'Ajouter',
    removeMemberBtn: 'Retirer',
    leaveGroupBtn: 'Quitter le groupe',
    leaveGroupTitle: 'Quitter le groupe ?',
    leaveGroupConfirm: 'Vous ne verrez plus les messages de ce groupe.',
    deleteGroupBtn: 'Supprimer le groupe',
    deleteGroupTitle: 'Supprimer le groupe ?',
    deleteGroupConfirm: 'Ce groupe sera supprimé définitivement pour tous.',
    clearChatBtn: 'Effacer l’historique',
    clearChatTitle: 'Effacer la discussion ?',
    clearChatConfirm: 'Effacer les messages visibles sur cet appareil ?',
    deleteChatBtn: 'Supprimer la conversation',
    deleteChatTitle: 'Supprimer la conversation ?',
    deleteChatConfirm: 'Masquer cette conversation de votre liste ? Les nouveaux messages la réafficheront.',
    privateRoomBadge: 'Privé',
    groupBadge: 'Groupe',
    directBadge: 'Direct',
    ownerBadge: 'Propriétaire',
    viewProfileBtn: 'Voir le profil',
    overallProgressLabel: 'Progression globale',
    learningNowLabel: 'En cours',
    sortRecent: 'Récents',
    sortXp: 'Plus d’XP',
    sortName: 'Nom A–Z',
    unreadLabel: 'Non lu',
    groupCreatedTitle: 'Groupe créé',
    membersAddedTitle: 'Membres ajoutés',
    groupLeftTitle: 'Groupe quitté',
    groupDeletedTitle: 'Groupe supprimé',
    chatClearedTitle: 'Historique effacé',
    chatDeletedTitle: 'Conversation retirée',
  },
};

const ES: MobileStrings = {
  tabs: {
    courses: 'Cursos',
    projects: 'Proyectos',
    masterclass: 'MasterClass',
    profile: 'Perfil',
    settings: 'Ajustes',
  },
  common: {
    all: 'Todo',
    search: 'Buscar',
    cancel: 'Cancelar',
    ok: 'OK',
    save: 'Guardar',
    saved: 'Guardado',
    delete: 'Eliminar',
    close: 'Cerrar',
    back: 'Atrás',
    next: 'Siguiente',
    prev: 'Ant.',
    skip: 'Omitir',
    retry: 'Reintentar',
    verify: 'Verificar',
    online: 'En línea',
    offline: 'Sin conexión',
    loading: 'Cargando...',
    reset: 'Restablecer',
    noResults: 'No se encontraron resultados.',
    signIn: 'Entrar',
    signOut: 'Cerrar sesión',
    continue: 'Continuar',
    review: 'Repasar',
    open: 'Abrir',
    send: 'Enviar',
    resend: 'Reenviar',
    refresh: 'Actualizar',
    showingRange: (from, to, total, page, totalPages) =>
      `Mostrando ${from}–${to} de ${total} · Página ${page} de ${totalPages}`,
  },
  explore: {
    coursesTitle: 'Cursos',
    coursesSubtitle: 'Listas secuenciales estructuradas para dominar cada tema',
    projectsTitle: 'Proyectos',
    projectsSubtitle: 'Rutas prácticas con certificados verificados',
    masterclassTitle: 'MasterClass',
    masterclassSubtitle: 'Sesiones profundas impartidas por grandes creadores',
    searchPlaceholder: (section) => `Buscar ${section.toLowerCase()}, creadores...`,
    filters: 'Filtros',
    subCategories: 'Subcategorías',
    level: 'Nivel',
    language: 'Idioma',
    sortBy: 'Ordenar por',
    allLevels: 'Todos los niveles',
    beginner: 'Principiante',
    intermediate: 'Intermedio',
    advanced: 'Avanzado',
    allLanguages: 'Todos los idiomas',
    sortNewest: 'Más recientes',
    sortViews: 'Más vistos',
    sortLikes: 'Más gustados',
    sortDuration: 'Más largos',
    resetFilters: 'Limpiar filtros',
    favoritesFilter: 'Favoritos',
  },
  player: {
    emptyMessage: 'Selecciona un curso, proyecto o masterclass para comenzar.',
    policyNote: 'Reproductor oficial · Descarga de video desactivada',
    watchProgress: (reqPct) => `Progreso (${reqPct}% requerido)`,
    timeLeft: (time) => `${time} restante`,
    completedVerified: 'Completado y verificado',
    verifyComplete: 'Verificar y completar lección',
    watchToComplete: (reqPct) => `Mira ${reqPct}% para completar`,
    nextLesson: 'Siguiente lección',
    prevLesson: 'Anterior',
    speed: 'Velocidad',
    play: 'Reproducir',
    pause: 'Pausa',
    rewind10: '-10s',
    forward10: '+10s',
    playbackInterrupted: (code) => `Reproducción interrumpida (código ${code})`,
    playbackInterruptedSub:
      'Pulsa Reintentar para recargar el reproductor o cambiar al host alternativo.',
    alternatePlayer: 'Reproductor alternativo',
    syllabus: (count) => `Temario (${count})`,
    notes: (count) => `Notas (${count})`,
    notePlaceholder: (time) => `Nota en ${time}...`,
    signInForNotes: 'Inicia sesión para guardar notas personales.',
    masterclassDefaultDesc: 'Sesión MasterClass independiente (sin certificado).',
    certificateBadge: 'Certificado',
    finalLessonCertHint: 'Completa todas las lecciones y este último video para recibir automáticamente tu certificado en tu perfil.',
    courseIncludesTitle: 'Este curso incluye:',
    projectIncludesTitle: 'Este proyecto incluye:',
    includesCrossPlatform: 'Acceso en móvil, web y escritorio',
    includesCertificate: 'Certificado de finalización',
    editNote: 'Editar nota',
    deleteNote: 'Eliminar nota',
    deleteNoteTitle: '¿Eliminar esta nota?',
    deleteNoteMsg: 'Esta nota de la lección se eliminará permanentemente.',
    noteUpdated: 'Nota actualizada',
    noteDeleted: 'Nota eliminada',
    deleteAction: 'Eliminar',
    lessonVerifiedTitle: '¡Lección verificada!',
    lessonVerifiedMsg: (xp) => `¡Excelente! Ganaste +${xp} XP. Siguiente lección desbloqueada.`,
    courseCompletedTitle: '¡Certificado emitido!',
    courseCompletedMsg: (xp, certId) =>
      certId
        ? `¡Felicidades! +${xp} XP ganados. Certificado: ${certId}`
        : `¡Felicidades! Ruta completada (+${xp} XP).`,
    completionFailedTitle: 'No se pudo verificar',
    signInRequiredTitle: 'Inicio de sesión requerido',
    signInRequiredReportMsg: 'Inicia sesión para reportar un problema de video.',
    reportTitle: 'Reportar video',
    reportMsg: '¿Reportar este video como no disponible o dañado?',
    reportConfirm: 'Reportar',
    reportedTitle: 'Reporte enviado',
    reportedMsg: 'Gracias. Nuestro equipo revisará este video.',
    reportErrorMsg: 'No se pudo enviar el reporte ahora.',
    lockedLessonTitle: 'Lección bloqueada',
    lockedLessonMsg: (reqPct) =>
      `Mira ${reqPct}% de la lección actual y pulsa Verificar para desbloquear la siguiente.`,
    autoAdvancing: 'Lección finalizada — verificando tu progreso...',
    focusMode: 'Modo Enfoque',
    exitFocusMode: 'Salir',
    rotateView: 'Rotar',
    quality: 'Calidad',
    qualityAuto: 'Auto',
    qualityHint: (label) => `Calidad ${label} solicitada (depende de la transmisión).`,
    cc: 'CC',
    subtitlesOn: 'Subtítulos activados',
    subtitlesOff: 'Subtítulos desactivados',
    favorite: 'Favorito',
    favorited: 'En favoritos',
    addedFavoriteToast: 'Añadido a tus favoritos',
    removedFavoriteToast: 'Eliminado de favoritos',
    reportIssueBtn: 'Reportar problema',
    reportSubtitle: 'Cuéntanos qué ocurrió con este video.',
    reportTypeLabel: 'Tipo de problema',
    reportDetailsPlaceholder: 'Añade detalles para solucionarlo más rápido (opcional)...',
    submitReport: 'Enviar reporte',
    congratsTitle: '¡Felicidades!',
    congratsSubtitle: (courseTitle) =>
      `¡Siéntete orgulloso! Completaste «${courseTitle}» de principio a fin.`,
    certificateReady: 'Certificado oficial verificado',
    levelUpBadge: (level) => `¡SUBISTE AL NIVEL ${level}!`,
    viewCertificates: 'Mis certificados',
    keepLearning: 'Seguir aprendiendo',
  },
  auth: {
    tagline: 'Escuela virtual estructurada · Cursos, Proyectos y MasterClass',
    signInTitle: 'Inicia sesión en SKILLIQ',
    signInSubtitle:
      'Accede a Cursos, Proyectos, MasterClass, progreso sincronizado y certificados.',
    registerTitle: 'Crear cuenta de estudiante',
    resetTitle: 'Restablecer contraseña',
    resetSubtitle: 'Introduce tu dirección @gmail.com para recibir el enlace de restablecimiento.',
    continueWithGoogle: 'Continuar con Google (Gmail)',
    orWithEmail: 'o con correo',
    gmailLabel: 'Correo Gmail',
    fullNamePlaceholder: 'Tu nombre completo',
    signInBtn: 'Iniciar sesión',
    createAccountBtn: 'Crear cuenta',
    sendResetBtn: 'Enviar enlace',
    forgotPassword: '¿Olvidaste tu contraseña?',
    createAccount: 'Crear cuenta',
    backToSignIn: 'Volver a iniciar sesión',
    viewWelcomeGuide: 'Cómo funciona · Ver guía de bienvenida',
    googleBrowserNotice:
      'Completa el inicio de sesión con Google en tu navegador para volver automáticamente.',
    googleLaunchFallback:
      'No se pudo abrir Google. Inicia sesión con tu correo @gmail.com y contraseña.',
    enterGmailError: 'Introduce tu dirección @gmail.com.',
    passwordLengthError: 'La contraseña debe tener al menos 6 caracteres.',
    invalidCredsError: 'Correo o contraseña incorrectos.',
    emailInUseError: 'Esta dirección @gmail.com ya está registrada.',
    authFailedError: 'Error de autenticación.',
  },
  welcome: {
    skip: 'Omitir',
    back: 'Atrás',
    next: 'Siguiente',
    getStarted: 'Empezar e iniciar sesión',
    builtBy: 'creado por :',
    steps: [
      {
        eyebrow: 'ESCUELA VIRTUAL GRATIS',
        title: 'Bienvenido a SKILLIQ',
        lead: 'Cursos, Proyectos y MasterClass con certificados verificados — gratis.',
        items: [
          {
            title: 'Gratis',
            desc: 'Acceso abierto a cada ruta, sin pagos.',
          },
          {
            title: 'Para creadores',
            desc: 'Reproductores oficiales que conservan su crédito.',
          },
          {
            title: 'Enfocado',
            desc: 'Hecho para terminar, sin distracciones.',
          },
        ],
      },
      {
        eyebrow: 'CÓMO USAR',
        title: 'Aprende paso a paso',
        lead: 'Cuatro hábitos simples para llegar hasta tu certificado verificado.',
        items: [
          {
            title: 'Elige tu ruta',
            desc: 'Explora Cursos, Proyectos y MasterClass con filtros inteligentes.',
          },
          {
            title: 'Controla tu video',
            desc: 'Velocidad, retroceso -10s, silencio y navegación entre lecciones bajo el reproductor.',
          },
          {
            title: 'Notas con marca de tiempo',
            desc: 'Guarda notas en el segundo exacto para repasar más rápido.',
          },
          {
            title: 'Certificados verificados',
            desc: 'Completa cada lección para ganar XP y un certificado verificable.',
          },
        ],
      },
      {
        eyebrow: 'PENSADO PARA TI',
        title: 'Sincronizado en todo lugar',
        lead: 'Tu progreso, notas, rachas y certificados se sincronizan entre Android, Desktop y Web.',
        items: [
          {
            title: 'Cola sin conexión',
            desc: 'El progreso guardado sin red se sincroniza al reconectarte.',
          },
          {
            title: 'Metas y recordatorios',
            desc: 'Define tu meta diaria y la hora de tus notificaciones de estudio.',
          },
          {
            title: 'Comunidad verificada',
            desc: 'Conecta con estudiantes verificados en conversaciones seguras.',
          },
          {
            title: '4 idiomas y RTL',
            desc: 'Cambia entre English, Français, Español y العربية (RTL).',
          },
        ],
      },
      {
        eyebrow: 'LISTO PARA EMPEZAR',
        title: 'Inicia sesión y comienza',
        lead: 'Usa Google (Gmail) o tu cuenta @gmail.com para desbloquear tu panel.',
        items: [],
      },
    ],
    readyNotesTitle: 'Importante',
    readyNotes: [
      'Tu sesión permanece iniciada automáticamente.',
      'Videos en streaming oficial (la descarga de video está desactivada).',
      'Mira cada lección completa para verificar tu progreso y avanzar.',
      '¿Necesitas ayuda? Abre Soporte desde Ajustes.',
    ],
  },
  settings: {
    guestName: 'Invitado',
    guestSubtitle: 'Inicia sesión con Google (Gmail) para sincronizar',
    learningHub: 'Centro de aprendizaje',
    myLearningTitle: 'Mi aprendizaje y progreso',
    myLearningMeta: (enrolled, saved, certs) =>
      `${enrolled} inscritos · ${saved} guardados · ${certs} cert.`,
    communityTitle: 'Comunidad y chat',
    communityMeta: 'Conversaciones verificadas entre estudiantes',
    appearance: 'Apariencia',
    dark: 'Oscuro',
    light: 'Claro',
    language: 'Idioma',
    studyPreferences: 'Preferencias de estudio',
    dailyGoal: (mins) => `Meta diaria (${mins} min/día)`,
    learningReminders: 'Recordatorios de estudio',
    learningRemindersSub: 'Mostrar un aviso diario cuando sea hora de estudiar',
    reminderTime: 'Hora del recordatorio',
    testReminder: 'Probar notificación',
    testReminderTitle: 'Recordatorio activo',
    testReminderMsg: (mins) =>
      `Tu meta diaria es de ${mins} minutos. ¡Abre un curso para mantener tu racha!`,
    dailyReminderTitle: 'Hora de estudiar',
    dailyReminderMsg: (mins) =>
      `Dedica ${mins} minutos en SKILLIQ hoy para avanzar y ganar XP.`,
    keepLearningTitle: '¡Sigue con tu racha!',
    keepLearningMsg: (courseTitle, pct, streakDays) =>
      streakDays > 0
        ? `¡Racha de ${streakDays} días! Llevas ${pct}% de «${courseTitle}».`
        : `Continúa «${courseTitle}» — ya completaste el ${pct}%.`,
    resumeCourseBtn: 'Continuar',
    importantPages: 'Páginas importantes y ayuda',
    welcomeGuideTitle: 'Guía de bienvenida',
    welcomeGuideSub: 'Volver a ver la introducción de la app',
    about: 'Acerca de SKILLIQ',
    creators: 'Programa de creadores',
    support: 'Ayuda y soporte',
    contact: 'Contáctanos',
    privacy: 'Privacidad',
    terms: 'Términos de servicio',
    copyright: 'Derechos de autor y DMCA',
    website: 'Sitio oficial',
    appInfo: 'App y cumplimiento',
    androidVersion: 'Versión Android',
    connection: 'Conexión',
    videoPolicy: 'Política de video',
    embedOnly: 'Solo inserción oficial',
    signOutTitle: 'Cerrar sesión',
    signOutConfirmMsg: '¿Cerrar sesión de SKILLIQ en este dispositivo Android?',
    saveErrorTitle: 'No se pudo guardar',
    goalSaveError: 'No se pudo actualizar tu meta diaria.',
    notifSaveError: 'No se pudo actualizar la preferencia de notificaciones.',
    prefSavedTitle: 'Preferencias guardadas',
    prefSavedMsg: 'Tus preferencias de estudio se sincronizaron.',
    notificationsDeniedTitle: 'Permiso requerido',
    notificationsDeniedMsg: 'Permite las notificaciones en los ajustes de Android para recibir recordatorios aunque la app esté cerrada.',
    reminderScheduledMsg: (time, mins) => `Recordatorio diario programado a las ${time} (${mins} min) — funciona incluso cerrada.`,
    reminderDisabledMsg: 'Los recordatorios diarios están desactivados.',
    editAccountHint: 'Editar nombre y apellido (certificado), bio y privacidad',
    deleteAccountTitle: 'Eliminar cuenta',
    deleteAccountBtn: 'Eliminar cuenta',
    deleteAccountHint: 'Elimina permanentemente tu cuenta, perfil, inscripciones, favoritos y notas.',
    deleteAccountConfirmMsg: '¿Eliminar permanentemente tu cuenta de SKILLIQ y registros? Esta acción no se puede deshacer.',
    deleteAccountPasswordHint: 'Por tu seguridad, ingresa tu contraseña actual para confirmar.',
    deleteAccountPasswordPlaceholder: 'Ingresa tu contraseña actual',
    deleteAccountDeleting: 'Eliminando...',
    deleteAccountSuccessTitle: 'Cuenta eliminada',
    deleteAccountSuccessMsg: 'Tu cuenta y registros personales han sido eliminados.',
    deleteAccountWrongPassword: 'Contraseña incorrecta. Inténtalo de nuevo.',
    deleteAccountOfflineError: 'Estás sin conexión. Conéctate a internet para eliminar tu cuenta.',
    deleteAccountCancelledError: 'Se canceló la verificación. Tu cuenta no fue eliminada.',
    deleteAccountFailed: 'No se pudo eliminar tu cuenta en este momento.',
    deleteAccountAdminProtected: 'Las cuentas de administrador están protegidas y no se pueden eliminar.',
  },
  profile: {
    authSub: 'Inicia sesión para ver tu XP, nivel, racha y privacidad.',
    editProfile: 'Editar perfil',
    firstNameLabel: 'Nombre',
    firstNamePlaceholder: 'Tu nombre',
    lastNameLabel: 'Apellido',
    lastNamePlaceholder: 'Tu apellido',
    certificateNameHint: 'Tu nombre y apellido aparecen directamente en tus certificados verificados de SKILLIQ.',
    certificateNamePreview: (name) => `Nombre en el certificado: ${name}`,
    bioPlaceholder: 'Breve biografía de aprendizaje...',
    privacy: 'Privacidad',
    showProgress: 'Mostrar progreso de aprendizaje',
    showActiveCourse: 'Mostrar curso activo',
    showCertificates: 'Mostrar certificados obtenidos',
    allowDirectMessages: 'Permitir mensajes directos',
    invalidNameTitle: 'Nombre inválido',
    invalidNameMsg: 'Por favor introduce tu nombre (o nombre completo).',
    savedTitle: 'Perfil guardado',
    savedMsg: 'Tu perfil y ajustes de privacidad han sido actualizados.',
    saveFailedTitle: 'Error al guardar',
    tabCertificates: 'Certificados',
    tabAchievements: 'Logros',
    tabFavorites: 'Favoritos',
    tabEdit: 'Editar',
    xpToNextLevel: (remaining, nextLevel) => `${remaining} XP para Nivel ${nextLevel}`,
    certificatesTitle: 'Mis certificados',
    achievementsTitle: 'Logros e insignias',
    favoritesTitle: 'Cursos favoritos',
    badgesUnlocked: (unlocked, total) => `${unlocked} / ${total} desbloqueados`,
    filterAll: 'Todos',
    filterUnlocked: 'Obtenidos',
    filterLocked: 'Bloqueados',
    noFavorites: 'Pulsa el corazón en cualquier curso, proyecto o masterclass para guardarlo.',
    noCerts: 'Completa todas las lecciones de un Curso o Proyecto para obtener tu certificado.',
    viewAll: 'Ver todo',
  },
  myLearning: {
    authSub: 'Inicia sesión para sincronizar tus cursos, progreso y certificados.',
    noEnrolled: 'Aún no tienes cursos inscritos.',
    noSaved: 'Aún no tienes cursos ni masterclass guardados.',
    noCerts: 'Completa todas las lecciones de un Curso o Proyecto para obtener un certificado.',
    verifiedCertTitle: 'Certificado verificado',
    invalidCertTitle: 'No válido',
    verifiedCertMsg: (id) => `El ID ${id} está verificado en SKILLIQ.`,
    invalidCertMsg: 'No se pudo verificar este certificado.',
    verifyUnavailableTitle: 'Verificación no disponible',
    removeCourseTitle: '¿Quitar de Mi aprendizaje?',
    removeCourseConfirm: (title) => `¿Quitar «${title}» de Mi aprendizaje? Tus certificados obtenidos seguirán seguros.`,
    removeCourseBtn: 'Quitar',
    courseRemovedTitle: 'Curso quitado',
    courseRemovedMsg: 'Quitado de Mi aprendizaje.',
    removeCourseFailed: 'No se pudo quitar el curso ahora.',
  },
  community: {
    authSub: 'Inicia sesión con una cuenta verificada para unirte a la comunidad.',
    verifyEmailBanner: 'Se requiere verificar el correo para conversaciones privadas.',
    verifyEmailRequiredTitle: 'Verificación requerida',
    verifyEmailRequiredMsg: 'Verifica tu correo antes de iniciar conversaciones.',
    dmLockedMsg: (req, cur) =>
      `Obtén ${req} certificados (o acceso VIP) para mensajes directos (${cur}/${req}).`,
    groupLockedMsg: (req, cur) =>
      `Obtén ${req} certificados (o acceso VIP) para crear grupos (${cur}/${req}).`,
    cannotStartChat: 'No se puede iniciar el chat',
    sendFailed: 'Error al enviar',
    sendTooFastError: 'Espera un momento antes de enviar otro mensaje.',
    deleteMsgTitle: 'Eliminar mensaje',
    deleteMsgConfirm: '¿Eliminar tu mensaje de esta conversación?',
    participantOnly: (count) => `Solo participantes · ${count} miembros`,
    writeMessagePlaceholder: 'Escribe un mensaje...',
    messageBtn: 'Mensaje',
    closedBtn: 'Cerrado',
    hiddenByLearner: 'Oculto por el estudiante',
    learnerFallback: 'Estudiante',
    participantsCount: (count) => `${count} participantes`,
    attachmentDesktopOnly: '[Captura adjunta — ver en desktop/web]',
    attachmentExpired: 'Captura caducada (límite 24h)',
    newGroupBtn: 'Nuevo grupo',
    groupNamePlaceholder: 'Nombre del grupo',
    groupDescPlaceholder: 'Tema o descripción (opcional)',
    createGroupBtn: 'Crear grupo',
    selectMembersHint: 'Selecciona miembros para añadir:',
    membersLabel: 'Miembros',
    addMembersTitle: 'Añadir miembros',
    addMembersBtn: 'Añadir',
    removeMemberBtn: 'Quitar',
    leaveGroupBtn: 'Salir del grupo',
    leaveGroupTitle: '¿Salir del grupo?',
    leaveGroupConfirm: 'Ya no verás los mensajes de este grupo.',
    deleteGroupBtn: 'Eliminar grupo',
    deleteGroupTitle: '¿Eliminar grupo?',
    deleteGroupConfirm: 'Este grupo se eliminará permanentemente para todos.',
    clearChatBtn: 'Limpiar historial',
    clearChatTitle: '¿Limpiar chat?',
    clearChatConfirm: '¿Borrar los mensajes visibles en este dispositivo?',
    deleteChatBtn: 'Eliminar conversación',
    deleteChatTitle: '¿Eliminar conversación?',
    deleteChatConfirm: '¿Ocultar esta conversación de tu lista? Los nuevos mensajes la mostrarán de nuevo.',
    privateRoomBadge: 'Privado',
    groupBadge: 'Grupo',
    directBadge: 'Directo',
    ownerBadge: 'Propietario',
    viewProfileBtn: 'Ver perfil',
    overallProgressLabel: 'Progreso total',
    learningNowLabel: 'Estudiando ahora',
    sortRecent: 'Activos',
    sortXp: 'Más XP',
    sortName: 'Nombre A–Z',
    unreadLabel: 'Sin leer',
    groupCreatedTitle: 'Grupo creado',
    membersAddedTitle: 'Miembros añadidos',
    groupLeftTitle: 'Saliste del grupo',
    groupDeletedTitle: 'Grupo eliminado',
    chatClearedTitle: 'Historial limpiado',
    chatDeletedTitle: 'Conversación eliminada',
  },
};

const AR: MobileStrings = {
  tabs: {
    courses: 'الدورات',
    projects: 'المشاريع',
    masterclass: 'ماستركلاس',
    profile: 'حسابي',
    settings: 'الإعدادات',
  },
  common: {
    all: 'الكل',
    search: 'بحث',
    cancel: 'إلغاء',
    ok: 'حسناً',
    save: 'حفظ',
    saved: 'تم الحفظ',
    delete: 'حذف',
    close: 'إغلاق',
    back: 'رجوع',
    next: 'التالي',
    prev: 'السابق',
    skip: 'تخطي',
    retry: 'إعادة المحاولة',
    verify: 'تحقق',
    online: 'متصل',
    offline: 'غير متصل',
    loading: 'جاري التحميل...',
    reset: 'إعادة ضبط',
    noResults: 'لا توجد نتائج مطابقة.',
    signIn: 'تسجيل الدخول',
    signOut: 'تسجيل الخروج',
    continue: 'متابعة',
    review: 'مراجعة',
    open: 'فتح',
    send: 'إرسال',
    resend: 'إعادة إرسال',
    refresh: 'تحديث',
    showingRange: (from, to, total, page, totalPages) =>
      `عرض ${from}–${to} من ${total} · صفحة ${page} من ${totalPages}`,
  },
  explore: {
    coursesTitle: 'الدورات',
    coursesSubtitle: 'مسارات تعليمية متسلسلة ومنظمة لإتقان المهارات',
    projectsTitle: 'المشاريع',
    projectsSubtitle: 'مشاريع تطبيقية لبناء معرض أعمالك مع شهادات موثقة',
    masterclassTitle: 'ماستركلاس',
    masterclassSubtitle: 'جلسات معمقة يقدمها نخبة من صناع المحتوى',
    searchPlaceholder: (section) => `ابحث في ${section} أو المدربين...`,
    filters: 'تصفية',
    subCategories: 'التصنيفات الفرعية',
    level: 'المستوى',
    language: 'اللغة',
    sortBy: 'ترتيب حسب',
    allLevels: 'جميع المستويات',
    beginner: 'مبتدئ',
    intermediate: 'متوسط',
    advanced: 'متقدم',
    allLanguages: 'جميع اللغات',
    sortNewest: 'الأحدث',
    sortViews: 'الأكثر مشاهدة',
    sortLikes: 'الأكثر إعجاباً',
    sortDuration: 'الأطول مدة',
    resetFilters: 'إعادة ضبط التصفية',
    favoritesFilter: 'المفضلة',
  },
  player: {
    emptyMessage: 'اختر دورة أو مشروعاً أو جلسة ماستركلاس لبدء المشاهدة.',
    policyNote: 'بث رسمي مضمن · تحميل الفيديو غير متاح',
    watchProgress: (reqPct) => `تقدم المشاهدة (مطلوب ${reqPct}%)`,
    timeLeft: (time) => `متبقي ${time} للتحقق`,
    completedVerified: 'مكتمل وموثق',
    verifyComplete: 'توثيق وإكمال الدرس',
    watchToComplete: (reqPct) => `شاهد ${reqPct}% للإكمال`,
    nextLesson: 'الدرس التالي',
    prevLesson: 'السابق',
    speed: 'السرعة',
    play: 'تشغيل',
    pause: 'إيقاف',
    rewind10: '-10ث',
    forward10: '+10ث',
    playbackInterrupted: (code) => `انقطع التشغيل (رمز ${code})`,
    playbackInterruptedSub:
      'اضغط إعادة المحاولة لإعادة تحميل المشغل أو التبديل إلى المشغل البديل.',
    alternatePlayer: 'المشغل البديل',
    syllabus: (count) => `المنهج (${count})`,
    notes: (count) => `الملاحظات (${count})`,
    notePlaceholder: (time) => `ملاحظة عند ${time}...`,
    signInForNotes: 'سجل الدخول لحفظ ملاحظاتك الشخصية.',
    masterclassDefaultDesc: 'جلسة ماستركلاس مستقلة (بدون شهادة).',
    certificateBadge: 'شهادة',
    finalLessonCertHint: 'أكمل جميع الدروس وهذا الدرس الأخير للحصول تلقائياً على شهادتك في ملفك الشخصي.',
    courseIncludesTitle: 'تشمل هذه الدورة:',
    projectIncludesTitle: 'يشمل هذا المشروع:',
    includesCrossPlatform: 'إمكانية الوصول عبر الهاتف والويب وسطح المكتب',
    includesCertificate: 'شهادة إتمام',
    editNote: 'تعديل الملاحظة',
    deleteNote: 'حذف الملاحظة',
    deleteNoteTitle: 'حذف الملاحظة؟',
    deleteNoteMsg: 'سيتم حذف هذه الملاحظة نهائياً.',
    noteUpdated: 'تم تحديث الملاحظة',
    noteDeleted: 'تم حذف الملاحظة',
    deleteAction: 'حذف',
    lessonVerifiedTitle: 'تم توثيق الدرس!',
    lessonVerifiedMsg: (xp) => `أحسنت! ربحت +${xp} نقطة خبرة. تم فتح الدرس التالي.`,
    courseCompletedTitle: 'تم إصدار الشهادة!',
    courseCompletedMsg: (xp, certId) =>
      certId
        ? `مبروك! ربحت +${xp} نقطة خبرة. رقم الشهادة: ${certId}`
        : `مبروك! أتممت المسار بنجاح (+${xp} نقطة خبرة).`,
    completionFailedTitle: 'لم يتم التحقق',
    signInRequiredTitle: 'تسجيل الدخول مطلوب',
    signInRequiredReportMsg: 'سجل الدخول لإرسال بلاغ عن مشكلة في الفيديو.',
    reportTitle: 'الإبلاغ عن مشكلة',
    reportMsg: 'هل تريد الإبلاغ عن أن هذا الفيديو غير متاح أو لا يعمل؟',
    reportConfirm: 'إبلاغ',
    reportedTitle: 'تم إرسال البلاغ',
    reportedMsg: 'شكراً لك، سيقوم فريقنا بمراجعة هذا الفيديو قريباً.',
    reportErrorMsg: 'تعذر إرسال البلاغ حالياً.',
    lockedLessonTitle: 'الدرس مقفل',
    lockedLessonMsg: (reqPct) =>
      `أكمل مشاهدة ${reqPct}% من الدرس الحالي ثم اضغط توثيق لفتح الدرس التالي.`,
    autoAdvancing: 'انتهى الفيديو — جاري توثيق تقدمك...',
    focusMode: 'وضع التركيز',
    exitFocusMode: 'خروج',
    rotateView: 'تدوير',
    quality: 'الجودة',
    qualityAuto: 'تلقائي',
    qualityHint: (label) => `تم طلب جودة ${label} (حسب توفر البث).`,
    cc: 'CC',
    subtitlesOn: 'الترجمة مفعلة',
    subtitlesOff: 'الترجمة مغلقة',
    favorite: 'مفضلة',
    favorited: 'في المفضلة',
    addedFavoriteToast: 'تمت الإضافة إلى المفضلة',
    removedFavoriteToast: 'تمت الإزالة من المفضلة',
    reportIssueBtn: 'الإبلاغ عن مشكلة',
    reportSubtitle: 'أخبرنا بالمشكلة التي واجهتها في هذا الفيديو.',
    reportTypeLabel: 'نوع المشكلة',
    reportDetailsPlaceholder: 'أضف تفاصيل تساعدنا في حل المشكلة بسرعة (اختياري)...',
    submitReport: 'إرسال البلاغ',
    congratsTitle: 'ألف مبروك!',
    congratsSubtitle: (courseTitle) =>
      `افتخر بإنجازك! لقد أتممت «${courseTitle}» بنجاح من البداية حتى النهاية.`,
    certificateReady: 'شهادة رسمية موثقة',
    levelUpBadge: (level) => `ترقية مستوى · المستوى ${level}!`,
    viewCertificates: 'شهاداتي',
    keepLearning: 'متابعة التعلّم',
  },
  auth: {
    tagline: 'مدرسة افتراضية منظمة · دورات ومشاريع وماستركلاس',
    signInTitle: 'تسجيل الدخول إلى SKILLIQ',
    signInSubtitle:
      'سجل الدخول للوصول إلى الدورات والمشاريع والماستركلاس ومزامنة التقدم والشهادات.',
    registerTitle: 'إنشاء حساب طالب',
    resetTitle: 'إعادة تعيين كلمة المرور',
    resetSubtitle: 'أدخل بريدك @gmail.com المسجل لاستلام رابط إعادة التعيين.',
    continueWithGoogle: 'المتابعة بحساب جوجل (Gmail)',
    orWithEmail: 'أو بالبريد الإلكتروني',
    gmailLabel: 'بريد Gmail',
    fullNamePlaceholder: 'الاسم الكامل',
    signInBtn: 'دخول',
    createAccountBtn: 'إنشاء الحساب',
    sendResetBtn: 'إرسال الرابط',
    forgotPassword: 'نسيت كلمة المرور؟',
    createAccount: 'إنشاء حساب',
    backToSignIn: 'العودة لتسجيل الدخول',
    viewWelcomeGuide: 'كيف يعمل التطبيق · عرض الدليل الترحيبي',
    googleBrowserNotice: 'أكمل تسجيل الدخول في المتصفح وستعود تلقائياً إلى تطبيق SKILLIQ.',
    googleLaunchFallback: 'تعذر فتح جوجل. يمكنك تسجيل الدخول ببريد @gmail.com وكلمة المرور أدناه.',
    enterGmailError: 'يرجى إدخال بريد @gmail.com الخاص بك.',
    passwordLengthError: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.',
    invalidCredsError: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    emailInUseError: 'هذا البريد مسجل بالفعل.',
    authFailedError: 'فشل تسجيل الدخول.',
  },
  welcome: {
    skip: 'تخطي',
    back: 'رجوع',
    next: 'التالي',
    getStarted: 'ابدأ الآن وسجل الدخول',
    builtBy: 'تطوير :',
    steps: [
      {
        eyebrow: 'مدرسة افتراضية مجانية',
        title: 'مرحباً بك في SKILLIQ',
        lead: 'دورات ومشاريع وماستركلاس بشهادات موثقة — مجاناً.',
        items: [
          {
            title: 'مجاني',
            desc: 'وصول مفتوح لكل المسارات دون اشتراكات.',
          },
          {
            title: 'يحترم الصناع',
            desc: 'بث رسمي يحفظ كامل الحقوق للمبدعين.',
          },
          {
            title: 'بتركيز تام',
            desc: 'مصمم لإتمام التعلّم بدون تشتيت.',
          },
        ],
      },
      {
        eyebrow: 'طريقة الاستخدام',
        title: 'تعلّم خطوة بخطوة',
        lead: 'أربع خطوات بسيطة توصلك من الدرس الأول حتى الشهادة الموثقة.',
        items: [
          {
            title: 'اختر مسارك',
            desc: 'تصفح الدورات والمشاريع والماستركلاس باستخدام الفلاتر الذكية.',
          },
          {
            title: 'تحكم كامل في الفيديو',
            desc: 'السرعة، إرجاع 10 ثوانٍ، كتم الصوت والتنقل بين الدروس مباشرة أسفل الفيديو.',
          },
          {
            title: 'ملاحظات مرتبطة بالوقت',
            desc: 'سجّل ملاحظاتك عند الثانية الدقيقة لتسهيل المراجعة لاحقاً.',
          },
          {
            title: 'شهادات موثقة',
            desc: 'أكمل جميع دروس الدورة أو المشروع لتحصل على نقاط خبرة وشهادة معتمدة.',
          },
        ],
      },
      {
        eyebrow: 'مميزات ذكية',
        title: 'مزامنة في كل مكان',
        lead: 'تقدمك وملاحظاتك وسلسلة التعلّم وشهاداتك متصلة عبر الهاتف والحاسوب والويب.',
        items: [
          {
            title: 'حفظ ذكي دون اتصال',
            desc: 'يُحفظ تقدمك تلقائياً ويُزامَن فور عودة الاتصال بالإنترنت.',
          },
          {
            title: 'أهداف وتذكيرات يومية',
            desc: 'حدد هدفك اليومي ووقت التذكير المناسب لتصلك إشعارات التطبيق.',
          },
          {
            title: 'مجتمع طلابي موثق',
            desc: 'تواصل بأمان مع المتعلمين الموثقين داخل محادثات خاصة.',
          },
          {
            title: '4 لغات ودعم العربية RTL',
            desc: 'بدّل بسهولة بين العربية والإنجليزية والفرنسية والإسبانية.',
          },
        ],
      },
      {
        eyebrow: 'جاهز للانطلاق',
        title: 'سجّل الدخول وابدأ',
        lead: 'ادخل بحساب جوجل (Gmail) أو بريدك @gmail.com لفتح لوحة التعلم الخاصة بك.',
        items: [],
      },
    ],
    readyNotesTitle: 'ملاحظات مهمة للطلاب',
    readyNotes: [
      'يبقى حسابك متصلاً تلقائياً بعد إغلاق التطبيق.',
      'جميع الفيديوهات تعمل بالبث الرسمي المضمن (تحميل الفيديو معطل).',
      'أكمل مشاهدة كل درس لتوثيق تقدمك وفتح الدرس التالي.',
      'تحتاج مساعدة؟ افتح الدعم الفني مباشرة من الإعدادات.',
    ],
  },
  settings: {
    guestName: 'زائر',
    guestSubtitle: 'سجل الدخول بحساب جوجل لمزامنة تقدمك',
    learningHub: 'مركز التعلّم',
    myLearningTitle: 'تعلمي وتقدمي',
    myLearningMeta: (enrolled, saved, certs) =>
      `${enrolled} مسجل · ${saved} محفوظ · ${certs} شهادة`,
    communityTitle: 'المجتمع ومحادثات الطلاب',
    communityMeta: 'مناقشات موثقة بين المتعلمين',
    appearance: 'المظهر',
    dark: 'داكن',
    light: 'فاتح',
    language: 'اللغة',
    studyPreferences: 'تفضيلات الدراسة',
    dailyGoal: (mins) => `الهدف اليومي (${mins} دقيقة/يوم)`,
    learningReminders: 'تذكيرات الدراسة',
    learningRemindersSub: 'عرض تذكير يومي عندما يحين وقت المذاكرة',
    reminderTime: 'وقت التذكير',
    testReminder: 'تجربة الإشعار',
    testReminderTitle: 'تذكير الدراسة مفعّل',
    testReminderMsg: (mins) =>
      `هدفك اليومي ${mins} دقيقة. افتح دورة أو مشروعاً للحفاظ على سلسلتك اليومية!`,
    dailyReminderTitle: 'حان وقت الدراسة اليومية',
    dailyReminderMsg: (mins) =>
      `اقضِ ${mins} دقيقة على SKILLIQ اليوم لتواصل التقدم وتزيد نقاط خبرتك.`,
    keepLearningTitle: 'واصل رحلتك التعليمية!',
    keepLearningMsg: (courseTitle, pct, streakDays) =>
      streakDays > 0
        ? `سلسلة ${streakDays} أيام متواصلة! أنجزت ${pct}% من «${courseTitle}».`
        : `أكمل من حيث توقفت — أنجزت ${pct}% من «${courseTitle}».`,
    resumeCourseBtn: 'متابعة',
    importantPages: 'صفحات مهمة والمساعدة',
    welcomeGuideTitle: 'الدليل الترحيبي وطريقة الاستخدام',
    welcomeGuideSub: 'إعادة عرض جولة التعريف بالتطبيق',
    about: 'عن SKILLIQ',
    creators: 'برنامج صناع المحتوى',
    support: 'الدعم الفني والمساعدة',
    contact: 'اتصل بنا',
    privacy: 'سياسة الخصوصية',
    terms: 'شروط الاستخدام',
    copyright: 'حقوق النشر وDMCA',
    website: 'الموقع الرسمي',
    appInfo: 'التطبيق والامتثال',
    androidVersion: 'إصدار أندرويد',
    connection: 'الاتصال',
    videoPolicy: 'سياسة الفيديو',
    embedOnly: 'بث رسمي مضمن فقط',
    signOutTitle: 'تسجيل الخروج',
    signOutConfirmMsg: 'هل تريد تسجيل الخروج من SKILLIQ على هذا الجهاز؟',
    saveErrorTitle: 'تعذر الحفظ',
    goalSaveError: 'تعذر تحديث الهدف اليومي حالياً.',
    notifSaveError: 'تعذر تحديث إعدادات الإشعارات حالياً.',
    prefSavedTitle: 'تم حفظ التفضيلات',
    prefSavedMsg: 'تم حفظ ومزامنة تفضيلات الدراسة بنجاح.',
    notificationsDeniedTitle: 'الإذن مطلوب',
    notificationsDeniedMsg: 'اسمح بالإشعارات في إعدادات أندرويد لتصلك التذكيرات اليومية حتى عند إغلاق التطبيق.',
    reminderScheduledMsg: (time, mins) => `تم جدولة التذكير اليومي الساعة ${time} (هدف ${mins} دقيقة) — يعمل حتى عند إغلاق التطبيق.`,
    reminderDisabledMsg: 'تم إيقاف تذكيرات الدراسة اليومية.',
    editAccountHint: 'تعديل الاسم الأول والأخير (للشهادة)، النبذة والخصوصية',
    deleteAccountTitle: 'حذف الحساب',
    deleteAccountBtn: 'حذف الحساب',
    deleteAccountHint: 'حذف حسابك وملفك الشخصي والاشتراكات والمفضلة والملاحظات بشكل نهائي.',
    deleteAccountConfirmMsg: 'هل تريد حذف حسابك في SKILLIQ وسجلات التعلم نهائياً؟ لا يمكن التراجع عن هذا الإجراء.',
    deleteAccountPasswordHint: 'لحمايتك، أدخل كلمة المرور الحالية لتأكيد حذف الحساب.',
    deleteAccountPasswordPlaceholder: 'أدخل كلمة المرور الحالية',
    deleteAccountDeleting: 'جاري الحذف...',
    deleteAccountSuccessTitle: 'تم حذف الحساب',
    deleteAccountSuccessMsg: 'تم حذف حسابك وبياناتك الشخصية بنجاح.',
    deleteAccountWrongPassword: 'كلمة المرور غير صحيحة. يرجى المحاولة مرة أخرى.',
    deleteAccountOfflineError: 'أنت غير متصل بالإنترنت. اتصل بالإنترنت لحذف حسابك.',
    deleteAccountCancelledError: 'تم إلغاء التحقق. لم يتم حذف حسابك.',
    deleteAccountFailed: 'تعذر حذف الحساب حالياً. يرجى المحاولة مرة أخرى.',
    deleteAccountAdminProtected: 'حسابات المشرف محمية ولا يمكن حذفها. يمكن فقط حذف حسابات المستخدمين العاديين.',
  },
  profile: {
    authSub: 'سجل الدخول لعرض نقاط الخبرة والمستوى والسلسلة وإعدادات الخصوصية.',
    editProfile: 'تعديل الملف الشخصي',
    firstNameLabel: 'الاسم الأول',
    firstNamePlaceholder: 'الاسم الأول',
    lastNameLabel: 'الاسم الأخير',
    lastNamePlaceholder: 'اسم العائلة',
    certificateNameHint: 'يظهر اسمك الأول والأخير مباشرةً على شهاداتك الموثقة في SKILLIQ.',
    certificateNamePreview: (name) => `الاسم في الشهادة: ${name}`,
    bioPlaceholder: 'نبذة تعليمية قصيرة...',
    privacy: 'الخصوصية',
    showProgress: 'إظهار تقدم التعلّم',
    showActiveCourse: 'إظهار الدورة الحالية',
    showCertificates: 'إظهار الشهادات المكتسبة',
    allowDirectMessages: 'السماح بالرسائل المباشرة',
    invalidNameTitle: 'اسم غير صالح',
    invalidNameMsg: 'يرجى إدخال اسمك الأول (أو الاسم الكامل).',
    savedTitle: 'تم حفظ الحساب',
    savedMsg: 'تم تحديث ملفك الشخصي وإعدادات الخصوصية.',
    saveFailedTitle: 'فشل الحفظ',
    tabCertificates: 'الشهادات',
    tabAchievements: 'الإنجازات',
    tabFavorites: 'المفضلة',
    tabEdit: 'تعديل',
    xpToNextLevel: (remaining, nextLevel) => `متبقي ${remaining} XP للمستوى ${nextLevel}`,
    certificatesTitle: 'شهاداتي',
    achievementsTitle: 'الإنجازات والأوسمة',
    favoritesTitle: 'الدورات المفضلة',
    badgesUnlocked: (unlocked, total) => `${unlocked} / ${total} مفتوح`,
    filterAll: 'الكل',
    filterUnlocked: 'المفتوحة',
    filterLocked: 'المقفلة',
    noFavorites: 'اضغط على القلب في أي دورة أو مشروع أو ماستركلاس لحفظه هنا.',
    noCerts: 'أكمل جميع دروس الدورة أو المشروع لتحصل على أول شهادة موثقة.',
    viewAll: 'عرض الكل',
  },
  myLearning: {
    authSub: 'سجل الدخول لمزامنة دوراتك وتقدمك وشهاداتك الموثقة.',
    noEnrolled: 'لم تشترك في أي دورة بعد. ابدأ من الدورات أو المشاريع.',
    noSaved: 'لا توجد دورات أو جلسات محفوظة بعد.',
    noCerts: 'أكمل جميع دروس الدورة أو المشروع للحصول على شهادة موثقة.',
    verifiedCertTitle: 'شهادة موثقة',
    invalidCertTitle: 'غير صالحة',
    verifiedCertMsg: (id) => `الرقم ${id} موثق وصحيح على SKILLIQ.`,
    invalidCertMsg: 'تعذر التحقق من هذه الشهادة.',
    verifyUnavailableTitle: 'التحقق غير متاح',
    removeCourseTitle: 'إزالة من تعلمي؟',
    removeCourseConfirm: (title) => `هل تريد إزالة «${title}» من تعلمي؟ ستبقى شهاداتك المكتسبة محفوظة.`,
    removeCourseBtn: 'إزالة',
    courseRemovedTitle: 'تمت الإزالة',
    courseRemovedMsg: 'تمت إزالة الدورة من تعلمي.',
    removeCourseFailed: 'تعذر إزالة الدورة حالياً.',
  },
  community: {
    authSub: 'سجل الدخول بحساب موثق للانضمام إلى محادثات الطلاب.',
    verifyEmailBanner: 'مطلوب تأكيد البريد الإلكتروني للوصول إلى المحادثات الخاصة.',
    verifyEmailRequiredTitle: 'تأكيد البريد مطلوب',
    verifyEmailRequiredMsg: 'أكد بريدك الإلكتروني قبل بدء المحادثات.',
    dmLockedMsg: (req, cur) =>
      `احصل على ${req} شهادات (أو تفعيل VIP) للرسائل المباشرة (${cur}/${req}).`,
    groupLockedMsg: (req, cur) =>
      `احصل على ${req} شهادات (أو تفعيل VIP) لإنشاء المجموعات (${cur}/${req}).`,
    cannotStartChat: 'تعذر بدء المحادثة',
    sendFailed: 'فشل الإرسال',
    sendTooFastError: 'انتظر لحظة قبل إرسال رسالة أخرى.',
    deleteMsgTitle: 'حذف الرسالة',
    deleteMsgConfirm: 'هل تريد حذف رسالتك من هذه المحادثة؟',
    participantOnly: (count) => `للمشاركين فقط · ${count} أعضاء`,
    writeMessagePlaceholder: 'اكتب رسالة...',
    messageBtn: 'مراسلة',
    closedBtn: 'مغلق',
    hiddenByLearner: 'مخفي من المتعلم',
    learnerFallback: 'متعلم',
    participantsCount: (count) => `${count} مشاركين`,
    attachmentDesktopOnly: '[مرفق صورة — يظهر على الحاسوب والويب]',
    attachmentExpired: 'انتهت صلاحية الصورة (24 ساعة)',
    newGroupBtn: 'مجموعة جديدة',
    groupNamePlaceholder: 'اسم المجموعة',
    groupDescPlaceholder: 'وصف قصير (اختياري)',
    createGroupBtn: 'إنشاء المجموعة',
    selectMembersHint: 'اختر الأعضاء للإضافة:',
    membersLabel: 'الأعضاء',
    addMembersTitle: 'إضافة أعضاء',
    addMembersBtn: 'إضافة',
    removeMemberBtn: 'إزالة',
    leaveGroupBtn: 'مغادرة المجموعة',
    leaveGroupTitle: 'مغادرة المجموعة؟',
    leaveGroupConfirm: 'لن تتمكن من رؤية رسائل هذه المجموعة بعد الآن.',
    deleteGroupBtn: 'حذف المجموعة',
    deleteGroupTitle: 'حذف المجموعة؟',
    deleteGroupConfirm: 'سيتم حذف المجموعة نهائياً للجميع.',
    clearChatBtn: 'مسح سجل المحادثة',
    clearChatTitle: 'مسح المحادثة؟',
    clearChatConfirm: 'مسح الرسائل الظاهرة على هذا الجهاز؟',
    deleteChatBtn: 'حذف المحادثة',
    deleteChatTitle: 'حذف المحادثة؟',
    deleteChatConfirm: 'إخفاء هذه المحادثة من قائمتك؟ ستعود عند وصول رسائل جديدة.',
    privateRoomBadge: 'خاص',
    groupBadge: 'مجموعة',
    directBadge: 'مباشر',
    ownerBadge: 'المالك',
    viewProfileBtn: 'عرض الملف',
    overallProgressLabel: 'التقدم الكلي',
    learningNowLabel: 'يدرس حالياً',
    sortRecent: 'الأحدث نشاطاً',
    sortXp: 'الأكثر XP',
    sortName: 'الاسم أ–ي',
    unreadLabel: 'غير مقروء',
    groupCreatedTitle: 'تم إنشاء المجموعة',
    membersAddedTitle: 'تمت إضافة الأعضاء',
    groupLeftTitle: 'تمت مغادرة المجموعة',
    groupDeletedTitle: 'تم حذف المجموعة',
    chatClearedTitle: 'تم مسح السجل',
    chatDeletedTitle: 'تم حذف المحادثة',
  },
};

export const MOBILE_STRINGS: Record<MobileLanguageCode, MobileStrings> = {
  en: EN,
  fr: FR,
  es: ES,
  ar: AR,
};

/**
 * Typography helper giving Arabic text clean RTL direction, relaxed line-height,
 * and zero tight tracking so system Noto Sans Arabic renders crisply on Android.
 */
export function getMobileTextStyle(
  isRtl: boolean,
  base?: { align?: 'auto' | 'left' | 'right' | 'center'; lineHeight?: number }
): TextStyle {
  const align = base?.align === 'center' ? 'center' : isRtl ? 'right' : 'left';
  return {
    textAlign: align,
    writingDirection: isRtl ? 'rtl' : 'ltr',
    ...(isRtl ? { letterSpacing: 0 } : {}),
    ...(base?.lineHeight
      ? { lineHeight: isRtl ? Math.round(base.lineHeight * 1.18) : base.lineHeight }
      : {}),
  };
}
