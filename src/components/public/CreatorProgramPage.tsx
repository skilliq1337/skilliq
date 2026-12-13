import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Layers,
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
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import type { AppRoute, CreatorChannel } from '../../shared/types.ts';

type CreatorDirectoryFilter = 'all' | 'courses' | 'projects' | 'masterclasses';

const CREATORS_PER_PAGE = 12;

function getPaginationRange(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  if (start > 2) pages.push('ellipsis');
  for (let page = start; page <= end; page += 1) {
    pages.push(page);
  }
  if (end < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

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
  const [currentPage, setCurrentPage] = useState(1);

  const publishedCourses = useMemo(
    () => courses.filter((c) => c.status === 'published'),
    [courses]
  );
  const publishedMasterclasses = useMemo(
    () => masterclasses.filter((m) => m.status === 'published'),
    [masterclasses]
  );

  // Automatically combine synced creator profiles with any channel present on published tracks
  const effectiveCreators = useMemo(() => {
    const byId = new Map<string, CreatorChannel>();
    for (const creator of creators) {
      if (creator.channelId) {
        byId.set(creator.channelId, creator);
      }
    }
    for (const course of publishedCourses) {
      if (course.channelId && !byId.has(course.channelId)) {
        byId.set(course.channelId, {
          channelId: course.channelId,
          channelName: course.channelName || 'Creator',
          channelUrl: `https://www.youtube.com/channel/${encodeURIComponent(course.channelId)}`,
          thumbnailUrl: course.thumbnailUrl || '',
          subscriberCount: null,
          subscriberCountHidden: true,
          videoCount: null,
          description: '',
          syncedAt: course.updatedAt || course.createdAt,
        });
      }
    }
    for (const mc of publishedMasterclasses) {
      if (mc.channelId && !byId.has(mc.channelId)) {
        byId.set(mc.channelId, {
          channelId: mc.channelId,
          channelName: mc.channelName || 'Creator',
          channelUrl: `https://www.youtube.com/channel/${encodeURIComponent(mc.channelId)}`,
          thumbnailUrl: mc.thumbnailUrl || '',
          subscriberCount: null,
          subscriberCountHidden: true,
          videoCount: null,
          description: '',
          syncedAt: mc.updatedAt || mc.createdAt,
        });
      }
    }
    return Array.from(byId.values());
  }, [creators, publishedCourses, publishedMasterclasses]);

  const creatorEntries = useMemo(
    () => buildCreatorDirectoryEntries(effectiveCreators, publishedCourses, publishedMasterclasses),
    [effectiveCreators, publishedCourses, publishedMasterclasses]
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

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / CREATORS_PER_PAGE));

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, contentFilter]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedEntries = useMemo(() => {
    const startIdx = (currentPage - 1) * CREATORS_PER_PAGE;
    return filteredEntries.slice(startIdx, startIdx + CREATORS_PER_PAGE);
  }, [currentPage, filteredEntries]);

  const paginationItems = useMemo(
    () => getPaginationRange(currentPage, totalPages),
    [currentPage, totalPages]
  );

  const handlePageChange = (page: number) => {
    const clamped = Math.max(1, Math.min(totalPages, page));
    if (clamped === currentPage) return;
    setCurrentPage(clamped);
    document.getElementById('creators-directory')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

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
                {creatorEntries.length} · {t.publicPages.creatorsLiveSyncBadge}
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
                  {creatorEntries.length}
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
          <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {paginatedEntries.map((entry) => {
                const creator = entry.creator;
                const initials = creator.channelName.slice(0, 2).toUpperCase();
                return (
                  <button
                    key={creator.channelId}
                    type="button"
                    onClick={() => onOpenCreator(creator.channelId)}
                    className="group w-full text-start rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/80 p-4 sm:p-5 flex items-center gap-3.5 transition-all hover:border-blue-500/50 hover:-translate-y-0.5 hover:shadow-md hover:shadow-slate-900/5 dark:hover:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {creator.thumbnailUrl ? (
                      <img
                        src={resolveAssetUrl(creator.thumbnailUrl)}
                        alt={creator.channelName}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-2xl object-cover border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-slate-800 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                          {creator.channelName}
                        </h3>
                        <BadgeCheck
                          aria-label="Verified creator"
                          className="w-4 h-4 text-blue-500 shrink-0"
                        />
                      </div>
                      <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                        {creator.subscriberCountHidden || creator.subscriberCount === null
                          ? t.common.hiddenByCreator
                          : `${formatCompactCount(creator.subscriberCount)} ${t.learning.subscribersLabel}`}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 border-t border-slate-200/80 dark:border-white/[0.08]">
                <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {(currentPage - 1) * CREATORS_PER_PAGE + 1}–
                  {Math.min(currentPage * CREATORS_PER_PAGE, filteredEntries.length)} /{' '}
                  {filteredEntries.length}
                </p>

                <nav
                  aria-label="Creators pages"
                  className="inline-flex items-center gap-1.5"
                >
                  <button
                    type="button"
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage === 1}
                    aria-label="Previous page"
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1 transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
                  </button>

                  {paginationItems.map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${idx}`}
                        className="px-2 text-xs font-mono text-slate-400"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => handlePageChange(item)}
                        aria-current={item === currentPage ? 'page' : undefined}
                        className={`min-w-[40px] min-h-[40px] px-2.5 rounded-xl border text-xs font-mono font-semibold tabular-nums transition-colors ${
                          item === currentPage
                            ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                            : 'border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        {item}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    aria-label="Next page"
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/80 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1 transition-colors"
                  >
                    <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                  </button>
                </nav>
              </div>
            )}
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
