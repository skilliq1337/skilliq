import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { MOTION, SPACE } from '../../config/theme.ts';

interface OnboardingProgressDotsProps {
  total: number;
  activeIndex: number;
  activeColor: string;
  inactiveColor: string;
  isRtl: boolean;
  reduceMotion?: boolean;
  onSelect: (index: number) => void;
}

function ProgressDot({
  active,
  activeColor,
  inactiveColor,
  reduceMotion,
  label,
  onPress,
}: {
  active: boolean;
  activeColor: string;
  inactiveColor: string;
  reduceMotion: boolean;
  label: string;
  onPress: () => void;
}) {
  const widthAnim = useRef(new Animated.Value(active ? 28 : 8)).current;
  const opacityAnim = useRef(new Animated.Value(active ? 1 : 0.45)).current;

  useEffect(() => {
    if (reduceMotion) {
      widthAnim.setValue(active ? 28 : 8);
      opacityAnim.setValue(active ? 1 : 0.45);
      return;
    }
    Animated.parallel([
      Animated.timing(widthAnim, {
        toValue: active ? 28 : 8,
        duration: MOTION.enter - 60,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.timing(opacityAnim, {
        toValue: active ? 1 : 0.45,
        duration: MOTION.fast + 50,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();
  }, [active, reduceMotion, widthAnim, opacityAnim]);

  return (
    <Pressable
      onPress={onPress}
      hitSlop={16}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={styles.touchZone}
    >
      <Animated.View
        style={[
          styles.dot,
          {
            width: widthAnim,
            opacity: opacityAnim,
            backgroundColor: active ? activeColor : inactiveColor,
          },
        ]}
      />
    </Pressable>
  );
}

/**
 * Single animated onboarding progress indicator (dots only).
 */
export function OnboardingProgressDots({
  total,
  activeIndex,
  activeColor,
  inactiveColor,
  isRtl,
  reduceMotion = false,
  onSelect,
}: OnboardingProgressDotsProps) {
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.row, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}
    >
      {Array.from({ length: total }).map((_, idx) => (
        <ProgressDot
          key={idx}
          active={idx === activeIndex}
          activeColor={activeColor}
          inactiveColor={inactiveColor}
          reduceMotion={reduceMotion}
          label={`Step ${idx + 1} of ${total}`}
          onPress={() => onSelect(idx)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACE.xs,
  },
  touchZone: {
    minWidth: 20,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
});
