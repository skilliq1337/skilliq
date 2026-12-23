import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  extractFirebaseErrorCode,
  GMAIL_ONLY_ERROR_CODE,
  isAllowedGmailAddress,
} from '../../../../src/shared/authValidation.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';

type AuthMode = 'login' | 'register' | 'forgot';

export function AuthScreen({ onDone }: { onDone?: () => void }) {
  const { palette, theme, isRtl, t, signInWithEmail, registerWithEmail, sendPasswordReset } =
    useMobileApp();

  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const textAlign = isRtl ? 'right' : 'left';

  const handleSubmit = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail) {
      setErrorMsg(t.auth.emailLabel);
      return;
    }

    if (mode === 'register' && !isAllowedGmailAddress(cleanEmail)) {
      setErrorMsg(t.auth.gmailOnlyError);
      return;
    }

    if (mode !== 'forgot' && password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(cleanEmail, password);
        onDone?.();
      } else if (mode === 'register') {
        await registerWithEmail(fullName.trim() || 'Student', cleanEmail, password);
        setNoticeMsg(t.auth.verificationSent);
        onDone?.();
      } else {
        await sendPasswordReset(cleanEmail);
        setNoticeMsg(t.auth.resetSent);
      }
    } catch (err) {
      const code = extractFirebaseErrorCode(err);
      if (code === GMAIL_ONLY_ERROR_CODE) {
        setErrorMsg(t.auth.gmailOnlyError);
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setErrorMsg('Incorrect email or password.');
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg('This @gmail.com address is already registered.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.brandHeader}>
            <Image
              source={
                theme === 'dark'
                  ? require('../../assets/logo_dark.png')
                  : require('../../assets/logo_light.png')
              }
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={[styles.tagline, { color: palette.textSecondary }]}>{t.tagline}</Text>
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.title, { color: palette.textPrimary, textAlign }]}>
              {mode === 'login'
                ? t.auth.loginTitle
                : mode === 'register'
                  ? t.auth.registerTitle
                  : t.auth.forgotTitle}
            </Text>
            <Text style={[styles.subtitle, { color: palette.textSecondary, textAlign }]}>
              {mode === 'login'
                ? t.auth.loginSubtitle
                : mode === 'register'
                  ? t.auth.gmailOnlyHint
                  : t.auth.forgotSubtitle}
            </Text>

            {mode === 'register' && (
              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.textSecondary, textAlign }]}>
                  {t.auth.fullNameLabel}
                </Text>
                <TextInput
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Alex Learner"
                  placeholderTextColor={palette.textMuted}
                  autoCapitalize="words"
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
              </View>
            )}

            <View style={styles.field}>
              <Text style={[styles.label, { color: palette.textSecondary, textAlign }]}>
                {t.auth.emailLabel}
              </Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="name@gmail.com"
                placeholderTextColor={palette.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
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
            </View>

            {mode !== 'forgot' && (
              <View style={styles.field}>
                <Text style={[styles.label, { color: palette.textSecondary, textAlign }]}>
                  {t.auth.passwordLabel}
                </Text>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="••••••••"
                  placeholderTextColor={palette.textMuted}
                  secureTextEntry
                  autoCapitalize="none"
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
              </View>
            )}

            {errorMsg && (
              <View style={[styles.banner, { backgroundColor: palette.errorSoft }]}>
                <Ionicons name="alert-circle" size={16} color={palette.error} />
                <Text style={[styles.bannerText, { color: palette.error }]}>{errorMsg}</Text>
              </View>
            )}
            {noticeMsg && (
              <View style={[styles.banner, { backgroundColor: palette.successSoft }]}>
                <Ionicons name="checkmark-circle" size={16} color={palette.success} />
                <Text style={[styles.bannerText, { color: palette.success }]}>{noticeMsg}</Text>
              </View>
            )}

            <Pressable
              onPress={handleSubmit}
              disabled={busy}
              style={[styles.primaryBtn, { backgroundColor: palette.accent, opacity: busy ? 0.7 : 1 }]}
            >
              {busy ? (
                <ActivityIndicator color={palette.accentText} />
              ) : (
                <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>
                  {mode === 'login'
                    ? t.nav.signIn
                    : mode === 'register'
                      ? t.nav.register
                      : t.auth.sendResetLink}
                </Text>
              )}
            </Pressable>

            <View style={styles.linksRow}>
              {mode === 'login' ? (
                <>
                  <Pressable onPress={() => { setMode('forgot'); setErrorMsg(null); setNoticeMsg(null); }}>
                    <Text style={[styles.link, { color: palette.textSecondary }]}>
                      {t.auth.forgotPasswordLink}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => { setMode('register'); setErrorMsg(null); setNoticeMsg(null); }}>
                    <Text style={[styles.link, { color: palette.accent }]}>{t.nav.register}</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable onPress={() => { setMode('login'); setErrorMsg(null); setNoticeMsg(null); }}>
                  <Text style={[styles.link, { color: palette.accent }]}>{t.nav.signIn}</Text>
                </Pressable>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 20, gap: 20 },
  brandHeader: { alignItems: 'center', gap: 8 },
  logo: { width: 180, height: 52 },
  tagline: { fontSize: 13, textAlign: 'center' },
  card: { borderWidth: 1, borderRadius: 20, padding: 20, gap: 14 },
  title: { fontSize: 22, fontWeight: '700' },
  subtitle: { fontSize: 13, lineHeight: 19 },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 10,
  },
  bannerText: { flex: 1, fontSize: 13, fontWeight: '500' },
  primaryBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { fontSize: 15, fontWeight: '700' },
  linksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  link: { fontSize: 13, fontWeight: '600' },
});
