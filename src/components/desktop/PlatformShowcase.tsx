import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Clock, ExternalLink, ShieldCheck, X } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import {
  PLATFORM_AVAILABILITY,
  STABLE_LATEST_RELEASES_PAGE_URL,
  STABLE_LATEST_SHA256_URL,
  type PlatformCategory,
  type PlatformId,
} from '../../shared/platforms.ts';
import { PlatformCard, type LocalizedPlatformCopy } from './PlatformCard.tsx';
import { PlatformBrandIcon } from './PlatformBrandIcon.tsx';

interface PlatformShowcaseProps {
  selectedPlatformId: PlatformId | null;
  onSelectPlatform: (id: PlatformId | null) => void;
  onLaunchWeb: () => void;
}

export function PlatformShowcase({
  selectedPlatformId,
  onSelectPlatform,
  onLaunchWeb,
}: PlatformShowcaseProps) {
  const { t } = useI18n();
  const prefersReducedMotion = useReducedMotion();
  const [filter, setFilter] = useState<'all' | PlatformCategory>('all');
  const [comingSoonPlatform, setComingSoonPlatform] = useState<PlatformId | null>(null);

  const copyByPlatform: Record<PlatformId, LocalizedPlatformCopy> = useMemo(
    () => ({
      windows: {
        name: t.desktopLanding.windowsName,
        tagline: t.desktopLanding.windowsTagline,
        bullets: [
          t.desktopLanding.windowsBullet1,
          t.desktopLanding.windowsBullet2,
          t.desktopLanding.windowsBullet3,
        ],
      },
      macos: {
        name: t.desktopLanding.macosName,
        tagline: t.desktopLanding.macosTagline,
        bullets: [
          t.desktopLanding.macosBullet1,
          t.desktopLanding.macosBullet2,
          t.desktopLanding.macosBullet3,
        ],
      },
      linux: {
        name: t.desktopLanding.linuxName,
        tagline: t.desktopLanding.linuxTagline,
        bullets: [
          t.desktopLanding.linuxBullet1,
          t.desktopLanding.linuxBullet2,
          t.desktopLanding.linuxBullet3,
        ],
      },
      web: {
        name: t.desktopLanding.webName,
        tagline: t.desktopLanding.webTagline,
        bullets: [
          t.desktopLanding.webBullet1,
          t.desktopLanding.webBullet2,
          t.desktopLanding.webBullet3,
        ],
      },
      android: {
        name: t.desktopLanding.androidName,
        tagline: t.desktopLanding.androidTagline,
        bullets: [
          t.desktopLanding.androidBullet1,
          t.desktopLanding.androidBullet2,
          t.desktopLanding.androidBullet3,
        ],
      },
      ios: {
        name: t.desktopLanding.iosName,
        tagline: t.desktopLanding.iosTagline,
        bullets: [
          t.desktopLanding.iosBullet1,
          t.desktopLanding.iosBullet2,
          t.desktopLanding.iosBullet3,
        ],
      },
    }),
    [t]
  );

  const orderedEntries = useMemo(() => {
    const desiredOrder: PlatformId[] = [
      'windows',
      'macos',
      'linux',
      'web',
      'android',
      'ios',
    ];
    const ordered = desiredOrder
      .map((id) => PLATFORM_AVAILABILITY.find((item) => item.platformId === id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (filter === 'all') return ordered;
    return ordered.filter((item) => item.category === filter);
  }, [filter]);

  const handleComingSoon = (platformId: PlatformId) => {
    setComingSoonPlatform(platformId);
    onSelectPlatform(platformId);
  };

  return (
    <section
      id="platforms-grid"
      aria-labelledby="ecosystem-heading"
      className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 py-14 sm:py-20 space-y-10"
    >
      {/* Section Header + Category Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.35 }}
          className="space-y-3 max-w-2xl text-start"
        >
          <h2
            id="ecosystem-heading"
            className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white text-balance"
          >
            {t.desktopLanding.ecosystemTitle}
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.desktopLanding.ecosystemSubtitle}
          </p>
        </motion.div>

        <div
          role="group"
          aria-label="Filter platforms"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100/80 dark:bg-white/[0.04] self-start lg:self-auto"
        >
          {(
            [
              { id: 'all', label: t.desktopLanding.filterAll },
              { id: 'desktop', label: t.desktopLanding.filterDesktop },
              { id: 'web', label: t.desktopLanding.filterWeb },
              { id: 'mobile', label: t.desktopLanding.filterMobile },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilter(tab.id);
                  onSelectPlatform(null);
                }}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tasteful Informational Notice when an unavailable Coming Soon platform is clicked */}
      {comingSoonPlatform && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-950/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3.5 text-start">
            <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-blue-200/80 dark:border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
              <PlatformBrandIcon platformId={comingSoonPlatform} className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {copyByPlatform[comingSoonPlatform].name} — {t.desktopLanding.statusComingSoon}
                </p>
                <Clock aria-hidden="true" className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t.desktopLanding.comingSoonNoticeBody}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            <button
              type="button"
              onClick={onLaunchWeb}
              className="min-h-[38px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>{t.desktopLanding.ctaLaunchWeb}</span>
              <ArrowRight aria-hidden="true" className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
            <button
              type="button"
              onClick={() => setComingSoonPlatform(null)}
              aria-label={t.common.close}
              className="w-9 h-9 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-slate-500 hover:text-slate-900 dark:hover:text-white inline-flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Six-Platform Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {orderedEntries.map((entry, idx) => (
          <PlatformCard
            key={entry.platformId}
            entry={entry}
            copy={copyByPlatform[entry.platformId]}
            availableLabel={t.desktopLanding.statusAvailable}
            comingSoonLabel={t.desktopLanding.statusComingSoon}
            ctaLaunchWeb={t.desktopLanding.ctaLaunchWeb}
            ctaDownloadDesktop={t.desktopLanding.ctaDownloadDesktop}
            ctaComingSoon={t.desktopLanding.ctaComingSoon}
            requirementsLabel={t.desktopLanding.requirementsLabel}
            index={idx}
            highlighted={selectedPlatformId === entry.platformId}
            onLaunchWeb={onLaunchWeb}
            onSelectComingSoon={handleComingSoon}
          />
        ))}
      </div>

      {/* Stable Release Integrity & Direct Links Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B1120] px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-start">
        <div className="flex items-start md:items-center gap-3">
          <div className="w-9 h-9 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
            <ShieldCheck aria-hidden="true" className="w-4 h-4" />
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {t.desktopLanding.stableLinksNote}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={STABLE_LATEST_SHA256_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] hover:border-blue-400 dark:hover:border-blue-400/50 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>{t.desktopLanding.verifyChecksumsLabel}</span>
            <ExternalLink aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </a>
          <a
            href={STABLE_LATEST_RELEASES_PAGE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] hover:border-blue-400 dark:hover:border-blue-400/50 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>{t.desktopLanding.allReleasesLabel}</span>
            <ExternalLink aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </a>
        </div>
      </div>
    </section>
  );
}
