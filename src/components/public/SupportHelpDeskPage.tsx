import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileCheck2,
  LifeBuoy,
  Mail,
  MessageSquare,
  Monitor,
  PlaySquare,
  Search,
  UserCheck,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import type { AppRoute } from '../../shared/types.ts';

type SupportContactTopic = 'general' | 'creator' | 'copyright' | 'technical';

interface SupportHelpDeskPageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenContact: (topic: SupportContactTopic, starterMessage?: string) => void;
  onBack: () => void;
}

export function SupportHelpDeskPage({
  onNavigate,
  onOpenContact,
  onBack,
}: SupportHelpDeskPageProps) {
  const { t } = useI18n();
  const prefersReducedMotion = useReducedMotion();
  const { firebaseUser } = useAuth();
  const { supportTickets } = usePlatform();

  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [faqQuery, setFaqQuery] = useState('');

  const activeTicketsCount = useMemo(
    () =>
      supportTickets.filter((item) => item.status === 'open' || item.status === 'in_progress')
        .length,
    [supportTickets]
  );

  const faqs = useMemo(
    () => [
      { q: t.publicPages.supportFaq1Q, a: t.publicPages.supportFaq1A },
      { q: t.publicPages.supportFaq2Q, a: t.publicPages.supportFaq2A },
      { q: t.publicPages.supportFaq3Q, a: t.publicPages.supportFaq3A },
    ],
    [
      t.publicPages.supportFaq1A,
      t.publicPages.supportFaq1Q,
      t.publicPages.supportFaq2A,
      t.publicPages.supportFaq2Q,
      t.publicPages.supportFaq3A,
      t.publicPages.supportFaq3Q,
    ]
  );

  const filteredFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return faqs;
    return faqs.filter(
      (item) => item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q)
    );
  }, [faqQuery, faqs]);

  const categories = [
    {
      title: t.publicPages.supportCat1Title,
      body: t.publicPages.supportCat1Body,
      topic: 'technical' as SupportContactTopic,
      icon: <Monitor className="w-5 h-5 text-blue-600 dark:text-blue-400" />,
      bg: 'bg-blue-500/10 border-blue-500/20',
    },
    {
      title: t.publicPages.supportCat2Title,
      body: t.publicPages.supportCat2Body,
      topic: 'technical' as SupportContactTopic,
      icon: <PlaySquare className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
      bg: 'bg-amber-500/10 border-amber-500/20',
    },
    {
      title: t.publicPages.supportCat3Title,
      body: t.publicPages.supportCat3Body,
      topic: 'general' as SupportContactTopic,
      icon: <FileCheck2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
      bg: 'bg-emerald-500/10 border-emerald-500/20',
    },
    {
      title: t.publicPages.supportCat4Title,
      body: t.publicPages.supportCat4Body,
      topic: 'creator' as SupportContactTopic,
      icon: <UserCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
      bg: 'bg-indigo-500/10 border-indigo-500/20',
    },
  ];

  return (
    <div className="w-full overflow-x-clip bg-slate-50 dark:bg-[#060913] text-slate-900 dark:text-slate-100">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden border-b border-slate-200/80 dark:border-white/[0.08]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_50%_-15%,rgba(37,99,235,0.16),transparent_70%)] dark:bg-[radial-gradient(ellipse_75%_55%_at_50%_-15%,rgba(59,130,246,0.24),transparent_70%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(148,163,184,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.08)_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_80%)]"
        />

        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 pt-6 sm:pt-10 pb-14 sm:pb-20 space-y-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBack}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 backdrop-blur-sm transition-colors"
            >
              <ArrowLeft aria-hidden="true" className="w-4 h-4 rtl:rotate-180" />
              <span>{t.common.back}</span>
            </button>

            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] text-xs font-mono text-slate-600 dark:text-slate-300">
              <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>{t.publicPages.supportResponseSla}</span>
            </span>
          </div>

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="max-w-3xl space-y-6"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-blue-200/80 dark:border-blue-500/25 bg-blue-50/90 dark:bg-blue-500/10 text-xs font-semibold text-blue-700 dark:text-blue-300">
              <LifeBuoy className="w-4 h-4 shrink-0" />
              <span>{t.publicPages.supportBadge}</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.06] text-slate-900 dark:text-white text-balance">
              {t.publicPages.supportTitle}
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              {t.publicPages.supportSubtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {firebaseUser ? (
                <button
                  type="button"
                  onClick={() => onNavigate('support')}
                  className="min-h-[46px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg shadow-blue-600/20 transition-all hover:scale-[1.02]"
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span>{t.publicPages.supportOpenPortalBtn}</span>
                  {activeTicketsCount > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-white/20 text-xs font-mono tabular-nums">
                      {activeTicketsCount}
                    </span>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="min-h-[46px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg shadow-blue-600/20 transition-all hover:scale-[1.02]"
                >
                  <LifeBuoy className="w-4 h-4 shrink-0" />
                  <span>{t.publicPages.supportSignInTicketBtn}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenContact('technical')}
                className="min-h-[46px] px-6 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white/90 dark:bg-white/[0.05] hover:bg-slate-100 dark:hover:bg-white/[0.1] text-slate-800 dark:text-white text-sm font-semibold inline-flex items-center gap-2 backdrop-blur-sm transition-colors"
              >
                <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{t.publicPages.footerContact}</span>
              </button>
            </div>
          </motion.div>
        </div>
      </section>

      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 py-12 sm:py-16 space-y-10 sm:space-y-12">
        {firebaseUser && (
          <section className="rounded-2xl border border-blue-200/80 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-950/30 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {t.publicPages.supportLiveTicketsLabel}:{' '}
                <span className="font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                  {supportTickets.length}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('support')}
              className="text-xs sm:text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1.5"
            >
              <span>{t.publicPages.supportOpenPortalBtn}</span>
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
            </button>
          </section>
        )}

        {/* FOUR STRUCTURED HELP CATEGORIES */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
          {categories.map((cat) => (
            <article
              key={cat.title}
              className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/80 p-6 sm:p-8 flex flex-col justify-between gap-6 transition-colors hover:border-blue-500/40"
            >
              <div className="space-y-3.5">
                <div
                  className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${cat.bg}`}
                >
                  {cat.icon}
                </div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                  {cat.title}
                </h2>
                <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {cat.body}
                </p>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => onOpenContact(cat.topic, `${cat.title}:\n`)}
                  className="text-xs sm:text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1.5"
                >
                  <span>{t.publicPages.footerContact}</span>
                  <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                </button>
              </div>
            </article>
          ))}
        </section>

        {/* INTERACTIVE SEARCHABLE FAQ */}
        <section className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/80 p-6 sm:p-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              {t.publicPages.supportFaqHeading}
            </h2>

            <div className="relative sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={faqQuery}
                onChange={(e) => setFaqQuery(e.target.value)}
                placeholder={t.publicPages.supportFaqSearchPlaceholder}
                className="w-full h-10 ps-10 pe-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950/60 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {filteredFaqs.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              {t.publicPages.supportFaqEmpty}
            </p>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-white/[0.08]">
              {filteredFaqs.map((faq, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={faq.q} className="py-4 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      className="w-full py-1 flex items-center justify-between gap-4 text-start font-semibold text-sm sm:text-base text-slate-900 dark:text-slate-100"
                    >
                      <span>{faq.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pt-2.5 pb-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-4xl">
                        {faq.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
