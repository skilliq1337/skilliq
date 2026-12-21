import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  Mail,
  PlaySquare,
  ShieldCheck,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { getLegalPoliciesCopy } from '../../i18n/legalPolicies.ts';
import type { AppRoute } from '../../shared/types.ts';

interface CopyrightPageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenContact: (topic: 'copyright', starterMessage?: string) => void;
  onBack: () => void;
}

export function CopyrightPage({ onNavigate, onOpenContact, onBack }: CopyrightPageProps) {
  const { t, language } = useI18n();
  const legal = getLegalPoliciesCopy(language);
  const prefersReducedMotion = useReducedMotion();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const policyLinks: Array<{ route: AppRoute; label: string }> = [
    { route: 'privacy', label: legal.tabs.privacy },
    { route: 'terms', label: legal.tabs.terms },
    { route: 'cookies', label: legal.tabs.cookies },
    { route: 'accessibility', label: legal.tabs.accessibility },
    { route: 'copyright', label: legal.tabs.copyright },
    { route: 'contact', label: legal.tabs.contact },
  ];

  const copyEmail = async (key: string, email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const rightsCards = [
    {
      title: t.publicPages.copyrightIframeTitle,
      body: t.publicPages.copyrightIframeBody,
      icon: <PlaySquare className="w-5 h-5 text-red-600 dark:text-red-400" />,
      bg: 'bg-red-500/10 border-red-500/20',
    },
    {
      title: t.publicPages.copyrightCreatorTitle,
      body: t.publicPages.copyrightCreatorBody,
      icon: <BadgeCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />,
      bg: 'bg-blue-500/10 border-blue-500/20',
    },
    {
      title: t.publicPages.copyrightRemovalTitle,
      body: t.publicPages.copyrightRemovalBody,
      icon: <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
      bg: 'bg-amber-500/10 border-amber-500/20',
    },
    {
      title: t.publicPages.copyrightDisclaimerTitle,
      body: t.publicPages.copyrightDisclaimerBody,
      icon: <Lock className="w-5 h-5 text-slate-600 dark:text-slate-300" />,
      bg: 'bg-slate-500/10 border-slate-500/20',
    },
  ];

  const metrics = [
    { value: '0%', label: t.publicPages.copyrightZeroRehostMetric },
    { value: '100%', label: t.publicPages.copyrightRevenueMetric },
    { value: '24–48h', label: t.publicPages.copyrightTurnaroundMetric },
  ];

  return (
    <div className="w-full overflow-x-clip bg-slate-50 dark:bg-[#060913] text-slate-900 dark:text-slate-100">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden border-b border-slate-200/80 dark:border-white/[0.08]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_50%_-15%,rgba(99,102,241,0.16),transparent_70%)] dark:bg-[radial-gradient(ellipse_75%_55%_at_50%_-15%,rgba(99,102,241,0.24),transparent_70%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(148,163,184,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.08)_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_80%)]"
        />

        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 pt-6 sm:pt-10 pb-14 sm:pb-20 space-y-10">
          <div>
            <button
              type="button"
              onClick={onBack}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 backdrop-blur-sm transition-colors"
            >
              <ArrowLeft aria-hidden="true" className="w-4 h-4 rtl:rotate-180" />
              <span>{t.common.back}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-end">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="lg:col-span-7 space-y-6"
            >
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-indigo-200/80 dark:border-indigo-500/25 bg-indigo-50/90 dark:bg-indigo-500/10 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{t.publicPages.copyrightBadge}</span>
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.06] text-slate-900 dark:text-white text-balance">
                {t.publicPages.copyrightTitle}
              </h1>

              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                {t.publicPages.copyrightSubtitle}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onOpenContact('copyright', legal.contactExtras.copyrightStarterMessage)
                  }
                  className="min-h-[46px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg shadow-blue-600/20 transition-all hover:scale-[1.02]"
                >
                  <Mail className="w-4 h-4 shrink-0" />
                  <span>{t.publicPages.copyrightCtaRemoval}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('creator-program')}
                  className="min-h-[46px] px-6 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white/90 dark:bg-white/[0.05] hover:bg-slate-100 dark:hover:bg-white/[0.1] text-slate-800 dark:text-white text-sm font-semibold inline-flex items-center gap-2 backdrop-blur-sm transition-colors"
                >
                  <span>{t.publicPages.copyrightCtaCreator}</span>
                  <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" />
                </button>
              </div>
            </motion.div>

            {/* Trust Compliance Guarantees */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08 }}
              className="lg:col-span-5 grid grid-cols-3 gap-3"
            >
              {metrics.map((m) => (
                <div
                  key={m.label}
                  className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white/90 dark:bg-slate-900/80 p-4 sm:p-5 text-center space-y-1.5 backdrop-blur-sm"
                >
                  <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-indigo-600 dark:text-indigo-400">
                    {m.value}
                  </p>
                  <p className="text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-300 leading-snug">
                    {m.label}
                  </p>
                </div>
              ))}
            </motion.div>
          </div>

          <nav
            aria-label={legal.ariaPolicies}
            className="flex items-center gap-1.5 overflow-x-auto pt-2"
          >
            {policyLinks.map((item) => {
              const active = item.route === 'copyright';
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-blue-600 text-white'
                      : 'bg-white/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </section>

      {/* CORE LEGAL ARCHITECTURE CARDS */}
      <section className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 py-12 sm:py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
          {rightsCards.map((card) => (
            <article
              key={card.title}
              className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/80 p-6 sm:p-8 space-y-4 transition-colors hover:border-indigo-500/35"
            >
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${card.bg}`}
              >
                {card.icon}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                {card.title}
              </h2>
              <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {card.body}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* FAST-TRACK DMCA & RIGHTS CHECKLIST */}
      <section className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 pb-16">
        <div className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/80 p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {t.publicPages.copyrightChecklistTitle}
            </h2>
            <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
              {[
                t.publicPages.copyrightChecklist1,
                t.publicPages.copyrightChecklist2,
                t.publicPages.copyrightChecklist3,
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] p-5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t.publicPages.supportResponseSla}
            </p>
            {[
              { key: 'c-support', email: 'support@skilliq1337.online' },
              { key: 'c-agency', email: 'support@atlas1337agency.com' },
            ].map((row) => (
              <div
                key={row.key}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10"
              >
                <a
                  href={`mailto:${row.email}`}
                  className="font-mono text-xs text-blue-600 dark:text-blue-400 hover:underline truncate"
                >
                  {row.email}
                </a>
                <button
                  type="button"
                  onClick={() => void copyEmail(row.key, row.email)}
                  className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold inline-flex items-center gap-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] shrink-0"
                >
                  {copiedKey === row.key ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-500" />
                      <span>{t.publicPages.contactEmailCopied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>{t.publicPages.contactCopyEmail}</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
