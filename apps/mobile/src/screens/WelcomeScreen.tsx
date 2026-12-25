import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OnboardingProgressDots } from '../components/onboarding/OnboardingProgressDots.tsx';
import { ScaleButton } from '../components/onboarding/ScaleButton.tsx';
import { WelcomeHeroIllustration } from '../components/onboarding/WelcomeHeroIllustration.tsx';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import {
  MOTION,
  RADIUS,
  SPACE,
  TOUCH,
  getTypographyStyle,
  type MobileLanguageCode,
} from '../config/theme.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';
import { useReduceMotion } from '../utils/useReduceMotion.ts';

interface WelcomeScreenProps {
  onFinish: () => void;
}

const TOTAL_STEPS = 4;

const SCREEN1_HIGHLIGHT_ICONS: Array<{
  name: keyof typeof Ionicons.glyphMap;
  tint: string;
}> = [
  { name: 'globe-outline', tint: '#3B82F6' },
  { name: 'shield-checkmark-outline', tint: '#7C3AED' },
  { name: 'phone-portrait-outline', tint: '#10B981' },
];

const LEGACY_STEP_META: Array<{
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
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const [step, setStep] = useState(0);

  const pagerRef = useRef<ScrollView>(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const ctaToneAnim = useRef(new Animated.Value(0)).current;

  // Staggered entrance values for Screen 1
  const s1TitleOpacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const s1TitleY = useRef(new Animated.Value(reduceMotion ? 0 : 14)).current;
  const s1CardOpacities = useRef([
    new Animated.Value(reduceMotion ? 1 : 0),
    new Animated.Value(reduceMotion ? 1 : 0),
    new Animated.Value(reduceMotion ? 1 : 0),
  ]).current;
  const s1CardYs = useRef([
    new Animated.Value(reduceMotion ? 0 : 16),
    new Animated.Value(reduceMotion ? 0 : 16),
    new Animated.Value(reduceMotion ? 0 : 16),
  ]).current;

  // Legacy entrance animation for steps 2–4 (pending user approval before redesign)
  const legacyOpacity = useRef(new Animated.Value(1)).current;
  const legacyShift = useRef(new Animated.Value(0)).current;

  const rowDir = isRtl ? 'row-reverse' : 'row';
  const isLast = step === TOTAL_STEPS - 1;
  const compact = screenHeight < 720;
  const dotColor = isLast ? palette.success : palette.accent;

  // Run staggered entrance for Screen 1 on mount / when motion setting resolves
  useEffect(() => {
    if (reduceMotion) {
      s1TitleOpacity.setValue(1);
      s1TitleY.setValue(0);
      s1CardOpacities.forEach((v) => v.setValue(1));
      s1CardYs.forEach((v) => v.setValue(0));
      return;
    }

    s1TitleOpacity.setValue(0);
    s1TitleY.setValue(14);
    s1CardOpacities.forEach((v) => v.setValue(0));
    s1CardYs.forEach((v) => v.setValue(16));

    const anim = Animated.stagger(MOTION.stagger, [
      Animated.parallel([
        Animated.timing(s1TitleOpacity, {
          toValue: 1,
          duration: MOTION.enter,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(s1TitleY, {
          toValue: 0,
          duration: MOTION.enter,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      ...s1CardOpacities.map((op, i) =>
        Animated.parallel([
          Animated.timing(op, {
            toValue: 1,
            duration: 280,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(s1CardYs[i], {
            toValue: 0,
            duration: 300,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ])
      ),
    ]);

    anim.start();
    return () => anim.stop();
  }, [reduceMotion, s1TitleOpacity, s1TitleY, s1CardOpacities, s1CardYs]);

  // Smooth CTA color shift from blue (#3B82F6) to green (#10B981) on last screen
  useEffect(() => {
    if (reduceMotion) {
      ctaToneAnim.setValue(isLast ? 1 : 0);
      return;
    }
    Animated.timing(ctaToneAnim, {
      toValue: isLast ? 1 : 0,
      duration: MOTION.enter,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [isLast, reduceMotion, ctaToneAnim]);

  // Light transition feedback when switching to steps 2–4
  useEffect(() => {
    if (step === 0) return;
    if (reduceMotion) {
      legacyOpacity.setValue(1);
      legacyShift.setValue(0);
      return;
    }
    legacyOpacity.setValue(0.6);
    legacyShift.setValue(10);
    Animated.parallel([
      Animated.timing(legacyOpacity, {
        toValue: 1,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(legacyShift, {
        toValue: 0,
        friction: 9,
        tension: 80,
        useNativeDriver: true,
      }),
    ]).start();
  }, [step, reduceMotion, legacyOpacity, legacyShift]);

  const goToStep = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(TOTAL_STEPS - 1, nextIndex));
      setStep(clamped);
      pagerRef.current?.scrollTo({ x: clamped * screenWidth, animated: !reduceMotion });
    },
    [screenWidth, reduceMotion]
  );

  const handleMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetX = e.nativeEvent.contentOffset.x;
    const nextIndex = Math.round(offsetX / Math.max(screenWidth, 1));
    if (nextIndex !== step && nextIndex >= 0 && nextIndex < TOTAL_STEPS) {
      setStep(nextIndex);
    }
  };

  // Subtle parallax for Screen 1 hero illustration during horizontal swipe
  const heroParallaxX = scrollX.interpolate({
    inputRange: [0, Math.max(screenWidth, 1)],
    outputRange: [0, -34],
    extrapolate: 'clamp',
  });

  const ctaBackgroundColor = ctaToneAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [palette.accent, palette.success],
  });

  const step0 = ms.welcome.steps[0];

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.root, { backgroundColor: palette.background }]}
    >
      {/* Clean single-row top bar: Logo + EN/FR/ES/AR switcher + Skip */}
      <View style={[styles.topBar, { flexDirection: rowDir }]}>
        <Image
          source={
            theme === 'dark'
              ? require('../../assets/logo_dark.png')
              : require('../../assets/logo_light.png')
          }
          style={styles.logo}
          resizeMode="contain"
          accessibilityLabel="SKILLIQ"
        />

        <View style={[styles.topRight, { flexDirection: rowDir }]}>
          <View
            accessibilityRole="tablist"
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
                  hitSlop={{ top: 10, bottom: 10, left: 2, right: 2 }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={opt.label}
                  style={[
                    styles.langOption,
                    active && { backgroundColor: palette.accent },
                  ]}
                >
                  <Text
                    style={[
                      styles.langOptionText,
                      { color: active ? palette.accentText : palette.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={onFinish}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={ms.welcome.skip}
            style={styles.skipBtn}
          >
            <Text
              numberOfLines={1}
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

      {/* Horizontal swipeable pager (Screen 1 redesigned; Screens 2-4 preserved until approved) */}
      <Animated.ScrollView
        ref={pagerRef}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { x: scrollX } } }],
          { useNativeDriver: true }
        )}
        style={styles.pager}
      >
        {/* ============ SCREEN 1: REDESIGNED WELCOME ============ */}
        <View style={{ width: screenWidth, flex: 1 }}>
          <ScrollView
            contentContainerStyle={[
              styles.screen1Scroll,
              compact && styles.screen1ScrollCompact,
            ]}
            showsVerticalScrollIndicator={false}
          >
            <WelcomeHeroIllustration
              palette={palette}
              isRtl={isRtl}
              reduceMotion={reduceMotion}
              parallaxX={reduceMotion ? undefined : heroParallaxX}
              labels={{
                courses: ms.tabs.courses,
                projects: ms.tabs.projects,
                certificates: ms.profile.tabCertificates,
              }}
            />

            <Animated.View
              style={[
                styles.screen1Copy,
                {
                  opacity: s1TitleOpacity,
                  transform: [{ translateY: s1TitleY }],
                },
              ]}
            >
              <Text
                style={[
                  getTypographyStyle('title', isRtl, { align: 'center' }),
                  { color: palette.textPrimary },
                ]}
              >
                {step0.title}
              </Text>
              <Text
                style={[
                  getTypographyStyle('subtitle', isRtl, { align: 'center' }),
                  styles.screen1Lead,
                  { color: palette.textSecondary },
                ]}
              >
                {step0.lead}
              </Text>
            </Animated.View>

            {/* Concise highlights: Free, Creator-first, Focused */}
            <View style={styles.highlightStack}>
              {step0.items.map((item, idx) => {
                const iconMeta = SCREEN1_HIGHLIGHT_ICONS[idx] ?? SCREEN1_HIGHLIGHT_ICONS[0];
                return (
                  <Animated.View
                    key={idx}
                    style={[
                      styles.highlightCard,
                      {
                        backgroundColor: palette.surface,
                        borderColor: palette.border,
                        flexDirection: rowDir,
                        opacity: s1CardOpacities[idx] ?? 1,
                        transform: [{ translateY: s1CardYs[idx] ?? 0 }],
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.highlightIconMark,
                        { backgroundColor: `${iconMeta.tint}1F` },
                      ]}
                    >
                      <Ionicons name={iconMeta.name} size={20} color={iconMeta.tint} />
                    </View>
                    <View style={[styles.highlightCopy, { alignItems: isRtl ? 'flex-end' : 'flex-start' }]}>
                      <Text
                        style={[
                          getTypographyStyle('cardTitle', isRtl),
                          { color: palette.textPrimary },
                        ]}
                      >
                        {item.title}
                      </Text>
                      <Text
                        style={[
                          getTypographyStyle('body', isRtl),
                          { color: palette.textSecondary },
                        ]}
                      >
                        {item.desc}
                      </Text>
                    </View>
                  </Animated.View>
                );
              })}
            </View>
          </ScrollView>
        </View>

        {/* ============ SCREENS 2–4: UNCHANGED UNTIL APPROVED ============ */}
        {[1, 2, 3].map((pageIndex) => {
          const currentStep = ms.welcome.steps[pageIndex] ?? ms.welcome.steps[0];
          const meta = LEGACY_STEP_META[pageIndex] ?? LEGACY_STEP_META[0];
          const heroColor = meta.accentKind === 'success' ? palette.success : palette.accent;
          const heroSoft = meta.accentKind === 'success' ? palette.successSoft : palette.accentSoft;

          return (
            <View key={pageIndex} style={{ width: screenWidth, flex: 1 }}>
              <ScrollView
                contentContainerStyle={styles.legacyScroll}
                showsVerticalScrollIndicator={false}
              >
                <Animated.View
                  style={[
                    styles.legacyPage,
                    {
                      opacity: legacyOpacity,
                      transform: [{ translateY: legacyShift }],
                    },
                  ]}
                >
                  <View style={styles.legacyHeroWrap}>
                    <View style={[styles.legacyHeroHalo, { backgroundColor: heroSoft }]} />
                    <View
                      style={[
                        styles.legacyHeroBadge,
                        { backgroundColor: palette.surface, borderColor: heroColor },
                      ]}
                    >
                      <Ionicons name={meta.heroIcon} size={34} color={heroColor} />
                    </View>
                  </View>

                  <View style={[styles.legacyEyebrowPill, { backgroundColor: heroSoft }]}>
                    <Text
                      style={[
                        styles.legacyEyebrow,
                        { color: heroColor },
                        getMobileTextStyle(isRtl, { align: 'center' }),
                      ]}
                    >
                      {currentStep.eyebrow}
                    </Text>
                  </View>

                  <Text
                    style={[
                      styles.legacyTitle,
                      { color: palette.textPrimary },
                      getMobileTextStyle(isRtl, { align: 'center', lineHeight: 31 }),
                    ]}
                  >
                    {currentStep.title}
                  </Text>

                  <Text
                    style={[
                      styles.legacyLead,
                      { color: palette.textSecondary },
                      getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
                    ]}
                  >
                    {currentStep.lead}
                  </Text>

                  {pageIndex < 3 ? (
                    <View style={styles.legacyCardStack}>
                      {currentStep.items.map((item, idx) => {
                        const iconName = meta.itemIcons[idx] ?? 'ellipse-outline';
                        return (
                          <View
                            key={`${pageIndex}-${idx}`}
                            style={[
                              styles.legacyInfoCard,
                              {
                                backgroundColor: palette.surface,
                                borderColor: palette.border,
                                flexDirection: rowDir,
                              },
                            ]}
                          >
                            {pageIndex === 1 ? (
                              <View style={[styles.legacyNumBox, { backgroundColor: palette.accent }]}>
                                <Text style={styles.legacyNumText}>{`0${idx + 1}`}</Text>
                              </View>
                            ) : (
                              <View style={[styles.legacyIconBox, { backgroundColor: palette.accentSoft }]}>
                                <Ionicons name={iconName} size={20} color={palette.accent} />
                              </View>
                            )}

                            <View style={styles.legacyCardCopy}>
                              <Text
                                style={[
                                  styles.legacyCardTitle,
                                  { color: palette.textPrimary },
                                  getMobileTextStyle(isRtl, { lineHeight: 20 }),
                                ]}
                              >
                                {item.title}
                              </Text>
                              <Text
                                style={[
                                  styles.legacyCardDesc,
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
                          styles.legacyThankCard,
                          { backgroundColor: palette.surface, borderColor: palette.border },
                        ]}
                      >
                        <Text
                          style={[
                            styles.legacyCardTitle,
                            { color: palette.textPrimary },
                            getMobileTextStyle(isRtl, { lineHeight: 20 }),
                          ]}
                        >
                          {ms.welcome.readyNotesTitle}
                        </Text>
                        <View style={styles.legacyBulletList}>
                          {ms.welcome.readyNotes.map((line, idx) => (
                            <View key={idx} style={[styles.legacyBulletRow, { flexDirection: rowDir }]}>
                              <Ionicons name="checkmark-circle" size={17} color={palette.success} />
                              <Text
                                style={[
                                  styles.legacyBulletText,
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

                      <View style={[styles.legacyCreditRow, { flexDirection: rowDir }]}>
                        <Text
                          style={[
                            styles.legacyCreditText,
                            { color: palette.textMuted },
                            getMobileTextStyle(isRtl),
                          ]}
                        >
                          {ms.welcome.builtBy}{' '}
                        </Text>
                        <Pressable
                          onPress={() => void openSafeExternalUrl('https://wolf1337.vercel.app/')}
                          hitSlop={10}
                        >
                          <Text style={[styles.legacyCreditLink, { color: palette.accent }]}>
                            ATLAS
                          </Text>
                        </Pressable>
                      </View>
                    </>
                  )}
                </Animated.View>
              </ScrollView>
            </View>
          );
        })}
      </Animated.ScrollView>

      {/* Footer: single progress indicator (animated dots) + Back / Next */}
      <View style={[styles.footer, { backgroundColor: palette.background }]}>
        <OnboardingProgressDots
          total={TOTAL_STEPS}
          activeIndex={step}
          activeColor={dotColor}
          inactiveColor={palette.borderStrong}
          isRtl={isRtl}
          reduceMotion={reduceMotion}
          onSelect={goToStep}
        />

        <View style={[styles.btnRow, { flexDirection: rowDir }]}>
          {step > 0 && (
            <ScaleButton
              onPress={() => goToStep(step - 1)}
              reduceMotion={reduceMotion}
              accessibilityLabel={ms.welcome.back}
              style={[
                styles.secondaryBtn,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[styles.secondaryBtnText, { color: palette.textPrimary }]}
              >
                {ms.welcome.back}
              </Text>
            </ScaleButton>
          )}

          <ScaleButton
            onPress={() => {
              if (isLast) {
                onFinish();
              } else {
                goToStep(step + 1);
              }
            }}
            reduceMotion={reduceMotion}
            containerStyle={styles.primaryBtnWrap}
            accessibilityLabel={isLast ? ms.welcome.getStarted : ms.welcome.next}
            style={styles.primaryBtnPressable}
          >
            <Animated.View
              style={[
                styles.primaryBtnFill,
                { backgroundColor: ctaBackgroundColor, flexDirection: rowDir },
              ]}
            >
              <Text numberOfLines={1} style={styles.primaryBtnText}>
                {isLast ? ms.welcome.getStarted : ms.welcome.next}
              </Text>
              <Ionicons
                name={isRtl ? 'arrow-back' : 'arrow-forward'}
                size={18}
                color="#FFFFFF"
              />
            </Animated.View>
          </ScaleButton>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    paddingHorizontal: SPACE.md,
    paddingTop: SPACE.xs,
    paddingBottom: SPACE.xs,
    minHeight: TOUCH.minTarget + SPACE.xs,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACE.xs,
  },
  logo: { width: 92, height: 24 },
  topRight: { alignItems: 'center', gap: SPACE.xs, flexShrink: 1 },
  langStrip: {
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    padding: 3,
    gap: 2,
  },
  langOption: {
    minWidth: 28,
    minHeight: 28,
    paddingHorizontal: 7,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langOptionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  skipBtn: {
    minHeight: TOUCH.minTarget,
    minWidth: 44,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  pager: {
    flex: 1,
  },

  // ===== Redesigned Screen 1 =====
  screen1Scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: SPACE.md,
    paddingTop: SPACE.sm,
    paddingBottom: SPACE.md,
    gap: SPACE.md,
  },
  screen1ScrollCompact: {
    paddingTop: SPACE.xs,
    paddingBottom: SPACE.sm,
    gap: SPACE.sm,
  },
  screen1Copy: {
    alignItems: 'center',
    gap: SPACE.xs,
    paddingHorizontal: SPACE.xs,
  },
  screen1Lead: {
    maxWidth: 320,
  },
  highlightStack: {
    width: '100%',
    gap: SPACE.xs + 4,
  },
  highlightCard: {
    width: '100%',
    borderWidth: 1,
    borderRadius: RADIUS.card,
    padding: SPACE.sm,
    alignItems: 'center',
    gap: SPACE.sm,
  },
  highlightIconMark: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  highlightCopy: {
    flex: 1,
    gap: 2,
  },

  // ===== Footer =====
  footer: {
    paddingHorizontal: SPACE.md,
    paddingTop: SPACE.xs,
    paddingBottom: SPACE.sm,
    gap: SPACE.sm,
  },
  btnRow: {
    alignItems: 'center',
    gap: SPACE.xs + 4,
  },
  secondaryBtn: {
    height: TOUCH.buttonHeight,
    minWidth: 88,
    paddingHorizontal: SPACE.md - 4,
    borderRadius: RADIUS.button,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 15,
    fontWeight: '600',
  },
  primaryBtnWrap: {
    flex: 1,
  },
  primaryBtnPressable: {
    height: TOUCH.buttonHeight,
    borderRadius: RADIUS.button,
    overflow: 'hidden',
  },
  primaryBtnFill: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.xs,
    paddingHorizontal: SPACE.md,
    borderRadius: RADIUS.button,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },

  // ===== Legacy Screens 2–4 (preserved pending approval) =====
  legacyScroll: { flexGrow: 1, paddingHorizontal: 18, paddingBottom: 24, paddingTop: 14 },
  legacyPage: { gap: 12, alignItems: 'center' },
  legacyHeroWrap: {
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  legacyHeroHalo: {
    position: 'absolute',
    width: 90,
    height: 90,
    borderRadius: 30,
  },
  legacyHeroBadge: {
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
  legacyEyebrowPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 99,
  },
  legacyEyebrow: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textAlign: 'center',
  },
  legacyTitle: {
    fontSize: 23,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 30,
    paddingHorizontal: 8,
  },
  legacyLead: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 336,
  },
  legacyCardStack: { width: '100%', gap: 10, marginTop: 6 },
  legacyInfoCard: {
    borderWidth: 1,
    borderRadius: RADIUS.card,
    padding: 13,
    alignItems: 'flex-start',
    gap: 12,
  },
  legacyIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legacyNumBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legacyNumText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  legacyCardCopy: { flex: 1, gap: 2 },
  legacyCardTitle: { fontSize: 14.5, fontWeight: '700' },
  legacyCardDesc: { fontSize: 12.5, lineHeight: 18 },
  legacyThankCard: {
    width: '100%',
    borderWidth: 1,
    borderRadius: RADIUS.card,
    padding: 16,
    gap: 12,
    marginTop: 6,
  },
  legacyBulletList: { gap: 10 },
  legacyBulletRow: { alignItems: 'flex-start', gap: 9 },
  legacyBulletText: { flex: 1, fontSize: 13, lineHeight: 18 },
  legacyCreditRow: { alignItems: 'center', marginTop: 8 },
  legacyCreditText: { fontSize: 12 },
  legacyCreditLink: { fontSize: 12, fontWeight: '800' },
});
