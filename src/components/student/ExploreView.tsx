import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FolderKanban, RotateCcw } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { CourseCard } from './CourseCard.tsx';
import { CategoryFilterSidebar } from './CategoryFilterSidebar.tsx';
import { PaginationControls } from '../common/PaginationControls.tsx';
import { ContentLanguageSelector } from '../common/ContentLanguageSelector.tsx';
import { usePublicYouTubeStats } from '../../hooks/usePublicYouTubeStats.ts';
import { isProjectCourse, matchesContentLanguages } from '../../shared/learning.ts';
import {
  categorySupportsSection,
  getCategoryBreadcrumb,
  getCategoryWithDescendantIds,
} from '../../shared/telemetry.ts';
import type { AppLanguage, DifficultyLevel } from '../../shared/types.ts';

const COURSES_PAGE_SIZE = 12;

interface ExploreViewProps {
  mode: 'explore' | 'categories';
  initialQuery?: string;
  initialCategoryFilter?: { categoryId: string; nonce: number } | null;
  onOpenCourse: (courseId: string) => void;
  onOpenCreator: (channelId: string) => void;
}

export function ExploreView({
  mode,
  initialQuery = '',
  initialCategoryFilter,
  onOpenCourse,
  onOpenCreator,
}: ExploreViewProps) {
  const { t } = useI18n();
  const { firebaseUser, contentLanguages, setContentLanguages } = useAuth();
  const { courses, categories, creators, bookmarks, courseProgress, toggleBookmark, isLoadingCatalog } =
    usePlatform();

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<'all' | DifficultyLevel>('all');
  const [selectedLanguage, setSelectedLanguage] = useState<'all' | AppLanguage>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'popular' | 'rating'>('recent');
  const [currentPage, setCurrentPage] = useState(1);
  const resultsTopRef = useRef<HTMLDivElement | null>(null);

  const activeContentLangs = contentLanguages;

  const creatorById = useMemo(
    () => new Map(creators.map((c) => [c.channelId, c])),
    [creators]
  );

  useEffect(() => {
    setSelectedCategory(initialCategoryFilter?.categoryId || 'all');
  }, [initialCategoryFilter?.categoryId, initialCategoryFilter?.nonce]);

  useEffect(() => {
    if (
      selectedLanguage !== 'all' &&
      activeContentLangs.length > 0 &&
      !activeContentLangs.includes(selectedLanguage)
    ) {
      setSelectedLanguage('all');
    }
  }, [activeContentLangs, selectedLanguage]);

  const publishedCourses = useMemo(
    () =>
      courses.filter(
        (c) =>
          c.status === 'published' &&
          !isProjectCourse(c) &&
          matchesContentLanguages(c.language, activeContentLangs)
      ),
    [activeContentLangs, courses]
  );

  const matchesSearch = (course: (typeof publishedCourses)[number]) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const hay = `${course.title} ${course.categoryName} ${course.channelName} ${course.channelId} ${course.description}`.toLowerCase();
    return hay.includes(q);
  };

  const selectedCategoryIds = useMemo(
    () =>
      selectedCategory === 'all'
        ? null
        : new Set(getCategoryWithDescendantIds(categories, selectedCategory)),
    [categories, selectedCategory]
  );

  // Cross-filtered counts scoped to Courses section and hiding 0-count branches
  const categoryOptions = useMemo(() => {
    const base = publishedCourses.filter((course) => {
      if (selectedDifficulty !== 'all' && course.difficulty !== selectedDifficulty) return false;
      if (selectedLanguage !== 'all' && course.language !== selectedLanguage) return false;
      return matchesSearch(course);
    });
    return categories
      .filter((cat) => categorySupportsSection(cat, 'courses'))
      .map((cat) => {
        const ids = new Set(getCategoryWithDescendantIds(categories, cat.id));
        return {
          id: cat.id,
          name: cat.name,
          parentId: cat.parentId,
          orderIndex: cat.orderIndex,
          count: base.filter((c) => ids.has(c.categoryId)).length,
        };
      })
      .filter((opt) => opt.count > 0);
  }, [publishedCourses, categories, selectedDifficulty, selectedLanguage, searchQuery]);

  const totalMatchingAllCategories = useMemo(
    () =>
      publishedCourses.filter((course) => {
        if (selectedDifficulty !== 'all' && course.difficulty !== selectedDifficulty) return false;
        if (selectedLanguage !== 'all' && course.language !== selectedLanguage) return false;
        return matchesSearch(course);
      }).length,
    [publishedCourses, selectedDifficulty, selectedLanguage, searchQuery]
  );

  const difficultyCounts = useMemo(() => {
    const base = publishedCourses.filter((course) => {
      if (selectedCategoryIds && !selectedCategoryIds.has(course.categoryId)) return false;
      if (selectedLanguage !== 'all' && course.language !== selectedLanguage) return false;
      return matchesSearch(course);
    });
    return {
      beginner: base.filter((c) => c.difficulty === 'beginner').length,
      intermediate: base.filter((c) => c.difficulty === 'intermediate').length,
      advanced: base.filter((c) => c.difficulty === 'advanced').length,
    };
  }, [publishedCourses, selectedCategoryIds, selectedLanguage, searchQuery]);

  const languageCounts = useMemo(() => {
    const base = publishedCourses.filter((course) => {
      if (selectedCategoryIds && !selectedCategoryIds.has(course.categoryId)) return false;
      if (selectedDifficulty !== 'all' && course.difficulty !== selectedDifficulty) return false;
      return matchesSearch(course);
    });
    return {
      en: base.filter((c) => c.language === 'en').length,
      fr: base.filter((c) => c.language === 'fr').length,
      es: base.filter((c) => c.language === 'es').length,
      ar: base.filter((c) => c.language === 'ar').length,
    };
  }, [publishedCourses, selectedCategoryIds, selectedDifficulty, searchQuery]);

  const filtered = useMemo(() => {
    const list = publishedCourses.filter((course) => {
      if (selectedCategoryIds && !selectedCategoryIds.has(course.categoryId)) return false;
      if (selectedDifficulty !== 'all' && course.difficulty !== selectedDifficulty) return false;
      if (selectedLanguage !== 'all' && course.language !== selectedLanguage) return false;
      return matchesSearch(course);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'popular') return (b.enrollmentCount || 0) - (a.enrollmentCount || 0);
      if (sortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [
    publishedCourses,
    searchQuery,
    selectedCategoryIds,
    selectedDifficulty,
    selectedLanguage,
    sortBy,
  ]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    selectedCategory !== 'all' ||
    selectedDifficulty !== 'all' ||
    selectedLanguage !== 'all' ||
    sortBy !== 'recent';

  useEffect(() => {
    setCurrentPage(1);
  }, [mode, searchQuery, selectedCategory, selectedDifficulty, selectedLanguage, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / COURSES_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const paginatedCourses = useMemo(
    () =>
      filtered.slice(
        (safePage - 1) * COURSES_PAGE_SIZE,
        safePage * COURSES_PAGE_SIZE
      ),
    [filtered, safePage]
  );

  const visiblePlaylistIds = useMemo(
    () => paginatedCourses.filter((c) => !c.isFixture && c.playlistId).map((c) => c.playlistId),
    [paginatedCourses]
  );
  const visibleChannelIds = useMemo(
    () => paginatedCourses.filter((c) => !c.isFixture && c.channelId).map((c) => c.channelId),
    [paginatedCourses]
  );
  const publicStats = usePublicYouTubeStats({
    playlistIds: visiblePlaylistIds,
    channelIds: visibleChannelIds,
    enabled: visiblePlaylistIds.length > 0 || visibleChannelIds.length > 0,
  });

  useEffect(() => {
    if (
      !isLoadingCatalog &&
      selectedCategory !== 'all' &&
      publishedCourses.length > 0 &&
      categoryOptions.length > 0 &&
      !categoryOptions.some((o) => o.id === selectedCategory)
    ) {
      setSelectedCategory('all');
    }
  }, [isLoadingCatalog, selectedCategory, publishedCourses.length, categoryOptions]);

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(nextPage);
    resultsTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedDifficulty('all');
    setSelectedLanguage('all');
    setSortBy('recent');
    setCurrentPage(1);
  };

  const activeCategoryObj = categories.find((c) => c.id === selectedCategory);
  const activeBreadcrumb = useMemo(
    () => (selectedCategory !== 'all' ? getCategoryBreadcrumb(categories, selectedCategory) : []),
    [categories, selectedCategory]
  );

  return (
    <div className="w-full space-y-6">
      {/* Unboxed Full-Width Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="space-y-1.5 min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            {mode === 'categories' ? t.nav.categories : t.nav.explore}
          </h1>
          {activeBreadcrumb.length > 0 && (
            <nav
              aria-label={t.learning.taxonomyMenuTitle}
              className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400"
            >
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                {t.common.all}
              </button>
              {activeBreadcrumb.map((crumb, idx) => {
                const isLast = idx === activeBreadcrumb.length - 1;
                return (
                  <React.Fragment key={crumb.id}>
                    <span aria-hidden="true">→</span>
                    <button
                      type="button"
                      onClick={() => setSelectedCategory(crumb.id)}
                      className={`transition-colors ${
                        isLast
                          ? 'font-semibold text-blue-600 dark:text-blue-400'
                          : 'hover:text-blue-600 dark:hover:text-blue-400'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                );
              })}
            </nav>
          )}
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {activeCategoryObj?.description || t.tagline}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {filtered.length} / {publishedCourses.length} {t.learning.matchingResults}
          </span>
        </div>
      </div>

      {/* Content Language Selector */}
      <ContentLanguageSelector variant="compact" />

      {/* Main Split: Smart Category Filter Sidebar + Course Grid */}
      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start">
        <CategoryFilterSidebar
          categories={categoryOptions}
          totalMatchingAllCategories={totalMatchingAllCategories}
          filteredCount={filtered.length}
          totalCount={publishedCourses.length}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          selectedDifficulty={selectedDifficulty}
          onSelectDifficulty={setSelectedDifficulty}
          difficultyCounts={difficultyCounts}
          selectedLanguage={selectedLanguage}
          onSelectLanguage={setSelectedLanguage}
          languageCounts={languageCounts}
          sortBy={sortBy}
          sortOptions={[
            { value: 'recent', label: t.learning.sortRecent },
            { value: 'popular', label: t.learning.sortPopular },
            { value: 'rating', label: t.learning.sortRating },
          ]}
          onSortChange={(val) => setSortBy(val as 'recent' | 'popular' | 'rating')}
          hasActiveFilters={hasActiveFilters}
          onResetFilters={resetFilters}
        />

        <div ref={resultsTopRef} className="flex-1 min-w-0 w-full space-y-6">
          {mode === 'categories' && categoryOptions.length > 0 && (
            <section className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {categoryOptions.map((opt) => {
                const catObj = categories.find((c) => c.id === opt.id);
                const active = selectedCategory === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedCategory(active ? 'all' : opt.id)}
                    className={`p-3.5 rounded-xl border text-start transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <FolderKanban className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span className="font-mono tabular-nums text-xs text-slate-500">
                        {opt.count}
                      </span>
                    </div>
                    <p className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {opt.name}
                    </p>
                    {catObj?.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                        {catObj.description}
                      </p>
                    )}
                  </button>
                );
              })}
            </section>
          )}

          {isLoadingCatalog ? (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-72 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
                />
              ))}
            </div>
          ) : filtered.length > 0 ? (
            <>
              <div className="grid sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
                {paginatedCourses.map((course) => {
                  const cp = courseProgress.find((p) => p.courseId === course.id);
                  return (
                    <CourseCard
                      key={course.id}
                      course={course}
                      creator={
                        publicStats.channels?.[course.channelId] || creatorById.get(course.channelId)
                      }
                      stats={publicStats.playlists[course.playlistId]}
                      progressPercent={firebaseUser ? cp?.progressPercent : undefined}
                      isBookmarked={
                        firebaseUser
                          ? bookmarks.some((b) => b.itemType === 'course' && b.itemId === course.id)
                          : false
                      }
                      onOpenCourse={onOpenCourse}
                      onOpenCreator={onOpenCreator}
                      onToggleBookmark={
                        firebaseUser ? (id) => void toggleBookmark('course', id) : undefined
                      }
                    />
                  );
                })}
              </div>

              <PaginationControls
                currentPage={safePage}
                totalItems={filtered.length}
                pageSize={COURSES_PAGE_SIZE}
                onPageChange={handlePageChange}
              />
            </>
          ) : (
            <div className="py-16 text-center space-y-3 border-t border-slate-200/80 dark:border-slate-800/80">
              <p className="text-sm text-slate-500 dark:text-slate-400">{t.common.noResults}</p>
              <div className="flex flex-wrap items-center justify-center gap-4">
                {activeContentLangs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void setContentLanguages([])}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <span>{t.settingsExt.contentLanguageReset}</span>
                  </button>
                )}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t.learning.clearFilters}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
