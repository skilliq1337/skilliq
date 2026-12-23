import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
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
import { useMobileApp } from '../context/MobileAppContext.tsx';
import { fetchMobileCourseLessons } from '../services/mobileFirestore.ts';

type CatalogTab = 'courses' | 'projects' | 'masterclasses';

export function ExploreScreen({ onOpenPlayer }: { onOpenPlayer: () => void }) {
  const {
    palette,
    isRtl,
    t,
    categories,
    courses,
    masterclasses,
    catalogLoading,
    user,
    enrollments,
    enrollCourse,
    toggleBookmark,
    isBookmarked,
    setActivePlayback,
    isOnline,
  } = useMobileApp();

  const [tab, setTab] = useState<CatalogTab>('courses');
  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [openingId, setOpeningId] = useState<string | null>(null);

  const textAlign = isRtl ? 'right' : 'left';
  const rowDir = isRtl ? 'row-reverse' : 'row';

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (tab === 'masterclasses') {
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
      if (tab === 'projects' ? !proj : proj) return false;
      if (selectedCategoryId !== 'all' && c.categoryId !== selectedCategoryId) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.channelName.toLowerCase().includes(q) ||
        c.categoryName.toLowerCase().includes(q)
      );
    });
  }, [tab, search, selectedCategoryId, courses, masterclasses]);

  const handleOpenCourse = async (course: Course) => {
    setOpeningId(course.id);
    try {
      const lessons = await fetchMobileCourseLessons(course.id);
      const firstLesson = lessons.find((l) => l.isAvailable) || lessons[0];
      if (user && !enrollments.some((e) => e.courseId === course.id)) {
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
    setActivePlayback({
      itemType: 'masterclass',
      masterclass: mc,
    });
    onOpenPlayer();
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={styles.header}>
        <View style={[styles.headerTop, { flexDirection: rowDir }]}>
          <Text style={[styles.heading, { color: palette.textPrimary }]}>{t.nav.explore}</Text>
          {!isOnline && (
            <View style={[styles.offlineChip, { backgroundColor: palette.warningSoft }]}>
              <Ionicons name="cloud-offline-outline" size={14} color={palette.warning} />
              <Text style={[styles.offlineText, { color: palette.warning }]}>{t.common.offline}</Text>
            </View>
          )}
        </View>

        <View
          style={[
            styles.searchBox,
            { backgroundColor: palette.inputBg, borderColor: palette.border, flexDirection: rowDir },
          ]}
        >
          <Ionicons name="search" size={18} color={palette.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t.common.searchPlaceholder}
            placeholderTextColor={palette.textMuted}
            style={[styles.searchInput, { color: palette.textPrimary, textAlign }]}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color={palette.textMuted} />
            </Pressable>
          )}
        </View>

        <View style={[styles.tabsRow, { flexDirection: rowDir }]}>
          {(
            [
              { id: 'courses', label: t.nav.courses },
              { id: 'projects', label: t.nav.projects },
              { id: 'masterclasses', label: t.nav.masterclasses },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setTab(item.id)}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor: active ? palette.accent : palette.surface,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    { color: active ? palette.accentText : palette.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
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
                borderColor: selectedCategoryId === 'all' ? palette.accent : palette.border,
              },
            ]}
          >
            <Text
              style={[
                styles.catText,
                { color: selectedCategoryId === 'all' ? palette.accent : palette.textSecondary },
              ]}
            >
              {t.common.all}
            </Text>
          </Pressable>
          {categories.slice(0, 12).map((cat) => {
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
                  style={[styles.catText, { color: active ? palette.accent : palette.textSecondary }]}
                >
                  {cat.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {catalogLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={palette.accent} />
        </View>
      ) : (
        <FlatList
          data={filteredItems as Array<Course | Masterclass>}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="book-outline" size={40} color={palette.textMuted} />
              <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
                {t.common.noResults}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isMc = tab === 'masterclasses';
            const courseItem = item as Course;
            const bmType = isMc ? 'masterclass' : 'course';
            const saved = isBookmarked(bmType, item.id);
            const isOpening = openingId === item.id;
            return (
              <Pressable
                onPress={() =>
                  isMc ? handleOpenMasterclass(item as Masterclass) : handleOpenCourse(courseItem)
                }
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                {item.thumbnailUrl ? (
                  <Image
                    source={{ uri: item.thumbnailUrl }}
                    style={styles.thumb}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={[styles.thumb, { backgroundColor: palette.surfaceElevated }]} />
                )}
                <View style={styles.cardBody}>
                  <View style={[styles.cardTopRow, { flexDirection: rowDir }]}>
                    <Text style={[styles.catBadge, { color: palette.accent }]} numberOfLines={1}>
                      {item.categoryName}
                    </Text>
                    {user && (
                      <Pressable
                        onPress={() => void toggleBookmark(bmType, item.id)}
                        hitSlop={10}
                      >
                        <Ionicons
                          name={saved ? 'bookmark' : 'bookmark-outline'}
                          size={18}
                          color={saved ? palette.accent : palette.textMuted}
                        />
                      </Pressable>
                    )}
                  </View>
                  <Text
                    style={[styles.cardTitle, { color: palette.textPrimary, textAlign }]}
                    numberOfLines={2}
                  >
                    {item.title}
                  </Text>
                  <Text
                    style={[styles.cardMeta, { color: palette.textSecondary, textAlign }]}
                    numberOfLines={1}
                  >
                    {item.channelName}
                  </Text>
                  <View style={[styles.statsRow, { flexDirection: rowDir }]}>
                    <Text style={[styles.statText, { color: palette.textMuted }]}>
                      {isMc
                        ? formatDuration((item as Masterclass).durationSeconds)
                        : `${courseItem.lessonCount} ${t.common.lessons} · ${formatDuration(courseItem.totalDurationSeconds)}`}
                    </Text>
                    {isOpening ? (
                      <ActivityIndicator size="small" color={palette.accent} />
                    ) : (
                      <View style={[styles.playHint, { flexDirection: rowDir }]}>
                        <Ionicons name="play-circle" size={16} color={palette.accent} />
                        <Text style={[styles.playHintText, { color: palette.accent }]}>
                          {isMc ? 'Watch' : courseItem.difficulty}
                        </Text>
                      </View>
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
  header: { paddingHorizontal: 16, paddingTop: 10, gap: 12 },
  headerTop: { alignItems: 'center', justifyContent: 'space-between' },
  heading: { fontSize: 26, fontWeight: '800' },
  offlineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  offlineText: { fontSize: 12, fontWeight: '600' },
  searchBox: {
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 15 },
  tabsRow: { gap: 8 },
  segmentBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  segmentText: { fontSize: 13, fontWeight: '700' },
  categoryRow: { gap: 8, paddingBottom: 6 },
  catChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  catText: { fontSize: 12, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32 },
  emptyText: { fontSize: 14, textAlign: 'center' },
  listContent: { padding: 16, gap: 14, paddingBottom: 32 },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    overflow: 'hidden',
  },
  thumb: { width: '100%', height: 170 },
  cardBody: { padding: 14, gap: 6 },
  cardTopRow: { alignItems: 'center', justifyContent: 'space-between' },
  catBadge: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  cardTitle: { fontSize: 16, fontWeight: '700', lineHeight: 22 },
  cardMeta: { fontSize: 13 },
  statsRow: { alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  statText: { fontSize: 12 },
  playHint: { alignItems: 'center', gap: 4 },
  playHintText: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
});
