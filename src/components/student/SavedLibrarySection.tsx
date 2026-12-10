import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Bookmark,
  BookOpen,
  Clock,
  Compass,
  Play,
  PlayCircle,
  PlaySquare,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { formatDuration } from '../../shared/youtube.ts';
import { isProjectCourse, matchesContentLanguages } from '../../shared/learning.ts';
import { PaginationControls } from '../common/PaginationControls.tsx';
import type { AppRoute, Course, Masterclass } from '../../shared/types.ts';

interface SavedLibrarySectionProps {
  onNavigate: (route: AppRoute) => void;
  onOpenCourse: (courseId: string) => void;
  onOpenMasterclass: (masterclassId: string) => void;
  onOpenCreator: (channelId: string) => void;
  showHeader?: boolean;
  pageSize?: number;
}

type LibraryFilter = 'all' | 'course' | 'masterclass';

type SavedEntry =
  | { kind: 'course'; savedAt: string; item: Course }
  | { kind: 'masterclass'; savedAt: string; item: Masterclass };

export function SavedLibrarySection({
  onNavigate,
  onOpenCourse,
  onOpenMasterclass,
  onOpenCreator,
  showHeader = true,
  pageSize = 3,
}: SavedLibrarySectionProps) {
  const { t } = useI18n();
  const { contentLanguages } = useAuth();
  const {
    courses,
    masterclasses,
    bookmarks,
    courseProgress,
    toggleBookmark,
  } = usePlatform();

  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [page, setPage] = useState(1);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});

  const activeContentLangs = contentLanguages;

  const savedEntries = useMemo<SavedEntry[]>(() => {
    const entries: SavedEntry[] = [];
    for (const bm of bookmarks) {
      if (bm.itemType === 'course') {
        const course = courses.find(
          (c) =>
            c.id === bm.itemId &&
            c.status === 'published' &&
            matchesContentLanguages(c.language, activeContentLangs)
        );
        if (course) {
          entries.push({ kind: 'course', savedAt: bm.createdAt, item: course });
        }
      } else if (bm.itemType === 'masterclass') {
        const mc = masterclasses.find(
          (m) =>
            m.id === bm.itemId &&
            m.status === 'published' &&
            matchesContentLanguages(m.language, activeContentLangs)
        );
        if (mc) {
          entries.push({ kind: 'masterclass', savedAt: bm.createdAt, item: mc });
        }
      }
    }
    return entries.sort(
      (a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime()
    );
  }, [activeContentLangs, bookmarks, courses, masterclasses]);

  const savedCoursesCount = useMemo(
    () => savedEntries.filter((e) => e.kind === 'course').length,
    [savedEntries]
  );
  const savedMasterclassesCount = useMemo(
    () => savedEntries.filter((e) => e.kind === 'masterclass').length,
    [savedEntries]
  );

  const visibleEntries = useMemo(() => {
    if (filter === 'all') return savedEntries;
    return savedEntries.filter((e) => e.kind === filter);
  }, [filter, savedEntries]);

  const totalPages = Math.max(1, Math.ceil(visibleEntries.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  useEffect(() => {
    if (page !== safePage) {
      setPage(safePage);
    }
  }, [page, safePage]);

  const pagedEntries = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return visibleEntries.slice(start, start + pageSize);
  }, [pageSize, safePage, visibleEntries]);

  return (
    <section
      aria-labelledby={showHeader ? 'saved-library-title' : undefined}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-xs"
    >
      {showHeader && (
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
              <Bookmark className="w-4 h-4 fill-current" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="saved-library-title"
                  className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100"
                >
                  {t.gamification.savedLibraryTitle}
                </h2>
                <span className="font-mono tabular-nums text-xs px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {savedEntries.length}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {t.gamification.savedLibrarySubtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <div
              role="tablist"
              aria-label={t.gamification.savedLibraryTitle}
              className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/70 max-w-full overflow-x-auto"
            >
              {(
                [
                  { id: 'all', label: `${t.common.all} (${savedEntries.length})` },
                  { id: 'course', label: `${t.nav.courses} (${savedCoursesCount})` },
                  { id: 'masterclass', label: `${t.nav.masterclasses} (${savedMasterclassesCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.id}
                  onClick={() => {
                    setFilter(tab.id);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {savedEntries.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('bookmarks')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 px-2 py-1"
              >
                <span>{t.nav.bookmarks}</span>
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            )}
          </div>
        </div>
      )}

      {!showHeader && savedEntries.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label={t.gamification.savedLibraryTitle}
            className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/70 max-w-full overflow-x-auto"
          >
            {(
              [
                { id: 'all', label: `${t.common.all} (${savedEntries.length})` },
                { id: 'course', label: `${t.nav.courses} (${savedCoursesCount})` },
                { id: 'masterclass', label: `${t.nav.masterclasses} (${savedMasterclassesCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                onClick={() => {
                  setFilter(tab.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {savedEntries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-8 text-center space-y-4">
          <div className="w-11 h-11 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto text-slate-400">
            <Bookmark className="w-5 h-5" />
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            {t.gamification.savedLibraryEmpty}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('explore')}
              className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{t.nav.explore}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('masterclasses')}
              className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
            >
              <PlaySquare className="w-3.5 h-3.5" />
              <span>{t.nav.exploreMasterclasses}</span>
            </button>
          </div>
        </div>
      ) : visibleEntries.length === 0 ? (
        <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {t.common.noResults}
        </div>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {pagedEntries.map((entry) => {
            const isCourse = entry.kind === 'course';
            const item = entry.item;
            const thumbKey = `${entry.kind}:${item.id}`;
            const thumbBroken = failedThumbs[thumbKey] || !item.thumbnailUrl;
            const cp = isCourse
              ? courseProgress.find((p) => p.courseId === item.id)
              : undefined;

            const handleOpen = () => {
              if (isCourse) {
                onOpenCourse(item.id);
              } else {
                onOpenMasterclass(item.id);
              }
            };

            return (
              <article
                key={thumbKey}
                className="group bg-slate-50/50 dark:bg-slate-950/40 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col hover:border-blue-300 dark:hover:border-blue-800 transition-colors"
              >
                <div className="relative aspect-video bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <button
                    type="button"
                    onClick={handleOpen}
                    className="w-full h-full block text-start"
                  >
                    {!thumbBroken ? (
                      <img
                        src={item.thumbnailUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedThumbs((prev) => ({ ...prev, [thumbKey]: true }))
                        }
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-4 text-slate-500">
                        {isCourse ? (
                          <BookOpen className="w-7 h-7 mb-1.5 text-slate-400" />
                        ) : (
                          <PlayCircle className="w-7 h-7 mb-1.5 text-slate-400" />
                        )}
                        <span className="text-xs font-medium line-clamp-2 text-center">
                          {item.title}
                        </span>
                      </div>
                    )}
                  </button>

                  <span
                    className={`absolute top-2.5 start-2.5 px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide backdrop-blur-md border ${
                      isCourse
                        ? isProjectCourse(item as Course)
                          ? 'bg-amber-600/90 text-white border-amber-500/40'
                          : 'bg-blue-600/90 text-white border-blue-500/40'
                        : 'bg-indigo-600/90 text-white border-indigo-500/40'
                    }`}
                  >
                    {isCourse
                      ? isProjectCourse(item as Course)
                        ? t.projects.badgeLabel
                        : t.nav.courses
                      : t.nav.masterclasses}
                  </span>

                  <button
                    type="button"
                    onClick={() => void toggleBookmark(entry.kind, item.id)}
                    title={t.gamification.removeBookmark}
                    aria-label={t.gamification.removeBookmark}
                    className="absolute top-2.5 end-2.5 w-8 h-8 rounded-lg bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-blue-600 hover:text-red-500 transition-colors"
                  >
                    <Bookmark className="w-4 h-4 fill-current" />
                  </button>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate">{item.categoryName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="uppercase font-mono">{item.language}</span>
                    </div>

                    <button
                      type="button"
                      onClick={handleOpen}
                      className="text-start block w-full"
                    >
                      <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {item.title}
                      </h3>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenCreator(item.channelId)}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 truncate max-w-full"
                    >
                      <span className="truncate">{item.channelName}</span>
                      <BadgeCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                    </button>
                  </div>

                  <div className="space-y-2 pt-2.5 border-t border-slate-200/80 dark:border-slate-800">
                    {isCourse && cp && (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          <span>{t.learning.watchProgressLabel}</span>
                          <span>{cp.progressPercent}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-blue-600 transition-all"
                            style={{ width: `${Math.min(100, cp.progressPercent)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        {isCourse ? (
                          <>
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>
                              {(item as Course).lessonCount}{' '}
                              {isProjectCourse(item as Course)
                                ? t.projects.practiceVideosLabel
                                : t.common.lessons}
                            </span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            <span>{formatDuration((item as Masterclass).durationSeconds)}</span>
                          </>
                        )}
                      </span>

                      <button
                        type="button"
                        onClick={handleOpen}
                        className="font-sans text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                      >
                        <Play className="w-3 h-3" />
                        <span>
                          {isCourse
                            ? isProjectCourse(item as Course)
                              ? t.projects.startProject
                              : t.learning.startCourse
                            : t.nav.masterclasses}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
          </div>
          <PaginationControls
            currentPage={safePage}
            totalItems={visibleEntries.length}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </>
      )}
    </section>
  );
}
