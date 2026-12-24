import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { calculateLevelFromXp } from '../../../../packages/shared-core/src/index.ts';
import { MobileHeader } from '../components/MobileHeader.tsx';
import { useMobileNotify } from '../components/MobileNotificationHost.tsx';
import { getOptionalMobilePublicAppUrl } from '../config/firebaseMobileConfig.ts';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import type { MobileLanguageCode } from '../config/theme.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';

const LANGUAGE_OPTIONS: ReadonlyArray<{ code: MobileLanguageCode; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'ar', label: 'العربية (RTL)' },
];

const DAILY_GOAL_OPTIONS = [15, 30, 45, 60] as const;
const REMINDER_TIME_OPTIONS = ['09:00', '14:00', '19:00', '21:00'] as const;

interface SettingsScreenProps {
  onOpenAuth: () => void;
  onOpenProfile?: () => void;
  onOpenMyLearning?: () => void;
  onOpenCommunity?: () => void;
  onOpenWelcome?: () => void;
}

export function SettingsScreen({
  onOpenAuth,
  onOpenProfile,
  onOpenMyLearning,
  onOpenCommunity,
  onOpenWelcome,
}: SettingsScreenProps) {
  const { showToast, showConfirm } = useMobileNotify();
  const {
    palette,
    theme,
    language,
    direction,
    isRtl,
    ms,
    t,
    isOnline,
    user,
    profile,
    enrollments,
    certificates,
    bookmarks,
    setTheme,
    setLanguage,
    reminderTime,
    setReminderTime,
    saveProfilePatch,
    signOutUser,
    openSafeExternalUrl,
  } = useMobileApp();

  const [savingPref, setSavingPref] = useState(false);

  const rowDir = isRtl ? 'row-reverse' : 'row';
  const appVersion = Constants.expoConfig?.version || '1.0.4';
  const versionCode = Constants.expoConfig?.android?.versionCode ?? 10004;
  const levelInfo = calculateLevelFromXp(profile?.totalXp || 0);
  const dailyGoalMinutes = profile?.studyPreferences?.dailyGoalMinutes ?? 30;
  const notificationsEnabled = profile?.desktopNotifications ?? true;
  const webBase = getOptionalMobilePublicAppUrl() || 'https://skilliq-1337.vercel.app';

  const confirmSignOut = () => {
    showConfirm({
      tone: 'warning',
      title: ms.settings.signOutTitle,
      message: ms.settings.signOutConfirmMsg,
      confirmLabel: ms.common.signOut,
      cancelLabel: ms.common.cancel,
      destructive: true,
      onConfirm: () => void signOutUser(),
    });
  };

  const handleSetDailyGoal = async (mins: number) => {
    if (!user || savingPref) return;
    setSavingPref(true);
    try {
      await saveProfilePatch({
        studyPreferences: {
          ...(profile?.studyPreferences || {}),
          dailyGoalMinutes: mins,
        },
      });
      showToast({
        tone: 'success',
        title: ms.settings.prefSavedTitle,
        message: ms.settings.dailyGoal(mins),
        durationMs: 2400,
      });
    } catch {
      showToast({
        tone: 'error',
        title: ms.settings.saveErrorTitle,
        message: ms.settings.goalSaveError,
      });
    } finally {
      setSavingPref(false);
    }
  };

  const handleToggleNotifications = async (value: boolean) => {
    if (!user || savingPref) return;
    setSavingPref(true);
    try {
      await saveProfilePatch({ desktopNotifications: value });
      showToast({
        tone: value ? 'success' : 'info',
        title: ms.settings.learningReminders,
        message: value
          ? `${reminderTime} · ${ms.settings.dailyGoal(dailyGoalMinutes)}`
          : ms.settings.prefSavedMsg,
        durationMs: 2600,
      });
    } catch {
      showToast({
        tone: 'error',
        title: ms.settings.saveErrorTitle,
        message: ms.settings.notifSaveError,
      });
    } finally {
      setSavingPref(false);
    }
  };

  const handleSelectReminderTime = async (time: string) => {
    await setReminderTime(time);
    showToast({
      tone: 'success',
      title: ms.settings.reminderTime,
      message: `${time} · ${ms.settings.dailyGoal(dailyGoalMinutes)}`,
      durationMs: 2200,
    });
  };

  const handleTestReminder = () => {
    showToast({
      tone: 'info',
      title: ms.settings.testReminderTitle,
      message: ms.settings.testReminderMsg(dailyGoalMinutes),
      durationMs: 5000,
    });
  };

  // Deduplicated Learning Hub — Profile opens from tapping the Username card above,
  // and Bookmarks & Certificates live directly inside My Learning & Progress.
  const quickPages = [
    {
      label: ms.settings.myLearningTitle,
      meta: ms.settings.myLearningMeta(enrollments.length, bookmarks.length, certificates.length),
      icon: 'school-outline' as const,
      onPress: onOpenMyLearning,
    },
    {
      label: ms.settings.communityTitle,
      meta: ms.settings.communityMeta,
      icon: 'chatbubbles-outline' as const,
      onPress: onOpenCommunity,
    },
  ];

  const importantLinks = [
    { label: ms.settings.about, icon: 'information-circle-outline' as const, url: `${webBase}/about` },
    { label: ms.settings.creators, icon: 'ribbon-outline' as const, url: `${webBase}/creators` },
    { label: ms.settings.support, icon: 'help-buoy-outline' as const, url: `${webBase}/support` },
    { label: ms.settings.contact, icon: 'mail-outline' as const, url: `${webBase}/contact` },
    { label: ms.settings.privacy, icon: 'shield-checkmark-outline' as const, url: `${webBase}/privacy` },
    { label: ms.settings.terms, icon: 'document-text-outline' as const, url: `${webBase}/terms` },
    { label: ms.settings.copyright, icon: 'lock-closed-outline' as const, url: `${webBase}/copyright` },
    { label: ms.settings.website, icon: 'globe-outline' as const, url: webBase },
  ];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
      <MobileHeader
        onOpenMyLearning={onOpenMyLearning}
        onOpenCommunity={onOpenCommunity}
        onOpenProfile={onOpenProfile}
        onOpenAuth={onOpenAuth}
      />

      <ScrollView contentContainerStyle={styles.content}>
        <Text
          style={[styles.heading, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
        >
          {ms.tabs.settings}
        </Text>

        {/* Tappable Account Summary Card (opens Profile & Privacy Settings) */}
        <Pressable
          onPress={() => (user ? onOpenProfile?.() : onOpenAuth())}
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <View style={[styles.accountRow, { flexDirection: rowDir }]}>
            <View style={[styles.avatar, { backgroundColor: palette.accentSoft }]}>
              <Text style={[styles.avatarText, { color: palette.accent }]}>
                {(profile?.fullName || user?.displayName || user?.email || 'S')
                  .charAt(0)
                  .toUpperCase()}
              </Text>
            </View>
            <View style={styles.accountInfo}>
              <Text
                style={[styles.accountName, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
              >
                {user ? profile?.fullName || user.displayName || 'SKILLIQ Student' : ms.settings.guestName}
              </Text>
              <Text
                style={[
                  styles.accountEmail,
                  { color: palette.textSecondary },
                  getMobileTextStyle(isRtl),
                ]}
                numberOfLines={1}
              >
                {user
                  ? `${user.email || ''} · ${t.common.level} ${levelInfo.level} · ${profile?.totalXp ?? 0} ${t.common.xp}`
                  : ms.settings.guestSubtitle}
              </Text>
            </View>
            <Ionicons
              name={isRtl ? 'chevron-back' : 'chevron-forward'}
              size={20}
              color={palette.textMuted}
            />
          </View>
        </Pressable>

        {/* Deduplicated Learning Hub */}
        <View
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <Text
            style={[styles.sectionTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
          >
            {ms.settings.learningHub}
          </Text>
          {quickPages.map((item, idx) => (
            <Pressable
              key={item.label}
              onPress={item.onPress}
              style={[
                styles.navRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border },
                { flexDirection: rowDir },
              ]}
            >
              <View style={[styles.rowIconBox, { backgroundColor: palette.surfaceElevated }]}>
                <Ionicons name={item.icon} size={18} color={palette.accent} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text
                  style={[styles.rowTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
                >
                  {item.label}
                </Text>
                <Text
                  style={[styles.rowMeta, { color: palette.textMuted }, getMobileTextStyle(isRtl)]}
                >
                  {item.meta}
                </Text>
              </View>
              <Ionicons
                name={isRtl ? 'chevron-back' : 'chevron-forward'}
                size={18}
                color={palette.textMuted}
              />
            </Pressable>
          ))}
        </View>

        {/* Appearance */}
        <View
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <Text
            style={[styles.sectionTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
          >
            {ms.settings.appearance}
          </Text>
          <View style={[styles.optionsRow, { flexDirection: rowDir }]}>
            {(['light', 'dark'] as const).map((mode) => {
              const active = theme === mode;
              return (
                <Pressable
                  key={mode}
                  onPress={() => void setTheme(mode)}
                  style={[
                    styles.choiceBtn,
                    {
                      backgroundColor: active ? palette.accent : palette.inputBg,
                      borderColor: active ? palette.accent : palette.border,
                      flexDirection: rowDir,
                    },
                  ]}
                >
                  <Ionicons
                    name={mode === 'dark' ? 'moon' : 'sunny'}
                    size={16}
                    color={active ? '#FFFFFF' : palette.textSecondary}
                  />
                  <Text
                    style={[
                      styles.choiceText,
                      { color: active ? '#FFFFFF' : palette.textPrimary },
                    ]}
                  >
                    {mode === 'dark' ? ms.settings.dark : ms.settings.light}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Language */}
        <View
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <View style={[styles.rowBetween, { flexDirection: rowDir }]}>
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              {ms.settings.language}
            </Text>
            <Text style={[styles.meta, { color: palette.textMuted }]}>
              {direction.toUpperCase()}
            </Text>
          </View>
          <View style={styles.langGrid}>
            {LANGUAGE_OPTIONS.map((opt) => {
              const active = language === opt.code;
              return (
                <Pressable
                  key={opt.code}
                  onPress={() => void setLanguage(opt.code)}
                  style={[
                    styles.langBtn,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.inputBg,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.langText,
                      { color: active ? palette.accent : palette.textPrimary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Working Study Preferences with Reminder Time & Test Notification */}
        {user && (
          <View
            style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
          >
            <Text
              style={[styles.sectionTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
            >
              {ms.settings.studyPreferences}
            </Text>

            <Text
              style={[styles.label, { color: palette.textSecondary }, getMobileTextStyle(isRtl)]}
            >
              {ms.settings.dailyGoal(dailyGoalMinutes)}
            </Text>
            <View style={[styles.goalRow, { flexDirection: rowDir }]}>
              {DAILY_GOAL_OPTIONS.map((mins) => {
                const active = dailyGoalMinutes === mins;
                return (
                  <Pressable
                    key={mins}
                    disabled={savingPref}
                    onPress={() => void handleSetDailyGoal(mins)}
                    style={[
                      styles.goalChip,
                      {
                        backgroundColor: active ? palette.accent : palette.inputBg,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.goalText,
                        { color: active ? '#FFFFFF' : palette.textPrimary },
                      ]}
                    >
                      {mins}m
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={[styles.rowBetween, { flexDirection: rowDir, paddingTop: 6 }]}>
              <View style={styles.flexCopy}>
                <Text
                  style={[styles.labelStrong, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
                >
                  {ms.settings.learningReminders}
                </Text>
                <Text
                  style={[
                    styles.rowMeta,
                    { color: palette.textMuted },
                    getMobileTextStyle(isRtl, { lineHeight: 16 }),
                  ]}
                >
                  {ms.settings.learningRemindersSub}
                </Text>
              </View>
              <Switch
                value={notificationsEnabled}
                disabled={savingPref}
                onValueChange={(v) => void handleToggleNotifications(v)}
                trackColor={{ false: palette.border, true: palette.accent }}
              />
            </View>

            {notificationsEnabled && (
              <>
                <Text
                  style={[styles.label, { color: palette.textSecondary }, getMobileTextStyle(isRtl)]}
                >
                  {ms.settings.reminderTime}
                </Text>
                <View style={[styles.goalRow, { flexDirection: rowDir }]}>
                  {REMINDER_TIME_OPTIONS.map((time) => {
                    const active = reminderTime === time;
                    return (
                      <Pressable
                        key={time}
                        onPress={() => void handleSelectReminderTime(time)}
                        style={[
                          styles.goalChip,
                          {
                            backgroundColor: active ? palette.accentSoft : palette.inputBg,
                            borderColor: active ? palette.accent : palette.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.goalText,
                            { color: active ? palette.accent : palette.textPrimary },
                          ]}
                        >
                          {time}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Pressable
                  onPress={handleTestReminder}
                  style={[
                    styles.testNotifBtn,
                    {
                      backgroundColor: palette.accentSoft,
                      borderColor: palette.accent,
                      flexDirection: rowDir,
                    },
                  ]}
                >
                  <Ionicons name="notifications-outline" size={16} color={palette.accent} />
                  <Text style={[styles.testNotifText, { color: palette.accent }]}>
                    {ms.settings.testReminder}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        )}

        {/* Important Pages & Resources */}
        <View
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <Text
            style={[styles.sectionTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
          >
            {ms.settings.importantPages}
          </Text>

          {onOpenWelcome && (
            <Pressable
              onPress={onOpenWelcome}
              style={[styles.navRow, { flexDirection: rowDir }]}
            >
              <View style={[styles.rowIconBox, { backgroundColor: palette.accentSoft }]}>
                <Ionicons name="book-outline" size={18} color={palette.accent} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text
                  style={[styles.rowTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
                >
                  {ms.settings.welcomeGuideTitle}
                </Text>
                <Text
                  style={[styles.rowMeta, { color: palette.textMuted }, getMobileTextStyle(isRtl)]}
                >
                  {ms.settings.welcomeGuideSub}
                </Text>
              </View>
              <Ionicons
                name={isRtl ? 'chevron-back' : 'chevron-forward'}
                size={18}
                color={palette.textMuted}
              />
            </Pressable>
          )}

          {importantLinks.map((link) => (
            <Pressable
              key={link.label}
              onPress={() => void openSafeExternalUrl(link.url)}
              style={[
                styles.navRow,
                { borderTopWidth: 1, borderTopColor: palette.border, flexDirection: rowDir },
              ]}
            >
              <View style={[styles.rowIconBox, { backgroundColor: palette.surfaceElevated }]}>
                <Ionicons name={link.icon} size={18} color={palette.textSecondary} />
              </View>
              <Text
                style={[styles.linkRowLabel, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
              >
                {link.label}
              </Text>
              <Ionicons name="open-outline" size={16} color={palette.accent} />
            </Pressable>
          ))}
        </View>

        {/* App Info */}
        <View
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <Text
            style={[styles.sectionTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
          >
            {ms.settings.appInfo}
          </Text>
          <View style={[styles.rowBetween, { flexDirection: rowDir }]}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>
              {ms.settings.androidVersion}
            </Text>
            <Text style={[styles.value, { color: palette.textPrimary }]}>
              v{appVersion} ({versionCode})
            </Text>
          </View>
          <View style={[styles.rowBetween, { flexDirection: rowDir }]}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>
              {ms.settings.connection}
            </Text>
            <Text style={[styles.value, { color: isOnline ? palette.success : palette.warning }]}>
              {isOnline ? ms.common.online : ms.common.offline}
            </Text>
          </View>
          <View style={[styles.rowBetween, { flexDirection: rowDir }]}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>
              {ms.settings.videoPolicy}
            </Text>
            <Text style={[styles.value, { color: palette.textPrimary }]}>
              {ms.settings.embedOnly}
            </Text>
          </View>
        </View>

        {user ? (
          <Pressable
            onPress={confirmSignOut}
            style={[
              styles.signOutBtn,
              { backgroundColor: palette.errorSoft, borderColor: palette.error, flexDirection: rowDir },
            ]}
          >
            <Ionicons name="log-out-outline" size={18} color={palette.error} />
            <Text style={[styles.signOutText, { color: palette.error }]}>{ms.common.signOut}</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={onOpenAuth}
            style={[styles.signInBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.signInText, { color: palette.accentText }]}>{ms.common.signIn}</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 14, gap: 14, paddingBottom: 32 },
  heading: { fontSize: 25, fontWeight: '800' },
  card: { borderWidth: 1, borderRadius: 16, padding: 15, gap: 11 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  accountRow: { alignItems: 'center', gap: 12 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 20, fontWeight: '800' },
  accountInfo: { flex: 1, gap: 2 },
  accountName: { fontSize: 16, fontWeight: '700' },
  accountEmail: { fontSize: 12 },
  navRow: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  rowIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextWrap: { flex: 1, gap: 2 },
  flexCopy: { flex: 1, gap: 2, paddingHorizontal: 4 },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowMeta: { fontSize: 12 },
  linkRowLabel: { flex: 1, fontSize: 14, fontWeight: '600' },
  optionsRow: { gap: 10 },
  choiceBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  choiceText: { fontSize: 14, fontWeight: '700' },
  langGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  langBtn: {
    width: '48%',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  langText: { fontSize: 13, fontWeight: '700' },
  goalRow: { gap: 8 },
  goalChip: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  goalText: { fontSize: 12.5, fontWeight: '700' },
  testNotifBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 2,
  },
  testNotifText: { fontSize: 13, fontWeight: '700' },
  rowBetween: { alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  label: { fontSize: 13.5 },
  labelStrong: { fontSize: 14, fontWeight: '700' },
  value: { fontSize: 13.5, fontWeight: '700' },
  meta: { fontSize: 12, fontWeight: '700' },
  signOutBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  signOutText: { fontSize: 15, fontWeight: '700' },
  signInBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  signInText: { fontSize: 15, fontWeight: '700' },
});
