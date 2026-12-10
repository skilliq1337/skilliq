import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  FolderKanban,
  Globe,
  Layers,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import type { AppLanguage, DifficultyLevel } from '../../shared/types.ts';

export interface SmartCategoryOption {
  id: string;
  name: string;
  count: number;
  parentId?: string;
  orderIndex?: number;
}

export interface SmartSortOption {
  value: string;
  label: string;
}

interface SmartTaxonomyNode {
  option: SmartCategoryOption;
  depth: number;
  children: SmartTaxonomyNode[];
  matchesSelfOrDescendant: boolean;
}

interface CategoryFilterSidebarProps {
  categories: SmartCategoryOption[];
  totalMatchingAllCategories: number;
  filteredCount: number;
  totalCount: number;
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  selectedLanguage: 'all' | AppLanguage;
  onSelectLanguage: (lang: 'all' | AppLanguage) => void;
  languageCounts?: Partial<Record<AppLanguage, number>>;
  selectedDifficulty?: 'all' | DifficultyLevel;
  onSelectDifficulty?: (diff: 'all' | DifficultyLevel) => void;
  difficultyCounts?: Partial<Record<DifficultyLevel, number>>;
  sortBy: string;
  sortOptions: SmartSortOption[];
  onSortChange: (value: string) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
}

const LANGUAGE_LABELS: Array<{ code: AppLanguage; short: string; name: string }> = [
  { code: 'en', short: 'EN', name: 'English' },
  { code: 'fr', short: 'FR', name: 'Français' },
  { code: 'es', short: 'ES', name: 'Español' },
  { code: 'ar', short: 'AR', name: 'العربية' },
];

export function CategoryFilterSidebar({
  categories,
  totalMatchingAllCategories,
  filteredCount,
  totalCount,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  selectedLanguage,
  onSelectLanguage,
  languageCounts,
  selectedDifficulty,
  onSelectDifficulty,
  difficultyCounts,
  sortBy,
  sortOptions,
  onSortChange,
  hasActiveFilters,
  onResetFilters,
}: CategoryFilterSidebarProps) {
  const { t } = useI18n();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [categorySearch, setCategorySearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  // Automatically expand ancestors of selectedCategory so deep selections remain visible
  useEffect(() => {
    if (!selectedCategory || selectedCategory === 'all') return;
    const byId = new Map(categories.map((c) => [c.id, c]));
    const ancestors: string[] = [];
    const seen = new Set<string>();
    let curr = byId.get(selectedCategory);
    while (curr && !seen.has(curr.id)) {
      seen.add(curr.id);
      ancestors.push(curr.id);
      curr = curr.parentId ? byId.get(curr.parentId) : undefined;
    }
    if (ancestors.length > 0) {
      setExpandedIds((prev) => {
        const next = new Set(prev);
        for (const id of ancestors) next.add(id);
        return next;
      });
    }
  }, [categories, selectedCategory]);

  const taxonomyNodes = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    const byId = new Map(categories.map((c) => [c.id, c]));
    const childrenMap = new Map<string, SmartCategoryOption[]>();
    const roots: SmartCategoryOption[] = [];

    for (const c of categories) {
      if (!c.parentId || c.parentId === c.id || !byId.has(c.parentId)) {
        roots.push(c);
      } else {
        const list = childrenMap.get(c.parentId) || [];
        list.push(c);
        childrenMap.set(c.parentId, list);
      }
    }

    const sortSiblings = (list: SmartCategoryOption[]) =>
      [...list].sort((a, b) => {
        const oA = typeof a.orderIndex === 'number' ? a.orderIndex : 9999;
        const oB = typeof b.orderIndex === 'number' ? b.orderIndex : 9999;
        if (oA !== oB) return oA - oB;
        if (b.count !== a.count) return b.count - a.count;
        return a.name.localeCompare(b.name);
      });

    const visited = new Set<string>();
    const buildNode = (opt: SmartCategoryOption, depth: number): SmartTaxonomyNode => {
      visited.add(opt.id);
      const rawChildren = sortSiblings(childrenMap.get(opt.id) || []).filter(
        (ch) => !visited.has(ch.id)
      );
      const children = rawChildren.map((ch) => buildNode(ch, depth + 1));
      const selfMatch = !q || opt.name.toLowerCase().includes(q);
      const descendantMatch = children.some((ch) => ch.matchesSelfOrDescendant);
      return {
        option: opt,
        depth,
        children,
        matchesSelfOrDescendant: selfMatch || descendantMatch,
      };
    };

    return sortSiblings(roots)
      .filter((r) => !visited.has(r.id))
      .map((r) => buildNode(r, 0))
      .filter((n) => n.matchesSelfOrDescendant);
  }, [categories, categorySearch]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderTaxonomyNodes = (nodes: SmartTaxonomyNode[]): React.ReactNode => {
    const q = categorySearch.trim();
    return nodes.map((node) => {
      const cat = node.option;
      const active = selectedCategory === cat.id;
      const visibleChildren = q
        ? node.children.filter((ch) => ch.matchesSelfOrDescendant)
        : node.children;
      const hasChildren = visibleChildren.length > 0;
      const isExpanded = Boolean(q) || expandedIds.has(cat.id) || node.depth === 0 && active;
      const indentPx = 10 + Math.min(node.depth, 4) * 14;

      return (
        <div key={cat.id}>
          <div
            className={`w-full flex items-center justify-between gap-1 pe-2.5 transition-colors border-s-2 ${
              active
                ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 text-blue-700 dark:text-blue-300 font-semibold'
                : cat.count === 0
                ? 'border-transparent text-slate-400 dark:text-slate-500 hover:bg-slate-100/70 dark:hover:bg-slate-800/40'
                : 'border-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/50'
            }`}
            style={{ paddingInlineStart: `${indentPx}px` }}
          >
            {hasChildren ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleExpand(cat.id);
                }}
                aria-label={isExpanded ? 'Collapse' : 'Expand'}
                className="w-6 h-7 rounded inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
              >
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                )}
              </button>
            ) : node.depth > 0 ? (
              <CornerDownRight className="w-3 h-3 text-slate-400 shrink-0 me-1" />
            ) : (
              <span className="w-4 shrink-0" />
            )}

            <button
              type="button"
              onClick={() => onSelectCategory(active ? 'all' : cat.id)}
              className={`flex-1 min-w-0 flex items-center justify-between gap-2 py-2 lg:py-1.5 text-start ${
                node.depth === 0 ? 'text-xs' : 'text-[11px]'
              }`}
            >
              <span className="truncate">{cat.name}</span>
              <span className="font-mono tabular-nums text-[11px] opacity-80 shrink-0">
                {cat.count}
              </span>
            </button>
          </div>

          {hasChildren && isExpanded && (
            <div className="space-y-0.5">{renderTaxonomyNodes(visibleChildren)}</div>
          )}
        </div>
      );
    });
  };

  const activeFilterCount =
    (selectedCategory !== 'all' ? 1 : 0) +
    (selectedDifficulty && selectedDifficulty !== 'all' ? 1 : 0) +
    (selectedLanguage !== 'all' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  return (
    <div className="w-full lg:w-72 xl:w-80 shrink-0">
      {/* Mobile / Tablet Compact Filter Trigger */}
      <div className="lg:hidden flex items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          className="inline-flex items-center gap-2 min-h-[40px] text-sm font-semibold text-slate-900 dark:text-slate-100"
        >
          <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>{t.learning.smartFilters}</span>
          {activeFilterCount > 0 && (
            <span className="font-mono tabular-nums text-xs text-blue-600 dark:text-blue-400">
              ({activeFilterCount})
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform ${mobileOpen ? 'rotate-180' : ''}`}
          />
        </button>

        <div className="flex items-center gap-3">
          <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {filteredCount}/{totalCount} {t.learning.matchingResults}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.learning.clearFilters}</span>
            </button>
          )}
        </div>
      </div>

      {/* Desktop Sticky Unboxed Sidebar */}
      <aside
        aria-label={t.learning.smartFilters}
        className={`${
          mobileOpen ? 'block pt-4 pb-6 border-b border-slate-200 dark:border-slate-800 mb-6' : 'hidden'
        } lg:block lg:sticky lg:top-24 lg:border-e lg:border-slate-200/80 dark:lg:border-slate-800/80 lg:pe-6 space-y-6`}
      >
        {/* Sidebar Header */}
        <div className="hidden lg:flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {t.learning.smartFilters}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
              {filteredCount}/{totalCount}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                title={t.learning.clearFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t.learning.clearFilters}</span>
              </button>
            )}
          </div>
        </div>

        {/* Keyword Search */}
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            {t.common.search}
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t.common.searchPlaceholder}
              className="w-full h-9 ps-9 pe-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label={t.common.close}
                className="absolute top-1/2 -translate-y-1/2 end-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Multi-Level Learning Taxonomy Filter Tree */}
        <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <FolderKanban className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              {t.learning.filterCategory}
            </span>
            <span className="font-mono tabular-nums text-[11px] text-slate-400">
              {categories.length}
            </span>
          </div>

          {categories.length > 4 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
              <input
                type="text"
                value={categorySearch}
                onChange={(e) => setCategorySearch(e.target.value)}
                placeholder={t.learning.searchTopicsPlaceholder}
                className="w-full h-8 ps-8 pe-7 rounded-md border border-slate-200/80 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-900/50 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600"
              />
              {categorySearch && (
                <button
                  type="button"
                  onClick={() => setCategorySearch('')}
                  aria-label={t.common.close}
                  className="absolute top-1/2 -translate-y-1/2 end-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          <div className="space-y-0.5 max-h-80 overflow-y-auto pe-1">
            <button
              type="button"
              onClick={() => onSelectCategory('all')}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-start transition-colors border-s-2 ${
                selectedCategory === 'all'
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 text-blue-700 dark:text-blue-300 font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/50'
              }`}
            >
              <span className="truncate">{t.common.all}</span>
              <span className="font-mono tabular-nums text-[11px] opacity-80 shrink-0">
                {totalMatchingAllCategories}
              </span>
            </button>

            {renderTaxonomyNodes(taxonomyNodes)}
          </div>
        </div>

        {/* Difficulty Smart Filter (Courses & Projects) */}
        {onSelectDifficulty && selectedDifficulty && (
          <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              {t.learning.filterDifficulty}
            </span>
            <div className="space-y-0.5">
              {(
                [
                  { value: 'all', label: t.common.all },
                  { value: 'beginner', label: t.learning.difficultyBeginner },
                  { value: 'intermediate', label: t.learning.difficultyIntermediate },
                  { value: 'advanced', label: t.learning.difficultyAdvanced },
                ] as const
              ).map((opt) => {
                const active = selectedDifficulty === opt.value;
                const count =
                  opt.value === 'all'
                    ? undefined
                    : difficultyCounts?.[opt.value] ?? 0;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onSelectDifficulty(opt.value)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-start transition-colors border-s-2 ${
                      active
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {typeof count === 'number' && (
                      <span className="font-mono tabular-nums text-[11px] opacity-75">
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Language Filter */}
        <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Globe className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            {t.learning.filterLanguage}
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onSelectLanguage('all')}
              className={`col-span-2 flex items-center justify-between px-3 py-1.5 rounded-md text-xs transition-colors border ${
                selectedLanguage === 'all'
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 text-blue-700 dark:text-blue-300 font-semibold'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <span>{t.common.all}</span>
              {selectedLanguage === 'all' && <Check className="w-3.5 h-3.5" />}
            </button>
            {LANGUAGE_LABELS.map((lang) => {
              const active = selectedLanguage === lang.code;
              const count = languageCounts?.[lang.code];
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => onSelectLanguage(active ? 'all' : lang.code)}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs transition-colors border ${
                    active
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <span className="font-mono">{lang.short}</span>
                  {typeof count === 'number' && (
                    <span className="font-mono tabular-nums text-[11px] opacity-75">{count}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Sort Order */}
        <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <ArrowUpDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            {t.learning.sortOrder}
          </span>
          <div className="space-y-0.5">
            {sortOptions.map((opt) => {
              const active = sortBy === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onSortChange(opt.value)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-start transition-colors border-s-2 ${
                    active
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <span>{opt.label}</span>
                  {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
}
