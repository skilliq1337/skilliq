import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Course } from '../../../../packages/shared-core/src/index.ts';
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
    user,
    courses,
    masterclasses,
    enrollments,
    courseProgress,
    certificates,
    bookmarks,
    setActivePlayback,
    refreshLearningState,
  } = useMobileApp();

  const [tab, setTab] = useState<'enrolled' | 'saved' | 'certificates'>('enrolled');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const rowDir = isRtl ? 'row-reverse' : 'row';
  const textAlign = isRtl ? 'right' : 'left';

  const enrolledCourses = useMemo(() => {
    return enrollments
      .map((e) => {
        const course = courses.find((c) => c.id === e.courseId);
        if (!course) return null;
        return { enrollment: e, course, progress: courseProgress[course.id] };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [enrollments, courses, courseProgress]);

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
      Alert.alert(
        res.valid ? 'Verified Certificate' : 'Not Valid',
        res.valid
          ? `ID ${certificateId} is verified on SKILLIQ.`
          : 'This certificate could not be verified.'
      );
    } catch (err) {
      Alert.alert('Verification Unavailable', err instanceof Error ? err.message : 'Network error');
    } finally {
      setVerifyingId(null);
    }
  };

  if (!user) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
        <View style={styles.authGate}>
          <Ionicons name="school-outline" size={48} color={palette.accent} />
          <Text style={[styles.authTitle, { color: palette.textPrimary }]}>{t.nav.myLearning}</Text>
          <Text style={[styles.authSub, { color: palette.textSecondary }]}>
            Sign in to sync your enrolled courses, lesson progress, XP, and verified certificates.
          </Text>
          <Pressable
            onPress={onOpenAuth}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>{t.nav.signIn}</Text>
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
            <Text style={[styles.heading, { color: palette.textPrimary }]}>{t.nav.myLearning}</Text>
          </View>
          <Pressable onPress={() => void refreshLearningState()} hitSlop={10}>
            <Ionicons name="refresh" size={22} color={palette.textSecondary} />
          </Pressable>
        </View>
        <View style={[styles.tabsRow, { flexDirection: rowDir }]}>
          {(
            [
              { id: 'enrolled', label: `${t.nav.courses} (${enrolledCourses.length})` },
              { id: 'saved', label: `${t.nav.bookmarks} (${savedItems.length})` },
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
            <Text style={[styles.empty, { color: palette.textSecondary }]}>
              No enrolled courses yet. Start a course from Explore.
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
                        style={[styles.cardTitle, { color: palette.textPrimary, textAlign }]}
                        numberOfLines={2}
                      >
                        {course.title}
                      </Text>
                      <Text style={[styles.cardMeta, { color: palette.textSecondary, textAlign }]}>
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
                        {openingId === course.id ? (
                          <ActivityIndicator size="small" color={palette.accent} />
                        ) : (
                          <Text style={[styles.resumeText, { color: palette.accent }]}>
                            {pct >= 100 ? 'Review' : 'Continue'}
                          </Text>
                        )}
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            })
          ))}

        {tab === 'saved' &&
          (savedItems.length === 0 ? (
            <Text style={[styles.empty, { color: palette.textSecondary }]}>
              No bookmarked courses or masterclasses yet.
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
                <Text style={[styles.catLabel, { color: palette.accent, textAlign }]}>
                  {entry.type}
                </Text>
                <Text style={[styles.cardTitle, { color: palette.textPrimary, textAlign }]}>
                  {entry.item.title}
                </Text>
                <Text style={[styles.cardMeta, { color: palette.textSecondary, textAlign }]}>
                  {entry.item.channelName}
                </Text>
              </Pressable>
            ))
          ))}

        {tab === 'certificates' &&
          (certificates.length === 0 ? (
            <Text style={[styles.empty, { color: palette.textSecondary }]}>
              Complete all lessons in a Course or Project to earn a verified certificate.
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
                <Text style={[styles.cardTitle, { color: palette.textPrimary, textAlign }]}>
                  {cert.courseTitle}
                </Text>
                <Text style={[styles.cardMeta, { color: palette.textSecondary, textAlign }]}>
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
                      {t.common.verify}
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
