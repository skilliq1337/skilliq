import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Check, Clock, Download, ExternalLink } from 'lucide-react';
import type { PlatformAvailabilityEntry, PlatformId } from '../../shared/platforms.ts';
import { PlatformBrandIcon } from './PlatformBrandIcon.tsx';
import { AvailabilityBadge } from './AvailabilityBadge.tsx';

export interface LocalizedPlatformCopy {
  name: string;
  tagline: string;
  bullets: [string, string, string];
}

interface PlatformCardProps {
  entry: PlatformAvailabilityEntry;
  copy: LocalizedPlatformCopy;
  availableLabel: string;
  comingSoonLabel: string;
  ctaLaunchWeb: string;
  ctaDownloadDesktop: string;
  ctaComingSoon: string;
  requirementsLabel: string;
  index: number;
  highlighted?: boolean;
  onLaunchWeb: () => void;
  onSelectComingSoon: (platformId: PlatformId) => void;
}

export function PlatformCard({
  entry,
  copy,
  availableLabel,
  comingSoonLabel,
  ctaLaunchWeb,
  ctaDownloadDesktop,
  ctaComingSoon,
  requirementsLabel,
  index,
  highlighted = false,
  onLaunchWeb,
  onSelectComingSoon,
}: PlatformCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const isAvailable = entry.status === 'available' && Boolean(entry.routeTarget || entry.downloadUrl);
  const isWebTarget = Boolean(entry.routeTarget);
  const primaryOption =
    entry.downloadOptions?.find((opt) => opt.primary) || entry.downloadOptions?.[0];
  const secondaryOptions = (entry.downloadOptions || []).filter(
    (opt) => opt.id !== primaryOption?.id
  );
  const primaryDownloadUrl = primaryOption?.url || entry.downloadUrl;

  const handleActivate = () => {
    if (isAvailable && isWebTarget) {
      onLaunchWeb();
    } else if (!isAvailable) {
      onSelectComingSoon(entry.platformId);
    }
  };

  return (
    <motion.article
      id={`platform-card-${entry.platformId}`}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.25) }}
      className={`group relative rounded-2xl border p-6 sm:p-7 flex flex-col justify-between gap-6 transition-all duration-200 ${
        highlighted
          ? 'border-blue-500 dark:border-blue-500/80 ring-2 ring-blue-500/20 bg-white dark:bg-[#0E1528]'
          : isAvailable
          ? 'border-slate-200 dark:border-blue-500/35 bg-white dark:bg-gradient-to-b dark:from-[#0F172A] dark:to-[#0A0F1D] hover:border-blue-400 dark:hover:border-blue-400/60 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-950/10 dark:hover:shadow-blue-950/40'
          : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B1120] hover:border-slate-300 dark:hover:border-white/20 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-950/5 dark:hover:shadow-black/40'
      }`}
    >
      <div className="space-y-4">
        {/* Top Row: Platform Icon + Honest Status */}
        <div className="flex items-start justify-between gap-3">
          <div
            className={`w-11 h-11 rounded-xl border flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${
              isAvailable
                ? 'border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400'
                : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-200'
            }`}
          >
            <PlatformBrandIcon platformId={entry.platformId} className="w-5 h-5" />
          </div>

          <AvailabilityBadge
            status={entry.status}
            availableLabel={availableLabel}
            comingSoonLabel={comingSoonLabel}
          />
        </div>

        {/* Name & Subtitle */}
        <div className="space-y-1 text-start">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              {copy.name}
            </h3>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {entry.packageFormat}
            </span>
          </div>
          <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300">
            {copy.tagline}
          </p>
        </div>

        {/* Concise Feature Highlights */}
        <ul className="space-y-2 pt-1 text-start">
          {copy.bullets.map((bullet) => (
            <li
              key={bullet}
              className="flex items-start gap-2 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed"
            >
              <Check
                aria-hidden="true"
                className={`w-3.5 h-3.5 shrink-0 mt-1 ${
                  isAvailable
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span>{bullet}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Bottom Requirements + Honest Action Control */}
      <div className="pt-4 border-t border-slate-100 dark:border-white/[0.07] space-y-3">
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>{requirementsLabel}</span>
          <span className="font-mono truncate">{entry.minimumRequirements}</span>
        </div>

        {isAvailable && isWebTarget ? (
          <button
            type="button"
            onClick={handleActivate}
            className="w-full min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0B1120]"
          >
            <span>{ctaLaunchWeb}</span>
            <ExternalLink aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
            <ArrowRight aria-hidden="true" className="w-3.5 h-3.5 shrink-0 rtl:rotate-180" />
          </button>
        ) : isAvailable && primaryDownloadUrl ? (
          <div className="space-y-2">
            <a
              href={primaryDownloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              download
              className="w-full min-h-[42px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-between gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0B1120]"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Download aria-hidden="true" className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {primaryOption?.label || ctaDownloadDesktop}
                </span>
              </span>
              <span className="font-mono text-[10px] px-2 py-0.5 rounded-md bg-white/15 text-white shrink-0">
                {primaryOption?.format || entry.packageFormat}
              </span>
            </a>

            {secondaryOptions.length > 0 && (
              <div className="flex flex-col gap-1.5">
                {secondaryOptions.map((opt) => {
                  const isDirectAsset = /\/releases\/(?:latest\/)?download\//i.test(opt.url);
                  return (
                    <a
                      key={opt.id}
                      href={opt.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      {...(isDirectAsset ? { download: true } : {})}
                      className="w-full min-h-[34px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-white/[0.03] hover:border-blue-400 dark:hover:border-blue-400/50 hover:bg-blue-50/60 dark:hover:bg-blue-500/10 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        {isDirectAsset ? (
                          <Download aria-hidden="true" className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        ) : (
                          <ExternalLink aria-hidden="true" className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        )}
                        <span className="truncate">{opt.label}</span>
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                        {opt.format}
                      </span>
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={handleActivate}
            aria-disabled="true"
            className="w-full min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-600 dark:text-slate-300 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <Clock aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{ctaComingSoon}</span>
          </button>
        )}
      </div>
    </motion.article>
  );
}
