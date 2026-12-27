import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Course } from '../../../../packages/shared-core/src/index.ts';
import { useMobileNotify } from '../components/MobileNotificationHost.tsx';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';
import { verifyCertificateViaApi } from '../services/mobileApi.ts';
import { fetchMobileCourseLessons } from '../services/mobileFirestore.ts';

export function MyLearningScreen({
  onOpenPlayer,
  onOpenAuth,
  onBack,
}: {
  onOpenPlayer: () => void;
  onOpenAuth: () => void;
  onBack?: () => void;
}) {
  const {
    palette,
    isRtl,
    t,
    ms,
    user,
    profile,
    courses,
    masterclasses,
    enrollments,
    courseProgress,
    certificates,
    bookmarks,
    toggleBookmark,
    unenrollCourse,
    setActivePlayback,
    refreshLearningState,
  } = useMobileApp();
  const { showToast, showConfirm } = useMobileNotify();

  const [tab, setTab] = useState<'enrolled' | 'saved' | 'certificates'>('enrolled');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const rowDir = isRtl ? 'row-reverse' : 'row';

  const enrolledCourses = useMemo(() => {
    const removed = new Set(profile?.studyPreferences?.removedLearningCourseIds ?? []);
    return enrollments
      .filter((e) => !removed.has(e.courseId))
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        if (!course) return null;
        return { enrollment: e, course, progress: courseProgress[course.id] };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [enrollments, courses, courseProgress, profile?.studyPreferences?.removedLearningCourseIds]);

  const savedItems = useMemo(() => {
    return bookmarks
      .map((b) => {
        if (b.itemType === 'course') {
          const c = courses.find((item) => item.id === b.itemId);
          return c ? { type: 'course' as const, item: c } : null;
        }
        const m = masterclasses.find((item) => item.id === b.itemId);
        return m ? { type: 'masterclass' as const, item: m } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [bookmarks, courses, masterclasses]);

  const openCourse = async (course: Course, preferredLessonId?: string) => {
    setOpeningId(course.id);
    try {
      const lessons = await fetchMobileCourseLessons(course.id);
      const target =
        lessons.find((l) => l.id === preferredLessonId) ||
        lessons.find((l) => l.isAvailable) ||
        lessons[0];
      setActivePlayback({
        itemType: 'course',
        course,
        lessons,
        lesson: target,
      });
      onOpenPlayer();
    } finally {
      setOpeningId(null);
    }
  };

  const handleVerifyCert = async (certificateId: string) => {
    setVerifyingId(certificateId);
    try {
      const res = await verifyCertificateViaApi(certificateId);
      showConfirm({
        tone: res.valid ? 'success' : 'warning',
        title: res.valid ? ms.myLearning.verifiedCertTitle : ms.myLearning.invalidCertTitle,
        message: res.valid
          ? ms.myLearning.verifiedCertMsg(certificateId)
          : ms.myLearning.invalidCertMsg,
        confirmLabel: ms.common.ok,
        hideCancel: true,
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: ms.myLearning.verifyUnavailableTitle,
        message: err instanceof Error ? err.message : ms.myLearning.verifyUnavailableTitle,
      });
    } finally {
      setVerifyingId(null);
    }
  };

  const confirmRemoveCourse = (course: Course) => {
    showConfirm({
      tone: 'warning',
      title: ms.myLearning.removeCourseTitle,
      message: ms.myLearning.removeCourseConfirm(course.title),
      cancelLabel: ms.common.cancel,
      confirmLabel: ms.myLearning.removeCourseBtn,
      destructive: true,
      onConfirm: () => {
        setRemovingId(course.id);
        void unenrollCourse(course.id)
          .then(() => {
            showToast({
              tone: 'success',
              title: ms.myLearning.courseRemovedTitle,
              message: ms.myLearning.courseRemovedMsg,
              durationMs: 2600,
            });
          })
          .catch((err) => {
            showToast({
              tone: 'error',
              title: ms.myLearning.removeCourseFailed,
              message: err instanceof Error ? err.message : ms.myLearning.removeCourseFailed,
            });
          })
          .finally(() => setRemovingId(null));
      },
    });
  };

  if (!user) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
        <View style={styles.authGate}>
          <Ionicons name="school-outline" size={48} color={palette.accent} />
          <Text
            style={[
              styles.authTitle,
              { color: palette.textPrimary },
              getMobileTextStyle(isRtl, { align: 'center' }),
            ]}
          >
            {t.nav.myLearning}
          </Text>
          <Text
            style={[
              styles.authSub,
              { color: palette.textSecondary },
              getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
            ]}
          >
            {ms.myLearning.authSub}
          </Text>
          <Pressable
            onPress={onOpenAuth}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>
              {ms.common.signIn}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
      <View style={styles.header}>
        <View style={[styles.headerRow, { flexDirection: rowDir }]}>
          <View style={{ flexDirection: rowDir, alignItems: 'center', gap: 10 }}>
            {onBack && (
              <Pressable onPress={onBack} hitSlop={10}>
                <Ionicons
                  name={isRtl ? 'arrow-forward' : 'arrow-back'}
                  size={24}
                  color={palette.textPrimary}
                />
              </Pressable>
            )}
            <Text
              style={[
                styles.heading,
                { color: palette.textPrimary },
                getMobileTextStyle(isRtl),
              ]}
            >
              {t.nav.myLearning}
            </Text>
          </View>
          <Pressable onPress={() => void refreshLearningState()} hitSlop={10}>
            <Ionicons name="refresh" size={22} color={palette.textSecondary} />
          </Pressable>
        </View>
        <View style={[styles.tabsRow, { flexDirection: rowDir }]}>
          {(
            [
              { id: 'enrolled', label: `${ms.tabs.courses} (${enrolledCourses.length})` },
              { id: 'saved', label: `${ms.common.saved} (${savedItems.length})` },
              { id: 'certificates', label: `${t.nav.certificates} (${certificates.length})` },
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
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {tab === 'enrolled' &&
          (enrolledCourses.length === 0 ? (
            <Text
              style={[
                styles.empty,
                { color: palette.textSecondary },
                getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
              ]}
            >
              {ms.myLearning.noEnrolled}
            </Text>
          ) : (
            enrolledCourses.map(({ course, enrollment, progress }) => {
              const pct = progress?.progressPercent ?? 0;
              return (
                <Pressable
                  key={course.id}
                  onPress={() => void openCourse(course, enrollment.currentLessonId)}
                  style={[
                    styles.card,
                    { backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.cardRow, { flexDirection: rowDir }]}>
                    {course.thumbnailUrl ? (
                      <Image source={{ uri: course.thumbnailUrl }} style={styles.thumbSm} />
                    ) : (
                      <View style={[styles.thumbSm, { backgroundColor: palette.surfaceElevated }]} />
                    )}
                    <View style={styles.cardInfo}>
                      <Text
                        style={[
                          styles.cardTitle,
                          { color: palette.textPrimary },
                          getMobileTextStyle(isRtl, { lineHeight: 20 }),
                        ]}
                        numberOfLines={2}
                      >
                        {course.title}
                      </Text>
                      <Text
                        style={[
                          styles.cardMeta,
                          { color: palette.textSecondary },
                          getMobileTextStyle(isRtl),
                        ]}
                      >
                        {course.channelName}
                      </Text>
                      <View style={[styles.track, { backgroundColor: palette.surfaceElevated }]}>
                        <View
                          style={[
                            styles.fill,
                            { backgroundColor: pct >= 100 ? palette.success : palette.accent, width: `${pct}%` },
                          ]}
                        />
                      </View>
                      <View style={[styles.progressFooter, { flexDirection: rowDir }]}>
                        <Text style={[styles.pctText, { color: palette.textMuted }]}>{pct}%</Text>
                        <View style={{ flexDirection: rowDir, alignItems: 'center', gap: 10 }}>
                          {openingId === course.id ? (
                            <ActivityIndicator size="small" color={palette.accent} />
                          ) : (
                            <Text style={[styles.resumeText, { color: palette.accent }]}>
                              {pct >= 100 ? ms.common.review : ms.common.continue}
                            </Text>
                          )}
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation?.();
                              confirmRemoveCourse(course);
                            }}
                            disabled={removingId === course.id}
                            hitSlop={8}
                            accessibilityLabel={ms.myLearning.removeCourseBtn}
                            style={[
                              styles.removeIconBtn,
                              {
                                backgroundColor: palette.errorSoft,
                                borderColor: palette.error,
                              },
                            ]}
                          >
                            {removingId === course.id ? (
                              <ActivityIndicator size="small" color={palette.error} />
                            ) : (
                              <Ionicons name="trash-outline" size={14} color={palette.error} />
                            )}
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            })
          ))}

        {tab === 'saved' &&
          (savedItems.length === 0 ? (
            <Text
              style={[
                styles.empty,
                { color: palette.textSecondary },
                getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
              ]}
            >
              {ms.myLearning.noSaved}
            </Text>
          ) : (
            savedItems.map((entry) => (
              <Pressable
                key={entry.item.id}
                onPress={() => {
                  if (entry.type === 'course') {
                    void openCourse(entry.item);
                  } else {
                    setActivePlayback({ itemType: 'masterclass', masterclass: entry.item });
                    onOpenPlayer();
                  }
                }}
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <View style={[styles.cardRow, { flexDirection: rowDir }]}>
                  {entry.item.thumbnailUrl ? (
                    <Image source={{ uri: entry.item.thumbnailUrl }} style={styles.thumbSm} />
                  ) : (
                    <View style={[styles.thumbSm, { backgroundColor: palette.surfaceElevated }]} />
                  )}
                  <View style={styles.cardInfo}>
                    <Text
                      style={[
                        styles.catLabel,
                        { color: palette.accent },
                        getMobileTextStyle(isRtl),
                      ]}
                    >
                      {entry.type === 'masterclass' ? ms.tabs.masterclass : ms.tabs.courses}
                    </Text>
                    <Text
                      style={[
                        styles.cardTitle,
                        { color: palette.textPrimary },
                        getMobileTextStyle(isRtl, { lineHeight: 20 }),
                      ]}
                      numberOfLines={2}
                    >
                      {entry.item.title}
                    </Text>
                    <Text
                      style={[
                        styles.cardMeta,
                        { color: palette.textSecondary },
                        getMobileTextStyle(isRtl),
                      ]}
                      numberOfLines={1}
                    >
                      {entry.item.channelName}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => void toggleBookmark(entry.type, entry.item.id)}
                    hitSlop={10}
                    accessibilityLabel={ms.player.favorited}
                  >
                    <Ionicons name="heart" size={20} color="#F43F5E" />
                  </Pressable>
                </View>
              </Pressable>
            ))
          ))}

        {tab === 'certificates' &&
          (certificates.length === 0 ? (
            <Text
              style={[
                styles.empty,
                { color: palette.textSecondary },
                getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
              ]}
            >
              {ms.myLearning.noCerts}
            </Text>
          ) : (
            certificates.map((cert) => (
              <View
                key={cert.certificateId}
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <View style={[styles.headerRow, { flexDirection: rowDir }]}>
                  <Ionicons name="ribbon" size={22} color={palette.success} />
                  <Text style={[styles.certId, { color: palette.textMuted }]}>
                    {cert.certificateId}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.cardTitle,
                    { color: palette.textPrimary },
                    getMobileTextStyle(isRtl, { lineHeight: 20 }),
                  ]}
                >
                  {cert.courseTitle}
                </Text>
                <Text
                  style={[
                    styles.cardMeta,
                    { color: palette.textSecondary },
                    getMobileTextStyle(isRtl),
                  ]}
                >
                  {cert.creatorName} · {new Date(cert.issuedAt).toLocaleDateString()}
                </Text>
                <Pressable
                  onPress={() => void handleVerifyCert(cert.certificateId)}
                  style={[styles.outlineBtn, { borderColor: palette.accent }]}
                >
                  {verifyingId === cert.certificateId ? (
                    <ActivityIndicator size="small" color={palette.accent} />
                  ) : (
                    <Text style={[styles.outlineBtnText, { color: palette.accent }]}>
                      {ms.common.verify}
                    </Text>
                  )}
                </Pressable>
              </View>
            ))
          ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 10, gap: 12 },
  headerRow: { alignItems: 'center', justifyContent: 'space-between' },
  heading: { fontSize: 26, fontWeight: '800' },
  tabsRow: { gap: 8 },
  segmentBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  segmentText: { fontSize: 12, fontWeight: '700' },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 14, lineHeight: 20 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  cardRow: { gap: 12, alignItems: 'center' },
  thumbSm: { width: 96, height: 68, borderRadius: 10 },
  cardInfo: { flex: 1, gap: 4 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  cardMeta: { fontSize: 12 },
  catLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  track: { height: 6, borderRadius: 99, overflow: 'hidden', marginTop: 4 },
  fill: { height: '100%', borderRadius: 99 },
  progressFooter: { justifyContent: 'space-between', alignItems: 'center', marginTop: 2 },
  pctText: { fontSize: 11, fontWeight: '600' },
  resumeText: { fontSize: 12, fontWeight: '700' },
  removeIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  certId: { fontSize: 12, fontWeight: '600' },
  outlineBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
    marginTop: 6,
  },
  outlineBtnText: { fontSize: 13, fontWeight: '700' },
  authGate: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  authTitle: { fontSize: 22, fontWeight: '800' },
  authSub: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  primaryBtn: { paddingHorizontal: 28, paddingVertical: 13, borderRadius: 12, marginTop: 8 },
  primaryBtnText: { fontSize: 15, fontWeight: '700' },
});
