import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import type { MobileLanguageCode } from '../config/theme.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';

interface WelcomeScreenProps {
  onFinish: () => void;
}

const TOTAL_STEPS = 4;

const STEP_META: Array<{
  heroIcon: keyof typeof Ionicons.glyphMap;
  accentKind: 'accent' | 'success';
  itemIcons: Array<keyof typeof Ionicons.glyphMap>;
}> = [
  {
    heroIcon: 'school',
    accentKind: 'accent',
    itemIcons: ['globe-outline', 'shield-checkmark-outline', 'phone-portrait-outline'],
  },
  {
    heroIcon: 'layers',
    accentKind: 'accent',
    itemIcons: ['compass-outline', 'speedometer-outline', 'document-text-outline', 'ribbon-outline'],
  },
  {
    heroIcon: 'sync-circle',
    accentKind: 'accent',
    itemIcons: ['cloud-done-outline', 'notifications-outline', 'chatbubbles-outline', 'language-outline'],
  },
  {
    heroIcon: 'checkmark-done-circle',
    accentKind: 'success',
    itemIcons: [],
  },
];

const LANG_OPTIONS: Array<{ code: MobileLanguageCode; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'fr', label: 'FR' },
  { code: 'es', label: 'ES' },
  { code: 'ar', label: 'AR' },
];

export function WelcomeScreen({ onFinish }: WelcomeScreenProps) {
  const { palette, theme, language, setLanguage, isRtl, ms, openSafeExternalUrl } = useMobileApp();
  const [step, setStep] = useState(0);

  const rowDir = isRtl ? 'row-reverse' : 'row';
  const isLast = step === TOTAL_STEPS - 1;
  const currentStep = ms.welcome.steps[step] ?? ms.welcome.steps[0];
  const meta = STEP_META[step] ?? STEP_META[0];
  const heroColor = meta.accentKind === 'success' ? palette.success : palette.accent;
  const heroSoft = meta.accentKind === 'success' ? palette.successSoft : palette.accentSoft;

  const contentOpacity = useRef(new Animated.Value(0)).current;
  const contentShift = useRef(new Animated.Value(18)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(1 / TOTAL_STEPS)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: -6,
          duration: 1900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 1900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.07,
          duration: 1900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    floatLoop.start();
    pulseLoop.start();
    return () => {
      floatLoop.stop();
      pulseLoop.stop();
    };
  }, [floatAnim, pulseAnim]);

  useEffect(() => {
    contentOpacity.setValue(0);
    contentShift.setValue(18);
    Animated.parallel([
      Animated.timing(contentOpacity, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(contentShift, {
        toValue: 0,
        friction: 8,
        tension: 70,
        useNativeDriver: true,
      }),
      Animated.timing(progressAnim, {
        toValue: (step + 1) / TOTAL_STEPS,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();
  }, [step, contentOpacity, contentShift, progressAnim]);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      {/* Top Bar: Logo + Quick Language Switcher + Skip */}
      <View style={[styles.topBar, { flexDirection: rowDir }]}>
        <Image
          source={
            theme === 'dark'
              ? require('../../assets/logo_dark.png')
              : require('../../assets/logo_light.png')
          }
          style={styles.logo}
          resizeMode="contain"
        />

        <View style={[styles.topRight, { flexDirection: rowDir }]}>
          <View
            style={[
              styles.langStrip,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                flexDirection: 'row',
              },
            ]}
          >
            {LANG_OPTIONS.map((opt) => {
              const active = language === opt.code;
              return (
                <Pressable
                  key={opt.code}
                  onPress={() => void setLanguage(opt.code)}
                  style={[
                    styles.langPill,
                    active && { backgroundColor: palette.accent },
                  ]}
                >
                  <Text
                    style={[
                      styles.langPillText,
                      { color: active ? palette.accentText : palette.textMuted },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable onPress={onFinish} hitSlop={10}>
            <Text
              style={[
                styles.skipText,
                { color: palette.textSecondary },
                getMobileTextStyle(isRtl),
              ]}
            >
              {ms.welcome.skip}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Thin Animated Progress Bar */}
      <View style={[styles.topProgressTrack, { backgroundColor: palette.border }]}>
        <Animated.View
          style={[
            styles.topProgressFill,
            {
              backgroundColor: heroColor,
              width: progressAnim.interpolate({
                inputRange: [0, 1],
                outputRange: ['0%', '100%'],
              }),
            },
          ]}
        />
      </View>

      {/* Step Content */}
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View
          style={[
            styles.page,
            {
              opacity: contentOpacity,
              transform: [{ translateY: contentShift }],
            },
          ]}
        >
          {/* Floating Hero Halo */}
          <View style={styles.heroWrap}>
            <Animated.View
              style={[
                styles.heroHalo,
                {
                  backgroundColor: heroSoft,
                  transform: [{ scale: pulseAnim }],
                },
              ]}
            />
            <Animated.View
              style={[
                styles.heroBadge,
                {
                  backgroundColor: palette.surface,
                  borderColor: heroColor,
                  transform: [{ translateY: floatAnim }],
                },
              ]}
            >
              <Ionicons name={meta.heroIcon} size={34} color={heroColor} />
            </Animated.View>
          </View>

          {/* Eyebrow + Title + Lead */}
          <View style={[styles.eyebrowPill, { backgroundColor: heroSoft }]}>
            <Text
              style={[
                styles.eyebrow,
                { color: heroColor },
                getMobileTextStyle(isRtl, { align: 'center' }),
              ]}
            >
              {currentStep.eyebrow}
            </Text>
          </View>

          <Text
            style={[
              styles.title,
              { color: palette.textPrimary },
              getMobileTextStyle(isRtl, { align: 'center', lineHeight: 31 }),
            ]}
          >
            {currentStep.title}
          </Text>

          <Text
            style={[
              styles.lead,
              { color: palette.textSecondary },
              getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
            ]}
          >
            {currentStep.lead}
          </Text>

          {/* Step Cards */}
          {step < 3 ? (
            <View style={styles.cardStack}>
              {currentStep.items.map((item, idx) => {
                const iconName = meta.itemIcons[idx] ?? 'sparkles-outline';
                return (
                  <View
                    key={`${step}-${idx}`}
                    style={[
                      styles.infoCard,
                      {
                        backgroundColor: palette.surface,
                        borderColor: palette.border,
                        flexDirection: rowDir,
                      },
                    ]}
                  >
                    {step === 1 ? (
                      <View style={[styles.numBox, { backgroundColor: palette.accent }]}>
                        <Text style={styles.numText}>{`0${idx + 1}`}</Text>
                      </View>
                    ) : (
                      <View style={[styles.iconBox, { backgroundColor: palette.accentSoft }]}>
                        <Ionicons name={iconName} size={20} color={palette.accent} />
                      </View>
                    )}

                    <View style={styles.cardCopy}>
                      <Text
                        style={[
                          styles.cardTitle,
                          { color: palette.textPrimary },
                          getMobileTextStyle(isRtl, { lineHeight: 20 }),
                        ]}
                      >
                        {item.title}
                      </Text>
                      <Text
                        style={[
                          styles.cardDesc,
                          { color: palette.textSecondary },
                          getMobileTextStyle(isRtl, { lineHeight: 18 }),
                        ]}
                      >
                        {item.desc}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          ) : (
            <>
              <View
                style={[
                  styles.thankCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <Text
                  style={[
                    styles.cardTitle,
                    { color: palette.textPrimary },
                    getMobileTextStyle(isRtl, { lineHeight: 20 }),
                  ]}
                >
                  {ms.welcome.readyNotesTitle}
                </Text>
                <View style={styles.bulletList}>
                  {ms.welcome.readyNotes.map((line, idx) => (
                    <View key={idx} style={[styles.bulletRow, { flexDirection: rowDir }]}>
                      <Ionicons name="checkmark-circle" size={17} color={palette.success} />
                      <Text
                        style={[
                          styles.bulletText,
                          { color: palette.textSecondary },
                          getMobileTextStyle(isRtl, { lineHeight: 18 }),
                        ]}
                      >
                        {line}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>

              <View style={[styles.creditRow, { flexDirection: rowDir }]}>
                <Text
                  style={[
                    styles.creditText,
                    { color: palette.textMuted },
                    getMobileTextStyle(isRtl),
                  ]}
                >
                  {ms.welcome.builtBy}{' '}
                </Text>
                <Pressable onPress={() => void openSafeExternalUrl('https://wolf1337.vercel.app/')}>
                  <Text style={[styles.creditLink, { color: palette.accent }]}>ATLAS</Text>
                </Pressable>
              </View>
            </>
          )}
        </Animated.View>
      </ScrollView>

      {/* Footer Controls */}
      <View
        style={[
          styles.footer,
          { backgroundColor: palette.surface, borderTopColor: palette.border },
        ]}
      >
        <View style={[styles.dotsRow, { flexDirection: rowDir }]}>
          {Array.from({ length: TOTAL_STEPS }).map((_, idx) => {
            const active = idx === step;
            return (
              <Pressable
                key={idx}
                onPress={() => setStep(idx)}
                hitSlop={8}
                style={[
                  styles.dot,
                  {
                    width: active ? 26 : 8,
                    backgroundColor: active ? heroColor : palette.border,
                  },
                ]}
              />
            );
          })}
        </View>

        <View style={[styles.btnRow, { flexDirection: rowDir }]}>
          {step > 0 ? (
            <Pressable
              onPress={() => setStep((s) => Math.max(0, s - 1))}
              style={[
                styles.secondaryBtn,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
            >
              <Text style={[styles.secondaryBtnText, { color: palette.textPrimary }]}>
                {ms.welcome.back}
              </Text>
            </Pressable>
          ) : (
            <View style={styles.spacer} />
          )}

          <Pressable
            onPress={() => {
              if (isLast) {
                onFinish();
              } else {
                setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1));
              }
            }}
            style={[
              styles.primaryBtn,
              { backgroundColor: heroColor, flexDirection: rowDir },
            ]}
          >
            <Text style={[styles.primaryBtnText, { color: '#FFFFFF' }]}>
              {isLast ? ms.welcome.getStarted : ms.welcome.next}
            </Text>
            <Ionicons
              name={isRtl ? 'arrow-back' : 'arrow-forward'}
              size={18}
              color="#FFFFFF"
            />
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  logo: { width: 108, height: 28 },
  topRight: { alignItems: 'center', gap: 10 },
  langStrip: {
    borderWidth: 1,
    borderRadius: 99,
    padding: 2,
    gap: 1,
  },
  langPill: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 99,
  },
  langPillText: { fontSize: 10.5, fontWeight: '800' },
  skipText: { fontSize: 13, fontWeight: '700' },
  topProgressTrack: { height: 2.5, width: '100%' },
  topProgressFill: { height: '100%' },
  scroll: { flexGrow: 1, paddingHorizontal: 18, paddingBottom: 24, paddingTop: 14 },
  page: { gap: 12, alignItems: 'center' },
  heroWrap: {
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  heroHalo: {
    position: 'absolute',
    width: 90,
    height: 90,
    borderRadius: 30,
  },
  heroBadge: {
    width: 68,
    height: 68,
    borderRadius: 22,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  eyebrowPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 99,
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    textAlign: 'center',
  },
  title: {
    fontSize: 23,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 30,
    paddingHorizontal: 8,
  },
  lead: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 336,
  },
  cardStack: { width: '100%', gap: 10, marginTop: 6 },
  infoCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 13,
    alignItems: 'flex-start',
    gap: 12,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  cardCopy: { flex: 1, gap: 2 },
  cardTitle: { fontSize: 14.5, fontWeight: '700' },
  cardDesc: { fontSize: 12.5, lineHeight: 18 },
  thankCard: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 12,
    marginTop: 6,
  },
  bulletList: { gap: 10 },
  bulletRow: { alignItems: 'flex-start', gap: 9 },
  bulletText: { flex: 1, fontSize: 13, lineHeight: 18 },
  creditRow: { alignItems: 'center', marginTop: 8 },
  creditText: { fontSize: 12 },
  creditLink: { fontSize: 12, fontWeight: '800' },
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 12,
  },
  dotsRow: { justifyContent: 'center', gap: 6 },
  dot: { height: 6, borderRadius: 3 },
  btnRow: { gap: 10, alignItems: 'center' },
  spacer: { flex: 0.35 },
  secondaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  secondaryBtnText: { fontSize: 13.5, fontWeight: '700' },
  primaryBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: 12,
  },
  primaryBtnText: { fontSize: 14.5, fontWeight: '700' },
});
