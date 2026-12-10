import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  ExternalLink,
  FolderGit2,
  Layers,
  PlaySquare,
  Radio,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { buildCreatorDirectoryEntries } from '../../shared/learning.ts';
import { formatCompactCount } from '../../shared/youtube.ts';
import { openSafeExternalUrl } from '../../lib/desktopBridge.ts';
import type { AppRoute } from '../../shared/types.ts';

type CreatorDirectoryFilter = 'all' | 'courses' | 'projects' | 'masterclasses';

interface CreatorProgramPageProps {
  onNavigate: (route: AppRoute) => void;
  onOpenCreator: (channelId: string) => void;
  onOpenContact: (topic: 'creator' | 'copyright', starterMessage?: string) => void;
  onBack: () => void;
}

export function CreatorProgramPage({
  onOpenCreator,
  onOpenContact,
  onBack,
}: CreatorProgramPageProps) {
  const { t } = useI18n();
  const prefersReducedMotion = useReducedMotion();
  const { creators, courses, masterclasses } = usePlatform();

  const [searchQuery, setSearchQuery] = useState('');
  const [contentFilter, setContentFilter] = useState<CreatorDirectoryFilter>('all');

  const publishedCourses = useMemo(
    () => courses.filter((c) => c.status === 'published'),
    [courses]
  );
  const publishedMasterclasses = useMemo(
    () => masterclasses.filter((m) => m.status === 'published'),
    [masterclasses]
  );

  const creatorEntries = useMemo(
    () => buildCreatorDirectoryEntries(creators, publishedCourses, publishedMasterclasses),
    [creators, publishedCourses, publishedMasterclasses]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return creatorEntries.filter((entry) => {
      if (contentFilter === 'courses' && entry.publishedCoursesCount === 0) return false;
      if (contentFilter === 'projects' && entry.publishedProjectsCount === 0) return false;
      if (contentFilter === 'masterclasses' && entry.publishedMasterclassesCount === 0) return false;
      if (!q) return true;
      return (
        entry.creator.channelName.toLowerCase().includes(q) ||
        (entry.creator.description || '').toLowerCase().includes(q) ||
        entry.creator.channelId.toLowerCase().includes(q)
      );
    });
  }, [contentFilter, creatorEntries, searchQuery]);

  const filterButtons: Array<{ id: CreatorDirectoryFilter; label: string }> = [
    { id: 'all', label: t.publicPages.creatorsFilterAll },
    { id: 'courses', label: t.nav.courses },
    { id: 'projects', label: t.nav.projects },
    { id: 'masterclasses', label: t.nav.masterclasses },
  ];

  return (
    <div className="w-full overflow-x-clip bg-slate-50 dark:bg-[#060913] text-slate-900 dark:text-slate-100">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden border-b border-slate-200/80 dark:border-white/[0.08]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_50%_-15%,rgba(16,185,129,0.12),transparent_65%),radial-gradient(ellipse_65%_45%_at_80%_0%,rgba(37,99,235,0.14),transparent_70%)] dark:bg-[radial-gradient(ellipse_75%_55%_at_50%_-15%,rgba(16,185,129,0.16),transparent_65%),radial-gradient(ellipse_65%_45%_at_80%_0%,rgba(59,130,246,0.22),transparent_70%)]"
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

            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-emerald-200/80 dark:border-emerald-500/25 bg-emerald-50/90 dark:bg-emerald-500/10 text-xs font-mono font-medium text-emerald-700 dark:text-emerald-300">
              <Radio className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">
                {creators.length} · {t.publicPages.creatorsLiveSyncBadge}
              </span>
            </div>
          </div>

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="max-w-3xl space-y-6"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-blue-200/80 dark:border-blue-500/25 bg-blue-50/90 dark:bg-blue-500/10 text-xs font-semibold text-blue-700 dark:text-blue-300">
              <BadgeCheck className="w-4 h-4 shrink-0" />
              <span>{t.publicPages.creatorBadge}</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.06] text-slate-900 dark:text-white text-balance">
              {t.publicPages.creatorTitle}
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              {t.publicPages.creatorSubtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() =>
                  document
                    .getElementById('creators-directory')
                    ?.scrollIntoView({ behavior: 'smooth' })
                }
                className="min-h-[46px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg shadow-blue-600/20 transition-all hover:scale-[1.02]"
              >
                <Users className="w-4 h-4 shrink-0" />
                <span>{t.publicPages.creatorsDirectoryTitle}</span>
                <span className="px-2 py-0.5 rounded-md bg-white/20 text-xs font-mono tabular-nums">
                  {creators.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onOpenContact(
                    'creator',
                    'YouTube Channel URL:\nChannel Handle:\nRequest: Claim Verified Instructor Profile'
                  )
                }
                className="min-h-[46px] px-6 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white/90 dark:bg-white/[0.05] hover:bg-slate-100 dark:hover:bg-white/[0.1] text-slate-800 dark:text-white text-sm font-semibold inline-flex items-center gap-2 backdrop-blur-sm transition-colors"
              >
                <BadgeCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{t.publicPages.creatorClaimBtn}</span>
              </button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* LIVE ORIGINAL CREATORS DIRECTORY (AUTO-UPDATES IN REAL TIME) */}
      <section
        id="creators-directory"
        className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 py-12 sm:py-16 space-y-7"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-3">
              <span>{t.publicPages.creatorsDirectoryTitle}</span>
              <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/70 text-sm font-mono tabular-nums text-blue-700 dark:text-blue-300">
                {filteredEntries.length}
              </span>
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
              {t.publicPages.creatorsDirectorySubtitle}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative min-w-[240px] sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.publicPages.creatorsSearchPlaceholder}
                className="w-full h-10 ps-10 pe-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/90 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
              {filterButtons.map((btn) => {
                const active = contentFilter === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => setContentFilter(btn.id)}
                    className={`h-10 px-3.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 dark:border-white/15 bg-white/80 dark:bg-slate-900/50 py-14 px-6 text-center space-y-2.5">
            <Users className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="font-display text-lg font-bold text-slate-800 dark:text-white">
              {t.publicPages.creatorsEmptyTitle}
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
              {t.publicPages.creatorsEmptyBody}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredEntries.map((entry) => {
              const creator = entry.creator;
              const initials = creator.channelName.slice(0, 2).toUpperCase();
              return (
                <article
                  key={creator.channelId}
                  className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/80 p-6 flex flex-col justify-between gap-5 transition-all hover:border-blue-500/40 hover:shadow-lg hover:shadow-slate-900/5 dark:hover:shadow-none"
                >
                  <div className="space-y-4">
                    <div className="flex items-start gap-3.5">
                      {creator.thumbnailUrl ? (
                        <img
                          src={creator.thumbnailUrl}
                          alt={creator.channelName}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-800 shrink-0"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-display font-bold text-base flex items-center justify-center shrink-0">
                          {initials}
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                            {creator.channelName}
                          </h3>
                          <BadgeCheck className="w-4 h-4 text-blue-500 shrink-0" />
                        </div>
                        <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {creator.subscriberCountHidden || creator.subscriberCount === null
                            ? t.common.hiddenByCreator
                            : `${formatCompactCount(creator.subscriberCount)} ${t.learning.subscribersLabel}`}
                        </p>
                      </div>
                    </div>

                    {creator.description && (
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                        {creator.description}
                      </p>
                    )}

                    {/* Real Published Track Counts */}
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.03] p-2.5 text-center">
                        <p className="font-display font-bold text-sm tabular-nums text-slate-900 dark:text-white">
                          {entry.publishedCoursesCount}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 justify-center">
                          <BookOpen className="w-3 h-3 text-blue-500" />
                          <span>{t.nav.courses}</span>
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.03] p-2.5 text-center">
                        <p className="font-display font-bold text-sm tabular-nums text-slate-900 dark:text-white">
                          {entry.publishedProjectsCount}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 justify-center">
                          <FolderGit2 className="w-3 h-3 text-indigo-500" />
                          <span>{t.nav.projects}</span>
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.03] p-2.5 text-center">
                        <p className="font-display font-bold text-sm tabular-nums text-slate-900 dark:text-white">
                          {entry.publishedMasterclassesCount}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 justify-center">
                          <PlaySquare className="w-3 h-3 text-emerald-500" />
                          <span>{t.nav.masterclasses}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 pt-2 border-t border-slate-200/80 dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => onOpenCreator(creator.channelId)}
                      className="flex-1 min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <span>{t.publicPages.viewCreatorProfile}</span>
                      <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void openSafeExternalUrl(
                          creator.channelUrl ||
                            `https://www.youtube.com/channel/${encodeURIComponent(creator.channelId)}`
                        )
                      }
                      aria-label={t.common.openInYouTube}
                      className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>YouTube</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* THREE CREATOR BENEFITS */}
      <section className="border-t border-slate-200/80 dark:border-white/[0.08] bg-white/60 dark:bg-white/[0.02]">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 py-12 sm:py-16">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
            {[
              {
                title: t.publicPages.creatorBenefit1Title,
                body: t.publicPages.creatorBenefit1Body,
                icon: <BadgeCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />,
              },
              {
                title: t.publicPages.creatorBenefit2Title,
                body: t.publicPages.creatorBenefit2Body,
                icon: <Layers className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
              },
              {
                title: t.publicPages.creatorBenefit3Title,
                body: t.publicPages.creatorBenefit3Body,
                icon: <UserCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
              },
            ].map((benefit) => (
              <article
                key={benefit.title}
                className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/80 p-6 sm:p-7 space-y-3"
              >
                <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center">
                  {benefit.icon}
                </div>
                <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  {benefit.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {benefit.body}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* CREATOR REQUESTS & VERIFICATION DESK */}
      <section className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 py-12 sm:py-16">
        <div className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/80 p-6 sm:p-10 space-y-6">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            {t.publicPages.creatorActionsTitle}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() =>
                onOpenContact(
                  'creator',
                  'YouTube Channel URL:\nChannel Handle:\nRequest: Claim Verified Instructor Profile'
                )
              }
              className="min-h-[54px] px-5 py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-between gap-3 transition-colors"
            >
              <span className="inline-flex items-center gap-2.5 text-start">
                <BadgeCheck className="w-4 h-4 shrink-0" />
                <span>{t.publicPages.creatorClaimBtn}</span>
              </span>
              <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" />
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenContact(
                  'creator',
                  'Playlist / Course Link:\nUpdated Category / Language / Description:'
                )
              }
              className="min-h-[54px] px-5 py-3.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center justify-between gap-3 transition-colors"
            >
              <span className="inline-flex items-center gap-2.5 text-start">
                <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{t.publicPages.creatorUpdateBtn}</span>
              </span>
              <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" />
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenContact(
                  'creator',
                  'Channel / Portfolio URL:\nMain Teaching Topics:\nLanguages Taught:'
                )
              }
              className="min-h-[54px] px-5 py-3.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center justify-between gap-3 transition-colors"
            >
              <span className="inline-flex items-center gap-2.5 text-start">
                <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{t.publicPages.creatorPartnerBtn}</span>
              </span>
              <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" />
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenContact(
                  'copyright',
                  'Channel URL:\nPlaylist / Video URL to Delist:'
                )
              }
              className="min-h-[54px] px-5 py-3.5 rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100/70 dark:hover:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold inline-flex items-center justify-between gap-3 transition-colors"
            >
              <span className="inline-flex items-center gap-2.5 text-start">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{t.publicPages.creatorRemovalBtn}</span>
              </span>
              <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
