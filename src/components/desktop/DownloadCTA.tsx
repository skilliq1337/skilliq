import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Compass,
  Download,
  Globe,
  Layers,
  Laptop,
  PlayCircle,
  Wrench,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import {
  ECOSYSTEM_HIGHLIGHT_IDS,
  type EcosystemHighlightId,
} from '../../shared/platforms.ts';

interface DownloadCTAProps {
  onLaunchWeb: () => void;
  onExploreHome: () => void;
  onScrollToDownloads?: () => void;
}

export function DownloadCTA({
  onLaunchWeb,
  onExploreHome,
  onScrollToDownloads,
}: DownloadCTAProps) {
  const { t } = useI18n();
  const prefersReducedMotion = useReducedMotion();

  const highlights: Record<
    EcosystemHighlightId,
    { title: string; body: string; icon: React.ReactNode }
  > = {
    multiDevice: {
      title: t.desktopLanding.whyMultiDeviceTitle,
      body: t.desktopLanding.whyMultiDeviceBody,
      icon: <Laptop className="w-5 h-5 text-blue-600 dark:text-blue-400" />,
    },
    continueJourney: {
      title: t.desktopLanding.whyContinueTitle,
      body: t.desktopLanding.whyContinueBody,
      icon: <PlayCircle className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
    },
    trackProgress: {
      title: t.desktopLanding.whyTrackTitle,
      body: t.desktopLanding.whyTrackBody,
      icon: <BarChart3 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
    },
    realSkills: {
      title: t.desktopLanding.whyRealSkillsTitle,
      body: t.desktopLanding.whyRealSkillsBody,
      icon: <Wrench className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
    },
    earnCertificates: {
      title: t.desktopLanding.whyCertificatesTitle,
      body: t.desktopLanding.whyCertificatesBody,
      icon: <Award className="w-5 h-5 text-blue-600 dark:text-blue-400" />,
    },
    exploreFields: {
      title: t.desktopLanding.whyFieldsTitle,
      body: t.desktopLanding.whyFieldsBody,
      icon: <Layers className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
    },
    growingEcosystem: {
      title: t.desktopLanding.whyEcosystemTitle,
      body: t.desktopLanding.whyEcosystemBody,
      icon: <Compass className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
    },
  };

  return (
    <section
      aria-labelledby="why-skilliq-heading"
      className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 py-14 sm:py-20 border-t border-slate-200 dark:border-white/[0.08] space-y-12 sm:space-y-16"
    >
      {/* Why SKILLIQ Grid */}
      <div className="space-y-8 sm:space-y-10">
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.35 }}
          className="space-y-3 max-w-2xl text-start"
        >
          <h2
            id="why-skilliq-heading"
            className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white text-balance"
          >
            {t.desktopLanding.whyTitle}
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.desktopLanding.whySubtitle}
          </p>
        </motion.div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {ECOSYSTEM_HIGHLIGHT_IDS.map((id, idx) => {
            const item = highlights[id];
            const isHeroSpan = idx === 0;
            return (
              <motion.article
                key={id}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.3, delay: Math.min(idx * 0.04, 0.24) }}
                className={`rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B1120] p-5 sm:p-6 space-y-3 text-start hover:border-slate-300 dark:hover:border-white/20 transition-colors ${
                  isHeroSpan ? 'sm:col-span-2' : ''
                }`}
              >
                <div className="w-10 h-10 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] flex items-center justify-center">
                  {item.icon}
                </div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.body}
                </p>
              </motion.article>
            );
          })}
        </div>
      </div>

      {/* Editorial Final Conversion Banner */}
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.25 }}
        transition={{ duration: 0.4 }}
        className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-white/10 bg-gradient-to-br from-slate-900 via-[#0C152B] to-[#111E3F] text-white p-8 sm:p-12 lg:p-14"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 end-0 w-96 h-96 rounded-full bg-blue-600/20 blur-3xl"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8 text-start">
          <div className="space-y-3 max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-balance">
              {t.desktopLanding.finalCtaTitle}
            </h2>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              {t.desktopLanding.finalCtaSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (onScrollToDownloads) {
                  onScrollToDownloads();
                } else {
                  document.getElementById('platforms-grid')?.scrollIntoView({ behavior: 'smooth' });
                }
              }}
              className="min-h-[46px] px-6 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg shadow-blue-950/40 transition-colors whitespace-nowrap"
            >
              <Download aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span>{t.desktopLanding.finalCtaDownloadBtn}</span>
            </button>

            <button
              type="button"
              onClick={onLaunchWeb}
              className="min-h-[46px] px-5 rounded-xl border border-white/20 bg-white/[0.1] hover:bg-white/[0.16] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Globe aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span>{t.desktopLanding.finalCtaWebBtn}</span>
              <ArrowRight aria-hidden="true" className="w-4 h-4 shrink-0 rtl:rotate-180" />
            </button>

            <button
              type="button"
              onClick={onExploreHome}
              className="min-h-[46px] px-5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <span>{t.desktopLanding.finalCtaBackBtn}</span>
            </button>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
