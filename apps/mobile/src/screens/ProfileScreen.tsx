import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
  type UserPrivacySettings,
} from '../../../../packages/shared-core/src/index.ts';
import { getLearnerRankKey } from '../../../../src/shared/unlocks.ts';
import { MobileHeader } from '../components/MobileHeader.tsx';
import { useMobileNotify } from '../components/MobileNotificationHost.tsx';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';

export function ProfileScreen({
  onOpenAuth,
  onOpenMyLearning,
  onOpenCommunity,
}: {
  onOpenAuth: () => void;
  onOpenMyLearning?: () => void;
  onOpenCommunity?: () => void;
}) {
  const { palette, isRtl, t, ms, user, profile, certificates, enrollments, saveProfilePatch } =
    useMobileApp();
  const { showToast } = useMobileNotify();

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [privacy, setPrivacy] = useState<UserPrivacySettings>({
    ...DEFAULT_USER_PRIVACY,
    ...(profile?.privacy || {}),
  });
  const [saving, setSaving] = useState(false);

  const rowDir = isRtl ? 'row-reverse' : 'row';

  useEffect(() => {
    setFullName(profile?.fullName || '');
    setBio(profile?.bio || '');
    setPrivacy({ ...DEFAULT_USER_PRIVACY, ...(profile?.privacy || {}) });
  }, [profile]);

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
  const rank = getLearnerRankKey(levelInfo.level);

  const handleSave = async () => {
    const cleanName = fullName.trim();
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
        fullName: cleanName.slice(0, 120),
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

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
      <MobileHeader
        onOpenMyLearning={onOpenMyLearning}
        onOpenCommunity={onOpenCommunity}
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

        <View
          style={[styles.heroCard, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <View style={[styles.avatar, { backgroundColor: palette.accentSoft }]}>
            <Text style={[styles.avatarText, { color: palette.accent }]}>
              {(profile.fullName || 'S').charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text style={[styles.name, { color: palette.textPrimary }]}>{profile.fullName}</Text>
          <Text style={[styles.email, { color: palette.textSecondary }]}>
            {user.email} · {rank.toUpperCase()}
          </Text>

          <View style={[styles.levelWrap, { width: '100%' }]}>
            <View style={[styles.statRow, { flexDirection: rowDir }]}>
              <Text style={[styles.levelLabel, { color: palette.textSecondary }]}>
                {t.common.level} {levelInfo.level}
              </Text>
              <Text style={[styles.levelLabel, { color: palette.accent }]}>
                {profile.totalXp} {t.common.xp}
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: palette.surfaceElevated }]}>
              <View
                style={[
                  styles.fill,
                  { backgroundColor: palette.accent, width: `${levelInfo.progressPercent}%` },
                ]}
              />
            </View>
          </View>

          <View style={[styles.metricsRow, { flexDirection: rowDir }]}>
            <View style={styles.metric}>
              <Text style={[styles.metricNum, { color: palette.textPrimary }]}>
                {profile.streakDays}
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
          </View>
        </View>

        <View
          style={[styles.sectionCard, { backgroundColor: palette.surface, borderColor: palette.border }]}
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
          <TextInput
            value={fullName}
            onChangeText={setFullName}
            placeholder={t.auth.fullNameLabel}
            placeholderTextColor={palette.textMuted}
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
          style={[styles.sectionCard, { backgroundColor: palette.surface, borderColor: palette.border }]}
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
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 28, fontWeight: '800' },
  name: { fontSize: 20, fontWeight: '800' },
  email: { fontSize: 12, fontWeight: '600' },
  levelWrap: { gap: 6, marginTop: 8 },
  statRow: { justifyContent: 'space-between', alignItems: 'center' },
  levelLabel: { fontSize: 13, fontWeight: '700' },
  track: { height: 7, borderRadius: 99, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 99 },
  metricsRow: { width: '100%', justifyContent: 'space-around', marginTop: 10 },
  metric: { alignItems: 'center', gap: 2 },
  metricNum: { fontSize: 18, fontWeight: '800' },
  metricLabel: { fontSize: 11 },
  sectionCard: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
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
