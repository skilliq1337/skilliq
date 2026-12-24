import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
  const { palette, isRtl, t, user, profile, certificates, enrollments, saveProfilePatch } =
    useMobileApp();

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [privacy, setPrivacy] = useState<UserPrivacySettings>({
    ...DEFAULT_USER_PRIVACY,
    ...(profile?.privacy || {}),
  });
  const [saving, setSaving] = useState(false);

  const rowDir = isRtl ? 'row-reverse' : 'row';
  const textAlign = isRtl ? 'right' : 'left';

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
          <Text style={[styles.authTitle, { color: palette.textPrimary }]}>{t.nav.profile}</Text>
          <Text style={[styles.authSub, { color: palette.textSecondary }]}>
            Sign in to view your XP, level, study streak, and public profile settings.
          </Text>
          <Pressable
            onPress={onOpenAuth}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>{t.nav.signIn}</Text>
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
      Alert.alert('Invalid Name', 'Please enter a display name.');
      return;
    }
    setSaving(true);
    try {
      await saveProfilePatch({
        fullName: cleanName.slice(0, 120),
        bio: bio.trim().slice(0, 240),
        privacy,
      });
      Alert.alert('Saved', 'Your profile and privacy settings have been updated.');
    } catch (err) {
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Unable to save profile.');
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
        <Text style={[styles.heading, { color: palette.textPrimary, textAlign }]}>
          {t.nav.profile}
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
                {t.nav.courses}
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
          <Text style={[styles.sectionTitle, { color: palette.textPrimary, textAlign }]}>
            Edit Profile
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
                textAlign,
              },
            ]}
          />
          <TextInput
            value={bio}
            onChangeText={setBio}
            placeholder="Short learning bio..."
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
                textAlign,
              },
            ]}
          />
        </View>

        <View
          style={[styles.sectionCard, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <Text style={[styles.sectionTitle, { color: palette.textPrimary, textAlign }]}>
            Privacy
          </Text>
          {(
            [
              { key: 'showLearningProgress', label: 'Show learning progress' },
              { key: 'showCurrentlyLearning', label: 'Show active course' },
              { key: 'showCertificates', label: 'Show earned certificates' },
              { key: 'allowDirectMessages', label: 'Allow direct messages' },
            ] as const
          ).map((item) => (
            <View key={item.key} style={[styles.toggleRow, { flexDirection: rowDir }]}>
              <Text style={[styles.toggleLabel, { color: palette.textPrimary }]}>{item.label}</Text>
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
            <Text style={styles.saveBtnText}>{t.common.save}</Text>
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
  toggleRow: { alignItems: 'center', justifyContent: 'space-between' },
  toggleLabel: { fontSize: 14 },
  saveBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  authGate: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  authTitle: { fontSize: 22, fontWeight: '800' },
  authSub: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  primaryBtn: { paddingHorizontal: 28, paddingVertical: 13, borderRadius: 12, marginTop: 8 },
  primaryBtnText: { fontSize: 15, fontWeight: '700' },
});
