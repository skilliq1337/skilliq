import React, { useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { MOTION, RADIUS, TOUCH } from '../../config/theme.ts';

interface ScaleButtonProps {
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'link';
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  reduceMotion?: boolean;
  testID?: string;
  hitSlop?: number;
  children: React.ReactNode;
}

/**
 * Tactile 56dp-friendly pressable with smooth 0.97 press-scale feedback
 * running strictly on the native compositor driver.
 */
export function ScaleButton({
  onPress,
  disabled,
  accessibilityLabel,
  accessibilityRole = 'button',
  style,
  containerStyle,
  reduceMotion = false,
  testID,
  hitSlop,
  children,
}: ScaleButtonProps) {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (toValue: number) => {
    if (reduceMotion) {
      scale.setValue(toValue);
      return;
    }
    Animated.spring(scale, {
      toValue,
      friction: 7,
      tension: 180,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Animated.View style={[{ transform: [{ scale }] }, containerStyle]}>
      <Pressable
        testID={testID}
        disabled={disabled}
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: Boolean(disabled) }}
        hitSlop={hitSlop}
        onPress={onPress}
        onPressIn={() => {
          if (!disabled) animateTo(MOTION.pressScale);
        }}
        onPressOut={() => {
          animateTo(1);
        }}
        style={[styles.base, disabled && styles.disabled, style]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: TOUCH.minTarget,
    borderRadius: RADIUS.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.6,
  },
});
