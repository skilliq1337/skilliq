import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import React from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { MobileLanguageCode } from '../config/theme.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';

const LANGUAGE_OPTIONS: ReadonlyArray<{ code: MobileLanguageCode; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'ar', label: 'العربية (RTL)' },
];

export function SettingsScreen({ onOpenAuth }: { onOpenAuth: () => void }) {
  const {
    palette,
    theme,
    language,
    direction,
    isRtl,
    t,
    isOnline,
    user,
    setTheme,
    setLanguage,
    signOutUser,
    openSafeExternalUrl,
  } = useMobileApp();

  const rowDir = isRtl ? 'row-reverse' : 'row';
  const textAlign = isRtl ? 'right' : 'left';
  const appVersion = Constants.expoConfig?.version || '1.0.4';
  const versionCode = Constants.expoConfig?.android?.versionCode ?? 10004;

  const confirmSignOut = () => {
    Alert.alert(t.nav.signOut, 'Sign out of SKILLIQ on this Android device?', [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.nav.signOut, style: 'destructive', onPress: () => void signOutUser() },
    ]);
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.heading, { color: palette.textPrimary, textAlign }]}>
          {t.nav.settings}
        </Text>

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
          <Pressable
            onPress={() => void openSafeExternalUrl('https://www.skilliq1337.online/privacy')}
            style={[styles.linkRow, { flexDirection: rowDir }]}
          >
            <Text style={[styles.linkText, { color: palette.accent }]}>Privacy Policy</Text>
            <Ionicons name="open-outline" size={16} color={palette.accent} />
          </Pressable>
          <Pressable
            onPress={() => void openSafeExternalUrl('https://www.skilliq1337.online/terms')}
            style={[styles.linkRow, { flexDirection: rowDir }]}
          >
            <Text style={[styles.linkText, { color: palette.accent }]}>Terms of Service</Text>
            <Ionicons name="open-outline" size={16} color={palette.accent} />
          </Pressable>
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
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  heading: { fontSize: 26, fontWeight: '800' },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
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
  rowBetween: { alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 14 },
  value: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 12, fontWeight: '700' },
  linkRow: { alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  linkText: { fontSize: 14, fontWeight: '600' },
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
