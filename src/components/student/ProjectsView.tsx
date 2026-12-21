import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FolderGit2, RotateCcw } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { isProjectCourse, matchesContentLanguages } from '../../shared/learning.ts';
import {
  categorySupportsSection,
  getCategoryBreadcrumb,
  getCategoryWithDescendantIds,
} from '../../shared/telemetry.ts';
import { CourseCard } from './CourseCard.tsx';
import { CategoryFilterSidebar } from './CategoryFilterSidebar.tsx';
import { PaginationControls } from '../common/PaginationControls.tsx';
import { ContentLanguageSelector } from '../common/ContentLanguageSelector.tsx';
import { usePublicYouTubeStats } from '../../hooks/usePublicYouTubeStats.ts';
import type { AppLanguage, DifficultyLevel } from '../../shared/types.ts';

const PROJECTS_PAGE_SIZE = 12;

interface ProjectsViewProps {
  initialQuery?: string;
  initialCategoryFilter?: { categoryId: string; nonce: number } | null;
  onOpenCourse: (courseId: string) => void;
  onOpenCreator: (channelId: string) => void;
}

export function ProjectsView({
  initialQuery = '',
  initialCategoryFilter,
  onOpenCourse,
  onOpenCreator,
}: ProjectsViewProps) {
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

  const publishedProjects = useMemo(
    () =>
      courses.filter(
        (c) =>
          c.status === 'published' &&
          isProjectCourse(c) &&
          matchesContentLanguages(c.language, activeContentLangs)
      ),
    [activeContentLangs, courses]
  );

  const matchesSearch = (course: (typeof publishedProjects)[number]) => {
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

  const categoryOptions = useMemo(() => {
    const base = publishedProjects.filter((course) => {
      if (selectedDifficulty !== 'all' && course.difficulty !== selectedDifficulty) return false;
      if (selectedLanguage !== 'all' && course.language !== selectedLanguage) return false;
      return matchesSearch(course);
    });
    return categories
      .filter((cat) => categorySupportsSection(cat, 'projects'))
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
  }, [publishedProjects, categories, selectedDifficulty, selectedLanguage, searchQuery]);

  const totalMatchingAllCategories = useMemo(
    () =>
      publishedProjects.filter((course) => {
        if (selectedDifficulty !== 'all' && course.difficulty !== selectedDifficulty) return false;
        if (selectedLanguage !== 'all' && course.language !== selectedLanguage) return false;
        return matchesSearch(course);
      }).length,
    [publishedProjects, selectedDifficulty, selectedLanguage, searchQuery]
  );

  const difficultyCounts = useMemo(() => {
    const base = publishedProjects.filter((course) => {
      if (selectedCategoryIds && !selectedCategoryIds.has(course.categoryId)) return false;
      if (selectedLanguage !== 'all' && course.language !== selectedLanguage) return false;
      return matchesSearch(course);
    });
    return {
      beginner: base.filter((c) => c.difficulty === 'beginner').length,
      intermediate: base.filter((c) => c.difficulty === 'intermediate').length,
      advanced: base.filter((c) => c.difficulty === 'advanced').length,
    };
  }, [publishedProjects, selectedCategoryIds, selectedLanguage, searchQuery]);

  const languageCounts = useMemo(() => {
    const base = publishedProjects.filter((course) => {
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
  }, [publishedProjects, selectedCategoryIds, selectedDifficulty, searchQuery]);

  const filtered = useMemo(() => {
    const list = publishedProjects.filter((course) => {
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
    publishedProjects,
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
  }, [searchQuery, selectedCategory, selectedDifficulty, selectedLanguage, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PROJECTS_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const paginatedProjects = useMemo(
    () =>
      filtered.slice(
        (safePage - 1) * PROJECTS_PAGE_SIZE,
        safePage * PROJECTS_PAGE_SIZE
      ),
    [filtered, safePage]
  );

  const visiblePlaylistIds = useMemo(
    () => paginatedProjects.filter((c) => !c.isFixture && c.playlistId).map((c) => c.playlistId),
    [paginatedProjects]
  );
  const visibleChannelIds = useMemo(
    () => paginatedProjects.filter((c) => !c.isFixture && c.channelId).map((c) => c.channelId),
    [paginatedProjects]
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
      publishedProjects.length > 0 &&
      categoryOptions.length > 0 &&
      !categoryOptions.some((o) => o.id === selectedCategory)
    ) {
      setSelectedCategory('all');
    }
  }, [isLoadingCatalog, selectedCategory, publishedProjects.length, categoryOptions]);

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
        <div className="space-y-1.5 max-w-3xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
            <FolderGit2 className="w-4 h-4" />
            <span>{t.projects.badgeLabel}</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            {t.projects.title}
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
            {activeCategoryObj?.description || t.projects.subtitle}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.projects.catalogNote}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {filtered.length} / {publishedProjects.length} {t.learning.matchingResults}
          </span>
        </div>
      </div>

      {/* Content Language Selector */}
      <ContentLanguageSelector variant="compact" />

      {/* Main Split: Smart Category Filter Sidebar + Practice Projects Grid */}
      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start">
        <CategoryFilterSidebar
          categories={categoryOptions}
          totalMatchingAllCategories={totalMatchingAllCategories}
          filteredCount={filtered.length}
          totalCount={publishedProjects.length}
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
                {paginatedProjects.map((project) => {
                  const cp = courseProgress.find((p) => p.courseId === project.id);
                  return (
                    <CourseCard
                      key={project.id}
                      course={project}
                      creator={
                        publicStats.channels?.[project.channelId] ||
                        creatorById.get(project.channelId)
                      }
                      stats={publicStats.playlists[project.playlistId]}
                      progressPercent={firebaseUser ? cp?.progressPercent : undefined}
                      isBookmarked={
                        firebaseUser
                          ? bookmarks.some(
                              (b) => b.itemType === 'course' && b.itemId === project.id
                            )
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
                pageSize={PROJECTS_PAGE_SIZE}
                onPageChange={handlePageChange}
              />
            </>
          ) : (
            <div className="py-16 text-center space-y-3 border-t border-slate-200/80 dark:border-slate-800/80">
              <FolderGit2 className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {t.projects.emptyTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {t.projects.emptySubtitle}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-4 pt-1">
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
