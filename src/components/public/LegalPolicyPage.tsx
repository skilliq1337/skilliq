import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Cookie,
  Eye,
  FileText,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import {
  getLegalPoliciesCopy,
  type LegalPolicyKind,
} from '../../i18n/legalPolicies.ts';
import type { ContactTopic } from './ContactPage.tsx';
import type { AppRoute } from '../../shared/types.ts';

export type { LegalPolicyKind };

const POLICY_ICONS: Record<LegalPolicyKind, React.ReactNode> = {
  privacy: <ShieldCheck className="w-6 h-6 text-blue-600 dark:text-blue-400" />,
  terms: <FileText className="w-6 h-6 text-blue-600 dark:text-blue-400" />,
  cookies: <Cookie className="w-6 h-6 text-amber-600 dark:text-amber-400" />,
  accessibility: <Eye className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />,
};

interface LegalPolicyPageProps {
  kind: LegalPolicyKind;
  onNavigate: (route: AppRoute) => void;
  onOpenContact: (topic: ContactTopic, starterMessage?: string) => void;
  onBack: () => void;
}

export function LegalPolicyPage({
  kind,
  onNavigate,
  onOpenContact,
  onBack,
}: LegalPolicyPageProps) {
  const { t, language } = useI18n();
  const legal = getLegalPoliciesCopy(language);
  const doc = legal.docs[kind];
  const [activeSectionId, setActiveSectionId] = useState<string>(doc.sections[0]?.id || '');

  useEffect(() => {
    setActiveSectionId(doc.sections[0]?.id || '');
  }, [kind, language, doc.sections]);

  const policyLinks: Array<{ route: AppRoute; label: string }> = [
    { route: 'privacy', label: legal.tabs.privacy },
    { route: 'terms', label: legal.tabs.terms },
    { route: 'cookies', label: legal.tabs.cookies },
    { route: 'accessibility', label: legal.tabs.accessibility },
    { route: 'copyright', label: legal.tabs.copyright },
    { route: 'contact', label: legal.tabs.contact },
  ];

  const handleJump = (id: string) => {
    setActiveSectionId(id);
    const el = document.getElementById(`policy-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="w-full max-w-[1280px] mx-auto px-4 sm:px-8 lg:px-10 py-6 sm:py-10 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        <span>{t.common.back}</span>
      </button>

      {/* Editorial Header */}
      <header className="space-y-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center shrink-0">
            {POLICY_ICONS[kind]}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            <span>{legal.legalBadge}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono">
              {legal.effectiveLabel} {doc.effectiveDate}
            </span>
          </div>
        </div>

        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
          {doc.title}
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
          {doc.subtitle}
        </p>

        {/* Cross-policy switcher tabs */}
        <nav
          aria-label={legal.ariaPolicies}
          className="flex items-center gap-1.5 overflow-x-auto pt-2 pb-1"
        >
          {policyLinks.map((item) => {
            const active = item.route === kind;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => onNavigate(item.route)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Layout: Sticky TOC + Detailed Prose */}
      <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        <aside className="lg:col-span-3 lg:sticky lg:top-24 space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2.5">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {legal.onThisPage}
            </h2>
            <nav className="space-y-1">
              {doc.sections.map((section) => {
                const isActive = activeSectionId === section.id;
                return (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => handleJump(section.id)}
                    className={`w-full text-start px-2.5 py-1.5 rounded-lg text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                      isActive
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="truncate">{section.heading}</span>
                    <ChevronRight className="w-3 h-3 shrink-0 opacity-50 rtl:rotate-180" />
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {legal.needHelp}
            </p>
            <button
              type="button"
              onClick={() => onOpenContact('general', legal.contactExtras.starterMessage(doc.title))}
              className="w-full h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span>{legal.contactSupport}</span>
            </button>
          </div>
        </aside>

        <article className="lg:col-span-9 space-y-8 max-w-3xl">
          {/* Plain-Language Summary */}
          <div className="p-5 sm:p-6 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/60 space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
              {legal.summaryHeading}
            </p>
            <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
              {doc.summary}
            </p>
          </div>

          {/* Policy Sections */}
          <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
            {doc.sections.map((section) => (
              <section
                key={section.id}
                id={`policy-${section.id}`}
                className="py-6 first:pt-0 space-y-3 scroll-mt-24"
              >
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                  {section.heading}
                </h2>
                {section.paragraphs.map((p, idx) => (
                  <p
                    key={idx}
                    className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed"
                  >
                    {p}
                  </p>
                ))}
                {section.bullets && section.bullets.length > 0 && (
                  <ul className="space-y-2 ps-5 list-disc marker:text-blue-500 text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {section.bullets.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          {/* Direct Contact Line */}
          <footer className="pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <p>
              {legal.officialContact}:{' '}
              <a
                href="mailto:support@skilliq1337.online"
                className="font-mono text-blue-600 dark:text-blue-400 hover:underline"
              >
                support@skilliq1337.online
              </a>
            </p>
            <p className="font-mono">
              {legal.lastUpdatedLabel}: {doc.effectiveDate}
            </p>
          </footer>
        </article>
      </div>
    </div>
  );
}
