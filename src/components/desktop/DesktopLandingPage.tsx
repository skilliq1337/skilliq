import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowDown, ArrowLeft, ArrowRight, Globe } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import {
  PLATFORM_AVAILABILITY,
  type PlatformId,
} from '../../shared/platforms.ts';
import type { AppRoute } from '../../shared/types.ts';
import { DeviceMockup } from './DeviceMockup.tsx';
import { PlatformBrandIcon } from './PlatformBrandIcon.tsx';
import { PlatformShowcase } from './PlatformShowcase.tsx';
import { PlatformComparison } from './PlatformComparison.tsx';
import { DownloadCTA } from './DownloadCTA.tsx';

interface DesktopLandingPageProps {
  onNavigate: (route: AppRoute) => void;
  onBack: () => void;
}

export function DesktopLandingPage({ onNavigate, onBack }: DesktopLandingPageProps) {
  const { t } = useI18n();
  const prefersReducedMotion = useReducedMotion();
  const [selectedPlatformId, setSelectedPlatformId] = useState<PlatformId | null>(null);

  const heroPlatforms: Array<{ id: PlatformId; label: string }> = [
    { id: 'windows', label: t.desktopLanding.windowsName },
    { id: 'macos', label: t.desktopLanding.macosName },
    { id: 'linux', label: t.desktopLanding.linuxName },
    { id: 'web', label: t.desktopLanding.webName },
    { id: 'android', label: t.desktopLanding.androidName },
    { id: 'ios', label: t.desktopLanding.iosName },
  ];

  const handleLaunchWeb = () => {
    const webEntry = PLATFORM_AVAILABILITY.find((p) => p.platformId === 'web');
    onNavigate(webEntry?.routeTarget || 'explore');
  };

  const handleScrollToPlatforms = () => {
    document.getElementById('platforms-grid')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleJumpToPlatform = (platformId: PlatformId) => {
    setSelectedPlatformId(platformId);
    const el = document.getElementById(`platform-card-${platformId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      handleScrollToPlatforms();
    }
  };

  return (
    <div className="w-full overflow-x-clip bg-slate-50 dark:bg-[#060913] text-slate-900 dark:text-slate-100">
      {/* SECTION 1: PREMIUM HERO WITH AMBIENT LIGHTING & CENTRAL DEVICE SHOWCASE */}
      <section className="relative overflow-hidden border-b border-slate-200/80 dark:border-white/[0.08]">
        {/* Architectural Background Grid & Atmospheric Radial Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_55%_at_50%_-10%,rgba(37,99,235,0.16),transparent_70%)] dark:bg-[radial-gradient(ellipse_80%_55%_at_50%_-10%,rgba(59,130,246,0.24),transparent_70%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(148,163,184,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.08)_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_80%)]"
        />

        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 pt-6 sm:pt-10 pb-14 sm:pb-20 space-y-10 sm:space-y-12">
          {/* Quiet Back Breadcrumb */}
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onBack}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 backdrop-blur-sm transition-colors"
            >
              <ArrowLeft aria-hidden="true" className="w-4 h-4 rtl:rotate-180" />
              <span>{t.common.back}</span>
            </button>
          </div>

          {/* Editorial Headline & Dual CTAs */}
          <div className="max-w-3xl mx-auto text-center space-y-6">
            <motion.p
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="text-xs sm:text-sm font-semibold tracking-wide text-blue-600 dark:text-blue-400"
            >
              {t.desktopLanding.heroEyebrow}
            </motion.p>

            <motion.h1
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.05 }}
              className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.06] text-slate-900 dark:text-white text-balance"
            >
              {t.desktopLanding.heroTitle}
            </motion.h1>

            <motion.p
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.1 }}
              className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed"
            >
              {t.desktopLanding.heroSubtitle}
            </motion.p>

            {/* Primary & Secondary CTAs */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.15 }}
              className="flex flex-wrap items-center justify-center gap-3 pt-1"
            >
              <button
                type="button"
                onClick={handleScrollToPlatforms}
                className="min-h-[46px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg shadow-blue-600/20 transition-all hover:scale-[1.02] whitespace-nowrap"
              >
                <span>{t.desktopLanding.heroPrimaryCta}</span>
                <ArrowDown aria-hidden="true" className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('explore')}
                className="min-h-[46px] px-6 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white/90 dark:bg-white/[0.05] hover:bg-slate-100 dark:hover:bg-white/[0.1] text-slate-800 dark:text-white text-sm font-semibold inline-flex items-center gap-2 backdrop-blur-sm transition-colors whitespace-nowrap"
              >
                <Globe aria-hidden="true" className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{t.desktopLanding.heroSecondaryCta}</span>
                <ArrowRight aria-hidden="true" className="w-4 h-4 opacity-75 shrink-0 rtl:rotate-180" />
              </button>
            </motion.div>

            {/* Animated Interactive Platform Dock */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.22 }}
              className="pt-2 flex flex-wrap items-center justify-center gap-2 sm:gap-3"
            >
              {heroPlatforms.map((plat) => (
                <button
                  key={plat.id}
                  type="button"
                  onClick={() => handleJumpToPlatform(plat.id)}
                  className="h-9 px-3 rounded-xl border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] hover:border-blue-400 dark:hover:border-blue-400/50 hover:-translate-y-0.5 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 backdrop-blur-sm transition-all"
                >
                  <PlatformBrandIcon
                    platformId={plat.id}
                    className={`w-3.5 h-3.5 ${
                      plat.id === 'web'
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-500 dark:text-slate-300'
                    }`}
                  />
                  <span>{plat.label}</span>
                </button>
              ))}
            </motion.div>
          </div>

          {/* Central Realistic Multi-Device Composition */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.2 }}
          >
            <DeviceMockup />
          </motion.div>
        </div>
      </section>

      {/* SECTION 2: ONE ECOSYSTEM. EVERY SCREEN. */}
      <PlatformShowcase
        selectedPlatformId={selectedPlatformId}
        onSelectPlatform={setSelectedPlatformId}
        onLaunchWeb={handleLaunchWeb}
      />

      {/* SECTION 3: ONE ACCOUNT. YOUR ENTIRE LEARNING JOURNEY. */}
      <PlatformComparison />

      {/* SECTION 4: EVERYTHING YOU NEED TO KEEP GROWING + FINAL CONVERSION */}
      <DownloadCTA
        onLaunchWeb={handleLaunchWeb}
        onExploreHome={() => onNavigate('welcome')}
        onScrollToDownloads={handleScrollToPlatforms}
      />
    </div>
  );
}
