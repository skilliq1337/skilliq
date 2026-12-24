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
  formatDuration,
  isProjectCourse,
  type Course,
  type Masterclass,
} from '../../../../packages/shared-core/src/index.ts';
import { MobileHeader } from '../components/MobileHeader.tsx';
import { useMobileApp } from '../context/MobileAppContext.tsx';
import { fetchMobileCourseLessons } from '../services/mobileFirestore.ts';

export type CatalogMode = 'courses' | 'projects' | 'masterclasses';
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
    t,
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
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const listRef = useRef<FlatList<Course | Masterclass>>(null);

  const textAlign = isRtl ? 'right' : 'left';
  const rowDir = isRtl ? 'row-reverse' : 'row';

  useEffect(() => {
    setPage(1);
  }, [mode, search, selectedCategoryId]);

  const sectionTitle =
    mode === 'projects'
      ? 'Projects'
      : mode === 'masterclasses'
        ? 'MasterClass'
        : 'Courses';

  const sectionSubtitle =
    mode === 'projects'
      ? 'Hands-on portfolio tracks with verified certificates'
      : mode === 'masterclasses'
        ? 'Standalone deep-dive sessions from top creators'
        : 'Structured sequential playlists built for mastery';

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (mode === 'masterclasses') {
      return masterclasses.filter((m) => {
        if (selectedCategoryId !== 'all' && m.categoryId !== selectedCategoryId) return false;
        if (!q) return true;
        return (
          m.title.toLowerCase().includes(q) ||
          m.channelName.toLowerCase().includes(q) ||
          m.categoryName.toLowerCase().includes(q)
        );
      });
    }
    return courses.filter((c) => {
      const proj = isProjectCourse(c);
      if (mode === 'projects' ? !proj : proj) return false;
      if (selectedCategoryId !== 'all' && c.categoryId !== selectedCategoryId) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.channelName.toLowerCase().includes(q) ||
        c.categoryName.toLowerCase().includes(q)
      );
    });
  }, [mode, search, selectedCategoryId, courses, masterclasses]);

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

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
      <MobileHeader
        onOpenMyLearning={onOpenMyLearning}
        onOpenCommunity={onOpenCommunity}
        onOpenProfile={onOpenProfile}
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
                  <Text style={[styles.heading, { color: palette.textPrimary, textAlign }]}>
                    {sectionTitle}
                  </Text>
                  <Text style={[styles.subheading, { color: palette.textSecondary, textAlign }]}>
                    {sectionSubtitle}
                  </Text>
                </View>
                <Text style={[styles.countBadge, { color: palette.textMuted }]}>
                  {filteredItems.length}
                </Text>
              </View>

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
                  placeholder={`Search ${sectionTitle.toLowerCase()}, creators...`}
                  placeholderTextColor={palette.textMuted}
                  style={[styles.searchInput, { color: palette.textPrimary, textAlign }]}
                />
                {search.length > 0 && (
                  <Pressable onPress={() => setSearch('')}>
                    <Ionicons name="close-circle" size={18} color={palette.textMuted} />
                  </Pressable>
                )}
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[styles.categoryRow, { flexDirection: rowDir }]}
              >
                <Pressable
                  onPress={() => setSelectedCategoryId('all')}
                  style={[
                    styles.catChip,
                    {
                      backgroundColor:
                        selectedCategoryId === 'all' ? palette.accentSoft : palette.surface,
                      borderColor:
                        selectedCategoryId === 'all' ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.catText,
                      {
                        color:
                          selectedCategoryId === 'all' ? palette.accent : palette.textSecondary,
                      },
                    ]}
                  >
                    {t.common.all}
                  </Text>
                </Pressable>
                {categories.map((cat) => {
                  const active = selectedCategoryId === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setSelectedCategoryId(cat.id)}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: active ? palette.accentSoft : palette.surface,
                          borderColor: active ? palette.accent : palette.border,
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
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="book-outline" size={40} color={palette.textMuted} />
              <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
                {t.common.noResults}
              </Text>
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
                <Text style={[styles.pageMeta, { color: palette.textSecondary }]}>
                  Showing {startIndex + 1}–{Math.min(startIndex + CATALOG_PAGE_SIZE, filteredItems.length)}{' '}
                  of {filteredItems.length} · Page {safePage} of {totalPages}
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
                      <Text style={[styles.pageNavText, { color: palette.textPrimary }]}>Prev</Text>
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
                      <Text style={[styles.pageNavText, { color: '#FFFFFF' }]}>Next</Text>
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
                    >
                      <Ionicons
                        name={saved ? 'bookmark' : 'bookmark-outline'}
                        size={17}
                        color={saved ? '#3B82F6' : '#FFFFFF'}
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
                    style={[styles.cardTitle, { color: palette.textPrimary, textAlign }]}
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
                      style={[styles.creatorName, { color: palette.textSecondary, textAlign }]}
                      numberOfLines={1}
                    >
                      {item.channelName}
                    </Text>
                    <Ionicons name="checkmark-circle" size={14} color={palette.accent} />

                    {subscriberLabel && (
                      <View style={[styles.subBadge, { flexDirection: rowDir }]}>
                        <Ionicons name="people-outline" size={13} color={palette.textMuted} />
                        <Text style={[styles.subText, { color: palette.textSecondary }]}>
                          {subscriberLabel}
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Optional progress bar */}
                  {progressPct > 0 && (
                    <View style={styles.progressWrap}>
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
  headerBlock: { gap: 12, marginBottom: 4 },
  titleRow: { alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  titleCopy: { flex: 1, gap: 2 },
  heading: { fontSize: 25, fontWeight: '800' },
  subheading: { fontSize: 13 },
  countBadge: { fontSize: 13, fontWeight: '700', paddingTop: 6 },
  searchBox: {
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 15 },
  categoryRow: { gap: 8, paddingBottom: 2 },
  catChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  catText: { fontSize: 12, fontWeight: '600' },
  emptyBox: { alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 56 },
  emptyText: { fontSize: 14, textAlign: 'center' },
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
    textTransform: 'uppercase',
    letterSpacing: 0.4,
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
    marginLeft: 'auto',
    alignItems: 'center',
    gap: 4,
  },
  subText: { fontSize: 11, fontWeight: '700' },
  progressWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
