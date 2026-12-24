import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';

export interface CourseCelebrationData {
  courseTitle: string;
  awardedXp: number;
  certificateId?: string | null;
  newLevel: number;
  leveledUp: boolean;
  isProject?: boolean;
}

interface CourseCelebrationModalProps {
  data: CourseCelebrationData | null;
  onClose: () => void;
  onViewCertificates: () => void;
}

export function CourseCelebrationModal({
  data,
  onClose,
  onViewCertificates,
}: CourseCelebrationModalProps) {
  const { palette, isRtl, ms, t } = useMobileApp();
  const rowDir = isRtl ? 'row-reverse' : 'row';

  const scaleAnim = useRef(new Animated.Value(0.6)).current;
  const trophyBounce = useRef(new Animated.Value(0)).current;
  const ringPulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!data) return;
    scaleAnim.setValue(0.65);
    trophyBounce.setValue(0);
    ringPulse.setValue(0);

    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 6,
        tension: 70,
        useNativeDriver: true,
      }),
      Animated.loop(
        Animated.sequence([
          Animated.timing(trophyBounce, {
            toValue: -6,
            duration: 900,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(trophyBounce, {
            toValue: 0,
            duration: 900,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(ringPulse, {
            toValue: 1,
            duration: 1400,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(ringPulse, {
            toValue: 0,
            duration: 1400,
            easing: Easing.in(Easing.ease),
            useNativeDriver: true,
          }),
        ])
      ),
    ]).start();
  }, [data, ringPulse, scaleAnim, trophyBounce]);

  if (!data) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: palette.surface,
              borderColor: palette.accent,
              transform: [{ scale: scaleAnim }],
            },
          ]}
        >
          {/* Floating trophy emblem with animated halo */}
          <View style={styles.emblemStage}>
            <Animated.View
              style={[
                styles.haloRing,
                {
                  borderColor: palette.success,
                  opacity: ringPulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.85] }),
                  transform: [
                    {
                      scale: ringPulse.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.18] }),
                    },
                  ],
                },
              ]}
            />
            <Animated.View
              style={[
                styles.trophyCircle,
                {
                  backgroundColor: palette.successSoft,
                  borderColor: palette.success,
                  transform: [{ translateY: trophyBounce }],
                },
              ]}
            >
              <Ionicons name="trophy" size={38} color={palette.success} />
            </Animated.View>
          </View>

          {data.leveledUp && (
            <View style={[styles.levelUpPill, { backgroundColor: palette.accentSoft, borderColor: palette.accent }]}>
              <Ionicons name="sparkles" size={14} color={palette.accent} />
              <Text style={[styles.levelUpText, { color: palette.accent }]}>
                {ms.player.levelUpBadge(data.newLevel)}
              </Text>
            </View>
          )}

          <Text
            style={[
              styles.title,
              { color: palette.textPrimary },
              getMobileTextStyle(isRtl, { align: 'center', lineHeight: 30 }),
            ]}
          >
            {ms.player.congratsTitle}
          </Text>

          <Text
            style={[
              styles.subtitle,
              { color: palette.textSecondary },
              getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
            ]}
          >
            {ms.player.congratsSubtitle(data.courseTitle)}
          </Text>

          {/* Reward summary pills */}
          <View style={[styles.rewardRow, { flexDirection: rowDir }]}>
            <View style={[styles.rewardBox, { backgroundColor: palette.accentSoft, borderColor: palette.border }]}>
              <Ionicons name="flash" size={16} color={palette.accent} />
              <Text style={[styles.rewardValue, { color: palette.accent }]}>
                +{data.awardedXp} {t.common.xp}
              </Text>
            </View>
            <View style={[styles.rewardBox, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}>
              <Ionicons name="shield-checkmark" size={16} color={palette.success} />
              <Text style={[styles.rewardValue, { color: palette.textPrimary }]}>
                {t.common.level} {data.newLevel}
              </Text>
            </View>
          </View>

          {data.certificateId ? (
            <View
              style={[
                styles.certBox,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
            >
              <View style={[styles.certRow, { flexDirection: rowDir }]}>
                <Ionicons name="ribbon" size={18} color={palette.success} />
                <Text style={[styles.certLabel, { color: palette.textSecondary }]}>
                  {ms.player.certificateReady}
                </Text>
              </View>
              <Text style={[styles.certId, { color: palette.textPrimary }]}>
                {data.certificateId}
              </Text>
            </View>
          ) : null}

          <View style={[styles.btnRow, { flexDirection: rowDir }]}>
            <Pressable
              onPress={() => {
                onClose();
                onViewCertificates();
              }}
              style={[styles.secondaryBtn, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
            >
              <Text style={[styles.secondaryBtnText, { color: palette.textPrimary }]}>
                {ms.player.viewCertificates}
              </Text>
            </Pressable>
            <Pressable
              onPress={onClose}
              style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={styles.primaryBtnText}>{ms.player.keepLearning}</Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 1.5,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    gap: 12,
    elevation: 20,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
  },
  emblemStage: {
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  haloRing: {
    position: 'absolute',
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 2,
  },
  trophyCircle: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelUpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  levelUpText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.4 },
  title: { fontSize: 24, fontWeight: '900' },
  subtitle: { fontSize: 14, lineHeight: 20 },
  rewardRow: { width: '100%', gap: 10, marginTop: 4 },
  rewardBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  rewardValue: { fontSize: 14, fontWeight: '800' },
  certBox: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  certRow: { alignItems: 'center', gap: 6 },
  certLabel: { fontSize: 12, fontWeight: '700' },
  certId: { fontSize: 15, fontWeight: '800', letterSpacing: 0.6 },
  btnRow: { width: '100%', gap: 10, marginTop: 6 },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '700' },
  primaryBtn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
});
