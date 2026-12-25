import type { TextStyle } from 'react-native';

export type MobileThemeMode = 'light' | 'dark';
export type MobileLanguageCode = 'en' | 'fr' | 'es' | 'ar';

export interface MobileThemePalette {
  background: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentStart: string;
  accentEnd: string;
  accentSoft: string;
  accentText: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  error: string;
  errorSoft: string;
  tabBar: string;
  inputBg: string;
}

/**
 * Central SKILLIQ Mobile Design System Tokens
 * - 8dp spacing grid, 24dp screen padding, 20dp card radius
 * - 56dp primary buttons, 48dp minimum touch targets
 * - Dark theme matches the SKILLIQ logo gradient (#2563EB -> #7C3AED)
 */
export const SPACE = {
  xxs: 4,
  xs: 8,
  sm: 16,
  md: 24,
  lg: 32,
  xl: 40,
  xxl: 48,
} as const;

export const RADIUS = {
  sm: 12,
  md: 16,
  card: 20,
  button: 16,
  pill: 999,
} as const;

export const TOUCH = {
  minTarget: 48,
  buttonHeight: 56,
} as const;

export const GRADIENT = {
  start: '#2563EB',
  end: '#7C3AED',
} as const;

export const MOTION = {
  fast: 150,
  enter: 320,
  enterMax: 400,
  stagger: 70,
  pressScale: 0.97,
  floatDuration: 2600,
} as const;

/**
 * Configured typography family tokens.
 * Note: Android falls back cleanly to system sans / Noto Sans Arabic
 * until Plus Jakarta Sans & IBM Plex Sans Arabic TTFs are bundled with expo-font.
 */
export const FONT_FAMILIES = {
  latin: {
    regular: 'PlusJakartaSans-Regular',
    semibold: 'PlusJakartaSans-SemiBold',
    bold: 'PlusJakartaSans-Bold',
  },
  arabic: {
    regular: 'IBMPlexSansArabic-Regular',
    semibold: 'IBMPlexSansArabic-SemiBold',
    bold: 'IBMPlexSansArabic-Bold',
  },
} as const;

export const TYPE_SCALE = {
  title: { fontSize: 30, lineHeight: 36, fontWeight: '700' as const, letterSpacing: -0.6 },
  subtitle: { fontSize: 16, lineHeight: 24, fontWeight: '400' as const, letterSpacing: 0 },
  cardTitle: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const, letterSpacing: -0.2 },
  body: { fontSize: 14, lineHeight: 20, fontWeight: '400' as const, letterSpacing: 0 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '600' as const, letterSpacing: 0.2 },
} as const;

export type TypeVariant = keyof typeof TYPE_SCALE;

export function getTypographyStyle(
  variant: TypeVariant,
  isRtl: boolean,
  options?: { align?: 'left' | 'right' | 'center'; weight?: 'regular' | 'semibold' | 'bold' }
): TextStyle {
  const token = TYPE_SCALE[variant];
  const align = options?.align === 'center' ? 'center' : isRtl ? 'right' : options?.align ?? 'left';
  const weightKey =
    options?.weight ??
    (token.fontWeight === '700' ? 'bold' : token.fontWeight === '600' ? 'semibold' : 'regular');
  const lineHeight = isRtl ? Math.round(token.lineHeight * 1.18) : token.lineHeight;
  const letterSpacing = isRtl ? 0 : token.letterSpacing;
  const fontFamily = isRtl ? FONT_FAMILIES.arabic[weightKey] : FONT_FAMILIES.latin[weightKey];

  return {
    fontSize: token.fontSize,
    lineHeight,
    fontWeight: weightKey === 'bold' ? '700' : weightKey === 'semibold' ? '600' : '400',
    letterSpacing,
    textAlign: align,
    writingDirection: isRtl ? 'rtl' : 'ltr',
    // Keep system fallback safe without crashing when custom font files aren't linked natively yet
    ...(fontFamily ? {} : {}),
  };
}

export const MOBILE_THEME_PALETTES: Record<MobileThemeMode, MobileThemePalette> = {
  light: {
    background: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceElevated: '#F1F5F9',
    border: 'rgba(15, 23, 42, 0.08)',
    borderStrong: 'rgba(15, 23, 42, 0.16)',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    accent: '#3B82F6',
    accentStart: '#2563EB',
    accentEnd: '#7C3AED',
    accentSoft: 'rgba(59, 130, 246, 0.12)',
    accentText: '#FFFFFF',
    success: '#059669',
    successSoft: 'rgba(5, 150, 105, 0.12)',
    warning: '#D97706',
    warningSoft: '#FEF3C7',
    error: '#DC2626',
    errorSoft: '#FEE2E2',
    tabBar: '#FFFFFF',
    inputBg: '#F1F5F9',
  },
  dark: {
    background: '#070A14',
    surface: '#101627',
    surfaceElevated: '#161F36',
    border: 'rgba(255, 255, 255, 0.08)',
    borderStrong: 'rgba(255, 255, 255, 0.14)',
    textPrimary: '#F8FAFC',
    textSecondary: '#A8B3C7',
    textMuted: '#7C8BA1',
    accent: '#3B82F6',
    accentStart: '#2563EB',
    accentEnd: '#7C3AED',
    accentSoft: 'rgba(59, 130, 246, 0.14)',
    accentText: '#FFFFFF',
    success: '#10B981',
    successSoft: 'rgba(16, 185, 129, 0.14)',
    warning: '#F59E0B',
    warningSoft: '#451A03',
    error: '#EF4444',
    errorSoft: '#450A0A',
    tabBar: '#0B1020',
    inputBg: '#101627',
  },
};

export function isRtlLanguage(language: MobileLanguageCode): boolean {
  return language === 'ar';
}

export function resolveMobileLayoutDirection(language: MobileLanguageCode): 'rtl' | 'ltr' {
  return isRtlLanguage(language) ? 'rtl' : 'ltr';
}
