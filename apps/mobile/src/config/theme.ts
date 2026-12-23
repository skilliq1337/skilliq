export type MobileThemeMode = 'light' | 'dark';
export type MobileLanguageCode = 'en' | 'fr' | 'es' | 'ar';

export interface MobileThemePalette {
  background: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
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

export const MOBILE_THEME_PALETTES: Record<MobileThemeMode, MobileThemePalette> = {
  light: {
    background: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceElevated: '#F1F5F9',
    border: '#E2E8F0',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    accent: '#2563EB',
    accentSoft: '#DBEAFE',
    accentText: '#FFFFFF',
    success: '#059669',
    successSoft: '#D1FAE5',
    warning: '#D97706',
    warningSoft: '#FEF3C7',
    error: '#DC2626',
    errorSoft: '#FEE2E2',
    tabBar: '#FFFFFF',
    inputBg: '#F1F5F9',
  },
  dark: {
    background: '#060913',
    surface: '#0B1120',
    surfaceElevated: '#131C31',
    border: '#1E293B',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    textMuted: '#64748B',
    accent: '#3B82F6',
    accentSoft: '#172554',
    accentText: '#FFFFFF',
    success: '#10B981',
    successSoft: '#064E3B',
    warning: '#F59E0B',
    warningSoft: '#451A03',
    error: '#EF4444',
    errorSoft: '#450A0A',
    tabBar: '#0B1120',
    inputBg: '#131C31',
  },
};

export function isRtlLanguage(language: MobileLanguageCode): boolean {
  return language === 'ar';
}

export function resolveMobileLayoutDirection(language: MobileLanguageCode): 'rtl' | 'ltr' {
  return isRtlLanguage(language) ? 'rtl' : 'ltr';
}
