import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  calculateLevelFromXp,
  DEFAULT_USER_PRIVACY,
  type Course,
  type UserPrivacySettings,
} from '../../../../packages/shared-core/src/index.ts';
import { computeUserUnlockStatus, getLearnerRankKey } from '../../../../src/shared/unlocks.ts';
import { MobileHeader } from '../components/MobileHeader.tsx';
import { useMobileNotify } from '../components/MobileNotificationHost.tsx';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';
import { verifyCertificateViaApi } from '../services/mobileApi.ts';
import { fetchMobileCourseLessons } from '../services/mobileFirestore.ts';

type ProfileTab = 'certificates' | 'achievements' | 'favorites' | 'edit';
type BadgeFilter = 'all' | 'unlocked' | 'locked';
type BadgeTier = 'starter' | 'silver' | 'gold' | 'platinum';

const TIER_COLORS: Record<BadgeTier, { fg: string; bg: string }> = {
  starter: { fg: '#38BDF8', bg: 'rgba(56, 189, 248, 0.14)' },
  silver: { fg: '#CBD5E1', bg: 'rgba(148, 163, 184, 0.18)' },
  gold: { fg: '#F59E0B', bg: 'rgba(245, 158, 11, 0.16)' },
  platinum: { fg: '#A855F7', bg: 'rgba(168, 85, 247, 0.16)' },
};

export function ProfileScreen({
  onOpenAuth,
  onOpenMyLearning,
  onOpenCommunity,
  onOpenPlayer,
}: {
  onOpenAuth: () => void;
  onOpenMyLearning?: () => void;
  onOpenCommunity?: () => void;
  onOpenPlayer?: () => void;
}) {
  const {
    palette,
    isRtl,
    t,
    ms,
    user,
    profile,
    unlocks,
    isAdmin,
    certificates,
    enrollments,
    lessonProgress,
    courseProgress,
    bookmarks,
    courses,
    masterclasses,
    totalNotesCount,
    toggleBookmark,
    setActivePlayback,
    saveProfilePatch,
  } = useMobileApp();
  const { showToast, showConfirm } = useMobileNotify();

  const [activeTab, setActiveTab] = useState<ProfileTab>('certificates');
  const [badgeFilter, setBadgeFilter] = useState<BadgeFilter>('all');
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const splitFullName = (raw: string): { first: string; last: string } => {
    const clean = (raw || '').trim().replace(/\s+/g, ' ');
    if (!clean) return { first: '', last: '' };
    const idx = clean.indexOf(' ');
    if (idx === -1) return { first: clean, last: '' };
    return { first: clean.slice(0, idx), last: clean.slice(idx + 1).trim() };
  };

  const initialNames = splitFullName(profile?.fullName || '');
  const [firstName, setFirstName] = useState(initialNames.first);
  const [lastName, setLastName] = useState(initialNames.last);
  const [bio, setBio] = useState(profile?.bio || '');
  const [privacy, setPrivacy] = useState<UserPrivacySettings>({
    ...DEFAULT_USER_PRIVACY,
    ...(profile?.privacy || {}),
  });
  const [saving, setSaving] = useState(false);

  const rowDir = isRtl ? 'row-reverse' : 'row';

  useEffect(() => {
    const nextNames = splitFullName(profile?.fullName || '');
    setFirstName(nextNames.first);
    setLastName(nextNames.last);
    setBio(profile?.bio || '');
    setPrivacy({ ...DEFAULT_USER_PRIVACY, ...(profile?.privacy || {}) });
  }, [profile]);

  const favoriteItems = useMemo(() => {
    return bookmarks
      .map((b) => {
        if (b.itemType === 'course') {
          const c = courses.find((item) => item.id === b.itemId);
          return c ? { type: 'course' as const, item: c } : null;
        }
        const m = masterclasses.find((item) => item.id === b.itemId);
        return m ? { type: 'masterclass' as const, item: m } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [bookmarks, courses, masterclasses]);

  const badges = useMemo(() => {
    const completedLessonsCount = Object.values(lessonProgress).filter((p) => p.completed).length;
    const completedTracks = Math.max(
      certificates.length,
      Object.values(courseProgress).filter((p) => p.progressPercent >= 100).length
    );
    const bestStreak = profile?.streakDays ?? 0;
    const focusMinutes = Math.round(
      Object.values(lessonProgress).reduce((sum, p) => sum + (p.watchedSeconds || 0), 0) / 60
    );
    const unlockStatus = computeUserUnlockStatus({
      isAdmin,
      completedTracks,
      unlocks,
    });

    return [
      {
        code: 'first_lesson',
        title: t.gamification.badgeFirstStepTitle,
        description: t.gamification.badgeFirstStepDesc,
        current: Math.min(1, completedLessonsCount),
        target: 1,
        tier: 'starter' as BadgeTier,
        unlocked: completedLessonsCount >= 1,
        icon: 'checkmark-circle-outline' as const,
      },
      {
        code: 'five_lessons',
        title: t.gamification.badgeScholarTitle,
        description: t.gamification.badgeScholarDesc,
        current: Math.min(5, completedLessonsCount),
        target: 5,
        tier: 'starter' as BadgeTier,
        unlocked: completedLessonsCount >= 5,
        icon: 'book-outline' as const,
      },
      {
        code: 'first_course',
        title: t.gamification.badgeGraduateTitle,
        description: t.gamification.badgeGraduateDesc,
        current: Math.min(1, completedTracks),
        target: 1,
        tier: 'silver' as BadgeTier,
        unlocked: completedTracks >= 1,
        icon: 'school-outline' as const,
      },
      {
        code: 'dual_cert',
        title: t.gamification.badgeDualCertTitle,
        description: t.gamification.badgeDualCertDesc,
        current: Math.min(2, completedTracks),
        target: 2,
        tier: 'silver' as BadgeTier,
        unlocked: completedTracks >= 2 || unlockStatus.canUseDirectMessages,
        icon: 'chatbubbles-outline' as const,
      },
      {
        code: 'squad_leader',
        title: t.gamification.badgeSquadLeaderTitle,
        description: t.gamification.badgeSquadLeaderDesc,
        current: Math.min(4, completedTracks),
        target: 4,
        tier: 'gold' as BadgeTier,
        unlocked: completedTracks >= 4 || unlockStatus.canCreateGroups,
        icon: 'people-outline' as const,
      },
      {
        code: 'grand_master',
        title: t.gamification.badgeGrandMasterTitle,
        description: t.gamification.badgeGrandMasterDesc,
        current: Math.min(6, completedTracks),
        target: 6,
        tier: 'platinum' as BadgeTier,
        unlocked: completedTracks >= 6,
        icon: 'trophy-outline' as const,
      },
      {
        code: 'streak_7',
        title: t.gamification.badgeStreakTitle,
        description: t.gamification.badgeStreakDesc,
        current: Math.min(7, bestStreak),
        target: 7,
        tier: 'silver' as BadgeTier,
        unlocked: bestStreak >= 7,
        icon: 'flame-outline' as const,
      },
      {
        code: 'streak_14',
        title: t.gamification.badgeStreak14Title,
        description: t.gamification.badgeStreak14Desc,
        current: Math.min(14, bestStreak),
        target: 14,
        tier: 'gold' as BadgeTier,
        unlocked: bestStreak >= 14,
        icon: 'flame' as const,
      },
      {
        code: 'focus_60',
        title: t.gamification.badgeFocusTitle,
        description: t.gamification.badgeFocusDesc,
        current: Math.min(60, focusMinutes),
        target: 60,
        tier: 'silver' as BadgeTier,
        unlocked: focusMinutes >= 60,
        icon: 'time-outline' as const,
      },
      {
        code: 'focus_180',
        title: t.gamification.badgeDeepFocusTitle,
        description: t.gamification.badgeDeepFocusDesc,
        current: Math.min(180, focusMinutes),
        target: 180,
        tier: 'gold' as BadgeTier,
        unlocked: focusMinutes >= 180,
        icon: 'timer-outline' as const,
      },
      {
        code: 'notes_3',
        title: t.gamification.badgeNotesTitle,
        description: t.gamification.badgeNotesDesc,
        current: Math.min(3, totalNotesCount),
        target: 3,
        tier: 'starter' as BadgeTier,
        unlocked: totalNotesCount >= 3,
        icon: 'document-text-outline' as const,
      },
      {
        code: 'notes_10',
        title: t.gamification.badgeKnowledgeVaultTitle,
        description: t.gamification.badgeKnowledgeVaultDesc,
        current: Math.min(10, totalNotesCount),
        target: 10,
        tier: 'platinum' as BadgeTier,
        unlocked: totalNotesCount >= 10,
        icon: 'sparkles-outline' as const,
      },
    ];
  }, [
    certificates.length,
    courseProgress,
    isAdmin,
    lessonProgress,
    profile?.streakDays,
    t.gamification,
    totalNotesCount,
    unlocks,
  ]);

  const unlockedCount = useMemo(() => badges.filter((b) => b.unlocked).length, [badges]);
  const filteredBadges = useMemo(() => {
    if (badgeFilter === 'unlocked') return badges.filter((b) => b.unlocked);
    if (badgeFilter === 'locked') return badges.filter((b) => !b.unlocked);
    return badges;
  }, [badges, badgeFilter]);

  if (!user || !profile) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
        <View style={styles.authGate}>
          <Ionicons name="person-circle-outline" size={56} color={palette.accent} />
          <Text
            style={[
              styles.authTitle,
              { color: palette.textPrimary },
              getMobileTextStyle(isRtl, { align: 'center' }),
            ]}
          >
            {ms.tabs.profile}
          </Text>
          <Text
            style={[
              styles.authSub,
              { color: palette.textSecondary },
              getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
            ]}
          >
            {ms.profile.authSub}
          </Text>
          <Pressable
            onPress={onOpenAuth}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>
              {ms.common.signIn}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const levelInfo = calculateLevelFromXp(profile.totalXp || 0);
  const rankKey = getLearnerRankKey(levelInfo.level);
  const rankLabelMap = {
    explorer: t.gamification.rankExplorer,
    apprentice: t.gamification.rankApprentice,
    builder: t.gamification.rankBuilder,
    scholar: t.gamification.rankScholar,
    master: t.gamification.rankMaster,
    architect: t.gamification.rankArchitect,
  };
  const rankLabel = rankLabelMap[rankKey] ?? rankKey;
  const remainingXp = Math.max(0, levelInfo.nextLevelXp - levelInfo.currentLevelXp);

  const tierLabelMap: Record<BadgeTier, string> = {
    starter: t.gamification.tierStarter,
    silver: t.gamification.tierSilver,
    gold: t.gamification.tierGold,
    platinum: t.gamification.tierPlatinum,
  };

  const handleVerifyCert = async (certificateId: string) => {
    setVerifyingId(certificateId);
    try {
      const res = await verifyCertificateViaApi(certificateId);
      showConfirm({
        tone: res.valid ? 'success' : 'warning',
        title: res.valid ? ms.myLearning.verifiedCertTitle : ms.myLearning.invalidCertTitle,
        message: res.valid
          ? ms.myLearning.verifiedCertMsg(certificateId)
          : ms.myLearning.invalidCertMsg,
        confirmLabel: ms.common.ok,
        hideCancel: true,
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: ms.myLearning.verifyUnavailableTitle,
        message: err instanceof Error ? err.message : ms.myLearning.verifyUnavailableTitle,
      });
    } finally {
      setVerifyingId(null);
    }
  };

  const openFavoriteCourse = async (course: Course) => {
    if (!onOpenPlayer) return;
    setOpeningId(course.id);
    try {
      const lessons = await fetchMobileCourseLessons(course.id);
      const firstLesson = lessons.find((l) => l.isAvailable) || lessons[0];
      setActivePlayback({
        itemType: 'course',
        course,
        lessons,
        lesson: firstLesson,
      });
      onOpenPlayer();
    } finally {
      setOpeningId(null);
    }
  };

  const combinedCertificateName = [firstName.trim(), lastName.trim()]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .slice(0, 120);

  const handleSave = async () => {
    const cleanName = combinedCertificateName;
    if (!cleanName) {
      showToast({
        tone: 'warning',
        title: ms.profile.invalidNameTitle,
        message: ms.profile.invalidNameMsg,
      });
      return;
    }
    setSaving(true);
    try {
      await saveProfilePatch({
        fullName: cleanName,
        bio: bio.trim().slice(0, 240),
        privacy,
      });
      showToast({
        tone: 'success',
        title: ms.profile.savedTitle,
        message: ms.profile.savedMsg,
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: ms.profile.saveFailedTitle,
        message: err instanceof Error ? err.message : ms.profile.saveFailedTitle,
      });
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ id: ProfileTab; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
    { id: 'certificates', label: ms.profile.tabCertificates, icon: 'ribbon-outline' },
    { id: 'achievements', label: ms.profile.tabAchievements, icon: 'trophy-outline' },
    { id: 'favorites', label: ms.profile.tabFavorites, icon: 'heart-outline' },
    { id: 'edit', label: ms.profile.tabEdit, icon: 'create-outline' },
  ];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
      <MobileHeader
        onOpenMyLearning={onOpenMyLearning}
        onOpenCommunity={onOpenCommunity}
        onOpenPlayer={onOpenPlayer}
        onOpenAuth={onOpenAuth}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <Text
          style={[
            styles.heading,
            { color: palette.textPrimary },
            getMobileTextStyle(isRtl),
          ]}
        >
          {ms.tabs.profile}
        </Text>

        {/* Hero Profile Card with Level, Rank & XP */}
        <View
          style={[styles.heroCard, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <View style={[styles.avatar, { backgroundColor: palette.accentSoft, borderColor: palette.accent }]}>
            <Text style={[styles.avatarText, { color: palette.accent }]}>
              {(profile.fullName || 'S').charAt(0).toUpperCase()}
            </Text>
          </View>

          <Text style={[styles.name, { color: palette.textPrimary }]}>{profile.fullName}</Text>
          <Text style={[styles.email, { color: palette.textSecondary }]}>{user.email}</Text>

          <View
            style={[
              styles.rankPill,
              {
                backgroundColor: palette.accentSoft,
                borderColor: palette.accent,
                flexDirection: rowDir,
              },
            ]}
          >
            <Ionicons name="shield-checkmark" size={14} color={palette.accent} />
            <Text style={[styles.rankText, { color: palette.accent }]}>
              {rankLabel} · {t.common.level} {levelInfo.level}
            </Text>
          </View>

          <View style={[styles.levelWrap, { width: '100%' }]}>
            <View style={[styles.statRow, { flexDirection: rowDir }]}>
              <Text style={[styles.levelLabel, { color: palette.textPrimary }]}>
                {profile.totalXp || 0} {t.common.xp}
              </Text>
              <Text style={[styles.levelSub, { color: palette.textSecondary }]}>
                {levelInfo.currentLevelXp} / {levelInfo.nextLevelXp} {t.common.xp}
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: palette.surfaceElevated }]}>
              <View
                style={[
                  styles.fill,
                  { backgroundColor: palette.accent, width: `${Math.min(100, levelInfo.progressPercent)}%` },
                ]}
              />
            </View>
            <Text
              style={[
                styles.xpHint,
                { color: palette.textMuted },
                getMobileTextStyle(isRtl, { align: 'center' }),
              ]}
            >
              {ms.profile.xpToNextLevel(remainingXp, levelInfo.level + 1)}
            </Text>
          </View>

          <View style={[styles.metricsRow, { flexDirection: rowDir, borderTopColor: palette.border }]}>
            <View style={styles.metric}>
              <Text style={[styles.metricNum, { color: palette.textPrimary }]}>
                {profile.streakDays || 0}
              </Text>
              <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                {t.common.dayStreak}
              </Text>
            </View>
            <View style={styles.metric}>
              <Text style={[styles.metricNum, { color: palette.textPrimary }]}>
                {enrollments.length}
              </Text>
              <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                {ms.tabs.courses}
              </Text>
            </View>
            <View style={styles.metric}>
              <Text style={[styles.metricNum, { color: palette.textPrimary }]}>
                {certificates.length}
              </Text>
              <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                {t.nav.certificates}
              </Text>
            </View>
            <View style={styles.metric}>
              <Text style={[styles.metricNum, { color: palette.textPrimary }]}>
                {unlockedCount}/{badges.length}
              </Text>
              <Text style={[styles.metricLabel, { color: palette.textMuted }]}>
                {ms.profile.tabAchievements}
              </Text>
            </View>
          </View>
        </View>

        {/* Profile Tab Bar */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.tabsScroll, { flexDirection: rowDir }]}
        >
          {tabs.map((item) => {
            const active = activeTab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setActiveTab(item.id)}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor: active ? palette.accent : palette.surface,
                    borderColor: active ? palette.accent : palette.border,
                    flexDirection: rowDir,
                  },
                ]}
              >
                <Ionicons
                  name={item.icon}
                  size={15}
                  color={active ? '#FFFFFF' : palette.textSecondary}
                />
                <Text
                  style={[
                    styles.tabChipText,
                    { color: active ? '#FFFFFF' : palette.textPrimary },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Certificates Tab */}
        {activeTab === 'certificates' && (
          <View style={styles.sectionGap}>
            <Text
              style={[styles.sectionHeading, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
            >
              {ms.profile.certificatesTitle} ({certificates.length})
            </Text>
            {certificates.length === 0 ? (
              <View
                style={[
                  styles.emptyCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <Ionicons name="ribbon-outline" size={34} color={palette.textMuted} />
                <Text
                  style={[
                    styles.emptyText,
                    { color: palette.textSecondary },
                    getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
                  ]}
                >
                  {ms.profile.noCerts}
                </Text>
              </View>
            ) : (
              certificates.map((cert) => (
                <View
                  key={cert.certificateId}
                  style={[
                    styles.sectionCard,
                    { backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.certTopRow, { flexDirection: rowDir }]}>
                    <View style={[styles.certIconWrap, { backgroundColor: palette.successSoft }]}>
                      <Ionicons name="ribbon" size={22} color={palette.success} />
                    </View>
                    <View style={styles.certCopy}>
                      <Text
                        style={[
                          styles.cardTitle,
                          { color: palette.textPrimary },
                          getMobileTextStyle(isRtl, { lineHeight: 20 }),
                        ]}
                      >
                        {cert.courseTitle}
                      </Text>
                      <Text
                        style={[
                          styles.cardMeta,
                          { color: palette.textSecondary },
                          getMobileTextStyle(isRtl),
                        ]}
                      >
                        {cert.creatorName} · {new Date(cert.issuedAt).toLocaleDateString()}
                      </Text>
                    </View>
                  </View>
                  <View style={[styles.certFooterRow, { flexDirection: rowDir }]}>
                    <Text style={[styles.certIdText, { color: palette.textMuted }]}>
                      {cert.certificateId}
                    </Text>
                    <Pressable
                      onPress={() => void handleVerifyCert(cert.certificateId)}
                      style={[styles.verifyBtn, { borderColor: palette.accent }]}
                    >
                      {verifyingId === cert.certificateId ? (
                        <ActivityIndicator size="small" color={palette.accent} />
                      ) : (
                        <Text style={[styles.verifyBtnText, { color: palette.accent }]}>
                          {ms.common.verify}
                        </Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {/* Achievements & Badges Tab (all 12 SKILLIQ badges matching Web & Desktop) */}
        {activeTab === 'achievements' && (
          <View style={styles.sectionGap}>
            <View style={[styles.achieveHeader, { flexDirection: rowDir }]}>
              <Text
                style={[
                  styles.sectionHeading,
                  { color: palette.textPrimary },
                  getMobileTextStyle(isRtl),
                ]}
              >
                {ms.profile.achievementsTitle}
              </Text>
              <Text style={[styles.achieveCount, { color: palette.accent }]}>
                {ms.profile.badgesUnlocked(unlockedCount, badges.length)}
              </Text>
            </View>

            <View style={[styles.filterRow, { flexDirection: rowDir }]}>
              {(
                [
                  { id: 'all', label: ms.profile.filterAll },
                  { id: 'unlocked', label: ms.profile.filterUnlocked },
                  { id: 'locked', label: ms.profile.filterLocked },
                ] as const
              ).map((f) => {
                const active = badgeFilter === f.id;
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => setBadgeFilter(f.id)}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.surface,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        { color: active ? palette.accent : palette.textSecondary },
                      ]}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {filteredBadges.map((badge) => {
              const pct = Math.min(100, Math.round((badge.current / Math.max(1, badge.target)) * 100));
              const tierColors = TIER_COLORS[badge.tier];
              return (
                <View
                  key={badge.code}
                  style={[
                    styles.badgeCard,
                    {
                      backgroundColor: palette.surface,
                      borderColor: badge.unlocked ? tierColors.fg : palette.border,
                      opacity: badge.unlocked ? 1 : 0.78,
                    },
                  ]}
                >
                  <View style={[styles.badgeTopRow, { flexDirection: rowDir }]}>
                    <View
                      style={[
                        styles.badgeIconCircle,
                        {
                          backgroundColor: badge.unlocked ? tierColors.bg : palette.surfaceElevated,
                        },
                      ]}
                    >
                      <Ionicons
                        name={badge.icon}
                        size={20}
                        color={badge.unlocked ? tierColors.fg : palette.textMuted}
                      />
                    </View>
                    <View style={styles.badgeCopy}>
                      <View style={[styles.badgeTitleRow, { flexDirection: rowDir }]}>
                        <Text
                          style={[
                            styles.badgeTitle,
                            { color: palette.textPrimary },
                            getMobileTextStyle(isRtl),
                          ]}
                        >
                          {badge.title}
                        </Text>
                        <View style={[styles.tierPill, { backgroundColor: tierColors.bg }]}>
                          <Text style={[styles.tierText, { color: tierColors.fg }]}>
                            {tierLabelMap[badge.tier]}
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={[
                          styles.badgeDesc,
                          { color: palette.textSecondary },
                          getMobileTextStyle(isRtl, { lineHeight: 17 }),
                        ]}
                      >
                        {badge.description}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.badgeProgRow, { flexDirection: rowDir }]}>
                    <View style={[styles.badgeTrack, { backgroundColor: palette.surfaceElevated }]}>
                      <View
                        style={[
                          styles.badgeFill,
                          {
                            backgroundColor: badge.unlocked ? palette.success : tierColors.fg,
                            width: `${pct}%`,
                          },
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        styles.badgeCount,
                        { color: badge.unlocked ? palette.success : palette.textMuted },
                      ]}
                    >
                      {badge.current}/{badge.target}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* Favorites Tab */}
        {activeTab === 'favorites' && (
          <View style={styles.sectionGap}>
            <Text
              style={[styles.sectionHeading, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
            >
              {ms.profile.favoritesTitle} ({favoriteItems.length})
            </Text>
            {favoriteItems.length === 0 ? (
              <View
                style={[
                  styles.emptyCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <Ionicons name="heart-outline" size={34} color={palette.textMuted} />
                <Text
                  style={[
                    styles.emptyText,
                    { color: palette.textSecondary },
                    getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
                  ]}
                >
                  {ms.profile.noFavorites}
                </Text>
              </View>
            ) : (
              favoriteItems.map((entry) => (
                <Pressable
                  key={entry.item.id}
                  onPress={() => {
                    if (entry.type === 'course') {
                      void openFavoriteCourse(entry.item);
                    } else if (onOpenPlayer) {
                      setActivePlayback({ itemType: 'masterclass', masterclass: entry.item });
                      onOpenPlayer();
                    }
                  }}
                  style={[
                    styles.favCard,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.border,
                      flexDirection: rowDir,
                    },
                  ]}
                >
                  {entry.item.thumbnailUrl ? (
                    <Image source={{ uri: entry.item.thumbnailUrl }} style={styles.favThumb} />
                  ) : (
                    <View style={[styles.favThumb, { backgroundColor: palette.surfaceElevated }]} />
                  )}
                  <View style={styles.favInfo}>
                    <Text
                      style={[
                        styles.favTypeLabel,
                        { color: palette.accent },
                        getMobileTextStyle(isRtl),
                      ]}
                    >
                      {entry.type === 'masterclass' ? ms.tabs.masterclass : ms.tabs.courses}
                    </Text>
                    <Text
                      style={[
                        styles.cardTitle,
                        { color: palette.textPrimary },
                        getMobileTextStyle(isRtl, { lineHeight: 19 }),
                      ]}
                      numberOfLines={2}
                    >
                      {entry.item.title}
                    </Text>
                    <Text
                      style={[
                        styles.cardMeta,
                        { color: palette.textSecondary },
                        getMobileTextStyle(isRtl),
                      ]}
                      numberOfLines={1}
                    >
                      {entry.item.channelName}
                    </Text>
                  </View>
                  {openingId === entry.item.id ? (
                    <ActivityIndicator size="small" color={palette.accent} />
                  ) : (
                    <Pressable
                      onPress={() => void toggleBookmark(entry.type, entry.item.id)}
                      hitSlop={10}
                      accessibilityLabel={ms.player.favorited}
                    >
                      <Ionicons name="heart" size={20} color="#F43F5E" />
                    </Pressable>
                  )}
                </Pressable>
              ))
            )}
          </View>
        )}

        {/* Edit Profile & Privacy Tab */}
        {activeTab === 'edit' && (
          <View style={styles.sectionGap}>
            <View
              style={[
                styles.sectionCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text
                style={[
                  styles.sectionTitle,
                  { color: palette.textPrimary },
                  getMobileTextStyle(isRtl),
                ]}
              >
                {ms.profile.editProfile}
              </Text>
              <View style={[styles.nameRow, { flexDirection: rowDir }]}>
                <View style={styles.nameFieldCol}>
                  <Text style={[styles.fieldLabel, { color: palette.textSecondary }, getMobileTextStyle(isRtl)]}>
                    {ms.profile.firstNameLabel}
                  </Text>
                  <TextInput
                    value={firstName}
                    onChangeText={setFirstName}
                    placeholder={ms.profile.firstNamePlaceholder}
                    placeholderTextColor={palette.textMuted}
                    maxLength={60}
                    autoCapitalize="words"
                    style={[
                      styles.input,
                      {
                        backgroundColor: palette.inputBg,
                        borderColor: palette.border,
                        color: palette.textPrimary,
                      },
                      getMobileTextStyle(isRtl),
                    ]}
                  />
                </View>
                <View style={styles.nameFieldCol}>
                  <Text style={[styles.fieldLabel, { color: palette.textSecondary }, getMobileTextStyle(isRtl)]}>
                    {ms.profile.lastNameLabel}
                  </Text>
                  <TextInput
                    value={lastName}
                    onChangeText={setLastName}
                    placeholder={ms.profile.lastNamePlaceholder}
                    placeholderTextColor={palette.textMuted}
                    maxLength={60}
                    autoCapitalize="words"
                    style={[
                      styles.input,
                      {
                        backgroundColor: palette.inputBg,
                        borderColor: palette.border,
                        color: palette.textPrimary,
                      },
                      getMobileTextStyle(isRtl),
                    ]}
                  />
                </View>
              </View>
              <View
                style={[
                  styles.certNameBanner,
                  {
                    backgroundColor: palette.accentSoft,
                    borderColor: palette.accent,
                    flexDirection: rowDir,
                  },
                ]}
              >
                <Ionicons name="ribbon-outline" size={16} color={palette.accent} />
                <View style={styles.certNameCopy}>
                  <Text style={[styles.certNamePreview, { color: palette.accent }, getMobileTextStyle(isRtl)]}>
                    {ms.profile.certificateNamePreview(combinedCertificateName || profile.fullName || 'Student')}
                  </Text>
                  <Text style={[styles.certNameHint, { color: palette.textSecondary }, getMobileTextStyle(isRtl, { lineHeight: 16 })]}>
                    {ms.profile.certificateNameHint}
                  </Text>
                </View>
              </View>
              <TextInput
                value={bio}
                onChangeText={setBio}
                placeholder={ms.profile.bioPlaceholder}
                placeholderTextColor={palette.textMuted}
                multiline
                maxLength={240}
                style={[
                  styles.input,
                  styles.textArea,
                  {
                    backgroundColor: palette.inputBg,
                    borderColor: palette.border,
                    color: palette.textPrimary,
                  },
                  getMobileTextStyle(isRtl),
                ]}
              />
            </View>

            <View
              style={[
                styles.sectionCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text
                style={[
                  styles.sectionTitle,
                  { color: palette.textPrimary },
                  getMobileTextStyle(isRtl),
                ]}
              >
                {ms.profile.privacy}
              </Text>
              {(
                [
                  { key: 'showLearningProgress', label: ms.profile.showProgress },
                  { key: 'showCurrentlyLearning', label: ms.profile.showActiveCourse },
                  { key: 'showCertificates', label: ms.profile.showCertificates },
                  { key: 'allowDirectMessages', label: ms.profile.allowDirectMessages },
                ] as const
              ).map((item) => (
                <View key={item.key} style={[styles.toggleRow, { flexDirection: rowDir }]}>
                  <Text
                    style={[
                      styles.toggleLabel,
                      { color: palette.textPrimary },
                      getMobileTextStyle(isRtl),
                    ]}
                  >
                    {item.label}
                  </Text>
                  <Switch
                    value={privacy[item.key]}
                    onValueChange={(val) => setPrivacy((prev) => ({ ...prev, [item.key]: val }))}
                    trackColor={{ false: palette.border, true: palette.accent }}
                  />
                </View>
              ))}
            </View>

            <Pressable
              onPress={() => void handleSave()}
              disabled={saving}
              style={[styles.saveBtn, { backgroundColor: palette.accent, opacity: saving ? 0.7 : 1 }]}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>{ms.common.save}</Text>
              )}
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  heading: { fontSize: 26, fontWeight: '800' },
  heroCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 18,
    alignItems: 'center',
    gap: 8,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 28, fontWeight: '800' },
  name: { fontSize: 20, fontWeight: '800' },
  email: { fontSize: 12, fontWeight: '500' },
  rankPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  rankText: { fontSize: 12, fontWeight: '800' },
  levelWrap: { gap: 6, marginTop: 6 },
  statRow: { justifyContent: 'space-between', alignItems: 'center' },
  levelLabel: { fontSize: 13.5, fontWeight: '800' },
  levelSub: { fontSize: 12, fontWeight: '600' },
  track: { height: 8, borderRadius: 99, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 99 },
  xpHint: { fontSize: 11.5, fontWeight: '600' },
  metricsRow: {
    width: '100%',
    justifyContent: 'space-around',
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  metric: { alignItems: 'center', gap: 2 },
  metricNum: { fontSize: 17, fontWeight: '800' },
  metricLabel: { fontSize: 10.5, fontWeight: '600' },
  tabsScroll: { gap: 8, paddingVertical: 2 },
  tabChip: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 9,
    alignItems: 'center',
    gap: 6,
  },
  tabChipText: { fontSize: 12.5, fontWeight: '700' },
  sectionGap: { gap: 11 },
  sectionHeading: { fontSize: 16, fontWeight: '800' },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  emptyText: { fontSize: 13.5, textAlign: 'center', lineHeight: 20 },
  sectionCard: { borderWidth: 1, borderRadius: 16, padding: 15, gap: 12 },
  sectionTitle: { fontSize: 15.5, fontWeight: '700' },
  certTopRow: { alignItems: 'center', gap: 12 },
  certIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  certCopy: { flex: 1, gap: 3 },
  certFooterRow: { alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  certIdText: { fontSize: 12, fontWeight: '700', letterSpacing: 0.4 },
  verifyBtn: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  verifyBtnText: { fontSize: 12.5, fontWeight: '700' },
  achieveHeader: { alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  achieveCount: { fontSize: 12.5, fontWeight: '800' },
  filterRow: { gap: 8 },
  filterPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 6,
  },
  filterPillText: { fontSize: 12, fontWeight: '700' },
  badgeCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
    gap: 10,
  },
  badgeTopRow: { alignItems: 'center', gap: 11 },
  badgeIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCopy: { flex: 1, gap: 3 },
  badgeTitleRow: { alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badgeTitle: { fontSize: 14, fontWeight: '800', flexShrink: 1 },
  tierPill: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  tierText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  badgeDesc: { fontSize: 12, lineHeight: 17 },
  badgeProgRow: { alignItems: 'center', gap: 10 },
  badgeTrack: { flex: 1, height: 6, borderRadius: 99, overflow: 'hidden' },
  badgeFill: { height: '100%', borderRadius: 99 },
  badgeCount: { fontSize: 11.5, fontWeight: '800', minWidth: 38, textAlign: 'right' },
  favCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 11,
    alignItems: 'center',
    gap: 11,
  },
  favThumb: { width: 88, height: 62, borderRadius: 9 },
  favInfo: { flex: 1, gap: 3 },
  favTypeLabel: { fontSize: 10.5, fontWeight: '800', textTransform: 'uppercase' },
  cardTitle: { fontSize: 14.5, fontWeight: '700' },
  cardMeta: { fontSize: 12 },
  nameRow: { gap: 10 },
  nameFieldCol: { flex: 1, gap: 5 },
  fieldLabel: { fontSize: 12, fontWeight: '700' },
  certNameBanner: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 9,
    alignItems: 'flex-start',
  },
  certNameCopy: { flex: 1, gap: 2 },
  certNamePreview: { fontSize: 12.5, fontWeight: '800' },
  certNameHint: { fontSize: 11.5, lineHeight: 16 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
  },
  textArea: { minHeight: 74, textAlignVertical: 'top' },
  toggleRow: { alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  toggleLabel: { flex: 1, fontSize: 14 },
  saveBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  authGate: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  authTitle: { fontSize: 22, fontWeight: '800' },
  authSub: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  primaryBtn: { paddingHorizontal: 28, paddingVertical: 13, borderRadius: 12, marginTop: 8 },
  primaryBtnText: { fontSize: 15, fontWeight: '700' },
});
