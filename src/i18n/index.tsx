import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { AppLanguage } from '../shared/types.ts';
import type { TranslationDictionary } from './types.ts';
import { en } from './en.ts';
import { fr } from './fr.ts';
import { es } from './es.ts';
import { ar } from './ar.ts';

const DICTIONARIES: Record<AppLanguage, TranslationDictionary> = { en, fr, es, ar };
const STORAGE_KEY = 'skilliq_language';

interface I18nContextValue {
  language: AppLanguage;
  dir: 'ltr' | 'rtl';
  isRtl: boolean;
  t: TranslationDictionary;
  setLanguage: (lang: AppLanguage) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function getDirectionForLanguage(lang: AppLanguage): 'ltr' | 'rtl' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

function matchSupportedLanguage(locale: string | undefined | null): AppLanguage | null {
  if (!locale) return null;
  const normalized = locale.toLowerCase().trim();
  const base = normalized.split(/[-_]/)[0];
  if (base === 'en' || base === 'fr' || base === 'es' || base === 'ar') {
    return base;
  }
  return null;
}

export function detectInitialLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as AppLanguage | null;
    if (saved && saved in DICTIONARIES) return saved;
  } catch {
    // ignore storage failure
  }

  if (typeof navigator !== 'undefined') {
    const candidates = Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language];
    for (const candidate of candidates) {
      const matched = matchSupportedLanguage(candidate);
      if (matched) return matched;
    }
  }

  return 'en';
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(detectInitialLanguage);

  const dir = getDirectionForLanguage(language);
  const isRtl = dir === 'rtl';

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // ignore storage failure
    }
  }, [language, dir]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue && e.newValue in DICTIONARIES) {
        setLanguageState(e.newValue as AppLanguage);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      dir,
      isRtl,
      t: DICTIONARIES[language],
      setLanguage: (lang) => setLanguageState(lang),
    }),
    [language, dir, isRtl]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
