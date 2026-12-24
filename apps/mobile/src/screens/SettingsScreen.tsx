import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import React, { useState } from 'react';
import {
  Alert,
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
import type { MobileLanguageCode } from '../config/theme.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';

const LANGUAGE_OPTIONS: ReadonlyArray<{ code: MobileLanguageCode; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'ar', label: 'العربية (RTL)' },
];

const DAILY_GOAL_OPTIONS = [15, 30, 45, 60] as const;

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
  const {
    palette,
    theme,
    language,
    direction,
    isRtl,
    t,
    isOnline,
    user,
    profile,
    enrollments,
    certificates,
    bookmarks,
    setTheme,
    setLanguage,
    saveProfilePatch,
    signOutUser,
    openSafeExternalUrl,
  } = useMobileApp();

  const [savingPref, setSavingPref] = useState(false);

  const rowDir = isRtl ? 'row-reverse' : 'row';
  const textAlign = isRtl ? 'right' : 'left';
  const appVersion = Constants.expoConfig?.version || '1.0.4';
  const versionCode = Constants.expoConfig?.android?.versionCode ?? 10004;
  const levelInfo = calculateLevelFromXp(profile?.totalXp || 0);
  const dailyGoalMinutes = profile?.studyPreferences?.dailyGoalMinutes ?? 30;
  const notificationsEnabled = profile?.desktopNotifications ?? true;

  const confirmSignOut = () => {
    Alert.alert(t.nav.signOut, 'Sign out of SKILLIQ on this Android device?', [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.nav.signOut, style: 'destructive', onPress: () => void signOutUser() },
    ]);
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
    } catch {
      Alert.alert('Unable to Save', 'Could not update your daily study goal right now.');
    } finally {
      setSavingPref(false);
    }
  };

  const handleToggleNotifications = async (value: boolean) => {
    if (!user || savingPref) return;
    setSavingPref(true);
    try {
      await saveProfilePatch({ desktopNotifications: value });
    } catch {
      Alert.alert('Unable to Save', 'Could not update notification preference right now.');
    } finally {
      setSavingPref(false);
    }
  };

  const quickPages = [
    {
      label: 'My Learning & Progress',
      meta: `${enrollments.length} enrolled`,
      icon: 'school-outline' as const,
      onPress: onOpenMyLearning,
    },
    {
      label: 'Bookmarks & Certificates',
      meta: `${bookmarks.length} saved · ${certificates.length} certs`,
      icon: 'ribbon-outline' as const,
      onPress: onOpenMyLearning,
    },
    {
      label: 'Community & Learner Chat',
      meta: 'Verified peer discussions',
      icon: 'chatbubbles-outline' as const,
      onPress: onOpenCommunity,
    },
    {
      label: 'Profile & Privacy Settings',
      meta: profile?.fullName || 'Manage public profile',
      icon: 'person-circle-outline' as const,
      onPress: onOpenProfile,
    },
  ];

  const importantLinks = [
    {
      label: 'About SKILLIQ',
      icon: 'information-circle-outline' as const,
      url: 'https://www.skilliq1337.online/about',
    },
    {
      label: 'Creator Program',
      icon: 'sparkles-outline' as const,
      url: 'https://www.skilliq1337.online/creators',
    },
    {
      label: 'Help Desk & Support',
      icon: 'help-buoy-outline' as const,
      url: 'https://www.skilliq1337.online/support',
    },
    {
      label: 'Contact Us',
      icon: 'mail-outline' as const,
      url: 'https://www.skilliq1337.online/contact',
    },
    {
      label: 'Privacy Policy',
      icon: 'shield-checkmark-outline' as const,
      url: 'https://www.skilliq1337.online/privacy',
    },
    {
      label: 'Terms of Service',
      icon: 'document-text-outline' as const,
      url: 'https://www.skilliq1337.online/terms',
    },
    {
      label: 'Copyright & DMCA',
      icon: 'lock-closed-outline' as const,
      url: 'https://www.skilliq1337.online/copyright',
    },
    {
      label: 'Official Website',
      icon: 'globe-outline' as const,
      url: 'https://www.skilliq1337.online',
    },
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
        <Text style={[styles.heading, { color: palette.textPrimary, textAlign }]}>
          {t.nav.settings}
        </Text>

        {/* Account Summary Card */}
        <View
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
              <Text style={[styles.accountName, { color: palette.textPrimary, textAlign }]}>
                {user ? profile?.fullName || user.displayName || 'SKILLIQ Student' : 'Guest'}
              </Text>
              <Text
                style={[styles.accountEmail, { color: palette.textSecondary, textAlign }]}
                numberOfLines={1}
              >
                {user
                  ? `${user.email || ''} · Lvl ${levelInfo.level} · ${profile?.totalXp ?? 0} XP`
                  : 'Sign in with Google (Gmail) to sync progress'}
              </Text>
            </View>
            {user && onOpenProfile && (
              <Pressable onPress={onOpenProfile} hitSlop={8}>
                <Ionicons
                  name={isRtl ? 'chevron-back' : 'chevron-forward'}
                  size={20}
                  color={palette.textMuted}
                />
              </Pressable>
            )}
          </View>
        </View>

        {/* Learning Hub Quick Pages */}
        <View
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <Text style={[styles.sectionTitle, { color: palette.textPrimary, textAlign }]}>
            Learning Hub & Pages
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
                <Text style={[styles.rowTitle, { color: palette.textPrimary, textAlign }]}>
                  {item.label}
                </Text>
                <Text style={[styles.rowMeta, { color: palette.textMuted, textAlign }]}>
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
          <Text style={[styles.sectionTitle, { color: palette.textPrimary, textAlign }]}>
            Appearance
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
                    {mode === 'dark' ? 'Dark' : 'Light'}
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
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>Language</Text>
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

        {/* Study Preferences (synced to account) */}
        {user && (
          <View
            style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
          >
            <Text style={[styles.sectionTitle, { color: palette.textPrimary, textAlign }]}>
              Study Preferences
            </Text>
            <Text style={[styles.label, { color: palette.textSecondary, textAlign }]}>
              Daily Study Goal ({dailyGoalMinutes} min/day)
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
            <View style={[styles.rowBetween, { flexDirection: rowDir, paddingTop: 4 }]}>
              <Text style={[styles.label, { color: palette.textPrimary }]}>
                Learning Reminders
              </Text>
              <Switch
                value={notificationsEnabled}
                disabled={savingPref}
                onValueChange={(v) => void handleToggleNotifications(v)}
                trackColor={{ false: palette.border, true: palette.accent }}
              />
            </View>
          </View>
        )}

        {/* Important Pages & Resources */}
        <View
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <Text style={[styles.sectionTitle, { color: palette.textPrimary, textAlign }]}>
            Important Pages & Help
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
                <Text style={[styles.rowTitle, { color: palette.textPrimary, textAlign }]}>
                  Welcome Guide & How to Use
                </Text>
                <Text style={[styles.rowMeta, { color: palette.textMuted, textAlign }]}>
                  Replay the onboarding walkthrough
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
              <Text style={[styles.linkRowLabel, { color: palette.textPrimary, textAlign }]}>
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
          <Text style={[styles.sectionTitle, { color: palette.textPrimary, textAlign }]}>
            App & Compliance
          </Text>
          <View style={[styles.rowBetween, { flexDirection: rowDir }]}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Android Version</Text>
            <Text style={[styles.value, { color: palette.textPrimary }]}>
              v{appVersion} ({versionCode})
            </Text>
          </View>
          <View style={[styles.rowBetween, { flexDirection: rowDir }]}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Connection</Text>
            <Text style={[styles.value, { color: isOnline ? palette.success : palette.warning }]}>
              {isOnline ? t.common.online : t.common.offline}
            </Text>
          </View>
          <View style={[styles.rowBetween, { flexDirection: rowDir }]}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>Video Policy</Text>
            <Text style={[styles.value, { color: palette.textPrimary }]}>Official Embed Only</Text>
          </View>
        </View>

        {user ? (
          <Pressable
            onPress={confirmSignOut}
            style={[
              styles.signOutBtn,
              { backgroundColor: palette.errorSoft, borderColor: palette.error },
            ]}
          >
            <Ionicons name="log-out-outline" size={18} color={palette.error} />
            <Text style={[styles.signOutText, { color: palette.error }]}>{t.nav.signOut}</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={onOpenAuth}
            style={[styles.signInBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.signInText, { color: palette.accentText }]}>{t.nav.signIn}</Text>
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
  rowTextWrap: { flex: 1, gap: 1 },
  rowTitle: { fontSize: 14, fontWeight: '700' },
  rowMeta: { fontSize: 12 },
  linkRowLabel: { flex: 1, fontSize: 14, fontWeight: '600' },
  optionsRow: { gap: 10 },
  choiceBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    flexDirection: 'row',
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
  goalText: { fontSize: 13, fontWeight: '700' },
  rowBetween: { alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 14 },
  value: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 12, fontWeight: '700' },
  signOutBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  signOutText: { fontSize: 15, fontWeight: '700' },
  signInBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  signInText: { fontSize: 15, fontWeight: '700' },
});
