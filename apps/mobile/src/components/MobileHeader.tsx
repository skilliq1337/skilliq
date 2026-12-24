import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useMobileApp } from '../context/MobileAppContext.tsx';

export interface MobileHeaderProps {
  onOpenMyLearning?: () => void;
  onOpenCommunity?: () => void;
  onOpenProfile?: () => void;
  onOpenAuth?: () => void;
}

export function MobileHeader({
  onOpenMyLearning,
  onOpenCommunity,
  onOpenProfile,
  onOpenAuth,
}: MobileHeaderProps) {
  const { palette, theme, isRtl, isOnline, user, profile, ms } = useMobileApp();
  const rowDir = isRtl ? 'row-reverse' : 'row';
  const initial = (profile?.fullName || user?.displayName || user?.email || 'S')
    .charAt(0)
    .toUpperCase();

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: palette.surface,
          borderBottomColor: palette.border,
          flexDirection: rowDir,
        },
      ]}
    >
      <Image
        source={
          theme === 'dark'
            ? require('../../assets/logo_dark.png')
            : require('../../assets/logo_light.png')
        }
        style={styles.logo}
        resizeMode="contain"
      />

      <View style={[styles.actions, { flexDirection: rowDir }]}>
        {!isOnline && (
          <View style={[styles.offlineBadge, { backgroundColor: palette.warningSoft }]}>
            <Ionicons name="cloud-offline-outline" size={14} color={palette.warning} />
          </View>
        )}

        {onOpenMyLearning && (
          <Pressable
            onPress={onOpenMyLearning}
            accessibilityLabel={ms.settings.myLearningTitle}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
            hitSlop={6}
          >
            <Ionicons name="school-outline" size={18} color={palette.textPrimary} />
          </Pressable>
        )}

        {onOpenCommunity && (
          <Pressable
            onPress={onOpenCommunity}
            accessibilityLabel={ms.settings.communityTitle}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
            ]}
            hitSlop={6}
          >
            <Ionicons name="chatbubbles-outline" size={18} color={palette.textPrimary} />
          </Pressable>
        )}

        {user ? (
          <Pressable
            onPress={onOpenProfile}
            accessibilityLabel={ms.tabs.profile}
            style={[
              styles.avatarBtn,
              { backgroundColor: palette.accentSoft, borderColor: palette.accent },
            ]}
            hitSlop={6}
          >
            <Text style={[styles.avatarText, { color: palette.accent }]}>{initial}</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={onOpenAuth}
            style={[styles.signInBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.signInText, { color: palette.accentText }]}>
              {ms.common.signIn}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 54,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logo: { width: 112, height: 30 },
  actions: { alignItems: 'center', gap: 8 },
  offlineBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 13, fontWeight: '800' },
  signInBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  signInText: { fontSize: 12, fontWeight: '700' },
});
