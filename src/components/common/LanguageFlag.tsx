import React from 'react';
import type { AppLanguage } from '../../shared/types.ts';

export const LANGUAGE_OPTIONS: Array<{
  code: AppLanguage;
  short: string;
  label: string;
  region: string;
}> = [
  { code: 'en', short: 'EN', label: 'English', region: 'USA' },
  { code: 'fr', short: 'FR', label: 'Français', region: 'France' },
  { code: 'es', short: 'ES', label: 'Español', region: 'España' },
  { code: 'ar', short: 'AR', label: 'العربية', region: 'المغرب' },
];

export function CountryFlag({ code }: { code: AppLanguage }) {
  if (code === 'en') {
    return (
      <svg
        viewBox="0 0 24 16"
        className="w-5 h-3.5 rounded-[2px] shrink-0 border border-black/10 dark:border-white/10"
        aria-hidden="true"
      >
        <rect width="24" height="16" fill="#FFFFFF" />
        <rect y="0" width="24" height="1.23" fill="#B22234" />
        <rect y="2.46" width="24" height="1.23" fill="#B22234" />
        <rect y="4.92" width="24" height="1.23" fill="#B22234" />
        <rect y="7.38" width="24" height="1.23" fill="#B22234" />
        <rect y="9.84" width="24" height="1.23" fill="#B22234" />
        <rect y="12.3" width="24" height="1.23" fill="#B22234" />
        <rect y="14.76" width="24" height="1.24" fill="#B22234" />
        <rect width="10.5" height="8.6" fill="#3C3B6E" />
        <circle cx="2.2" cy="2" r="0.55" fill="#FFFFFF" />
        <circle cx="5.2" cy="2" r="0.55" fill="#FFFFFF" />
        <circle cx="8.2" cy="2" r="0.55" fill="#FFFFFF" />
        <circle cx="3.7" cy="4.3" r="0.55" fill="#FFFFFF" />
        <circle cx="6.7" cy="4.3" r="0.55" fill="#FFFFFF" />
        <circle cx="2.2" cy="6.6" r="0.55" fill="#FFFFFF" />
        <circle cx="5.2" cy="6.6" r="0.55" fill="#FFFFFF" />
        <circle cx="8.2" cy="6.6" r="0.55" fill="#FFFFFF" />
      </svg>
    );
  }
  if (code === 'fr') {
    return (
      <svg
        viewBox="0 0 24 16"
        className="w-5 h-3.5 rounded-[2px] shrink-0 border border-black/10 dark:border-white/10"
        aria-hidden="true"
      >
        <rect width="8" height="16" x="0" fill="#0055A4" />
        <rect width="8" height="16" x="8" fill="#FFFFFF" />
        <rect width="8" height="16" x="16" fill="#EF4135" />
      </svg>
    );
  }
  if (code === 'es') {
    return (
      <svg
        viewBox="0 0 24 16"
        className="w-5 h-3.5 rounded-[2px] shrink-0 border border-black/10 dark:border-white/10"
        aria-hidden="true"
      >
        <rect width="24" height="4" y="0" fill="#AA151B" />
        <rect width="24" height="8" y="4" fill="#F1BF00" />
        <rect width="24" height="4" y="12" fill="#AA151B" />
        <rect x="5" y="5.5" width="3" height="5" rx="0.6" fill="#AA151B" opacity="0.85" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 16"
      className="w-5 h-3.5 rounded-[2px] shrink-0 border border-black/10 dark:border-white/10"
      aria-hidden="true"
    >
      <rect width="24" height="16" fill="#C1272D" />
      <polygon
        points="12,3.4 13.15,6.95 16.85,6.95 13.85,9.1 15,12.65 12,10.45 9,12.65 10.15,9.1 7.15,6.95 10.85,6.95"
        fill="none"
        stroke="#006233"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  );
}
