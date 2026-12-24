import { Ionicons } from '@expo/vector-icons';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';

export type NotificationTone = 'success' | 'error' | 'info' | 'warning';

export interface ToastInput {
  tone?: NotificationTone;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

export interface ConfirmInput {
  tone?: NotificationTone;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  hideCancel?: boolean;
  onConfirm?: () => void;
}

interface MobileNotifyContextValue {
  showToast: (input: ToastInput) => void;
  showConfirm: (input: ConfirmInput) => void;
}

const MobileNotifyContext = createContext<MobileNotifyContextValue | null>(null);

function getToneVisuals(
  tone: NotificationTone,
  palette: ReturnType<typeof useMobileApp>['palette']
) {
  switch (tone) {
    case 'success':
      return {
        color: palette.success,
        bg: palette.successSoft,
        icon: 'checkmark-circle' as const,
      };
    case 'error':
      return {
        color: palette.error,
        bg: palette.errorSoft,
        icon: 'alert-circle' as const,
      };
    case 'warning':
      return {
        color: palette.warning,
        bg: palette.warningSoft,
        icon: 'warning' as const,
      };
    default:
      return {
        color: palette.accent,
        bg: palette.accentSoft,
        icon: 'notifications' as const,
      };
  }
}

export function MobileNotificationHost({ children }: { children: React.ReactNode }) {
  const { palette, isRtl, ms } = useMobileApp();
  const insets = useSafeAreaInsets();
  const rowDir = isRtl ? 'row-reverse' : 'row';

  const [toast, setToast] = useState<(ToastInput & { id: number }) | null>(null);
  const [dialog, setDialog] = useState<ConfirmInput | null>(null);

  const slideAnim = useRef(new Animated.Value(-140)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(1)).current;
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismissToast = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: -140,
        duration: 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(() => setToast(null));
  }, [opacityAnim, slideAnim]);

  const showToast = useCallback(
    (input: ToastInput) => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      const duration = input.durationMs ?? 4200;
      setToast({ ...input, id: Date.now() });
      slideAnim.setValue(-120);
      opacityAnim.setValue(0);
      progressAnim.setValue(1);

      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 0,
          friction: 7,
          tension: 65,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();

      Animated.timing(progressAnim, {
        toValue: 0,
        duration,
        easing: Easing.linear,
        useNativeDriver: false,
      }).start();

      hideTimerRef.current = setTimeout(() => {
        dismissToast();
      }, duration);
    },
    [dismissToast, opacityAnim, progressAnim, slideAnim]
  );

  const showConfirm = useCallback((input: ConfirmInput) => {
    setDialog(input);
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  const ctxValue = useMemo<MobileNotifyContextValue>(
    () => ({ showToast, showConfirm }),
    [showToast, showConfirm]
  );

  const toastTone = getToneVisuals(toast?.tone ?? 'info', palette);
  const dialogTone = getToneVisuals(dialog?.tone ?? 'info', palette);

  return (
    <MobileNotifyContext.Provider value={ctxValue}>
      <View style={styles.root}>
        {children}

        {/* Modern Floating Toast Banner */}
        {toast && (
          <Animated.View
            style={[
              styles.toastWrap,
              {
                top: Math.max(insets.top, 10) + 6,
                opacity: opacityAnim,
                transform: [{ translateY: slideAnim }],
              },
            ]}
          >
            <View
              style={[
                styles.toastCard,
                {
                  backgroundColor: palette.surfaceElevated,
                  borderColor: toastTone.color,
                },
              ]}
            >
              <View style={[styles.toastRow, { flexDirection: rowDir }]}>
                <View style={[styles.toastIconBox, { backgroundColor: toastTone.bg }]}>
                  <Ionicons name={toastTone.icon} size={20} color={toastTone.color} />
                </View>

                <View style={styles.toastCopy}>
                  <Text
                    style={[
                      styles.toastTitle,
                      { color: palette.textPrimary },
                      getMobileTextStyle(isRtl),
                    ]}
                    numberOfLines={1}
                  >
                    {toast.title}
                  </Text>
                  {toast.message ? (
                    <Text
                      style={[
                        styles.toastMsg,
                        { color: palette.textSecondary },
                        getMobileTextStyle(isRtl, { lineHeight: 17 }),
                      ]}
                      numberOfLines={3}
                    >
                      {toast.message}
                    </Text>
                  ) : null}
                  {toast.actionLabel && toast.onAction ? (
                    <Pressable
                      onPress={() => {
                        const fn = toast.onAction;
                        dismissToast();
                        fn?.();
                      }}
                      style={[
                        styles.toastActionBtn,
                        {
                          backgroundColor: toastTone.bg,
                          alignSelf: isRtl ? 'flex-end' : 'flex-start',
                        },
                      ]}
                    >
                      <Text style={[styles.toastActionText, { color: toastTone.color }]}>
                        {toast.actionLabel}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                <Pressable onPress={dismissToast} hitSlop={10} style={styles.toastClose}>
                  <Ionicons name="close" size={18} color={palette.textMuted} />
                </Pressable>
              </View>

              <View style={[styles.progressTrack, { backgroundColor: palette.border }]}>
                <Animated.View
                  style={[
                    styles.progressFill,
                    {
                      backgroundColor: toastTone.color,
                      width: progressAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: ['0%', '100%'],
                      }),
                    },
                  ]}
                />
              </View>
            </View>
          </Animated.View>
        )}

        {/* Modern In-App Modal Dialog (replaces raw Alert.alert) */}
        <Modal
          visible={Boolean(dialog)}
          transparent
          animationType="fade"
          onRequestClose={() => setDialog(null)}
        >
          <View style={styles.modalBackdrop}>
            <View
              style={[
                styles.modalCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              <View style={[styles.modalIconWrap, { backgroundColor: dialogTone.bg }]}>
                <Ionicons name={dialogTone.icon} size={28} color={dialogTone.color} />
              </View>

              <Text
                style={[
                  styles.modalTitle,
                  { color: palette.textPrimary },
                  getMobileTextStyle(isRtl, { align: 'center', lineHeight: 24 }),
                ]}
              >
                {dialog?.title}
              </Text>
              <Text
                style={[
                  styles.modalMsg,
                  { color: palette.textSecondary },
                  getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
                ]}
              >
                {dialog?.message}
              </Text>

              <View style={[styles.modalActions, { flexDirection: rowDir }]}>
                {!dialog?.hideCancel && (
                  <Pressable
                    onPress={() => setDialog(null)}
                    style={[
                      styles.modalBtn,
                      {
                        backgroundColor: palette.surfaceElevated,
                        borderColor: palette.border,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <Text style={[styles.modalBtnText, { color: palette.textPrimary }]}>
                      {dialog?.cancelLabel || ms.common.cancel}
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => {
                    const cb = dialog?.onConfirm;
                    setDialog(null);
                    cb?.();
                  }}
                  style={[
                    styles.modalBtn,
                    {
                      backgroundColor: dialog?.destructive ? palette.error : palette.accent,
                    },
                  ]}
                >
                  <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>
                    {dialog?.confirmLabel || ms.common.ok}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </MobileNotifyContext.Provider>
  );
}

export function useMobileNotify(): MobileNotifyContextValue {
  const ctx = useContext(MobileNotifyContext);
  if (!ctx) throw new Error('useMobileNotify must be used inside MobileNotificationHost');
  return ctx;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  toastWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 9999,
  },
  toastCard: {
    borderWidth: 1,
    borderRadius: 16,
    overflow: 'hidden',
    elevation: 10,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  toastRow: {
    alignItems: 'flex-start',
    padding: 13,
    gap: 11,
  },
  toastIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastCopy: { flex: 1, gap: 3 },
  toastTitle: { fontSize: 14, fontWeight: '800' },
  toastMsg: { fontSize: 12.5, lineHeight: 17 },
  toastActionBtn: {
    marginTop: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  toastActionText: { fontSize: 12, fontWeight: '800' },
  toastClose: { padding: 2 },
  progressTrack: { height: 2.5, width: '100%' },
  progressFill: { height: '100%' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.74)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    borderWidth: 1,
    borderRadius: 22,
    padding: 22,
    alignItems: 'center',
    gap: 12,
    elevation: 16,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
  },
  modalIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  modalMsg: { fontSize: 13.5, lineHeight: 20 },
  modalActions: {
    width: '100%',
    gap: 10,
    marginTop: 8,
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnText: { fontSize: 14, fontWeight: '700' },
});
