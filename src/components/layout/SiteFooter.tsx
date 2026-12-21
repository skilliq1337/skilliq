import React from 'react';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  FileCheck2,
  FolderGit2,
  Home,
  Info,
  LifeBuoy,
  Mail,
  MonitorDown,
  PlaySquare,
  ShieldCheck,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { getLegalPoliciesCopy } from '../../i18n/legalPolicies.ts';
import { isWebBrowserEnvironment } from '../../lib/desktopBridge.ts';
import { BrandLogo } from '../common/BrandLogo.tsx';
import { TrustpilotBadge } from '../common/TrustpilotBadge.tsx';
import type { AppRoute } from '../../shared/types.ts';

interface SiteFooterProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  hasMobileBottomBar?: boolean;
}

export function SiteFooter({
  activeRoute,
  onNavigate,
  hasMobileBottomBar = false,
}: SiteFooterProps) {
  const { t, language } = useI18n();
  const legal = getLegalPoliciesCopy(language);
  const showWebDownload = isWebBrowserEnvironment();

  const exploreLinks: Array<{ route: AppRoute; label: string; icon: React.ReactNode }> = [
    { route: 'welcome', label: t.nav.home, icon: <Home className="w-3.5 h-3.5 shrink-0" /> },
    { route: 'explore', label: t.nav.courses, icon: <BookOpen className="w-3.5 h-3.5 shrink-0" /> },
    { route: 'projects', label: t.nav.projects, icon: <FolderGit2 className="w-3.5 h-3.5 shrink-0" /> },
    {
      route: 'masterclasses',
      label: t.nav.masterclasses,
      icon: <PlaySquare className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      route: 'verify-certificate',
      label: t.auth.verifyCertCta,
      icon: <FileCheck2 className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  const trustLinks: Array<{ route: AppRoute; label: string; icon: React.ReactNode }> = [
    {
      route: 'about',
      label: t.publicPages.footerAbout,
      icon: <Info className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      route: 'creator-program',
      label: t.publicPages.footerCreatorProgram,
      icon: <BadgeCheck className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      route: 'copyright',
      label: t.publicPages.footerCopyrightLink,
      icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      route: 'help-desk',
      label: t.publicPages.footerSupport,
      icon: <LifeBuoy className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      route: 'contact',
      label: t.publicPages.footerContact,
      icon: <Mail className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  return (
    <footer
      className={`w-full border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 ${
        hasMobileBottomBar ? 'pb-24 md:pb-10' : 'pb-10'
      }`}
    >
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 pt-10 sm:pt-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-10 pb-10 border-b border-slate-200/80 dark:border-slate-800/80">
          {/* Brand, Summary & Web-Only Desktop App CTA */}
          <div className="sm:col-span-2 lg:col-span-5 space-y-4">
            <button
              type="button"
              onClick={() => onNavigate('welcome')}
              className="inline-flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg"
            >
              <BrandLogo className="h-8 sm:h-9 w-auto" />
            </button>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-sm">
              {t.tagline}
            </p>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Mail className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <a
                href="mailto:support@skilliq1337.online"
                className="font-mono hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                support@skilliq1337.online
              </a>
            </div>

            {showWebDownload && (
              <div className="pt-2 space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.publicPages.downloadSkilliqSubtitle}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('desktop-app')}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-2 shadow-sm transition-colors"
                >
                  <MonitorDown className="w-4 h-4 shrink-0" />
                  <span>{t.publicPages.desktopAppBtn}</span>
                  <ArrowRight className="w-3.5 h-3.5 opacity-80 rtl:rotate-180 shrink-0" />
                </button>
              </div>
            )}

            <div className="pt-1">
              <TrustpilotBadge variant="compact" />
            </div>
          </div>

          {/* Explore Links */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
              {t.publicPages.footerExploreHeading}
            </h3>
            <ul className="space-y-1.5">
              {exploreLinks.map((item) => {
                const active = activeRoute === item.route;
                return (
                  <li key={item.route}>
                    <button
                      type="button"
                      onClick={() => onNavigate(item.route)}
                      className={`w-full min-h-[34px] inline-flex items-center gap-2 text-start text-xs sm:text-[13px] transition-colors ${
                        active
                          ? 'text-blue-600 dark:text-blue-400 font-semibold'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <span className="text-slate-400 dark:text-slate-500">{item.icon}</span>
                      <span>{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Platform & Trust Links */}
          <div className="lg:col-span-4 space-y-3">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
              {t.publicPages.footerTrustHeading}
            </h3>
            <ul className="space-y-1.5">
              {trustLinks.map((item) => {
                const active = activeRoute === item.route;
                return (
                  <li key={item.route}>
                    <button
                      type="button"
                      onClick={() => onNavigate(item.route)}
                      className={`w-full min-h-[34px] inline-flex items-center gap-2 text-start text-xs sm:text-[13px] transition-colors ${
                        active
                          ? 'text-blue-600 dark:text-blue-400 font-semibold'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <span className="text-slate-400 dark:text-slate-500">{item.icon}</span>
                      <span>{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Bottom Copyright Strip */}
        <div className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="font-medium text-slate-700 dark:text-slate-300">
              {t.publicPages.footerCopyrightNotice}
            </p>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              •
            </span>
            <p className="text-slate-500 dark:text-slate-400">
              {legal.builtByLabel}:{' '}
              <a
                href="https://wolf1337.vercel.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 underline decoration-slate-300 dark:decoration-slate-700 underline-offset-4 hover:decoration-blue-600 dark:hover:decoration-blue-400 transition-colors"
              >
                ATLAS
              </a>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('privacy')}
              className={`hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer ${
                activeRoute === 'privacy' ? 'text-blue-600 dark:text-blue-400 font-semibold' : ''
              }`}
            >
              {legal.tabs.privacy}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('terms')}
              className={`hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer ${
                activeRoute === 'terms' ? 'text-blue-600 dark:text-blue-400 font-semibold' : ''
              }`}
            >
              {legal.tabs.terms}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cookies')}
              className={`hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer ${
                activeRoute === 'cookies' ? 'text-blue-600 dark:text-blue-400 font-semibold' : ''
              }`}
            >
              {legal.tabs.cookies}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('accessibility')}
              className={`hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer ${
                activeRoute === 'accessibility'
                  ? 'text-blue-600 dark:text-blue-400 font-semibold'
                  : ''
              }`}
            >
              {legal.tabs.accessibility}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('copyright')}
              className={`hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer ${
                activeRoute === 'copyright' ? 'text-blue-600 dark:text-blue-400 font-semibold' : ''
              }`}
            >
              {legal.tabs.copyright}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('contact')}
              className={`hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer ${
                activeRoute === 'contact' ? 'text-blue-600 dark:text-blue-400 font-semibold' : ''
              }`}
            >
              {legal.tabs.contact}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
