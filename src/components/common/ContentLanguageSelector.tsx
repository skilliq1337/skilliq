import React from 'react';
import { Check, Languages } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import {
  normalizeContentLanguages,
  toggleContentLanguageSelection,
} from '../../shared/learning.ts';
import { CountryFlag, LANGUAGE_OPTIONS } from './LanguageFlag.tsx';
import type { AppLanguage } from '../../shared/types.ts';

interface ContentLanguageSelectorProps {
  value?: AppLanguage[];
  onChange?: (next: AppLanguage[]) => void;
  variant?: 'card' | 'compact';
  showHint?: boolean;
  className?: string;
}

export function ContentLanguageSelector({
  value,
  onChange,
  variant = 'card',
  showHint = true,
  className = '',
}: ContentLanguageSelectorProps) {
  const { t } = useI18n();
  const { contentLanguages, setContentLanguages } = useAuth();

  const activeLanguages = normalizeContentLanguages(
    value !== undefined ? value : contentLanguages
  );
  const isAllSelected = activeLanguages.length === 0;

  const commitChange = (next: AppLanguage[]) => {
    const normalized = normalizeContentLanguages(next);
    if (onChange) {
      onChange(normalized);
    } else {
      void setContentLanguages(normalized);
    }
  };

  const handleToggleLanguage = (code: AppLanguage) => {
    commitChange(toggleContentLanguageSelection(activeLanguages, code));
  };

  const renderButtons = (compactMode: boolean) => {
    if (compactMode) {
      return (
        <div
          role="group"
          aria-label={t.settingsExt.contentLanguageLabel}
          className="grid grid-cols-4 sm:flex sm:flex-nowrap sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto shrink-0"
        >
          <button
            type="button"
            aria-pressed={isAllSelected}
            onClick={() => commitChange([])}
            className={`col-span-4 sm:col-span-1 h-9 sm:h-8 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              isAllSelected
                ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            <span>{t.settingsExt.contentLanguageAll}</span>
            {isAllSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
          </button>

          {LANGUAGE_OPTIONS.map((opt) => {
            const selected = activeLanguages.includes(opt.code);
            return (
              <button
                key={opt.code}
                type="button"
                aria-pressed={selected}
                onClick={() => handleToggleLanguage(opt.code)}
                className={`h-9 sm:h-8 px-2.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  selected
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold ring-1 ring-blue-600/20'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <CountryFlag code={opt.code} />
                <span className="font-mono font-semibold">{opt.short}</span>
                {selected && (
                  <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      );
    }

    return (
      <div
        role="group"
        aria-label={t.settingsExt.contentLanguageLabel}
        className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2"
      >
        <button
          type="button"
          aria-pressed={isAllSelected}
          onClick={() => commitChange([])}
          className={`col-span-2 sm:col-span-1 h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            isAllSelected
              ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
          }`}
        >
          <span>{t.settingsExt.contentLanguageAll}</span>
          {isAllSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
        </button>

        {LANGUAGE_OPTIONS.map((opt) => {
          const selected = activeLanguages.includes(opt.code);
          return (
            <button
              key={opt.code}
              type="button"
              aria-pressed={selected}
              onClick={() => handleToggleLanguage(opt.code)}
              className={`h-9 px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                selected
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold ring-1 ring-blue-600/20'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <CountryFlag code={opt.code} />
              <span className="font-mono font-semibold">{opt.short}</span>
              <span>{opt.label}</span>
              {selected && (
                <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              )}
            </button>
          );
        })}
      </div>
    );
  };

  if (variant === 'compact') {
    return (
      <div
        className={`flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 p-3.5 sm:px-4 sm:py-3.5 ${className}`}
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1 text-start">
          <span className="w-8 h-8 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 inline-flex items-center justify-center shrink-0 mt-0.5">
            <Languages className="w-4 h-4" />
          </span>
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.settingsExt.contentLanguageLabel}
            </p>
            {showHint && (
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.settingsExt.contentLanguageHint}
              </p>
            )}
          </div>
        </div>
        {renderButtons(true)}
      </div>
    );
  }

  return (
    <div
      className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0 text-start">
          <span className="w-8 h-8 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 inline-flex items-center justify-center shrink-0 mt-0.5">
            <Languages className="w-4 h-4" />
          </span>
          <div className="space-y-0.5 min-w-0">
            <h2 className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
              {t.settingsExt.contentLanguageLabel}
            </h2>
            {showHint && (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t.settingsExt.contentLanguageHint}
              </p>
            )}
          </div>
        </div>
      </div>

      {renderButtons(false)}
    </div>
  );
}
