import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { isProjectCourse, type Course, type Masterclass } from '../../../../packages/shared-core/src/index.ts';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import { RADIUS, SPACE } from '../config/theme.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';
import { fetchMobileCourseLessons } from '../services/mobileFirestore.ts';
import { useMobileNotify } from './MobileNotificationHost.tsx';

export interface MobileHeaderProps {
  onOpenMyLearning?: () => void;
  onOpenCommunity?: () => void;
  onOpenProfile?: () => void;
  onOpenAuth?: () => void;
  onOpenPlayer?: () => void;
}

type FavoriteEntry =
  | { kind: 'course'; item: Course }
  | { kind: 'masterclass'; item: Masterclass };

export function MobileHeader({
  onOpenMyLearning,
  onOpenCommunity,
  onOpenProfile,
  onOpenAuth,
  onOpenPlayer,
}: MobileHeaderProps) {
  const {
    palette,
    theme,
    isRtl,
    isOnline,
    user,
    profile,
    ms,
    bookmarks,
    courses,
    masterclasses,
    enrollments,
    toggleBookmark,
    setActivePlayback,
  } = useMobileApp();
  const { showToast } = useMobileNotify();
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const rowDir = isRtl ? 'row-reverse' : 'row';
  const initial = (profile?.fullName || user?.displayName || user?.email || 'S')
    .charAt(0)
    .toUpperCase();

  // Resolve real favorited courses, projects, and masterclasses
  const favoriteItems = useMemo<FavoriteEntry[]>(() => {
    const courseMap = new Map(courses.map((c) => [c.id, c]));
    const mcMap = new Map(masterclasses.map((m) => [m.id, m]));
    const list: FavoriteEntry[] = [];
    for (const bm of bookmarks) {
      if (bm.itemType === 'course') {
        const c = courseMap.get(bm.itemId);
        if (c) list.push({ kind: 'course', item: c });
      } else {
        const m = mcMap.get(bm.itemId);
        if (m) list.push({ kind: 'masterclass', item: m });
      }
    }
    return list;
  }, [bookmarks, courses, masterclasses]);

  const favCount = favoriteItems.length;
  const prevCountRef = useRef(favCount);
  const badgeScale = useRef(new Animated.Value(1)).current;

  // Pop notification animation on the navbar Favorites icon whenever a course is favorited
  useEffect(() => {
    if (favCount > prevCountRef.current) {
      badgeScale.setValue(0.8);
      Animated.spring(badgeScale, {
        toValue: 1,
        friction: 4,
        tension: 180,
        useNativeDriver: true,
      }).start();
    }
    prevCountRef.current = favCount;
  }, [favCount, badgeScale]);

  const handleOpenFavorite = async (entry: FavoriteEntry) => {
    if (openingId) return;
    if (entry.kind === 'masterclass') {
      setActivePlayback({
        itemType: 'masterclass',
        masterclass: entry.item,
      });
      setFavoritesOpen(false);
      onOpenPlayer?.();
      return;
    }

    setOpeningId(entry.item.id);
    try {
      const lessons = await fetchMobileCourseLessons(entry.item.id);
      const enrolled = enrollments.find((e) => e.courseId === entry.item.id);
      const target =
        lessons.find((l) => l.id === enrolled?.currentLessonId) ||
        lessons.find((l) => l.isAvailable) ||
        lessons[0];
      setActivePlayback({
        itemType: 'course',
        course: entry.item,
        lessons,
        lesson: target,
      });
      setFavoritesOpen(false);
      onOpenPlayer?.();
    } catch {
      showToast({
        tone: 'error',
        title: ms.common.offline,
        message: entry.item.title,
      });
    } finally {
      setOpeningId(null);
    }
  };

  return (
    <>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: palette.surface,
            borderBottomColor: palette.border,
            flexDirection: rowDir,
          },
        ]}
      >
        <Image
          source={
            theme === 'dark'
              ? require('../../assets/logo_dark.png')
              : require('../../assets/logo_light.png')
          }
          style={styles.logo}
          resizeMode="contain"
        />

        <View style={[styles.actions, { flexDirection: rowDir }]}>
          {!isOnline && (
            <View style={[styles.offlineBadge, { backgroundColor: palette.warningSoft }]}>
              <Ionicons name="cloud-offline-outline" size={14} color={palette.warning} />
            </View>
          )}

          {/* Favorites popup button with live count notification badge */}
          {user && (
            <Animated.View style={{ transform: [{ scale: badgeScale }] }}>
              <Pressable
                onPress={() => setFavoritesOpen(true)}
                accessibilityLabel={ms.profile.favoritesTitle}
                accessibilityValue={{ text: String(favCount) }}
                style={[
                  styles.iconBtn,
                  {
                    backgroundColor: favCount > 0 ? 'rgba(244, 63, 94, 0.14)' : palette.surfaceElevated,
                    borderColor: favCount > 0 ? 'rgba(244, 63, 94, 0.4)' : palette.border,
                  },
                ]}
                hitSlop={6}
              >
                <Ionicons
                  name={favCount > 0 ? 'heart' : 'heart-outline'}
                  size={18}
                  color={favCount > 0 ? '#F43F5E' : palette.textPrimary}
                />
                {favCount > 0 && (
                  <View style={styles.favBadge}>
                    <Text style={styles.favBadgeText}>{favCount > 99 ? '99+' : favCount}</Text>
                  </View>
                )}
              </Pressable>
            </Animated.View>
          )}

          {onOpenMyLearning && (
            <Pressable
              onPress={onOpenMyLearning}
              accessibilityLabel={ms.settings.myLearningTitle}
              style={[
                styles.iconBtn,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
              hitSlop={6}
            >
              <Ionicons name="school-outline" size={18} color={palette.textPrimary} />
            </Pressable>
          )}

          {onOpenCommunity && (
            <Pressable
              onPress={onOpenCommunity}
              accessibilityLabel={ms.settings.communityTitle}
              style={[
                styles.iconBtn,
                { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
              ]}
              hitSlop={6}
            >
              <Ionicons name="chatbubbles-outline" size={18} color={palette.textPrimary} />
            </Pressable>
          )}

          {user ? (
            <Pressable
              onPress={onOpenProfile}
              accessibilityLabel={ms.tabs.profile}
              style={[
                styles.avatarBtn,
                { backgroundColor: palette.accentSoft, borderColor: palette.accent },
              ]}
              hitSlop={6}
            >
              <Text style={[styles.avatarText, { color: palette.accent }]}>{initial}</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={onOpenAuth}
              style={[styles.signInBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.signInText, { color: palette.accentText }]}>
                {ms.common.signIn}
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Favorites Popup Modal */}
      <Modal
        visible={favoritesOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFavoritesOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setFavoritesOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.popupCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <View style={[styles.popupHeader, { flexDirection: rowDir, borderBottomColor: palette.border }]}>
              <View style={[styles.popupTitleRow, { flexDirection: rowDir }]}>
                <View style={styles.popupHeartMark}>
                  <Ionicons name="heart" size={16} color="#F43F5E" />
                </View>
                <Text
                  style={[
                    styles.popupTitle,
                    { color: palette.textPrimary },
                    getMobileTextStyle(isRtl),
                  ]}
                >
                  {ms.profile.favoritesTitle}
                </Text>
                {favCount > 0 && (
                  <View style={styles.popupCountPill}>
                    <Text style={styles.popupCountText}>{favCount}</Text>
                  </View>
                )}
              </View>
              <Pressable
                onPress={() => setFavoritesOpen(false)}
                hitSlop={10}
                accessibilityLabel={ms.common.close}
              >
                <Ionicons name="close" size={22} color={palette.textSecondary} />
              </Pressable>
            </View>

            {favoriteItems.length === 0 ? (
              <View style={styles.emptyFav}>
                <Ionicons name="heart-outline" size={34} color={palette.textMuted} />
                <Text
                  style={[
                    styles.emptyFavText,
                    { color: palette.textSecondary },
                    getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
                  ]}
                >
                  {ms.profile.noFavorites}
                </Text>
              </View>
            ) : (
              <ScrollView
                style={styles.favList}
                contentContainerStyle={styles.favListContent}
                showsVerticalScrollIndicator={false}
              >
                {favoriteItems.map((entry) => {
                  const id = entry.item.id;
                  const typeLabel =
                    entry.kind === 'masterclass'
                      ? ms.tabs.masterclass
                      : isProjectCourse(entry.item)
                        ? ms.tabs.projects
                        : ms.tabs.courses;
                  const busy = openingId === id;
                  return (
                    <Pressable
                      key={`${entry.kind}_${id}`}
                      onPress={() => void handleOpenFavorite(entry)}
                      style={[
                        styles.favRow,
                        {
                          backgroundColor: palette.surfaceElevated,
                          borderColor: palette.border,
                          flexDirection: rowDir,
                        },
                      ]}
                    >
                      {entry.item.thumbnailUrl ? (
                        <Image
                          source={{ uri: entry.item.thumbnailUrl }}
                          style={styles.favThumb}
                          resizeMode="cover"
                        />
                      ) : (
                        <View
                          style={[
                            styles.favThumb,
                            styles.favThumbFallback,
                            { backgroundColor: palette.accentSoft },
                          ]}
                        >
                          <Ionicons name="play" size={18} color={palette.accent} />
                        </View>
                      )}

                      <View style={[styles.favMeta, { alignItems: isRtl ? 'flex-end' : 'flex-start' }]}>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.favTitle,
                            { color: palette.textPrimary },
                            getMobileTextStyle(isRtl),
                          ]}
                        >
                          {entry.item.title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.favSub,
                            { color: palette.textSecondary },
                            getMobileTextStyle(isRtl),
                          ]}
                        >
                          {typeLabel} · {entry.item.channelName}
                        </Text>
                      </View>

                      {busy ? (
                        <ActivityIndicator size="small" color={palette.accent} />
                      ) : (
                        <Pressable
                          hitSlop={10}
                          accessibilityLabel={ms.player.removedFavoriteToast}
                          onPress={(e) => {
                            e.stopPropagation();
                            void toggleBookmark(entry.kind, id);
                            showToast({
                              tone: 'info',
                              title: ms.player.removedFavoriteToast,
                              durationMs: 1800,
                            });
                          }}
                          style={styles.removeBtn}
                        >
                          <Ionicons name="heart" size={18} color="#F43F5E" />
                        </Pressable>
                      )}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 54,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logo: { width: 108, height: 28 },
  actions: { alignItems: 'center', gap: 7 },
  offlineBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  favBadge: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 8,
    backgroundColor: '#F43F5E',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#070A14',
  },
  favBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },
  avatarBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 13, fontWeight: '800' },
  signInBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  signInText: { fontSize: 12, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACE.md - 4,
  },
  popupCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '72%',
    borderWidth: 1,
    borderRadius: RADIUS.card,
    overflow: 'hidden',
  },
  popupHeader: {
    paddingHorizontal: SPACE.sm,
    paddingVertical: 14,
    borderBottomWidth: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  popupTitleRow: {
    alignItems: 'center',
    gap: 8,
  },
  popupHeartMark: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: 'rgba(244, 63, 94, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  popupTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  popupCountPill: {
    backgroundColor: 'rgba(244, 63, 94, 0.18)',
    borderRadius: 99,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  popupCountText: {
    color: '#FB7185',
    fontSize: 12,
    fontWeight: '800',
  },
  emptyFav: {
    paddingVertical: 36,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 10,
  },
  emptyFavText: {
    fontSize: 13.5,
  },
  favList: {
    maxHeight: 380,
  },
  favListContent: {
    padding: SPACE.sm - 2,
    gap: 10,
  },
  favRow: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 9,
    alignItems: 'center',
    gap: 10,
  },
  favThumb: {
    width: 68,
    height: 44,
    borderRadius: 8,
    backgroundColor: '#000',
  },
  favThumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  favMeta: {
    flex: 1,
    gap: 2,
  },
  favTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  favSub: {
    fontSize: 12,
  },
  removeBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
