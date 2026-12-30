import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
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
  isFirestoreAdminUnavailableError,
} from '../../../../packages/shared-core/src/index.ts';
import { MARKETING_RELEASE_NAME } from '../../../../src/shared/versioning.ts';
import { MobileHeader } from '../components/MobileHeader.tsx';
import { useMobileNotify } from '../components/MobileNotificationHost.tsx';
import { getOptionalMobilePublicAppUrl } from '../config/firebaseMobileConfig.ts';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import type { MobileLanguageCode } from '../config/theme.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';
import {
  cleanUnavailableVideosAdminViaApi,
  runAdminCertificateSelfTestViaApi,
} from '../services/mobileApi.ts';
import {
  cleanUnavailableVideosAdminDirect,
  runAdminCertificateSelfTestDirect,
} from '../services/mobileFirestore.ts';
import {
  requestStudyNotificationPermission,
  syncDailyStudyReminderSchedule,
} from '../services/mobileNotifications.ts';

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
  onOpenPlayer?: () => void;
}

export function SettingsScreen({
  onOpenAuth,
  onOpenProfile,
  onOpenMyLearning,
  onOpenCommunity,
  onOpenPlayer,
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
    isAdmin,
    getIdToken,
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
    deleteAccount,
    openSafeExternalUrl,
  } = useMobileApp();

  const [savingPref, setSavingPref] = useState(false);
  const [testingCerts, setTestingCerts] = useState(false);
  const [cleaningVideos, setCleaningVideos] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const rowDir = isRtl ? 'row-reverse' : 'row';
  const appVersion = Constants.expoConfig?.version?.trim() || 'unknown';
  const versionCode = Constants.expoConfig?.android?.versionCode ?? null;
  const formattedVersion =
    appVersion === 'unknown'
      ? MARKETING_RELEASE_NAME
      : versionCode !== null
        ? `${MARKETING_RELEASE_NAME} · v${appVersion} (${versionCode})`
        : `${MARKETING_RELEASE_NAME} · v${appVersion}`;
  const levelInfo = calculateLevelFromXp(profile?.totalXp || 0);
  const dailyGoalMinutes = profile?.studyPreferences?.dailyGoalMinutes ?? 30;
  const notificationsEnabled = profile?.desktopNotifications ?? true;
  const configuredWebBase = getOptionalMobilePublicAppUrl();
  const webBase =
    !configuredWebBase || /skilliq1337\.online/i.test(configuredWebBase)
      ? 'https://skilliq-1337.vercel.app'
      : configuredWebBase;
  const hasPasswordProvider = Boolean(
    user?.providerData?.some((provider) => provider.providerId === 'password')
  );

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

  const mapDeleteAccountError = (err: unknown): string => {
    const code = (err as { code?: string } | null)?.code || '';
    if (code === 'auth/admin-delete-protected') return ms.settings.deleteAccountAdminProtected;
    if (code === 'auth/network-request-failed') return ms.settings.deleteAccountOfflineError;
    if (
      code === 'auth/wrong-password' ||
      code === 'auth/invalid-credential' ||
      code === 'auth/invalid-login-credentials'
    ) {
      return ms.settings.deleteAccountWrongPassword;
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return ms.settings.deleteAccountCancelledError;
    }
    return ms.settings.deleteAccountFailed;
  };

  const executeDeleteAccount = async (password?: string) => {
    if (!user || isAdmin || deletingAccount) return;
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      await deleteAccount(password ? { password } : undefined);
      setDeleteModalOpen(false);
      setDeletePassword('');
      showToast({
        tone: 'success',
        title: ms.settings.deleteAccountSuccessTitle,
        message: ms.settings.deleteAccountSuccessMsg,
        durationMs: 4000,
      });
    } catch (err) {
      const code = (err as { code?: string } | null)?.code || '';
      if (code === 'auth/requires-recent-login' && hasPasswordProvider && !password) {
        setDeleteModalOpen(true);
        return;
      }
      const msg = mapDeleteAccountError(err);
      if (deleteModalOpen) {
        setDeleteError(msg);
      } else {
        showToast({
          tone: 'error',
          title: ms.settings.deleteAccountTitle,
          message: msg,
        });
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  const confirmDeleteAccount = () => {
    if (!user || isAdmin || deletingAccount) return;
    if (!isOnline) {
      showToast({
        tone: 'warning',
        title: ms.settings.deleteAccountTitle,
        message: ms.settings.deleteAccountOfflineError,
      });
      return;
    }
    if (hasPasswordProvider) {
      setDeletePassword('');
      setDeleteError(null);
      setDeleteModalOpen(true);
      return;
    }
    showConfirm({
      tone: 'error',
      title: ms.settings.deleteAccountTitle,
      message: ms.settings.deleteAccountConfirmMsg,
      confirmLabel: ms.settings.deleteAccountBtn,
      cancelLabel: ms.common.cancel,
      destructive: true,
      onConfirm: () => void executeDeleteAccount(),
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
      if (notificationsEnabled) {
        await syncDailyStudyReminderSchedule({
          enabled: true,
          time: reminderTime,
          title: ms.settings.dailyReminderTitle,
          body: ms.settings.dailyReminderMsg(mins),
        });
      }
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
      if (value) {
        const granted = await requestStudyNotificationPermission();
        if (!granted) {
          showConfirm({
            tone: 'warning',
            title: ms.settings.notificationsDeniedTitle,
            message: ms.settings.notificationsDeniedMsg,
            confirmLabel: ms.common.ok,
            hideCancel: true,
          });
          setSavingPref(false);
          return;
        }
      }
      await saveProfilePatch({ desktopNotifications: value });
      const res = await syncDailyStudyReminderSchedule({
        enabled: value,
        time: reminderTime,
        title: ms.settings.dailyReminderTitle,
        body: ms.settings.dailyReminderMsg(dailyGoalMinutes),
        promptPermission: value,
      });
      showToast({
        tone: value ? (res.scheduled ? 'success' : 'warning') : 'info',
        title: value ? ms.settings.dailyReminderTitle : ms.settings.learningReminders,
        message: value
          ? res.scheduled
            ? ms.settings.reminderScheduledMsg(reminderTime, dailyGoalMinutes)
            : ms.settings.notificationsDeniedMsg
          : ms.settings.reminderDisabledMsg,
        durationMs: 3600,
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
    const res = await syncDailyStudyReminderSchedule({
      enabled: notificationsEnabled,
      time,
      title: ms.settings.dailyReminderTitle,
      body: ms.settings.dailyReminderMsg(dailyGoalMinutes),
      promptPermission: notificationsEnabled,
    });
    showToast({
      tone: res.scheduled ? 'success' : 'info',
      title: ms.settings.reminderTime,
      message: res.scheduled
        ? ms.settings.reminderScheduledMsg(time, dailyGoalMinutes)
        : `${time} · ${ms.settings.dailyGoal(dailyGoalMinutes)}`,
      durationMs: 3000,
    });
  };

  const handleTestCertificates = async () => {
    if (!isAdmin || testingCerts || !user) return;
    setTestingCerts(true);
    try {
      const token = await getIdToken();
      let res: {
        ok: boolean;
        courseCheck: { passed: boolean; reason: string };
        projectCheck: { passed: boolean; reason: string };
        firestoreRoundTrip: { passed: boolean; error: string | null };
      };
      try {
        if (!token) throw new Error('Firestore Admin unavailable');
        res = await runAdminCertificateSelfTestViaApi(token);
      } catch (apiErr) {
        if (isFirestoreAdminUnavailableError(apiErr)) {
          res = await runAdminCertificateSelfTestDirect(user.uid);
        } else {
          throw apiErr;
        }
      }
      showConfirm({
        tone: res.ok ? 'success' : 'warning',
        title: res.ok ? 'Certificates Working' : 'Certificate Check Alert',
        message:
          `Courses: ${res.courseCheck.passed ? 'OK' : 'ISSUE'} (${res.courseCheck.reason})\n` +
          `Projects: ${res.projectCheck.passed ? 'OK' : 'ISSUE'} (${res.projectCheck.reason})\n` +
          `Firestore Save/Read: ${res.firestoreRoundTrip.passed ? 'OK' : 'FAIL'}`,
        confirmLabel: ms.common.ok,
        hideCancel: true,
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Certificate Test Failed',
        message: err instanceof Error ? err.message : 'Unable to reach server diagnostics.',
      });
    } finally {
      setTestingCerts(false);
    }
  };

  const handleCleanDeadVideos = async () => {
    if (!isAdmin || cleaningVideos) return;
    setCleaningVideos(true);
    try {
      const token = await getIdToken();
      let res: { coursesScanned: number; coursesCleaned: number; totalRemoved: number };
      try {
        if (!token) throw new Error('Firestore Admin unavailable');
        res = await cleanUnavailableVideosAdminViaApi(token, 'all');
      } catch (apiErr) {
        if (isFirestoreAdminUnavailableError(apiErr)) {
          res = await cleanUnavailableVideosAdminDirect();
        } else {
          throw apiErr;
        }
      }
      showToast({
        tone: 'success',
        title: 'Playlist Cleanup Complete',
        message:
          res.totalRemoved > 0
            ? `Removed ${res.totalRemoved} private/unavailable video(s) from ${res.coursesCleaned} playlist(s).`
            : `Scanned ${res.coursesScanned} playlist(s) — all videos are playable.`,
        durationMs: 3600,
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Cleanup Failed',
        message: err instanceof Error ? err.message : 'Unable to clean unavailable videos.',
      });
    } finally {
      setCleaningVideos(false);
    }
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
    { label: ms.settings.creators, icon: 'ribbon-outline' as const, url: `${webBase}/creator` },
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
        onOpenPlayer={onOpenPlayer}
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
              {user && (
                <Text
                  style={[
                    styles.accountHint,
                    { color: palette.accent },
                    getMobileTextStyle(isRtl),
                  ]}
                  numberOfLines={1}
                >
                  {ms.settings.editAccountHint}
                </Text>
              )}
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

        {/* Working Study Preferences with automatic daily reminders */}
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

          {importantLinks.map((link, idx) => (
            <Pressable
              key={link.label}
              onPress={() => void openSafeExternalUrl(link.url)}
              style={[
                styles.navRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: palette.border },
                { flexDirection: rowDir },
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

        {/* Admin Diagnostics: Verify Course/Project Certificates & Clean Dead Videos */}
        {isAdmin && (
          <View
            style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
          >
            <Text
              style={[styles.sectionTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
            >
              Admin Diagnostics
            </Text>
            <Pressable
              disabled={testingCerts}
              onPress={() => void handleTestCertificates()}
              style={[styles.navRow, { flexDirection: rowDir, opacity: testingCerts ? 0.72 : 1 }]}
            >
              <View style={[styles.rowIconBox, { backgroundColor: palette.accentSoft }]}>
                <Ionicons name="shield-checkmark-outline" size={18} color={palette.accent} />
              </View>
              <Text
                style={[styles.linkRowLabel, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
              >
                Test Course & Project Certificates
              </Text>
              {testingCerts ? (
                <ActivityIndicator size="small" color={palette.accent} />
              ) : (
                <Ionicons name="chevron-forward" size={16} color={palette.textMuted} />
              )}
            </Pressable>
            <Pressable
              disabled={cleaningVideos}
              onPress={() => void handleCleanDeadVideos()}
              style={[
                styles.navRow,
                {
                  borderTopWidth: 1,
                  borderTopColor: palette.border,
                  flexDirection: rowDir,
                  opacity: cleaningVideos ? 0.72 : 1,
                },
              ]}
            >
              <View style={[styles.rowIconBox, { backgroundColor: 'rgba(245, 158, 11, 0.16)' }]}>
                <Ionicons name="trash-outline" size={18} color="#F59E0B" />
              </View>
              <Text
                style={[styles.linkRowLabel, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
              >
                Clean Private & Dead Videos
              </Text>
              {cleaningVideos ? (
                <ActivityIndicator size="small" color="#F59E0B" />
              ) : (
                <Ionicons name="chevron-forward" size={16} color={palette.textMuted} />
              )}
            </Pressable>
          </View>
        )}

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
              {formattedVersion}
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
          <>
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

            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text
                style={[styles.sectionTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
              >
                {ms.settings.deleteAccountTitle}
              </Text>
              {isAdmin ? (
                <View
                  style={[
                    styles.protectedBadge,
                    {
                      backgroundColor: palette.surfaceElevated,
                      borderColor: palette.border,
                      flexDirection: rowDir,
                    },
                  ]}
                >
                  <Ionicons name="shield-checkmark-outline" size={16} color={palette.accent} />
                  <Text
                    style={[
                      styles.protectedBadgeText,
                      { color: palette.textSecondary },
                      getMobileTextStyle(isRtl),
                    ]}
                  >
                    {ms.settings.deleteAccountAdminProtected}
                  </Text>
                </View>
              ) : (
                <>
                  <Text
                    style={[
                      styles.rowMeta,
                      { color: palette.textSecondary },
                      getMobileTextStyle(isRtl, { lineHeight: 18 }),
                    ]}
                  >
                    {ms.settings.deleteAccountHint}
                  </Text>
                  <Pressable
                    disabled={deletingAccount}
                    onPress={confirmDeleteAccount}
                    style={[
                      styles.deleteBtn,
                      {
                        borderColor: palette.error,
                        flexDirection: rowDir,
                        opacity: deletingAccount ? 0.65 : 1,
                      },
                    ]}
                  >
                    {deletingAccount ? (
                      <ActivityIndicator size="small" color={palette.error} />
                    ) : (
                      <Ionicons name="trash-outline" size={17} color={palette.error} />
                    )}
                    <Text style={[styles.deleteBtnText, { color: palette.error }]}>
                      {deletingAccount
                        ? ms.settings.deleteAccountDeleting
                        : ms.settings.deleteAccountBtn}
                    </Text>
                  </Pressable>
                </>
              )}
            </View>
          </>
        ) : (
          <Pressable
            onPress={onOpenAuth}
            style={[styles.signInBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.signInText, { color: palette.accentText }]}>{ms.common.signIn}</Text>
          </Pressable>
        )}
      </ScrollView>

      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deletingAccount) {
            setDeleteModalOpen(false);
            setDeletePassword('');
            setDeleteError(null);
          }
        }}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Text
              style={[styles.modalTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
            >
              {ms.settings.deleteAccountTitle}
            </Text>
            <Text
              style={[
                styles.modalBody,
                { color: palette.textSecondary },
                getMobileTextStyle(isRtl, { lineHeight: 20 }),
              ]}
            >
              {ms.settings.deleteAccountPasswordHint}
            </Text>
            <TextInput
              value={deletePassword}
              onChangeText={(val) => {
                setDeletePassword(val);
                if (deleteError) setDeleteError(null);
              }}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              editable={!deletingAccount}
              placeholder={ms.settings.deleteAccountPasswordPlaceholder}
              placeholderTextColor={palette.textMuted}
              style={[
                styles.modalInput,
                {
                  backgroundColor: palette.inputBg,
                  borderColor: deleteError ? palette.error : palette.border,
                  color: palette.textPrimary,
                },
                getMobileTextStyle(isRtl),
              ]}
            />
            {deleteError ? (
              <Text
                style={[styles.modalError, { color: palette.error }, getMobileTextStyle(isRtl)]}
              >
                {deleteError}
              </Text>
            ) : null}
            <View style={[styles.modalActions, { flexDirection: rowDir }]}>
              <Pressable
                disabled={deletingAccount}
                onPress={() => {
                  setDeleteModalOpen(false);
                  setDeletePassword('');
                  setDeleteError(null);
                }}
                style={[
                  styles.modalBtn,
                  { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: palette.textPrimary }]}>
                  {ms.common.cancel}
                </Text>
              </Pressable>
              <Pressable
                disabled={deletingAccount || !deletePassword.trim()}
                onPress={() => void executeDeleteAccount(deletePassword)}
                style={[
                  styles.modalBtn,
                  {
                    backgroundColor: palette.error,
                    borderColor: palette.error,
                    opacity: deletingAccount || !deletePassword.trim() ? 0.6 : 1,
                  },
                ]}
              >
                {deletingAccount ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>
                    {ms.settings.deleteAccountBtn}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  accountHint: { fontSize: 11.5, fontWeight: '600', marginTop: 1 },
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
  deleteBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  deleteBtnText: { fontSize: 14, fontWeight: '700' },
  protectedBadge: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 8,
  },
  protectedBadgeText: { flex: 1, fontSize: 12.5, lineHeight: 17 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: '800' },
  modalBody: { fontSize: 13.5 },
  modalInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
  },
  modalError: { fontSize: 12.5, fontWeight: '600' },
  modalActions: { gap: 10, marginTop: 4 },
  modalBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnText: { fontSize: 14, fontWeight: '700' },
  signInBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  signInText: { fontSize: 15, fontWeight: '700' },
});
