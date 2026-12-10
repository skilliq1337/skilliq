import React from 'react';
import { useI18n } from '../../i18n/index.tsx';
import { BrandLogo } from './BrandLogo.tsx';

export function AppBootLoader() {
  const { t } = useI18n();

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={t.common.loading}
      className="relative min-h-[100dvh] w-full overflow-hidden bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center px-6 py-10 select-none"
    >
      {/* Subtle ambient light field */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(37,99,235,0.09),transparent_58%)] dark:bg-[radial-gradient(circle_at_center,rgba(59,130,246,0.16),transparent_58%)]"
      />

      <div className="relative z-10 flex flex-col items-center">
        {/* Logo as the integrated centerpiece of the reload motion */}
        <div className="relative px-3 py-2 overflow-hidden rounded-xl animate-boot-logo">
          <BrandLogo className="h-11 sm:h-14 w-auto relative z-10" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/2 bg-gradient-to-r from-transparent via-white/75 dark:via-blue-300/25 to-transparent animate-boot-sheen z-20"
          />
        </div>

        {/* Hairline loading sweep synced tightly underneath the logo */}
        <div
          aria-hidden="true"
          className="mt-4 w-36 sm:w-44 h-[3px] rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden"
        >
          <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-blue-600 via-indigo-500 to-blue-600 dark:from-blue-500 dark:via-indigo-400 dark:to-blue-500 animate-boot-sweep" />
        </div>

        <span className="sr-only">{t.common.loading}</span>
      </div>
    </div>
  );
}
