import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  categorySupportsSection,
  formatDuration,
  isProjectCourse,
  type Category,
  type Course,
  type Masterclass,
} from '../../../../packages/shared-core/src/index.ts';
import { MobileHeader } from '../components/MobileHeader.tsx';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';
import { fetchMobileCourseLessons } from '../services/mobileFirestore.ts';

export type CatalogMode = 'courses' | 'projects' | 'masterclasses';
export type DifficultyFilter = 'all' | 'beginner' | 'intermediate' | 'advanced';
export type LanguageFilter = 'all' | 'en' | 'fr' | 'es' | 'ar';
export type SortOption = 'recent' | 'views' | 'likes' | 'duration';

export const CATALOG_PAGE_SIZE = 10;

export function formatCompactMetric(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  try {
    return new Intl.NumberFormat(undefined, {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);
  } catch {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
    if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
    return String(Math.round(value));
  }
}

export function collectCategoryDescendantIds(categories: Category[], rootId: string): Set<string> {
  const ids = new Set<string>([rootId]);
  const childrenMap = new Map<string, string[]>();
  for (const cat of categories) {
    if (cat.parentId && cat.parentId !== cat.id) {
      const list = childrenMap.get(cat.parentId) ?? [];
      list.push(cat.id);
      childrenMap.set(cat.parentId, list);
    }
  }
  const queue = [rootId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    const kids = childrenMap.get(curr) ?? [];
    for (const k of kids) {
      if (!ids.has(k)) {
        ids.add(k);
        queue.push(k);
      }
    }
  }
  return ids;
}

interface ExploreScreenProps {
  mode?: CatalogMode;
  onOpenPlayer: () => void;
  onOpenAuth: () => void;
  onOpenMyLearning?: () => void;
  onOpenCommunity?: () => void;
  onOpenProfile?: () => void;
}

export function ExploreScreen({
  mode = 'courses',
  onOpenPlayer,
  onOpenAuth,
  onOpenMyLearning,
  onOpenCommunity,
  onOpenProfile,
}: ExploreScreenProps) {
  const {
    palette,
    isRtl,
    ms,
    categories,
    creators,
    courses,
    masterclasses,
    catalogLoading,
    user,
    enrollments,
    courseProgress,
    enrollCourse,
    toggleBookmark,
    isBookmarked,
    setActivePlayback,
  } = useMobileApp();

  const [search, setSearch] = useState('');
  const [selectedParentCategoryId, setSelectedParentCategoryId] = useState<string>('all');
  const [selectedSubCategoryId, setSelectedSubCategoryId] = useState<string>('all');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyFilter>('all');
  const [selectedLanguage, setSelectedLanguage] = useState<LanguageFilter>('all');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const listRef = useRef<FlatList<Course | Masterclass>>(null);

  const rowDir = isRtl ? 'row-reverse' : 'row';

  const sectionItems = useMemo(() => {
    if (mode === 'masterclasses') return masterclasses;
    return courses.filter((c) => (mode === 'projects' ? isProjectCourse(c) : !isProjectCourse(c)));
  }, [mode, courses, masterclasses]);

  const { parentCategories, subCategoriesByParent, categoryCounts } = useMemo(() => {
    const directCount = new Map<string, number>();
    for (const item of sectionItems) {
      if (item.categoryId) {
        directCount.set(item.categoryId, (directCount.get(item.categoryId) ?? 0) + 1);
      }
    }

    const scoped = categories.filter((c) => categorySupportsSection(c, mode));
    const counts = new Map<string, number>();
    const nonEmpty: Category[] = [];
    for (const cat of scoped) {
      const descendantIds = collectCategoryDescendantIds(categories, cat.id);
      let total = 0;
      for (const id of descendantIds) {
        total += directCount.get(id) ?? 0;
      }
      if (total > 0) {
        counts.set(cat.id, total);
        nonEmpty.push(cat);
      }
    }

    const visibleById = new Map<string, Category>();
    nonEmpty.forEach((c) => visibleById.set(c.id, c));
    const parents: Category[] = [];
    const children = new Map<string, Category[]>();
    for (const c of nonEmpty) {
      if (!c.parentId || c.parentId === c.id || !visibleById.has(c.parentId)) {
        parents.push(c);
      } else {
        const list = children.get(c.parentId) ?? [];
        list.push(c);
        children.set(c.parentId, list);
      }
    }
    return { parentCategories: parents, subCategoriesByParent: children, categoryCounts: counts };
  }, [categories, mode, sectionItems]);

  const activeSubCategories = useMemo(() => {
    if (selectedParentCategoryId === 'all') return [];
    return subCategoriesByParent.get(selectedParentCategoryId) ?? [];
  }, [selectedParentCategoryId, subCategoriesByParent]);

  const favoritesCount = useMemo(() => {
    const bmType = mode === 'masterclasses' ? 'masterclass' : 'course';
    return sectionItems.filter((item) => isBookmarked(bmType, item.id)).length;
  }, [mode, sectionItems, isBookmarked]);

  // Reset selected category whenever switching between Courses, Projects, and MasterClass
  useEffect(() => {
    setSelectedParentCategoryId('all');
    setSelectedSubCategoryId('all');
    setShowFavoritesOnly(false);
  }, [mode]);

  useEffect(() => {
    if (
      selectedParentCategoryId !== 'all' &&
      !parentCategories.some((c) => c.id === selectedParentCategoryId)
    ) {
      setSelectedParentCategoryId('all');
      setSelectedSubCategoryId('all');
    }
  }, [parentCategories, selectedParentCategoryId]);

  const activeFilterCount =
    (selectedDifficulty !== 'all' ? 1 : 0) +
    (selectedLanguage !== 'all' ? 1 : 0) +
    (sortBy !== 'recent' ? 1 : 0) +
    (selectedSubCategoryId !== 'all' ? 1 : 0) +
    (showFavoritesOnly ? 1 : 0);

  useEffect(() => {
    setPage(1);
  }, [mode, search, selectedParentCategoryId, selectedSubCategoryId, selectedDifficulty, selectedLanguage, showFavoritesOnly, sortBy]);

  const resetFilters = () => {
    setSelectedParentCategoryId('all');
    setSelectedSubCategoryId('all');
    setSelectedDifficulty('all');
    setSelectedLanguage('all');
    setShowFavoritesOnly(false);
    setSortBy('recent');
    setSearch('');
  };

  const sectionTitle =
    mode === 'projects'
      ? ms.explore.projectsTitle
      : mode === 'masterclasses'
        ? ms.explore.masterclassTitle
        : ms.explore.coursesTitle;

  const sectionSubtitle =
    mode === 'projects'
      ? ms.explore.projectsSubtitle
      : mode === 'masterclasses'
        ? ms.explore.masterclassSubtitle
        : ms.explore.coursesSubtitle;

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const activeCatId =
      selectedSubCategoryId !== 'all'
        ? selectedSubCategoryId
        : selectedParentCategoryId !== 'all'
          ? selectedParentCategoryId
          : null;
    const allowedCatIds = activeCatId ? collectCategoryDescendantIds(categories, activeCatId) : null;

    if (mode === 'masterclasses') {
      const list = masterclasses.filter((m) => {
        if (showFavoritesOnly && !isBookmarked('masterclass', m.id)) return false;
        if (allowedCatIds && !allowedCatIds.has(m.categoryId)) return false;
        if (selectedLanguage !== 'all' && (m.language || '').toLowerCase() !== selectedLanguage) {
          return false;
        }
        if (!q) return true;
        return (
          m.title.toLowerCase().includes(q) ||
          m.channelName.toLowerCase().includes(q) ||
          m.categoryName.toLowerCase().includes(q)
        );
      });
      return [...list].sort((a, b) => {
        if (sortBy === 'views') return (b.viewCount || 0) - (a.viewCount || 0);
        if (sortBy === 'likes') return (b.likeCount || 0) - (a.likeCount || 0);
        if (sortBy === 'duration') return (b.durationSeconds || 0) - (a.durationSeconds || 0);
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
    }

    const list = courses.filter((c) => {
      const proj = isProjectCourse(c);
      if (mode === 'projects' ? !proj : proj) return false;
      if (showFavoritesOnly && !isBookmarked('course', c.id)) return false;
      if (allowedCatIds && !allowedCatIds.has(c.categoryId)) return false;
      if (selectedDifficulty !== 'all' && (c.difficulty || '').toLowerCase() !== selectedDifficulty) {
        return false;
      }
      if (selectedLanguage !== 'all' && (c.language || '').toLowerCase() !== selectedLanguage) {
        return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.channelName.toLowerCase().includes(q) ||
        c.categoryName.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'views') return (b.viewCount || 0) - (a.viewCount || 0);
      if (sortBy === 'likes') return (b.likeCount || 0) - (a.likeCount || 0);
      if (sortBy === 'duration') return (b.totalDurationSeconds || 0) - (a.totalDurationSeconds || 0);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [
    mode,
    search,
    selectedParentCategoryId,
    selectedSubCategoryId,
    selectedDifficulty,
    selectedLanguage,
    showFavoritesOnly,
    isBookmarked,
    sortBy,
    categories,
    courses,
    masterclasses,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / CATALOG_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * CATALOG_PAGE_SIZE;
  const pageItems = useMemo(
    () => filteredItems.slice(startIndex, startIndex + CATALOG_PAGE_SIZE),
    [filteredItems, startIndex]
  );

  const goToPage = (nextPage: number) => {
    const bounded = Math.max(1, Math.min(totalPages, nextPage));
    setPage(bounded);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  };

  const handleOpenCourse = async (course: Course) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setOpeningId(course.id);
    try {
      const lessons = await fetchMobileCourseLessons(course.id);
      const firstLesson = lessons.find((l) => l.isAvailable) || lessons[0];
      if (!enrollments.some((e) => e.courseId === course.id)) {
        await enrollCourse(course.id, firstLesson?.id).catch(() => {});
      }
      setActivePlayback({
        itemType: 'course',
        course,
        lessons,
        lesson: firstLesson,
      });
      onOpenPlayer();
    } finally {
      setOpeningId(null);
    }
  };

  const handleOpenMasterclass = (mc: Masterclass) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setActivePlayback({
      itemType: 'masterclass',
      masterclass: mc,
    });
    onOpenPlayer();
  };

  const difficultyOptions: Array<{ id: DifficultyFilter; label: string }> = [
    { id: 'all', label: ms.explore.allLevels },
    { id: 'beginner', label: ms.explore.beginner },
    { id: 'intermediate', label: ms.explore.intermediate },
    { id: 'advanced', label: ms.explore.advanced },
  ];

  const langOptions: Array<{ id: LanguageFilter; label: string }> = [
    { id: 'all', label: ms.explore.allLanguages },
    { id: 'en', label: 'EN' },
    { id: 'fr', label: 'FR' },
    { id: 'es', label: 'ES' },
    { id: 'ar', label: 'العربية' },
  ];

  const sortOptions: Array<{ id: SortOption; label: string }> = [
    { id: 'recent', label: ms.explore.sortNewest },
    { id: 'views', label: ms.explore.sortViews },
    { id: 'likes', label: ms.explore.sortLikes },
    { id: 'duration', label: ms.explore.sortDuration },
  ];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
      <MobileHeader
        onOpenMyLearning={onOpenMyLearning}
        onOpenCommunity={onOpenCommunity}
        onOpenProfile={onOpenProfile}
        onOpenPlayer={onOpenPlayer}
        onOpenAuth={onOpenAuth}
      />

      {catalogLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={palette.accent} />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={pageItems as Array<Course | Masterclass>}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={styles.headerBlock}>
              <View style={[styles.titleRow, { flexDirection: rowDir }]}>
                <View style={styles.titleCopy}>
                  <Text
                    style={[styles.heading, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
                  >
                    {sectionTitle}
                  </Text>
                  <Text
                    style={[
                      styles.subheading,
                      { color: palette.textSecondary },
                      getMobileTextStyle(isRtl, { lineHeight: 18 }),
                    ]}
                  >
                    {sectionSubtitle}
                  </Text>
                </View>
                <Text style={[styles.countBadge, { color: palette.textMuted }]}>
                  {filteredItems.length}
                </Text>
              </View>

              {/* Search + Smart Filters Toggle */}
              <View style={[styles.searchRow, { flexDirection: rowDir }]}>
                <View
                  style={[
                    styles.searchBox,
                    {
                      backgroundColor: palette.inputBg,
                      borderColor: palette.border,
                      flexDirection: rowDir,
                    },
                  ]}
                >
                  <Ionicons name="search" size={18} color={palette.textMuted} />
                  <TextInput
                    value={search}
                    onChangeText={setSearch}
                    placeholder={ms.explore.searchPlaceholder(sectionTitle)}
                    placeholderTextColor={palette.textMuted}
                    style={[styles.searchInput, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
                  />
                  {search.length > 0 && (
                    <Pressable onPress={() => setSearch('')}>
                      <Ionicons name="close-circle" size={18} color={palette.textMuted} />
                    </Pressable>
                  )}
                </View>

                <Pressable
                  onPress={() => setFiltersOpen((s) => !s)}
                  style={[
                    styles.filterToggleBtn,
                    {
                      backgroundColor:
                        filtersOpen || activeFilterCount > 0
                          ? palette.accentSoft
                          : palette.surface,
                      borderColor:
                        filtersOpen || activeFilterCount > 0 ? palette.accent : palette.border,
                      flexDirection: rowDir,
                    },
                  ]}
                >
                  <Ionicons
                    name="options-outline"
                    size={18}
                    color={
                      filtersOpen || activeFilterCount > 0
                        ? palette.accent
                        : palette.textPrimary
                    }
                  />
                  {activeFilterCount > 0 && (
                    <Text style={[styles.filterCountText, { color: palette.accent }]}>
                      {activeFilterCount}
                    </Text>
                  )}
                </Pressable>
              </View>

              {/* Main Categories */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[styles.categoryRow, { flexDirection: rowDir }]}
              >
                <Pressable
                  onPress={() => {
                    setSelectedParentCategoryId('all');
                    setSelectedSubCategoryId('all');
                    setShowFavoritesOnly(false);
                  }}
                  style={[
                    styles.catChip,
                    {
                      backgroundColor:
                        selectedParentCategoryId === 'all' && !showFavoritesOnly
                          ? palette.accentSoft
                          : palette.surface,
                      borderColor:
                        selectedParentCategoryId === 'all' && !showFavoritesOnly
                          ? palette.accent
                          : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.catText,
                      {
                        color:
                          selectedParentCategoryId === 'all' && !showFavoritesOnly
                            ? palette.accent
                            : palette.textSecondary,
                      },
                    ]}
                  >
                    {ms.common.all}
                  </Text>
                </Pressable>
                {user && (
                  <Pressable
                    onPress={() => setShowFavoritesOnly((prev) => !prev)}
                    style={[
                      styles.catChip,
                      {
                        backgroundColor: showFavoritesOnly
                          ? 'rgba(244, 63, 94, 0.14)'
                          : palette.surface,
                        borderColor: showFavoritesOnly ? '#F43F5E' : palette.border,
                        flexDirection: rowDir,
                        gap: 5,
                      },
                    ]}
                  >
                    <Ionicons
                      name={showFavoritesOnly ? 'heart' : 'heart-outline'}
                      size={13}
                      color={showFavoritesOnly ? '#F43F5E' : palette.textSecondary}
                    />
                    <Text
                      style={[
                        styles.catText,
                        { color: showFavoritesOnly ? '#F43F5E' : palette.textSecondary },
                      ]}
                    >
                      {ms.explore.favoritesFilter}
                    </Text>
                    {favoritesCount > 0 && (
                      <Text
                        style={[
                          styles.catCountText,
                          { color: showFavoritesOnly ? '#F43F5E' : palette.textMuted },
                        ]}
                      >
                        {favoritesCount}
                      </Text>
                    )}
                  </Pressable>
                )}
                {parentCategories.map((cat) => {
                  const active = selectedParentCategoryId === cat.id;
                  const hasKids = (subCategoriesByParent.get(cat.id)?.length ?? 0) > 0;
                  const catCount = categoryCounts.get(cat.id) ?? 0;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => {
                        setSelectedParentCategoryId(cat.id);
                        setSelectedSubCategoryId('all');
                      }}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: active ? palette.accentSoft : palette.surface,
                          borderColor: active ? palette.accent : palette.border,
                          flexDirection: rowDir,
                          gap: 5,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.catText,
                          { color: active ? palette.accent : palette.textSecondary },
                        ]}
                      >
                        {cat.name}
                      </Text>
                      <Text
                        style={[
                          styles.catCountText,
                          { color: active ? palette.accent : palette.textMuted },
                        ]}
                      >
                        {catCount}
                      </Text>
                      {hasKids && (
                        <Ionicons
                          name="chevron-down"
                          size={12}
                          color={active ? palette.accent : palette.textMuted}
                        />
                      )}
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Dynamic Sub-categories (when selected parent has children) */}
              {activeSubCategories.length > 0 && (
                <View style={styles.subCatBlock}>
                  <Text
                    style={[
                      styles.filterLabel,
                      { color: palette.textMuted },
                      getMobileTextStyle(isRtl),
                    ]}
                  >
                    {ms.explore.subCategories}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={[styles.categoryRow, { flexDirection: rowDir }]}
                  >
                    <Pressable
                      onPress={() => setSelectedSubCategoryId('all')}
                      style={[
                        styles.subChip,
                        {
                          backgroundColor:
                            selectedSubCategoryId === 'all'
                              ? palette.accent
                              : palette.surfaceElevated,
                          borderColor:
                            selectedSubCategoryId === 'all' ? palette.accent : palette.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.subChipText,
                          {
                            color:
                              selectedSubCategoryId === 'all' ? '#FFFFFF' : palette.textSecondary,
                          },
                        ]}
                      >
                        {ms.common.all}
                      </Text>
                    </Pressable>
                    {activeSubCategories.map((sub) => {
                      const active = selectedSubCategoryId === sub.id;
                      return (
                        <Pressable
                          key={sub.id}
                          onPress={() => setSelectedSubCategoryId(sub.id)}
                          style={[
                            styles.subChip,
                            {
                              backgroundColor: active ? palette.accent : palette.surfaceElevated,
                              borderColor: active ? palette.accent : palette.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.subChipText,
                              { color: active ? '#FFFFFF' : palette.textSecondary },
                            ]}
                          >
                            {sub.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              {/* Expandable Smart Filters Drawer */}
              {filtersOpen && (
                <View
                  style={[
                    styles.filtersPanel,
                    { backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  {mode !== 'masterclasses' && (
                    <View style={styles.filterGroup}>
                      <Text
                        style={[
                          styles.filterLabel,
                          { color: palette.textSecondary },
                          getMobileTextStyle(isRtl),
                        ]}
                      >
                        {ms.explore.level}
                      </Text>
                      <View style={[styles.wrapChips, { flexDirection: rowDir }]}>
                        {difficultyOptions.map((opt) => {
                          const active = selectedDifficulty === opt.id;
                          return (
                            <Pressable
                              key={opt.id}
                              onPress={() => setSelectedDifficulty(opt.id)}
                              style={[
                                styles.miniChip,
                                {
                                  backgroundColor: active ? palette.accent : palette.inputBg,
                                  borderColor: active ? palette.accent : palette.border,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.miniChipText,
                                  { color: active ? '#FFFFFF' : palette.textPrimary },
                                ]}
                              >
                                {opt.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  <View style={styles.filterGroup}>
                    <Text
                      style={[
                        styles.filterLabel,
                        { color: palette.textSecondary },
                        getMobileTextStyle(isRtl),
                      ]}
                    >
                      {ms.explore.language}
                    </Text>
                    <View style={[styles.wrapChips, { flexDirection: rowDir }]}>
                      {langOptions.map((opt) => {
                        const active = selectedLanguage === opt.id;
                        return (
                          <Pressable
                            key={opt.id}
                            onPress={() => setSelectedLanguage(opt.id)}
                            style={[
                              styles.miniChip,
                              {
                                backgroundColor: active ? palette.accent : palette.inputBg,
                                borderColor: active ? palette.accent : palette.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.miniChipText,
                                { color: active ? '#FFFFFF' : palette.textPrimary },
                              ]}
                            >
                              {opt.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  <View style={styles.filterGroup}>
                    <Text
                      style={[
                        styles.filterLabel,
                        { color: palette.textSecondary },
                        getMobileTextStyle(isRtl),
                      ]}
                    >
                      {ms.explore.sortBy}
                    </Text>
                    <View style={[styles.wrapChips, { flexDirection: rowDir }]}>
                      {sortOptions.map((opt) => {
                        const active = sortBy === opt.id;
                        return (
                          <Pressable
                            key={opt.id}
                            onPress={() => setSortBy(opt.id)}
                            style={[
                              styles.miniChip,
                              {
                                backgroundColor: active ? palette.accent : palette.inputBg,
                                borderColor: active ? palette.accent : palette.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.miniChipText,
                                { color: active ? '#FFFFFF' : palette.textPrimary },
                              ]}
                            >
                              {opt.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>

                  <Pressable
                    onPress={resetFilters}
                    style={[
                      styles.resetBtn,
                      { borderColor: palette.border, backgroundColor: palette.surfaceElevated },
                    ]}
                  >
                    <Ionicons name="refresh-outline" size={14} color={palette.textSecondary} />
                    <Text style={[styles.resetText, { color: palette.textSecondary }]}>
                      {ms.explore.resetFilters}
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="book-outline" size={40} color={palette.textMuted} />
              <Text
                style={[
                  styles.emptyText,
                  { color: palette.textSecondary },
                  getMobileTextStyle(isRtl, { align: 'center' }),
                ]}
              >
                {ms.common.noResults}
              </Text>
              {(activeFilterCount > 0 || selectedParentCategoryId !== 'all' || search) && (
                <Pressable
                  onPress={resetFilters}
                  style={[styles.emptyResetBtn, { backgroundColor: palette.accentSoft }]}
                >
                  <Text style={[styles.emptyResetText, { color: palette.accent }]}>
                    {ms.explore.resetFilters}
                  </Text>
                </Pressable>
              )}
            </View>
          }
          ListFooterComponent={
            filteredItems.length > 0 ? (
              <View
                style={[
                  styles.paginationCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <Text
                  style={[
                    styles.pageMeta,
                    { color: palette.textSecondary },
                    getMobileTextStyle(isRtl, { align: 'center' }),
                  ]}
                >
                  {ms.common.showingRange(
                    startIndex + 1,
                    Math.min(startIndex + CATALOG_PAGE_SIZE, filteredItems.length),
                    filteredItems.length,
                    safePage,
                    totalPages
                  )}
                </Text>

                {totalPages > 1 && (
                  <View style={[styles.pageBtnRow, { flexDirection: rowDir }]}>
                    <Pressable
                      disabled={safePage <= 1}
                      onPress={() => goToPage(safePage - 1)}
                      style={[
                        styles.pageNavBtn,
                        {
                          backgroundColor: palette.surfaceElevated,
                          borderColor: palette.border,
                          opacity: safePage <= 1 ? 0.4 : 1,
                          flexDirection: rowDir,
                        },
                      ]}
                    >
                      <Ionicons
                        name={isRtl ? 'chevron-forward' : 'chevron-back'}
                        size={16}
                        color={palette.textPrimary}
                      />
                      <Text style={[styles.pageNavText, { color: palette.textPrimary }]}>
                        {ms.common.prev}
                      </Text>
                    </Pressable>

                    <View style={styles.pageNumbers}>
                      {Array.from({ length: totalPages })
                        .map((_, i) => i + 1)
                        .filter(
                          (n) =>
                            n === 1 || n === totalPages || Math.abs(n - safePage) <= 1
                        )
                        .map((n, idx, arr) => {
                          const prev = arr[idx - 1];
                          const active = n === safePage;
                          return (
                            <React.Fragment key={n}>
                              {prev && n - prev > 1 && (
                                <Text style={[styles.ellipsis, { color: palette.textMuted }]}>…</Text>
                              )}
                              <Pressable
                                onPress={() => goToPage(n)}
                                style={[
                                  styles.numBtn,
                                  {
                                    backgroundColor: active
                                      ? palette.accent
                                      : palette.surfaceElevated,
                                    borderColor: active ? palette.accent : palette.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.numBtnText,
                                    { color: active ? '#FFFFFF' : palette.textPrimary },
                                  ]}
                                >
                                  {n}
                                </Text>
                              </Pressable>
                            </React.Fragment>
                          );
                        })}
                    </View>

                    <Pressable
                      disabled={safePage >= totalPages}
                      onPress={() => goToPage(safePage + 1)}
                      style={[
                        styles.pageNavBtn,
                        {
                          backgroundColor: palette.accent,
                          borderColor: palette.accent,
                          opacity: safePage >= totalPages ? 0.4 : 1,
                          flexDirection: rowDir,
                        },
                      ]}
                    >
                      <Text style={[styles.pageNavText, { color: '#FFFFFF' }]}>
                        {ms.common.next}
                      </Text>
                      <Ionicons
                        name={isRtl ? 'chevron-back' : 'chevron-forward'}
                        size={16}
                        color="#FFFFFF"
                      />
                    </Pressable>
                  </View>
                )}
              </View>
            ) : null
          }
          renderItem={({ item }) => {
            const isMc = mode === 'masterclasses';
            const courseItem = item as Course;
            const mcItem = item as Masterclass;
            const creator = creators[item.channelId];
            const bmType = isMc ? 'masterclass' : 'course';
            const saved = isBookmarked(bmType, item.id);
            const isOpening = openingId === item.id;
            const progressPct = !isMc ? courseProgress[courseItem.id]?.progressPercent ?? 0 : 0;
            const isProj = !isMc && isProjectCourse(courseItem);
            const subscriberLabel =
              creator && !creator.subscriberCountHidden && creator.subscriberCount !== null
                ? formatCompactMetric(creator.subscriberCount)
                : null;
            const durationText = isMc
              ? formatDuration(mcItem.durationSeconds)
              : formatDuration(courseItem.totalDurationSeconds);

            return (
              <Pressable
                onPress={() =>
                  isMc ? handleOpenMasterclass(mcItem) : void handleOpenCourse(courseItem)
                }
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <View style={styles.thumbWrap}>
                  {item.thumbnailUrl ? (
                    <Image
                      source={{ uri: item.thumbnailUrl }}
                      style={styles.thumb}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={[styles.thumb, { backgroundColor: palette.surfaceElevated }]} />
                  )}

                  {/* Duration scrim badge */}
                  <View style={[styles.durationBadge, { flexDirection: rowDir }]}>
                    <Ionicons name="time-outline" size={12} color="#FFFFFF" />
                    <Text style={styles.durationText}>{durationText}</Text>
                  </View>

                  {user && (
                    <Pressable
                      onPress={() => void toggleBookmark(bmType, item.id)}
                      hitSlop={10}
                      style={styles.bookmarkFab}
                      accessibilityLabel={saved ? ms.player.favorited : ms.player.favorite}
                    >
                      <Ionicons
                        name={saved ? 'heart' : 'heart-outline'}
                        size={17}
                        color={saved ? '#F43F5E' : '#FFFFFF'}
                      />
                    </Pressable>
                  )}
                </View>

                <View style={styles.cardBody}>
                  {/* Metadata line */}
                  <View style={[styles.metaLine, { flexDirection: rowDir }]}>
                    <Text
                      style={[
                        styles.catBadge,
                        { color: isProj ? '#F59E0B' : palette.accent },
                      ]}
                      numberOfLines={1}
                    >
                      {item.categoryName}
                    </Text>
                    {!isMc && (
                      <>
                        <Text style={[styles.dotSep, { color: palette.textMuted }]}>·</Text>
                        <Text style={[styles.metaSmall, { color: palette.textSecondary }]}>
                          {courseItem.difficulty}
                        </Text>
                      </>
                    )}
                    <Text style={[styles.dotSep, { color: palette.textMuted }]}>·</Text>
                    <Text style={[styles.metaSmall, { color: palette.textMuted }]}>
                      {(item.language || 'en').toUpperCase()}
                    </Text>
                  </View>

                  {/* Title */}
                  <Text
                    style={[
                      styles.cardTitle,
                      { color: palette.textPrimary },
                      getMobileTextStyle(isRtl, { lineHeight: 22 }),
                    ]}
                    numberOfLines={2}
                  >
                    {item.title}
                  </Text>

                  {/* Creator row with avatar, verified check & subscribers */}
                  <View style={[styles.creatorRow, { flexDirection: rowDir }]}>
                    <View
                      style={[
                        styles.creatorAvatar,
                        { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
                      ]}
                    >
                      {creator?.thumbnailUrl ? (
                        <Image
                          source={{ uri: creator.thumbnailUrl }}
                          style={styles.creatorAvatarImg}
                        />
                      ) : (
                        <Text style={[styles.creatorInitial, { color: palette.textSecondary }]}>
                          {(item.channelName || 'C').charAt(0).toUpperCase()}
                        </Text>
                      )}
                    </View>
                    <Text
                      style={[
                        styles.creatorName,
                        { color: palette.textSecondary },
                        getMobileTextStyle(isRtl),
                      ]}
                      numberOfLines={1}
                    >
                      {item.channelName}
                    </Text>
                    <Ionicons name="checkmark-circle" size={14} color={palette.accent} />

                    {subscriberLabel && (
                      <View
                        style={[
                          styles.subBadge,
                          {
                            flexDirection: rowDir,
                            marginLeft: isRtl ? 0 : 'auto',
                            marginRight: isRtl ? 'auto' : 0,
                          },
                        ]}
                      >
                        <Ionicons name="people-outline" size={13} color={palette.textMuted} />
                        <Text style={[styles.subText, { color: palette.textSecondary }]}>
                          {subscriberLabel}
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Optional progress bar */}
                  {progressPct > 0 && (
                    <View style={[styles.progressWrap, { flexDirection: rowDir }]}>
                      <View style={[styles.track, { backgroundColor: palette.surfaceElevated }]}>
                        <View
                          style={[
                            styles.fill,
                            {
                              backgroundColor: progressPct >= 100 ? palette.success : palette.accent,
                              width: `${Math.min(100, progressPct)}%`,
                            },
                          ]}
                        />
                      </View>
                      <Text style={[styles.progressPct, { color: palette.textMuted }]}>
                        {progressPct}%
                      </Text>
                    </View>
                  )}

                  {/* Engagement metrics bar: Lessons · Views · Likes · Comments */}
                  <View
                    style={[
                      styles.metricsBar,
                      { borderTopColor: palette.border, flexDirection: rowDir },
                    ]}
                  >
                    <View style={[styles.metricItem, { flexDirection: rowDir }]}>
                      <Ionicons
                        name={isMc ? 'videocam-outline' : isProj ? 'folder-outline' : 'book-outline'}
                        size={14}
                        color={isProj ? '#F59E0B' : palette.accent}
                      />
                      <Text style={[styles.metricValue, { color: palette.textPrimary }]}>
                        {isMc ? '1' : courseItem.lessonCount}
                      </Text>
                    </View>

                    <View style={[styles.metricItem, { flexDirection: rowDir }]}>
                      <Ionicons name="eye-outline" size={14} color={palette.textMuted} />
                      <Text style={[styles.metricValue, { color: palette.textSecondary }]}>
                        {formatCompactMetric(item.viewCount)}
                      </Text>
                    </View>

                    <View style={[styles.metricItem, { flexDirection: rowDir }]}>
                      <Ionicons name="thumbs-up-outline" size={14} color={palette.textMuted} />
                      <Text style={[styles.metricValue, { color: palette.textSecondary }]}>
                        {formatCompactMetric(item.likeCount)}
                      </Text>
                    </View>

                    <View style={[styles.metricItem, { flexDirection: rowDir }]}>
                      <Ionicons name="chatbubble-outline" size={13} color={palette.textMuted} />
                      <Text style={[styles.metricValue, { color: palette.textSecondary }]}>
                        {formatCompactMetric(item.commentCount)}
                      </Text>
                    </View>

                    {isOpening && (
                      <ActivityIndicator size="small" color={palette.accent} />
                    )}
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listContent: { padding: 14, gap: 14, paddingBottom: 28 },
  headerBlock: { gap: 10, marginBottom: 4 },
  titleRow: { alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  titleCopy: { flex: 1, gap: 2 },
  heading: { fontSize: 25, fontWeight: '800' },
  subheading: { fontSize: 13 },
  countBadge: { fontSize: 13, fontWeight: '700', paddingTop: 6 },
  searchRow: { alignItems: 'center', gap: 8 },
  searchBox: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 15 },
  filterToggleBtn: {
    height: 44,
    minWidth: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  filterCountText: { fontSize: 12, fontWeight: '800' },
  categoryRow: { gap: 8, paddingBottom: 2 },
  catChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
    alignItems: 'center',
  },
  catText: { fontSize: 12, fontWeight: '600' },
  catCountText: { fontSize: 11, fontWeight: '700', opacity: 0.85 },
  subCatBlock: { gap: 6 },
  subChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  subChipText: { fontSize: 12, fontWeight: '600' },
  filtersPanel: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
    gap: 12,
  },
  filterGroup: { gap: 6 },
  filterLabel: { fontSize: 11.5, fontWeight: '700' },
  wrapChips: { flexWrap: 'wrap', gap: 7 },
  miniChip: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  miniChipText: { fontSize: 12, fontWeight: '600' },
  resetBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  resetText: { fontSize: 12.5, fontWeight: '700' },
  emptyBox: { alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 56 },
  emptyText: { fontSize: 14, textAlign: 'center' },
  emptyResetBtn: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 10, marginTop: 4 },
  emptyResetText: { fontSize: 13, fontWeight: '700' },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    overflow: 'hidden',
  },
  thumbWrap: { position: 'relative' },
  thumb: { width: '100%', height: 176 },
  durationBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: 'rgba(2,6,23,0.8)',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignItems: 'center',
    gap: 4,
  },
  durationText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  bookmarkFab: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(2,6,23,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { padding: 14, gap: 8 },
  metaLine: { alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  catBadge: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
    maxWidth: 170,
  },
  dotSep: { fontSize: 12 },
  metaSmall: { fontSize: 11, fontWeight: '600', textTransform: 'capitalize' },
  cardTitle: { fontSize: 16, fontWeight: '700', lineHeight: 22 },
  creatorRow: { alignItems: 'center', gap: 7 },
  creatorAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  creatorAvatarImg: { width: '100%', height: '100%' },
  creatorInitial: { fontSize: 11, fontWeight: '800' },
  creatorName: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
  subBadge: {
    alignItems: 'center',
    gap: 4,
  },
  subText: { fontSize: 11, fontWeight: '700' },
  progressWrap: { alignItems: 'center', gap: 8 },
  track: { flex: 1, height: 5, borderRadius: 99, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 99 },
  progressPct: { fontSize: 11, fontWeight: '700' },
  metricsBar: {
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metricItem: { alignItems: 'center', gap: 4 },
  metricValue: { fontSize: 12, fontWeight: '700' },
  paginationCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 12,
    marginTop: 4,
    alignItems: 'center',
  },
  pageMeta: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  pageBtnRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pageNavBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
    gap: 4,
  },
  pageNavText: { fontSize: 13, fontWeight: '700' },
  pageNumbers: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  numBtn: {
    minWidth: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  numBtnText: { fontSize: 13, fontWeight: '700' },
  ellipsis: { fontSize: 14, paddingHorizontal: 2 },
});
