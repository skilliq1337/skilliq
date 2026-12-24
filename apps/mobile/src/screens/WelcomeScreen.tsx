import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileApp } from '../context/MobileAppContext.tsx';

interface WelcomeScreenProps {
  onFinish: () => void;
}

const TOTAL_STEPS = 4;

export function WelcomeScreen({ onFinish }: WelcomeScreenProps) {
  const { palette, theme, isRtl, openSafeExternalUrl } = useMobileApp();
  const [step, setStep] = useState(0);

  const rowDir = isRtl ? 'row-reverse' : 'row';
  const textAlign = isRtl ? 'right' : 'left';
  const isLast = step === TOTAL_STEPS - 1;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
      {/* Top Bar */}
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
        <Pressable onPress={onFinish} hitSlop={10}>
          <Text style={[styles.skipText, { color: palette.textSecondary }]}>Skip</Text>
        </Pressable>
      </View>

      {/* Step Content */}
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {step === 0 && (
          <View style={styles.page}>
            <View style={[styles.heroBadge, { backgroundColor: palette.accentSoft }]}>
              <Ionicons name="school" size={34} color={palette.accent} />
            </View>
            <Text style={[styles.eyebrow, { color: palette.accent }]}>
              INTERNET FOR EVERYONE
            </Text>
            <Text style={[styles.title, { color: palette.textPrimary }]}>
              Welcome to SKILLIQ Mobile
            </Text>
            <Text style={[styles.lead, { color: palette.textSecondary }]}>
              Your structured virtual school in your pocket. Master full playlists, build real portfolio projects, and earn verified certificates—100% free.
            </Text>

            <View style={styles.cardStack}>
              {[
                {
                  icon: 'globe-outline' as const,
                  title: '100% Free & Open Access',
                  desc: 'Every course, project, and masterclass is free forever with zero paywalls.',
                },
                {
                  icon: 'shield-checkmark-outline' as const,
                  title: 'Original Creator Ethics',
                  desc: 'Official embedded playback respects creators and preserves 100% of views & credit.',
                },
                {
                  icon: 'phone-portrait-outline' as const,
                  title: 'Built for Focused Learning',
                  desc: 'A distraction-free mobile classroom engineered to turn videos into real skills.',
                },
              ].map((item) => (
                <View
                  key={item.title}
                  style={[
                    styles.infoCard,
                    { backgroundColor: palette.surface, borderColor: palette.border, flexDirection: rowDir },
                  ]}
                >
                  <View style={[styles.iconBox, { backgroundColor: palette.accentSoft }]}>
                    <Ionicons name={item.icon} size={20} color={palette.accent} />
                  </View>
                  <View style={styles.cardCopy}>
                    <Text style={[styles.cardTitle, { color: palette.textPrimary, textAlign }]}>
                      {item.title}
                    </Text>
                    <Text style={[styles.cardDesc, { color: palette.textSecondary, textAlign }]}>
                      {item.desc}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {step === 1 && (
          <View style={styles.page}>
            <Text style={[styles.eyebrow, { color: palette.accent }]}>STEP BY STEP</Text>
            <Text style={[styles.title, { color: palette.textPrimary }]}>
              How to Use SKILLIQ
            </Text>
            <Text style={[styles.lead, { color: palette.textSecondary }]}>
              Follow these 4 simple habits to get the most out of every study session.
            </Text>

            <View style={styles.cardStack}>
              {[
                {
                  num: '01',
                  icon: 'compass-outline' as const,
                  title: 'Pick Your Track',
                  desc: 'Use the bottom tabs to explore structured Courses, hands-on Projects, and standalone MasterClasses.',
                },
                {
                  num: '02',
                  icon: 'layers-outline' as const,
                  title: 'Sequential Mastery (85% Rule)',
                  desc: 'Lessons unlock in order after watching 85% of the current lesson so you build real foundations.',
                },
                {
                  num: '03',
                  icon: 'document-text-outline' as const,
                  title: 'Save Timestamped Notes',
                  desc: 'Write study notes tied to the exact video second inside any lesson to review fast later.',
                },
                {
                  num: '04',
                  icon: 'ribbon-outline' as const,
                  title: 'Verify & Earn Certificates',
                  desc: 'Complete every lesson in a Course or Project to earn XP, streaks, and verifiable certificates.',
                },
              ].map((item) => (
                <View
                  key={item.num}
                  style={[
                    styles.infoCard,
                    { backgroundColor: palette.surface, borderColor: palette.border, flexDirection: rowDir },
                  ]}
                >
                  <View style={[styles.numBox, { backgroundColor: palette.accent }]}>
                    <Text style={styles.numText}>{item.num}</Text>
                  </View>
                  <View style={styles.cardCopy}>
                    <Text style={[styles.cardTitle, { color: palette.textPrimary, textAlign }]}>
                      {item.title}
                    </Text>
                    <Text style={[styles.cardDesc, { color: palette.textSecondary, textAlign }]}>
                      {item.desc}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {step === 2 && (
          <View style={styles.page}>
            <Text style={[styles.eyebrow, { color: palette.accent }]}>POWERFUL TOOLS</Text>
            <Text style={[styles.title, { color: palette.textPrimary }]}>
              Everything You Need to Grow
            </Text>
            <Text style={[styles.lead, { color: palette.textSecondary }]}>
              Your learning account syncs seamlessly across Android, Desktop, and Web.
            </Text>

            <View style={styles.cardStack}>
              {[
                {
                  icon: 'cloud-done-outline' as const,
                  title: 'Offline Queue & Cloud Sync',
                  desc: 'If internet drops mid-lesson, your progress queues safely and syncs back automatically when online.',
                },
                {
                  icon: 'flame-outline' as const,
                  title: 'XP, Levels & Daily Streaks',
                  desc: 'Set a daily study goal, earn XP for verified lessons, and stay consistent every day.',
                },
                {
                  icon: 'chatbubbles-outline' as const,
                  title: 'Community & Peer Directory',
                  desc: 'Connect with verified learners, join participant-only conversations, and share progress safely.',
                },
                {
                  icon: 'language-outline' as const,
                  title: '4 Languages & Dark/Light Theme',
                  desc: 'Switch anytime between English, Français, Español, and العربية (RTL) with Dark or Light mode.',
                },
              ].map((item) => (
                <View
                  key={item.title}
                  style={[
                    styles.infoCard,
                    { backgroundColor: palette.surface, borderColor: palette.border, flexDirection: rowDir },
                  ]}
                >
                  <View style={[styles.iconBox, { backgroundColor: palette.accentSoft }]}>
                    <Ionicons name={item.icon} size={20} color={palette.accent} />
                  </View>
                  <View style={styles.cardCopy}>
                    <Text style={[styles.cardTitle, { color: palette.textPrimary, textAlign }]}>
                      {item.title}
                    </Text>
                    <Text style={[styles.cardDesc, { color: palette.textSecondary, textAlign }]}>
                      {item.desc}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {step === 3 && (
          <View style={styles.page}>
            <View style={[styles.heroBadge, { backgroundColor: palette.successSoft }]}>
              <Ionicons name="checkmark-done-circle" size={36} color={palette.success} />
            </View>
            <Text style={[styles.eyebrow, { color: palette.success }]}>READY TO BEGIN</Text>
            <Text style={[styles.title, { color: palette.textPrimary }]}>
              Sign In to Start Learning
            </Text>
            <Text style={[styles.lead, { color: palette.textSecondary }]}>
              Sign in with Google (Gmail) or your @gmail.com account to unlock Courses, Projects, MasterClasses, synced progress, notes, and certificates.
            </Text>

            <View
              style={[
                styles.thankCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={[styles.cardTitle, { color: palette.textPrimary, textAlign }]}>
                Important Notes for Students
              </Text>
              <View style={styles.bulletList}>
                {[
                  'Sign in once — your account stays logged in across restarts.',
                  'All videos stream via official embedded players (offline video downloading is disabled).',
                  'You can replay this guide anytime from Settings → Welcome Guide.',
                  'Need help? Visit Help Desk & Support directly from Settings.',
                ].map((line) => (
                  <View key={line} style={[styles.bulletRow, { flexDirection: rowDir }]}>
                    <Ionicons name="checkmark-circle" size={16} color={palette.success} />
                    <Text style={[styles.bulletText, { color: palette.textSecondary, textAlign }]}>
                      {line}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.creditRow}>
              <Text style={[styles.creditText, { color: palette.textMuted }]}>built by : </Text>
              <Pressable onPress={() => void openSafeExternalUrl('https://wolf1337.vercel.app/')}>
                <Text style={[styles.creditLink, { color: palette.accent }]}>ATLAS</Text>
              </Pressable>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Footer Controls */}
      <View
        style={[
          styles.footer,
          { backgroundColor: palette.surface, borderTopColor: palette.border },
        ]}
      >
        <View style={styles.dotsRow}>
          {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
            <View
              key={idx}
              style={[
                styles.dot,
                {
                  width: idx === step ? 24 : 8,
                  backgroundColor: idx === step ? palette.accent : palette.border,
                },
              ]}
            />
          ))}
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
              <Text style={[styles.secondaryBtnText, { color: palette.textPrimary }]}>Back</Text>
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
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>
              {isLast ? 'Get Started & Sign In' : 'Next'}
            </Text>
            <Ionicons
              name={isRtl ? 'arrow-back' : 'arrow-forward'}
              size={18}
              color={palette.accentText}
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
    paddingHorizontal: 20,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logo: { width: 128, height: 34 },
  skipText: { fontSize: 14, fontWeight: '600' },
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 24, paddingTop: 8 },
  page: { gap: 14, alignItems: 'center' },
  heroBadge: {
    width: 72,
    height: 72,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    textAlign: 'center',
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 32,
  },
  lead: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 340,
  },
  cardStack: { width: '100%', gap: 10, marginTop: 6 },
  infoCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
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
  cardCopy: { flex: 1, gap: 3 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  cardDesc: { fontSize: 13, lineHeight: 19 },
  thankCard: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    marginTop: 6,
  },
  bulletList: { gap: 10 },
  bulletRow: { alignItems: 'flex-start', gap: 8 },
  bulletText: { flex: 1, fontSize: 13, lineHeight: 19 },
  creditRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  creditText: { fontSize: 12 },
  creditLink: { fontSize: 12, fontWeight: '700' },
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 12,
  },
  dotsRow: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { height: 6, borderRadius: 3 },
  btnRow: { gap: 10, alignItems: 'center' },
  spacer: { flex: 0.45 },
  secondaryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '700' },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 12,
  },
  primaryBtnText: { fontSize: 15, fontWeight: '700' },
});
