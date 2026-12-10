export type MobileThemeMode = 'light' | 'dark';
export type MobileLanguageCode = 'en' | 'fr' | 'es' | 'ar';

export interface MobileThemePalette {
  background: string;
  surface: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  success: string;
  warning: string;
  error: string;
}

export const MOBILE_THEME_PALETTES: Record<MobileThemeMode, MobileThemePalette> = {
  light: {
    background: '#F8FAFC',
    surface: '#FFFFFF',
    border: '#E2E8F0',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    accent: '#2563EB',
    success: '#059669',
    warning: '#D97706',
    error: '#DC2626',
  },
  dark: {
    background: '#060913',
    surface: '#0B1120',
    border: '#1E293B',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    accent: '#3B82F6',
    success: '#10B981',
    warning: '#F59E0B',
    error: '#EF4444',
  },
};

export function isRtlLanguage(language: MobileLanguageCode): boolean {
  return language === 'ar';
}

export function resolveMobileLayoutDirection(language: MobileLanguageCode): 'rtl' | 'ltr' {
  return isRtlLanguage(language) ? 'rtl' : 'ltr';
}
