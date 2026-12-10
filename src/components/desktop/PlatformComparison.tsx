import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, Clock, Minus } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import {
  PLATFORM_CAPABILITY_ROWS,
  type CapabilityRowId,
  type CapabilitySupportState,
  type PlatformId,
} from '../../shared/platforms.ts';
import { PlatformBrandIcon } from './PlatformBrandIcon.tsx';

const COMPARISON_PLATFORMS: PlatformId[] = [
  'web',
  'windows',
  'macos',
  'linux',
  'android',
  'ios',
];

export function PlatformComparison() {
  const { t } = useI18n();
  const prefersReducedMotion = useReducedMotion();
  const [mobilePlatform, setMobilePlatform] = useState<PlatformId>('web');

  const platformNames: Record<PlatformId, string> = {
    web: t.desktopLanding.webName,
    windows: t.desktopLanding.windowsName,
    macos: t.desktopLanding.macosName,
    linux: t.desktopLanding.linuxName,
    android: t.desktopLanding.androidName,
    ios: t.desktopLanding.iosName,
  };

  const capabilityLabels: Record<CapabilityRowId, string> = {
    courses: t.desktopLanding.capCourses,
    progressSync: t.desktopLanding.capProgressSync,
    userAccount: t.desktopLanding.capUserAccount,
    certificates: t.desktopLanding.capCertificates,
    xpAchievements: t.desktopLanding.capXpAchievements,
    creatorProfiles: t.desktopLanding.capCreatorProfiles,
    adminConsole: t.desktopLanding.capAdminConsole,
    onlineAccess: t.desktopLanding.capOnlineAccess,
    mobileExperience: t.desktopLanding.capMobileExperience,
    desktopExperience: t.desktopLanding.capDesktopExperience,
  };

  const renderCellState = (state: CapabilitySupportState, compact = false) => {
    if (state === 'supported') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0" />
          <span>{t.desktopLanding.statusAvailable}</span>
        </span>
      );
    }
    if (state === 'coming_soon') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          <Clock aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
          <span>{compact ? t.desktopLanding.statusComingSoon : t.desktopLanding.statusComingSoon}</span>
        </span>
      );
    }
    return (
      <span
        aria-label="Not applicable"
        className="inline-flex items-center justify-center text-slate-400 dark:text-slate-600"
      >
        <Minus aria-hidden="true" className="w-4 h-4" />
      </span>
    );
  };

  return (
    <section
      aria-labelledby="comparison-heading"
      className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 py-14 sm:py-20 border-t border-slate-200 dark:border-white/[0.08] space-y-8 sm:space-y-10"
    >
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.25 }}
        transition={{ duration: 0.35 }}
        className="space-y-3 max-w-2xl text-start"
      >
        <h2
          id="comparison-heading"
          className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white text-balance"
        >
          {t.desktopLanding.comparisonTitle}
        </h2>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
          {t.desktopLanding.comparisonSubtitle}
        </p>
      </motion.div>

      {/* Mobile & Tablet Friendly Tabbed Comparison (< lg) */}
      <div className="lg:hidden space-y-4">
        <div
          role="tablist"
          aria-label={t.desktopLanding.comparisonTitle}
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {COMPARISON_PLATFORMS.map((pid) => {
            const active = mobilePlatform === pid;
            return (
              <button
                key={pid}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMobilePlatform(pid)}
                className={`h-10 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1120] text-slate-700 dark:text-slate-300'
                }`}
              >
                <PlatformBrandIcon platformId={pid} className="w-4 h-4 shrink-0" />
                <span>{platformNames[pid]}</span>
              </button>
            );
          })}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1120] divide-y divide-slate-100 dark:divide-white/[0.06]">
          {PLATFORM_CAPABILITY_ROWS.map((row) => (
            <div
              key={row.id}
              className="px-4 py-3.5 flex items-center justify-between gap-3 text-start"
            >
              <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200">
                {capabilityLabels[row.id]}
              </span>
              <div className="shrink-0">
                {renderCellState(row.supportByPlatform[mobilePlatform], true)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Desktop Full Ecosystem Comparison Table (>= lg) */}
      <div className="hidden lg:block rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1120] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.02]">
                <th
                  scope="col"
                  className="py-4 px-6 text-start text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 w-[30%]"
                >
                  {t.desktopLanding.comparisonFeatureHeader}
                </th>
                {COMPARISON_PLATFORMS.map((pid) => (
                  <th
                    key={pid}
                    scope="col"
                    className={`py-4 px-3 text-center text-xs font-semibold ${
                      pid === 'web'
                        ? 'bg-blue-50/70 dark:bg-blue-500/[0.08] text-blue-700 dark:text-blue-300'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="inline-flex flex-col items-center gap-1.5">
                      <PlatformBrandIcon platformId={pid} className="w-4 h-4" />
                      <span>{platformNames[pid]}</span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {PLATFORM_CAPABILITY_ROWS.map((row) => (
                <tr
                  key={row.id}
                  className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                >
                  <th
                    scope="row"
                    className="py-3.5 px-6 text-start text-[13px] font-medium text-slate-800 dark:text-slate-200"
                  >
                    {capabilityLabels[row.id]}
                  </th>
                  {COMPARISON_PLATFORMS.map((pid) => (
                    <td
                      key={pid}
                      className={`py-3.5 px-3 text-center ${
                        pid === 'web' ? 'bg-blue-50/40 dark:bg-blue-500/[0.04]' : ''
                      }`}
                    >
                      <div className="inline-flex items-center justify-center">
                        {renderCellState(row.supportByPlatform[pid])}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
