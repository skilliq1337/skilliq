import React from 'react';
import { ExternalLink } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';

export const TRUSTPILOT_REVIEW_URL = 'https://www.trustpilot.com/review/skilliq1337.online';

function TrustpilotStarMark({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const boxClass = size === 'md' ? 'w-5 h-5' : 'w-4 h-4';
  return (
    <span
      aria-hidden="true"
      className={`${boxClass} inline-flex items-center justify-center bg-[#00B67A] text-white shrink-0 rounded-[3px]`}
    >
      <svg viewBox="0 0 24 24" className="w-[72%] h-[72%] fill-current" focusable="false">
        <path d="M12 1.8l2.92 6.82 7.38.63-5.6 4.86 1.68 7.19L12 17.5l-6.38 3.8 1.68-7.19-5.6-4.86 7.38-.63L12 1.8z" />
      </svg>
    </span>
  );
}

interface TrustpilotBadgeProps {
  variant?: 'compact' | 'banner';
  className?: string;
}

export function TrustpilotBadge({ variant = 'compact', className = '' }: TrustpilotBadgeProps) {
  const { t } = useI18n();

  if (variant === 'banner') {
    return (
      <section
        aria-label={t.publicPages.trustpilotTitle}
        className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${className}`}
      >
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <TrustpilotStarMark size="sm" />
            <span>Trustpilot</span>
          </div>
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            {t.publicPages.trustpilotTitle}
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            {t.publicPages.trustpilotSubtitle}
          </p>
        </div>

        <a
          href={TRUSTPILOT_REVIEW_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="h-10 px-4 rounded-xl border border-[#00B67A]/40 dark:border-[#00B67A]/50 bg-[#00B67A]/10 hover:bg-[#00B67A]/18 text-slate-900 dark:text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00B67A]"
        >
          <TrustpilotStarMark size="sm" />
          <span>{t.publicPages.trustpilotCta}</span>
          <ExternalLink className="w-3.5 h-3.5 opacity-70 shrink-0" />
        </a>
      </section>
    );
  }

  return (
    <a
      href={TRUSTPILOT_REVIEW_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${t.publicPages.trustpilotCta} (Trustpilot)`}
      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#00B67A] dark:hover:border-[#00B67A] hover:bg-[#00B67A]/5 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00B67A] ${className}`}
    >
      <TrustpilotStarMark size="sm" />
      <span className="whitespace-nowrap">{t.publicPages.trustpilotCta}</span>
      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
        ·
      </span>
      <span className="font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
        Trustpilot
      </span>
      <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
    </a>
  );
}
