import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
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
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';

type AuthMode = 'login' | 'register' | 'forgot';

interface AuthScreenProps {
  onDone?: () => void;
  onShowWelcome?: () => void;
  isModal?: boolean;
}

export function AuthScreen({ onDone, onShowWelcome, isModal = false }: AuthScreenProps) {
  const {
    palette,
    theme,
    isRtl,
    t,
    ms,
    user,
    googleAuthError,
    clearGoogleAuthError,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
  } = useMobileApp();

  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const rowDir = isRtl ? 'row-reverse' : 'row';

  useEffect(() => {
    if (googleAuthError) {
      setErrorMsg(googleAuthError);
      setGoogleBusy(false);
    }
  }, [googleAuthError]);

  useEffect(() => {
    if (user && isModal) {
      onDone?.();
    }
  }, [user, isModal, onDone]);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    clearGoogleAuthError();
    setGoogleBusy(true);
    try {
      await signInWithGoogle();
      setNoticeMsg(ms.auth.googleBrowserNotice);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : ms.auth.googleLaunchFallback
      );
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    clearGoogleAuthError();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail) {
      setErrorMsg(ms.auth.enterGmailError);
      return;
    }

    if ((mode === 'register' || mode === 'forgot') && !isAllowedGmailAddress(cleanEmail)) {
      setErrorMsg(t.auth.gmailOnlyError);
      return;
    }

    if (mode !== 'forgot' && password.length < 6) {
      setErrorMsg(ms.auth.passwordLengthError);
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
        setErrorMsg(ms.auth.invalidCredsError);
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg(ms.auth.emailInUseError);
      } else {
        setErrorMsg(err instanceof Error ? err.message : ms.auth.authFailedError);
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
          {isModal && onDone && (
            <View style={[styles.modalTopRow, { flexDirection: rowDir }]}>
              <View style={styles.flex} />
              <Pressable
                onPress={onDone}
                hitSlop={10}
                style={[
                  styles.closeBtn,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <Ionicons name="close" size={20} color={palette.textPrimary} />
              </Pressable>
            </View>
          )}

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
            <Text
              style={[
                styles.tagline,
                { color: palette.textSecondary },
                getMobileTextStyle(isRtl, { align: 'center', lineHeight: 19 }),
              ]}
            >
              {ms.auth.tagline}
            </Text>
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Text
              style={[
                styles.title,
                { color: palette.textPrimary },
                getMobileTextStyle(isRtl, { lineHeight: 28 }),
              ]}
            >
              {mode === 'login'
                ? ms.auth.signInTitle
                : mode === 'register'
                  ? ms.auth.registerTitle
                  : ms.auth.resetTitle}
            </Text>
            <Text
              style={[
                styles.subtitle,
                { color: palette.textSecondary },
                getMobileTextStyle(isRtl, { lineHeight: 19 }),
              ]}
            >
              {mode === 'login'
                ? ms.auth.signInSubtitle
                : mode === 'register'
                  ? t.auth.gmailOnlyHint
                  : ms.auth.resetSubtitle}
            </Text>

            {/* Google Gmail Sign-In Button */}
            {mode !== 'forgot' && (
              <>
                <Pressable
                  onPress={() => void handleGoogleLogin()}
                  disabled={googleBusy || busy}
                  style={[
                    styles.googleBtn,
                    {
                      backgroundColor: '#FFFFFF',
                      borderColor: palette.border,
                      opacity: googleBusy ? 0.7 : 1,
                      flexDirection: rowDir,
                    },
                  ]}
                >
                  {googleBusy ? (
                    <ActivityIndicator size="small" color="#111827" />
                  ) : (
                    <View style={styles.googleBadge}>
                      <Text style={styles.googleG}>G</Text>
                    </View>
                  )}
                  <Text style={styles.googleText}>{ms.auth.continueWithGoogle}</Text>
                </Pressable>

                <View style={styles.dividerRow}>
                  <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
                  <Text
                    style={[
                      styles.dividerText,
                      { color: palette.textMuted },
                      getMobileTextStyle(isRtl, { align: 'center' }),
                    ]}
                  >
                    {ms.auth.orWithEmail}
                  </Text>
                  <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
                </View>
              </>
            )}

            {mode === 'register' && (
              <View style={styles.field}>
                <Text
                  style={[
                    styles.label,
                    { color: palette.textSecondary },
                    getMobileTextStyle(isRtl),
                  ]}
                >
                  {t.auth.fullNameLabel}
                </Text>
                <TextInput
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder={ms.auth.fullNamePlaceholder}
                  placeholderTextColor={palette.textMuted}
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
            )}

            <View style={styles.field}>
              <Text
                style={[
                  styles.label,
                  { color: palette.textSecondary },
                  getMobileTextStyle(isRtl),
                ]}
              >
                {ms.auth.gmailLabel}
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
                    textAlign: isRtl ? 'right' : 'left',
                  },
                ]}
              />
            </View>

            {mode !== 'forgot' && (
              <View style={styles.field}>
                <Text
                  style={[
                    styles.label,
                    { color: palette.textSecondary },
                    getMobileTextStyle(isRtl),
                  ]}
                >
                  {t.auth.passwordLabel}
                </Text>
                <View
                  style={[
                    styles.passwordWrap,
                    {
                      backgroundColor: palette.inputBg,
                      borderColor: palette.border,
                      flexDirection: rowDir,
                    },
                  ]}
                >
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="••••••••"
                    placeholderTextColor={palette.textMuted}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    style={[
                      styles.passwordInput,
                      {
                        color: palette.textPrimary,
                        textAlign: isRtl ? 'right' : 'left',
                      },
                    ]}
                  />
                  <Pressable onPress={() => setShowPassword((s) => !s)} hitSlop={8}>
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={palette.textMuted}
                    />
                  </Pressable>
                </View>
              </View>
            )}

            {errorMsg && (
              <View style={[styles.banner, { backgroundColor: palette.errorSoft, flexDirection: rowDir }]}>
                <Ionicons name="alert-circle" size={16} color={palette.error} />
                <Text
                  style={[
                    styles.bannerText,
                    { color: palette.error },
                    getMobileTextStyle(isRtl, { lineHeight: 18 }),
                  ]}
                >
                  {errorMsg}
                </Text>
              </View>
            )}
            {noticeMsg && (
              <View style={[styles.banner, { backgroundColor: palette.successSoft, flexDirection: rowDir }]}>
                <Ionicons name="checkmark-circle" size={16} color={palette.success} />
                <Text
                  style={[
                    styles.bannerText,
                    { color: palette.success },
                    getMobileTextStyle(isRtl, { lineHeight: 18 }),
                  ]}
                >
                  {noticeMsg}
                </Text>
              </View>
            )}

            <Pressable
              onPress={() => void handleSubmit()}
              disabled={busy || googleBusy}
              style={[
                styles.primaryBtn,
                { backgroundColor: palette.accent, opacity: busy ? 0.7 : 1 },
              ]}
            >
              {busy ? (
                <ActivityIndicator color={palette.accentText} />
              ) : (
                <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>
                  {mode === 'login'
                    ? ms.auth.signInBtn
                    : mode === 'register'
                      ? ms.auth.createAccountBtn
                      : ms.auth.sendResetBtn}
                </Text>
              )}
            </Pressable>

            <View style={[styles.linksRow, { flexDirection: rowDir }]}>
              {mode === 'login' ? (
                <>
                  <Pressable
                    onPress={() => {
                      setMode('forgot');
                      setErrorMsg(null);
                      setNoticeMsg(null);
                    }}
                  >
                    <Text
                      style={[
                        styles.link,
                        { color: palette.textSecondary },
                        getMobileTextStyle(isRtl),
                      ]}
                    >
                      {ms.auth.forgotPassword}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setMode('register');
                      setErrorMsg(null);
                      setNoticeMsg(null);
                    }}
                  >
                    <Text
                      style={[
                        styles.link,
                        { color: palette.accent },
                        getMobileTextStyle(isRtl),
                      ]}
                    >
                      {ms.auth.createAccount}
                    </Text>
                  </Pressable>
                </>
              ) : (
                <Pressable
                  onPress={() => {
                    setMode('login');
                    setErrorMsg(null);
                    setNoticeMsg(null);
                  }}
                >
                  <Text
                    style={[
                      styles.link,
                      { color: palette.accent },
                      getMobileTextStyle(isRtl),
                    ]}
                  >
                    {ms.auth.backToSignIn}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>

          {onShowWelcome && (
            <Pressable
              onPress={onShowWelcome}
              style={[styles.welcomeLinkBtn, { flexDirection: rowDir }]}
            >
              <Ionicons name="information-circle-outline" size={16} color={palette.accent} />
              <Text
                style={[
                  styles.welcomeLinkText,
                  { color: palette.accent },
                  getMobileTextStyle(isRtl),
                ]}
              >
                {ms.auth.viewWelcomeGuide}
              </Text>
            </Pressable>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 20, gap: 18 },
  modalTopRow: { alignItems: 'center', marginBottom: -8 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandHeader: { alignItems: 'center', gap: 8 },
  logo: { width: 170, height: 48 },
  tagline: { fontSize: 13, textAlign: 'center' },
  card: { borderWidth: 1, borderRadius: 20, padding: 20, gap: 13 },
  title: { fontSize: 22, fontWeight: '800' },
  subtitle: { fontSize: 13, lineHeight: 19 },
  googleBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleG: { fontSize: 15, fontWeight: '900', color: '#4285F4' },
  googleText: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontSize: 12, fontWeight: '600' },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  passwordWrap: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 8,
  },
  passwordInput: { flex: 1, paddingVertical: 12, fontSize: 15 },
  banner: {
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
    justifyContent: 'space-between',
    marginTop: 4,
  },
  link: { fontSize: 13, fontWeight: '600' },
  welcomeLinkBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  welcomeLinkText: { fontSize: 13, fontWeight: '600' },
});
