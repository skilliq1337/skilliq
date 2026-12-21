import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  CornerDownLeft,
  FolderGit2,
  History,
  Layers,
  LayoutDashboard,
  PlaySquare,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { isProjectCourse, matchesContentLanguages } from '../../shared/learning.ts';
import { formatDuration } from '../../shared/youtube.ts';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import type { AppRoute } from '../../shared/types.ts';

const RECENT_SEARCHES_KEY = 'skilliq_recent_searches_v1';
const MAX_RECENT_SEARCHES = 5;

type SearchFilterTab =
  | 'all'
  | 'courses'
  | 'projects'
  | 'masterclasses'
  | 'creators'
  | 'categories';

interface ScoredEntry {
  key: string;
  tab: Exclude<SearchFilterTab, 'all'> | 'pages';
  score: number;
  title: string;
  subtitle: string;
  meta?: string;
  imageUrl?: string;
  isAvatar?: boolean;
  verified?: boolean;
  fallbackIcon: 'course' | 'project' | 'masterclass' | 'creator' | 'category' | 'page';
  onSelect: () => void;
}

function formatCompactMetric(value: number | null | undefined): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value
  );
}

function readRecentSearches(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function saveRecentSearch(term: string): string[] {
  const cleaned = term.trim();
  if (cleaned.length < 2) return readRecentSearches();
  const prev = readRecentSearches().filter((item) => item.toLowerCase() !== cleaned.toLowerCase());
  const next = [cleaned, ...prev].slice(0, MAX_RECENT_SEARCHES);
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors (private mode / quota).
  }
  return next;
}

function clearRecentSearchesStorage() {
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Ignore storage errors.
  }
}

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter((tok) => tok.length > 0);
}

/**
 * Multi-token weighted relevance scorer.
 * Every query token must match somewhere across the searchable fields
 * (title, creator, category, language, difficulty, description).
 */
function scoreMatch(
  tokens: string[],
  fullQuery: string,
  primary: string,
  secondary: string,
  tertiary: string
): number {
  if (tokens.length === 0) return 1;
  const p = primary.toLowerCase();
  const s = secondary.toLowerCase();
  const t = tertiary.toLowerCase();
  const combined = `${p} ${s} ${t}`;

  for (const tok of tokens) {
    if (!combined.includes(tok)) {
      return 0;
    }
  }

  let score = 10;
  if (p === fullQuery) score += 120;
  else if (p.startsWith(fullQuery)) score += 80;
  else if (p.includes(fullQuery)) score += 55;

  for (const tok of tokens) {
    if (p.startsWith(tok)) score += 20;
    else if (p.includes(tok)) score += 12;
    else if (s.includes(tok)) score += 7;
    else if (t.includes(tok)) score += 3;
  }

  return score;
}

function HighlightedText({ text, tokens }: { text: string; tokens: string[] }) {
  if (!tokens.length || !text) return <>{text}</>;
  const escaped = tokens
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((tok) => tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!escaped.length) return <>{text}</>;

  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, idx) =>
        tokens.some((tok) => part.toLowerCase() === tok.toLowerCase()) ? (
          <mark
            key={idx}
            className="bg-blue-100 dark:bg-blue-900/60 text-blue-900 dark:text-blue-100 rounded-xs px-0.5"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

interface SearchCommandModalProps {
  open: boolean;
  onClose: () => void;
  onOpenCourse: (courseId: string) => void;
  onOpenMasterclass?: (masterclassId: string) => void;
  onOpenCreator: (channelId: string) => void;
  onOpenMasterclasses: () => void;
  onSelectCategory?: (
    categoryId: string,
    targetRoute?: 'explore' | 'projects' | 'masterclasses'
  ) => void;
  onNavigate?: (route: AppRoute) => void;
}

export function SearchCommandModal({
  open,
  onClose,
  onOpenCourse,
  onOpenMasterclass,
  onOpenCreator,
  onOpenMasterclasses,
  onSelectCategory,
  onNavigate,
}: SearchCommandModalProps) {
  const { t } = useI18n();
  const { firebaseUser, contentLanguages } = useAuth();
  const { courses, masterclasses, creators, categories } = usePlatform();

  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SearchFilterTab>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => readRecentSearches());
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setRecentSearches(readRecentSearches());
      setActiveTab('all');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    } else {
      setQuery('');
    }
  }, [open]);

  const creatorById = useMemo(
    () => new Map(creators.map((cr) => [cr.channelId, cr])),
    [creators]
  );

  const tokens = useMemo(() => tokenizeQuery(query), [query]);
  const fullQuery = query.trim().toLowerCase();

  const ranked = useMemo(() => {
    const courseEntries: ScoredEntry[] = [];
    const projectEntries: ScoredEntry[] = [];
    const masterclassEntries: ScoredEntry[] = [];
    const creatorEntries: ScoredEntry[] = [];
    const categoryEntries: ScoredEntry[] = [];
    const pageEntries: ScoredEntry[] = [];

    for (const c of courses) {
      if (c.status !== 'published') continue;
      if (!matchesContentLanguages(c.language, contentLanguages)) continue;
      const isProject = isProjectCourse(c);
      const score = scoreMatch(
        tokens,
        fullQuery,
        c.title,
        `${c.channelName} ${c.categoryName}`,
        `${c.language} ${c.difficulty} ${c.description || ''} ${isProject ? 'project build' : 'course playlist'}`
      );
      if (score <= 0) continue;

      const entry: ScoredEntry = {
        key: `course:${c.id}`,
        tab: isProject ? 'projects' : 'courses',
        score: score + (tokens.length === 0 ? (c.enrollmentCount || 0) * 0.01 : 0),
        title: c.title,
        subtitle: `${c.categoryName} · ${c.channelName}`,
        meta: `${c.lessonCount} ${t.common.lessons} · ${formatDuration(c.totalDurationSeconds)}`,
        imageUrl: c.thumbnailUrl,
        fallbackIcon: isProject ? 'project' : 'course',
        onSelect: () => {
          if (fullQuery.length >= 2) setRecentSearches(saveRecentSearch(query));
          onOpenCourse(c.id);
          onClose();
        },
      };

      if (isProject) projectEntries.push(entry);
      else courseEntries.push(entry);
    }

    for (const m of masterclasses) {
      if (m.status !== 'published') continue;
      if (!matchesContentLanguages(m.language, contentLanguages)) continue;
      const score = scoreMatch(
        tokens,
        fullQuery,
        m.title,
        `${m.channelName} ${m.categoryName}`,
        `${m.language} ${m.description || ''} masterclass lecture talk`
      );
      if (score <= 0) continue;

      const views = formatCompactMetric(m.viewCount);
      masterclassEntries.push({
        key: `mc:${m.id}`,
        tab: 'masterclasses',
        score: score + (tokens.length === 0 ? (m.viewCount || 0) * 0.00001 : 0),
        title: m.title,
        subtitle: `${m.categoryName} · ${m.channelName}`,
        meta: views ? `${formatDuration(m.durationSeconds)} · ${views} ${t.learning.views}` : formatDuration(m.durationSeconds),
        imageUrl: m.thumbnailUrl,
        fallbackIcon: 'masterclass',
        onSelect: () => {
          if (fullQuery.length >= 2) setRecentSearches(saveRecentSearch(query));
          if (onOpenMasterclass) onOpenMasterclass(m.id);
          else onOpenMasterclasses();
          onClose();
        },
      });
    }

    for (const cr of creators) {
      const score = scoreMatch(
        tokens,
        fullQuery,
        cr.channelName,
        cr.channelId,
        `${cr.description || ''} creator youtube channel`
      );
      if (score <= 0) continue;

      const subs =
        cr.subscriberCountHidden || cr.subscriberCount === null
          ? null
          : formatCompactMetric(cr.subscriberCount);
      creatorEntries.push({
        key: `creator:${cr.channelId}`,
        tab: 'creators',
        score: score + (tokens.length === 0 ? (cr.subscriberCount || 0) * 0.000001 : 0),
        title: cr.channelName,
        subtitle: t.learning.originalCreator,
        meta: subs ? `${subs} ${t.learning.subscribersLabel}` : undefined,
        imageUrl: cr.thumbnailUrl,
        isAvatar: true,
        verified: true,
        fallbackIcon: 'creator',
        onSelect: () => {
          if (fullQuery.length >= 2) setRecentSearches(saveRecentSearch(query));
          onOpenCreator(cr.channelId);
          onClose();
        },
      });
    }

    if (onSelectCategory) {
      for (const cat of categories) {
        const score = scoreMatch(tokens, fullQuery, cat.name, cat.slug || '', 'category topic');
        if (score <= 0) continue;
        categoryEntries.push({
          key: `cat:${cat.id}`,
          tab: 'categories',
          score,
          title: cat.name,
          subtitle: t.learning.taxonomyMenuLabel,
          fallbackIcon: 'category',
          onSelect: () => {
            if (fullQuery.length >= 2) setRecentSearches(saveRecentSearch(query));
            onSelectCategory(cat.id, 'explore');
            onClose();
          },
        });
      }
    }

    // Quick page jumps when user types a query
    if (onNavigate && tokens.length > 0) {
      const quickPages: Array<{ route: AppRoute; title: string; keywords: string }> = [
        { route: 'explore', title: t.nav.courses, keywords: 'courses explore catalog playlists' },
        { route: 'projects', title: t.nav.projects, keywords: 'projects build practice portfolio' },
        { route: 'masterclasses', title: t.nav.masterclasses, keywords: 'masterclass lectures talks videos' },
        ...(firebaseUser
          ? [
              { route: 'dashboard' as AppRoute, title: t.nav.dashboard, keywords: 'dashboard home overview' },
              { route: 'bookmarks' as AppRoute, title: t.nav.bookmarks, keywords: 'bookmarks saved favorites' },
              { route: 'certificates' as AppRoute, title: t.nav.certificates, keywords: 'certificates diploma verify' },
              { route: 'history' as AppRoute, title: t.nav.history, keywords: 'history watched recent' },
              { route: 'achievements' as AppRoute, title: t.nav.achievements, keywords: 'achievements xp badges streak' },
              { route: 'community' as AppRoute, title: t.nav.community, keywords: 'community chat groups messages' },
            ]
          : []),
      ];

      for (const page of quickPages) {
        const score = scoreMatch(tokens, fullQuery, page.title, page.keywords, 'page navigate');
        if (score <= 0) continue;
        pageEntries.push({
          key: `page:${page.route}`,
          tab: 'pages',
          score: score - 5,
          title: page.title,
          subtitle: t.nav.explore,
          fallbackIcon: 'page',
          onSelect: () => {
            onNavigate(page.route);
            onClose();
          },
        });
      }
    }

    const sortDesc = (arr: ScoredEntry[]) => arr.sort((a, b) => b.score - a.score);
    sortDesc(courseEntries);
    sortDesc(projectEntries);
    sortDesc(masterclassEntries);
    sortDesc(creatorEntries);
    sortDesc(categoryEntries);
    sortDesc(pageEntries);

    return {
      courses: courseEntries,
      projects: projectEntries,
      masterclasses: masterclassEntries,
      creators: creatorEntries,
      categories: categoryEntries,
      pages: pageEntries,
      totalCount:
        courseEntries.length +
        projectEntries.length +
        masterclassEntries.length +
        creatorEntries.length +
        categoryEntries.length,
    };
  }, [
    courses,
    masterclasses,
    creators,
    categories,
    contentLanguages,
    tokens,
    fullQuery,
    query,
    firebaseUser,
    t,
    onOpenCourse,
    onOpenMasterclass,
    onOpenMasterclasses,
    onOpenCreator,
    onSelectCategory,
    onNavigate,
    onClose,
  ]);

  const visibleEntries = useMemo<ScoredEntry[]>(() => {
    if (activeTab === 'courses') return ranked.courses.slice(0, 20);
    if (activeTab === 'projects') return ranked.projects.slice(0, 20);
    if (activeTab === 'masterclasses') return ranked.masterclasses.slice(0, 20);
    if (activeTab === 'creators') return ranked.creators.slice(0, 20);
    if (activeTab === 'categories') return ranked.categories.slice(0, 20);

    if (tokens.length === 0) {
      return [
        ...ranked.courses.slice(0, 4),
        ...ranked.projects.slice(0, 3),
        ...ranked.masterclasses.slice(0, 3),
        ...ranked.creators.slice(0, 3),
      ];
    }

    return [
      ...ranked.courses.slice(0, 5),
      ...ranked.projects.slice(0, 4),
      ...ranked.masterclasses.slice(0, 4),
      ...ranked.creators.slice(0, 4),
      ...ranked.categories.slice(0, 4),
      ...ranked.pages.slice(0, 3),
    ];
  }, [activeTab, ranked, tokens.length]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, activeTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (visibleEntries.length ? (prev + 1) % visibleEntries.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          visibleEntries.length ? (prev - 1 + visibleEntries.length) % visibleEntries.length : 0
        );
      } else if (e.key === 'Enter' && visibleEntries[activeIndex]) {
        e.preventDefault();
        visibleEntries[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, visibleEntries, activeIndex, onClose]);

  useEffect(() => {
    const row = listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!open) return null;

  const tabs: Array<{ id: SearchFilterTab; label: string; count: number }> = [
    { id: 'all', label: t.common.all, count: ranked.totalCount },
    { id: 'courses', label: t.nav.courses, count: ranked.courses.length },
    { id: 'projects', label: t.nav.projects, count: ranked.projects.length },
    { id: 'masterclasses', label: t.nav.masterclasses, count: ranked.masterclasses.length },
    { id: 'creators', label: t.learning.originalCreator.split(' ').slice(-1)[0] || 'Creators', count: ranked.creators.length },
    ...(onSelectCategory
      ? [{ id: 'categories' as SearchFilterTab, label: t.learning.taxonomyMenuLabel, count: ranked.categories.length }]
      : []),
  ];

  const renderFallbackIcon = (kind: ScoredEntry['fallbackIcon']) => {
    switch (kind) {
      case 'project':
        return <FolderGit2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'masterclass':
        return <PlaySquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
      case 'creator':
        return <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'category':
        return <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />;
      case 'page':
        return <LayoutDashboard className="w-4 h-4 text-slate-500" />;
      default:
        return <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
    }
  };

  // Top categories suggestion chips for empty search state
  const topCategories = categories.slice(0, 6);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-start justify-center pt-8 sm:pt-16 p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.common.searchPlaceholder}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[85dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 px-4 h-14 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <Search className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
          <input
            ref={inputRef}
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.common.searchPlaceholder}
            className="flex-1 min-w-0 bg-transparent text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label={t.learning.clearFilters}
              className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
          >
            Esc
          </button>
        </div>

        {/* Interactive Filter Tabs */}
        <div className="flex items-center gap-1 px-3 py-2 border-b border-slate-100 dark:border-slate-800/80 overflow-x-auto shrink-0 bg-slate-50/60 dark:bg-slate-900/60">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono tabular-nums text-[10px] text-slate-400">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Smart Empty-Query Helpers (Recent Searches + Quick Topics) */}
        {tokens.length === 0 && (recentSearches.length > 0 || topCategories.length > 0) && activeTab === 'all' && (
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800/80 space-y-2.5 shrink-0">
            {recentSearches.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                    <History className="w-3 h-3" />
                    {t.nav.history}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearRecentSearchesStorage();
                      setRecentSearches([]);
                    }}
                    className="text-[11px] text-slate-400 hover:text-red-500 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    {t.learning.clearFilters}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => setQuery(term)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-xs text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {topCategories.length > 0 && onSelectCategory && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className="text-[11px] font-medium text-slate-400">{t.learning.taxonomyMenuLabel}:</span>
                {topCategories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setQuery(cat.name)}
                    className="text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:underline transition-colors cursor-pointer"
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Ranked Results List */}
        <div ref={listRef} className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
          {visibleEntries.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Search className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {t.common.noResults}
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveTab('all');
                }}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {t.learning.clearFilters}
              </button>
            </div>
          ) : (
            visibleEntries.map((entry, idx) => {
              const isSelected = idx === activeIndex;
              const isCreatorFallback = entry.fallbackIcon === 'creator';
              const creatorThumb =
                isCreatorFallback && entry.imageUrl ? entry.imageUrl : undefined;

              return (
                <button
                  key={entry.key}
                  data-idx={idx}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={entry.onSelect}
                  className={`w-full px-4 py-2.5 flex items-center gap-3 text-start transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50/80 dark:bg-blue-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  {/* Thumbnail / Avatar / Icon */}
                  {entry.imageUrl && !entry.isAvatar ? (
                    <div className="w-16 h-10 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0 border border-slate-200/60 dark:border-slate-700/60">
                      <img
                        src={resolveAssetUrl(entry.imageUrl)}
                        alt={entry.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : creatorThumb ? (
                    <div className="w-10 h-10 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0 border border-slate-200 dark:border-slate-700">
                      <img
                        src={resolveAssetUrl(creatorThumb)}
                        alt={entry.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                      {renderFallbackIcon(entry.fallbackIcon)}
                    </div>
                  )}

                  {/* Text Content */}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        <HighlightedText text={entry.title} tokens={tokens} />
                      </p>
                      {entry.verified && (
                        <BadgeCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      <HighlightedText text={entry.subtitle} tokens={tokens} />
                      {entry.meta && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">{entry.meta}</span>
                        </>
                      )}
                    </p>
                  </div>

                  {/* Subtle action indicator */}
                  <span
                    className={`shrink-0 transition-opacity ${
                      isSelected ? 'opacity-100 text-blue-600 dark:text-blue-400' : 'opacity-0'
                    }`}
                    aria-hidden="true"
                  >
                    {entry.tab === 'pages' ? (
                      <ArrowUpRight className="w-4 h-4" />
                    ) : (
                      <CornerDownLeft className="w-4 h-4" />
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Minimal Keyboard Hint Footer */}
        <div className="hidden sm:flex items-center justify-between px-4 py-2 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/70 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                ↑↓
              </kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                ↵
              </kbd>
              Open
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                Esc
              </kbd>
              {t.common.close}
            </span>
          </div>
          <span className="font-mono tabular-nums">
            {ranked.totalCount} {t.learning.matchingResults}
          </span>
        </div>
      </div>
    </div>
  );
}
