import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GRADIENT, MOTION, RADIUS, type MobileThemePalette } from '../../config/theme.ts';

interface WelcomeHeroIllustrationProps {
  palette: MobileThemePalette;
  isRtl: boolean;
  reduceMotion: boolean;
  labels: {
    courses: string;
    projects: string;
    certificates: string;
  };
  /** Optional horizontal parallax translation driven by the pager scroll offset */
  parallaxX?: Animated.AnimatedInterpolation<number>;
}

/**
 * Screen 1 Hero Illustration:
 * Floating course, project, and certificate micro-cards orbiting a dimensional
 * graduation cap crest with a soft blue-to-violet glow inspired by the SKILLIQ mark.
 * Strictly animates compositor properties (transform, opacity) on the native driver.
 */
export function WelcomeHeroIllustration({
  palette,
  isRtl,
  reduceMotion,
  labels,
  parallaxX,
}: WelcomeHeroIllustrationProps) {
  const { width, height } = useWindowDimensions();
  const compact = height < 720 || width < 360;
  const stageSize = compact ? 204 : 240;
  const capSize = compact ? 84 : 98;

  const capFloat = useRef(new Animated.Value(0)).current;
  const cardAFloat = useRef(new Animated.Value(0)).current;
  const cardBFloat = useRef(new Animated.Value(0)).current;
  const cardCFloat = useRef(new Animated.Value(0)).current;
  const glowPulse = useRef(new Animated.Value(0.96)).current;
  const enterOpacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const enterScale = useRef(new Animated.Value(reduceMotion ? 1 : 0.92)).current;

  useEffect(() => {
    if (reduceMotion) {
      enterOpacity.setValue(1);
      enterScale.setValue(1);
      capFloat.setValue(0);
      cardAFloat.setValue(0);
      cardBFloat.setValue(0);
      cardCFloat.setValue(0);
      glowPulse.setValue(1);
      return;
    }

    const entrance = Animated.parallel([
      Animated.timing(enterOpacity, {
        toValue: 1,
        duration: MOTION.enterMax,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(enterScale, {
        toValue: 1,
        friction: 8,
        tension: 64,
        useNativeDriver: true,
      }),
    ]);

    const makeBob = (value: Animated.Value, delta: number, duration: number, delay = 0) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(value, {
            toValue: delta,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(value, {
            toValue: 0,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      );

    const loops = [
      makeBob(capFloat, -6, 2600),
      makeBob(cardAFloat, -8, 3000, 120),
      makeBob(cardBFloat, 7, 3300, 340),
      makeBob(cardCFloat, -5, 2900, 220),
      Animated.loop(
        Animated.sequence([
          Animated.timing(glowPulse, {
            toValue: 1.07,
            duration: 2800,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(glowPulse, {
            toValue: 0.96,
            duration: 2800,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      ),
    ];

    entrance.start();
    loops.forEach((loop) => loop.start());

    return () => {
      entrance.stop();
      loops.forEach((loop) => loop.stop());
    };
  }, [reduceMotion, enterOpacity, enterScale, capFloat, cardAFloat, cardBFloat, cardCFloat, glowPulse]);

  const cardShift = parallaxX
    ? Animated.multiply(parallaxX, 1.35)
    : undefined;
  const rowDir = isRtl ? 'row-reverse' : 'row';

  return (
    <Animated.View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${labels.courses}, ${labels.projects}, ${labels.certificates}`}
      style={[
        styles.stage,
        {
          width: Math.min(width - 48, 320),
          height: stageSize,
          opacity: enterOpacity,
          transform: [
            { scale: enterScale },
            ...(parallaxX ? [{ translateX: parallaxX }] : []),
          ],
        },
      ]}
    >
      {/* Layered soft radial gradient illusion from logo colors (#2563EB -> #7C3AED) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glowBlue,
          {
            width: stageSize * 0.88,
            height: stageSize * 0.88,
            borderRadius: stageSize * 0.44,
            backgroundColor: GRADIENT.start,
            transform: [{ scale: glowPulse }],
          },
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glowViolet,
          {
            width: stageSize * 0.62,
            height: stageSize * 0.62,
            borderRadius: stageSize * 0.31,
            backgroundColor: GRADIENT.end,
            [isRtl ? 'left' : 'right']: compact ? 28 : 34,
            transform: [{ scale: glowPulse }],
          },
        ]}
      />

      {/* Subtle architectural orbital rings */}
      <View
        pointerEvents="none"
        style={[
          styles.orbitOuter,
          {
            width: compact ? 186 : 218,
            height: compact ? 186 : 218,
            borderRadius: compact ? 93 : 109,
            borderColor: palette.border,
          },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.orbitInner,
          {
            width: compact ? 136 : 162,
            height: compact ? 136 : 162,
            borderRadius: compact ? 68 : 81,
            borderColor: 'rgba(59, 130, 246, 0.24)',
          },
        ]}
      />

      {/* Central Graduation Cap Crest */}
      <Animated.View
        style={[
          styles.capRim,
          {
            width: capSize + 10,
            height: capSize + 10,
            borderRadius: 34,
            backgroundColor: 'rgba(37, 99, 235, 0.14)',
            borderColor: 'rgba(124, 58, 237, 0.34)',
            transform: [{ translateY: capFloat }],
          },
        ]}
      >
        <View
          style={[
            styles.capCore,
            {
              width: capSize,
              height: capSize,
              borderRadius: 28,
              backgroundColor: palette.surface,
              borderColor: palette.borderStrong,
            },
          ]}
        >
          {/* Inner subtle top-tint reflecting logo gradient */}
          <View
            pointerEvents="none"
            style={[
              styles.capInnerTint,
              { backgroundColor: 'rgba(37, 99, 235, 0.12)' },
            ]}
          />
          <Ionicons
            name="school"
            size={compact ? 42 : 48}
            color={palette.accent}
          />
        </View>
      </Animated.View>

      {/* Floating Card 1: Courses (top-start) */}
      <Animated.View
        style={[
          styles.floatingCard,
          styles.cardCourses,
          {
            backgroundColor: palette.surface,
            borderColor: palette.borderStrong,
            top: compact ? 8 : 14,
            [isRtl ? 'right' : 'left']: 2,
            transform: [
              { translateY: cardAFloat },
              { rotate: isRtl ? '5deg' : '-5deg' },
              ...(cardShift ? [{ translateX: cardShift }] : []),
            ],
          },
        ]}
      >
        <View style={[styles.miniHeader, { flexDirection: rowDir }]}>
          <View style={[styles.miniIcon, { backgroundColor: 'rgba(59, 130, 246, 0.18)' }]}>
            <Ionicons name="play" size={11} color="#60A5FA" />
          </View>
          <Text
            numberOfLines={1}
            style={[
              styles.miniLabel,
              { color: palette.textPrimary, textAlign: isRtl ? 'right' : 'left' },
            ]}
          >
            {labels.courses}
          </Text>
        </View>
        <View style={[styles.miniTrack, { backgroundColor: palette.border }]}>
          <View
            style={[
              styles.miniTrackFill,
              {
                width: '68%',
                backgroundColor: palette.accent,
                alignSelf: isRtl ? 'flex-end' : 'flex-start',
              },
            ]}
          />
        </View>
      </Animated.View>

      {/* Floating Card 2: Projects (top-end) */}
      <Animated.View
        style={[
          styles.floatingCard,
          styles.cardProjects,
          {
            backgroundColor: palette.surface,
            borderColor: palette.borderStrong,
            top: compact ? 42 : 52,
            [isRtl ? 'left' : 'right']: 0,
            transform: [
              { translateY: cardBFloat },
              { rotate: isRtl ? '-5deg' : '5deg' },
              ...(cardShift ? [{ translateX: cardShift }] : []),
            ],
          },
        ]}
      >
        <View style={[styles.miniHeader, { flexDirection: rowDir }]}>
          <View style={[styles.miniIcon, { backgroundColor: 'rgba(124, 58, 237, 0.2)' }]}>
            <Ionicons name="folder-open" size={11} color="#A78BFA" />
          </View>
          <Text
            numberOfLines={1}
            style={[
              styles.miniLabel,
              { color: palette.textPrimary, textAlign: isRtl ? 'right' : 'left' },
            ]}
          >
            {labels.projects}
          </Text>
        </View>
        <View style={[styles.miniLines, { alignItems: isRtl ? 'flex-end' : 'flex-start' }]}>
          <View style={[styles.miniBar, { width: '82%', backgroundColor: 'rgba(168, 179, 199, 0.32)' }]} />
          <View style={[styles.miniBar, { width: '54%', backgroundColor: 'rgba(168, 179, 199, 0.18)' }]} />
        </View>
      </Animated.View>

      {/* Floating Card 3: Verified Certificate (bottom-start/center) */}
      <Animated.View
        style={[
          styles.floatingCard,
          styles.cardCert,
          {
            backgroundColor: palette.surface,
            borderColor: 'rgba(16, 185, 129, 0.32)',
            bottom: compact ? 8 : 12,
            [isRtl ? 'right' : 'left']: compact ? 22 : 34,
            flexDirection: rowDir,
            transform: [
              { translateY: cardCFloat },
              { rotate: isRtl ? '-2deg' : '2deg' },
              ...(cardShift ? [{ translateX: cardShift }] : []),
            ],
          },
        ]}
      >
        <View style={[styles.miniIcon, { backgroundColor: 'rgba(16, 185, 129, 0.18)' }]}>
          <Ionicons name="ribbon" size={13} color={palette.success} />
        </View>
        <View style={{ alignItems: isRtl ? 'flex-end' : 'flex-start', flexShrink: 1 }}>
          <Text
            numberOfLines={1}
            style={[
              styles.miniLabel,
              { color: palette.textPrimary, textAlign: isRtl ? 'right' : 'left' },
            ]}
          >
            {labels.certificates}
          </Text>
          <View style={[styles.miniCheckRow, { flexDirection: rowDir }]}>
            <Ionicons name="checkmark-circle" size={11} color={palette.success} />
            <View style={[styles.miniBarShort, { backgroundColor: 'rgba(16, 185, 129, 0.45)' }]} />
          </View>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  glowBlue: {
    position: 'absolute',
    opacity: 0.12,
  },
  glowViolet: {
    position: 'absolute',
    top: 24,
    opacity: 0.14,
  },
  orbitOuter: {
    position: 'absolute',
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  orbitInner: {
    position: 'absolute',
    borderWidth: 1,
  },
  capRim: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2563EB',
    shadowOpacity: 0.35,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  capCore: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  capInnerTint: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '46%',
  },
  floatingCard: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOpacity: 0.32,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  cardCourses: {
    width: 118,
    gap: 8,
  },
  cardProjects: {
    width: 114,
    gap: 7,
  },
  cardCert: {
    alignItems: 'center',
    gap: 9,
    paddingVertical: 9,
    paddingHorizontal: 12,
    maxWidth: 168,
  },
  miniHeader: {
    alignItems: 'center',
    gap: 6,
  },
  miniIcon: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniLabel: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  miniTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
    width: '100%',
  },
  miniTrackFill: {
    height: '100%',
    borderRadius: 3,
  },
  miniLines: {
    gap: 4,
    width: '100%',
  },
  miniBar: {
    height: 4,
    borderRadius: 2,
  },
  miniCheckRow: {
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  miniBarShort: {
    width: 34,
    height: 4,
    borderRadius: 2,
  },
});
