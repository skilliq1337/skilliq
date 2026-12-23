import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  calculateWatchedPercentage,
  canCompleteLesson,
  computeLessonStates,
  extractYouTubeVideoId,
  formatDuration,
  isProjectCourse,
  type LessonNote,
  type VideoLesson,
  type WatchedInterval,
} from '../../../../packages/shared-core/src/index.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';
import { completeLessonViaApi } from '../services/mobileApi.ts';
import {
  fetchMobileLessonNotes,
  saveMobileLessonNote,
  submitMobileVideoReport,
  upsertMobileLessonPosition,
} from '../services/mobileFirestore.ts';
import { enqueueMobileOfflineProgress } from '../services/mobileStorage.ts';

function isAllowedYouTubeEmbedRequest(url: string): boolean {
  if (url === 'about:blank') return true;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password || parsed.port) return false;
    const host = parsed.hostname.toLowerCase();
    return (
      (host === 'www.youtube.com' ||
        host === 'youtube.com' ||
        host === 'www.youtube-nocookie.com') &&
      parsed.pathname.startsWith('/embed/')
    );
  } catch {
    return false;
  }
}

export function VideoPlayerScreen({ onClose }: { onClose: () => void }) {
  const {
    palette,
    isRtl,
    t,
    user,
    profile,
    settings,
    isOnline,
    activePlayback,
    setActivePlayback,
    lessonProgress,
    courseProgress,
    getIdToken,
    refreshLearningState,
    openSafeExternalUrl,
  } = useMobileApp();

  const isCourse = activePlayback?.itemType === 'course' && Boolean(activePlayback.course);
  const course = activePlayback?.course;
  const masterclass = activePlayback?.masterclass;
  const lessons = activePlayback?.lessons ?? [];
  const activeLesson: VideoLesson | undefined = isCourse
    ? activePlayback?.lesson ?? lessons.find((l) => l.isAvailable) ?? lessons[0]
    : undefined;

  const rawVideoId = isCourse ? activeLesson?.videoId ?? '' : masterclass?.videoId ?? '';
  const extractedId = extractYouTubeVideoId(rawVideoId);
  const safeVideoId = extractedId && /^[a-zA-Z0-9_-]{11}$/.test(extractedId) ? extractedId : '';
  const embedOrigin = 'https://www.youtube.com';

  const [panel, setPanel] = useState<'syllabus' | 'notes'>('syllabus');
  const [intervals, setIntervals] = useState<WatchedInterval[]>([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [notes, setNotes] = useState<LessonNote[]>([]);
  const [noteDraft, setNoteDraft] = useState('');
  const lastSampleRef = useRef<number | null>(null);

  const rowDir = isRtl ? 'row-reverse' : 'row';
  const textAlign = isRtl ? 'right' : 'left';

  const durationSeconds = Math.max(
    1,
    isCourse ? activeLesson?.durationSeconds || 60 : masterclass?.durationSeconds || 60
  );
  const requiredWatchPercent = course?.requiredWatchPercent ?? settings?.requiredWatchPercent ?? 85;
  const strictSequential = settings?.strictSequentialUnlock ?? true;

  const lessonStates = useMemo(
    () => (isCourse ? computeLessonStates(lessons, lessonProgress, strictSequential) : []),
    [isCourse, lessons, lessonProgress, strictSequential]
  );

  const watchedPercent = useMemo(
    () => calculateWatchedPercentage(intervals, durationSeconds),
    [intervals, durationSeconds]
  );
  const existingLessonProg = activeLesson ? lessonProgress[activeLesson.id] : undefined;
  const effectiveWatchedPercent = Math.max(
    watchedPercent,
    existingLessonProg?.watchedPercent ?? 0
  );
  const alreadyCompleted = Boolean(existingLessonProg?.completed);
  const eligibleToComplete =
    isCourse &&
    !alreadyCompleted &&
    canCompleteLesson(effectiveWatchedPercent, requiredWatchPercent);

  useEffect(() => {
    setIntervals([]);
    setCurrentTime(0);
    lastSampleRef.current = null;
  }, [activeLesson?.id, masterclass?.id]);

  useEffect(() => {
    if (!user || !course?.id) {
      setNotes([]);
      return;
    }
    void fetchMobileLessonNotes(user.uid, course.id)
      .then(setNotes)
      .catch(() => {});
  }, [user, course?.id]);

  // Official YouTube IFrame API wrapper inside WebView ONLY for video playback (no web app wrapping)
  const playerHtml = useMemo(() => {
    if (!safeVideoId) return '';
    const encodedId = encodeURIComponent(safeVideoId);
    return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
<style>
  html, body { margin: 0; padding: 0; background: #000; width: 100%; height: 100%; overflow: hidden; }
  iframe { width: 100%; height: 100%; border: 0; }
</style>
</head>
<body>
<iframe id="ytplayer"
  src="https://www.youtube.com/embed/${encodedId}?rel=0&playsinline=1&enablejsapi=1&modestbranding=1"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
  allowfullscreen>
</iframe>
<script>
  (function() {
    var iframe = document.getElementById('ytplayer');
    var ready = false;
    function post(payload) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    }
    iframe.addEventListener('load', function() {
      ready = true;
      iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1 }), 'https://www.youtube.com');
    });
    window.addEventListener('message', function(event) {
      if (event.origin !== 'https://www.youtube.com') return;
      try {
        var data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data && data.event === 'infoDelivery' && data.info && typeof data.info.currentTime === 'number') {
          post({ type: 'time', currentTime: data.info.currentTime, state: data.info.playerState });
        }
      } catch (e) {}
    });
    setInterval(function() {
      if (ready && iframe.contentWindow) {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'getCurrentTime', args: [] }), 'https://www.youtube.com');
      }
    }, 2000);
  })();
</script>
</body>
</html>`;
  }, [safeVideoId]);

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        currentTime?: number;
        state?: number;
      };
      if (payload.type !== 'time' || typeof payload.currentTime !== 'number') return;
      const tSec = Math.max(0, Math.min(durationSeconds, Math.floor(payload.currentTime)));
      setCurrentTime(tSec);

      const prev = lastSampleRef.current;
      // Only count continuous playback segments (<= 6s delta) so seeking cannot inflate watch %
      if (prev !== null && tSec > prev && tSec - prev <= 6) {
        setIntervals((curr) => [...curr, { start: prev, end: tSec }]);
      }
      lastSampleRef.current = tSec;

      if (user && course && activeLesson && tSec > 0 && tSec % 15 === 0) {
        const progressDoc = {
          id: `${user.uid}_${activeLesson.id}`.slice(0, 128),
          userId: user.uid,
          courseId: course.id,
          lessonId: activeLesson.id,
          lastPositionSeconds: tSec,
          watchedSeconds: Math.max(existingLessonProg?.watchedSeconds ?? 0, tSec),
          watchedPercent: Math.max(existingLessonProg?.watchedPercent ?? 0, effectiveWatchedPercent),
          completed: false,
          updatedAt: new Date().toISOString(),
        };
        if (isOnline) {
          void upsertMobileLessonPosition(progressDoc).catch(() =>
            enqueueMobileOfflineProgress(user.uid, progressDoc)
          );
        } else {
          void enqueueMobileOfflineProgress(user.uid, progressDoc);
        }
      }
    } catch {
      // ignore malformed messages
    }
  };

  const handleCompleteLesson = async () => {
    if (!user || !course || !activeLesson) return;
    setSubmitting(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Sign in required to verify lesson completion.');
      const alreadyIds = courseProgress[course.id]?.completedLessonIds ?? [];
      const res = await completeLessonViaApi({
        token,
        courseId: course.id,
        courseTitle: course.title,
        creatorName: course.channelName,
        studentName: profile?.fullName || user.displayName || 'SKILLIQ Student',
        certificateType: isProjectCourse(course) ? 'project' : 'course',
        lessonId: activeLesson.id,
        durationSeconds,
        watchedIntervals: intervals,
        requiredWatchPercent,
        orderedLessons: lessons,
        alreadyCompletedLessonIds: alreadyIds,
        xpPerLesson: settings?.xpPerLesson,
        xpPerCourse: settings?.xpPerCourse,
      });
      await refreshLearningState();
      Alert.alert(
        res.courseCompleted ? 'Course Completed!' : 'Lesson Verified',
        res.courseCompleted
          ? `Congratulations! +${res.awardedXp} XP earned. Certificate: ${res.certificateId ?? 'issued'}.`
          : `Lesson completed! +${res.awardedXp} XP earned.`
      );
    } catch (err) {
      Alert.alert(
        'Completion Not Verified',
        err instanceof Error ? err.message : 'Unable to verify completion right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveNote = async () => {
    if (!user || !course || !activeLesson || !noteDraft.trim()) return;
    const now = new Date().toISOString();
    const note: LessonNote = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: user.uid,
      courseId: course.id,
      lessonId: activeLesson.id,
      lessonTitle: activeLesson.title,
      videoId: safeVideoId,
      timestampSeconds: currentTime,
      content: noteDraft.trim().slice(0, 4000),
      tag: 'concept',
      createdAt: now,
      updatedAt: now,
    };
    await saveMobileLessonNote(note);
    setNotes((prev) => [...prev, note].sort((a, b) => a.timestampSeconds - b.timestampSeconds));
    setNoteDraft('');
  };

  const handleReportBrokenVideo = () => {
    if (!user || !safeVideoId) {
      Alert.alert('Sign in required', 'Sign in to submit a video issue report.');
      return;
    }
    Alert.alert('Report Video Issue', 'Report this YouTube video as unavailable or broken?', [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: 'Report',
        style: 'destructive',
        onPress: () => {
          const now = new Date().toISOString();
          void submitMobileVideoReport({
            id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            reporterUid: user.uid,
            reporterName: profile?.fullName || user.displayName || 'Student',
            itemType: isCourse ? 'course' : 'masterclass',
            courseId: course?.id,
            courseTitle: course?.title || masterclass?.title || 'SKILLIQ Video',
            lessonId: activeLesson?.id,
            lessonTitle: activeLesson?.title || masterclass?.title || 'Video',
            videoId: safeVideoId,
            issueType: 'broken_video',
            description: 'Reported from Android app video player.',
            status: 'open',
            createdAt: now,
            updatedAt: now,
          })
            .then(() => Alert.alert('Reported', 'Thank you. Our team will review this video.'))
            .catch(() => Alert.alert('Error', 'Could not submit report right now.'));
        },
      },
    ]);
  };

  if (!activePlayback || !safeVideoId) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
        <View style={styles.emptyWrap}>
          <Ionicons name="play-circle-outline" size={48} color={palette.textMuted} />
          <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
            Select a course, project, or masterclass from Explore to start watching.
          </Text>
          <Pressable
            onPress={onClose}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>
              {t.common.back}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const title = isCourse ? activeLesson?.title ?? course?.title ?? '' : masterclass?.title ?? '';
  const subtitle = isCourse ? course?.title ?? '' : masterclass?.channelName ?? '';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]} edges={['top']}>
      <View
        style={[
          styles.topBar,
          { backgroundColor: palette.surface, borderBottomColor: palette.border, flexDirection: rowDir },
        ]}
      >
        <Pressable onPress={onClose} hitSlop={10}>
          <Ionicons name={isRtl ? 'arrow-forward' : 'arrow-back'} size={24} color={palette.textPrimary} />
        </Pressable>
        <Text style={[styles.topTitle, { color: palette.textPrimary }]} numberOfLines={1}>
          {subtitle}
        </Text>
        <View style={[styles.topActions, { flexDirection: rowDir }]}>
          <Pressable
            onPress={() =>
              void openSafeExternalUrl(
                `https://www.youtube.com/watch?v=${encodeURIComponent(safeVideoId)}`
              )
            }
            hitSlop={10}
          >
            <Ionicons name="logo-youtube" size={22} color="#EF4444" />
          </Pressable>
          <Pressable onPress={handleReportBrokenVideo} hitSlop={10}>
            <Ionicons name="flag-outline" size={20} color={palette.textSecondary} />
          </Pressable>
        </View>
      </View>

      <View style={styles.playerBox}>
        <WebView
          originWhitelist={['https://www.youtube.com', 'https://www.youtube-nocookie.com', 'about:blank']}
          source={{ html: playerHtml, baseUrl: embedOrigin }}
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          javaScriptEnabled
          domStorageEnabled
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          mixedContentMode="never"
          onMessage={handleWebViewMessage}
          onShouldStartLoadWithRequest={(req) => isAllowedYouTubeEmbedRequest(req.url)}
          style={styles.webview}
        />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={[styles.videoTitle, { color: palette.textPrimary, textAlign }]}>{title}</Text>
        <View style={[styles.policyRow, { flexDirection: rowDir }]}>
          <Ionicons name="shield-checkmark-outline" size={14} color={palette.success} />
          <Text style={[styles.policyText, { color: palette.textMuted }]}>
            Official YouTube embed · Streaming only (offline video download disabled)
          </Text>
        </View>

        {isCourse && user && (
          <View
            style={[
              styles.progressCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <View style={[styles.progressHeader, { flexDirection: rowDir }]}>
              <Text style={[styles.progressLabel, { color: palette.textSecondary }]}>
                Watch progress ({requiredWatchPercent}% required)
              </Text>
              <Text style={[styles.progressPct, { color: palette.textPrimary }]}>
                {effectiveWatchedPercent}%
              </Text>
            </View>
            <View style={[styles.track, { backgroundColor: palette.surfaceElevated }]}>
              <View
                style={[
                  styles.fill,
                  {
                    backgroundColor: alreadyCompleted || eligibleToComplete ? palette.success : palette.accent,
                    width: `${Math.min(100, effectiveWatchedPercent)}%`,
                  },
                ]}
              />
            </View>
            <Pressable
              onPress={() => void handleCompleteLesson()}
              disabled={submitting || alreadyCompleted || !eligibleToComplete}
              style={[
                styles.completeBtn,
                {
                  backgroundColor: alreadyCompleted
                    ? palette.successSoft
                    : eligibleToComplete
                      ? palette.success
                      : palette.surfaceElevated,
                },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text
                  style={[
                    styles.completeBtnText,
                    {
                      color: alreadyCompleted
                        ? palette.success
                        : eligibleToComplete
                          ? '#FFFFFF'
                          : palette.textMuted,
                    },
                  ]}
                >
                  {alreadyCompleted
                    ? 'Completed & Verified'
                    : eligibleToComplete
                      ? 'Verify & Complete Lesson'
                      : `Watch ${requiredWatchPercent}% to Complete`}
                </Text>
              )}
            </Pressable>
          </View>
        )}

        {isCourse ? (
          <>
            <View style={[styles.panelTabs, { flexDirection: rowDir }]}>
              <Pressable
                onPress={() => setPanel('syllabus')}
                style={[
                  styles.panelTab,
                  {
                    borderBottomColor: panel === 'syllabus' ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.panelTabText,
                    { color: panel === 'syllabus' ? palette.accent : palette.textSecondary },
                  ]}
                >
                  Syllabus ({lessons.length})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setPanel('notes')}
                style={[
                  styles.panelTab,
                  {
                    borderBottomColor: panel === 'notes' ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.panelTabText,
                    { color: panel === 'notes' ? palette.accent : palette.textSecondary },
                  ]}
                >
                  Notes ({notes.length})
                </Text>
              </Pressable>
            </View>

            {panel === 'syllabus' ? (
              <View style={styles.listGap}>
                {lessonStates.map(({ lesson, state }, idx) => {
                  const isCurrent = lesson.id === activeLesson?.id;
                  const locked = state === 'locked';
                  return (
                    <Pressable
                      key={lesson.id}
                      disabled={locked || state === 'unavailable'}
                      onPress={() =>
                        setActivePlayback({
                          ...activePlayback,
                          lesson,
                        })
                      }
                      style={[
                        styles.lessonRow,
                        {
                          backgroundColor: isCurrent ? palette.accentSoft : palette.surface,
                          borderColor: isCurrent ? palette.accent : palette.border,
                          opacity: locked || state === 'unavailable' ? 0.55 : 1,
                          flexDirection: rowDir,
                        },
                      ]}
                    >
                      <Ionicons
                        name={
                          state === 'completed'
                            ? 'checkmark-circle'
                            : locked
                              ? 'lock-closed'
                              : state === 'unavailable'
                                ? 'alert-circle-outline'
                                : 'play-circle'
                        }
                        size={20}
                        color={
                          state === 'completed'
                            ? palette.success
                            : isCurrent
                              ? palette.accent
                              : palette.textMuted
                        }
                      />
                      <View style={styles.lessonMeta}>
                        <Text
                          style={[styles.lessonTitle, { color: palette.textPrimary, textAlign }]}
                          numberOfLines={2}
                        >
                          {idx + 1}. {lesson.title}
                        </Text>
                        <Text style={[styles.lessonDur, { color: palette.textMuted, textAlign }]}>
                          {formatDuration(lesson.durationSeconds)}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View style={styles.listGap}>
                {user ? (
                  <View style={[styles.noteComposer, { flexDirection: rowDir }]}>
                    <TextInput
                      value={noteDraft}
                      onChangeText={setNoteDraft}
                      placeholder={`Note at ${formatDuration(currentTime)}...`}
                      placeholderTextColor={palette.textMuted}
                      style={[
                        styles.noteInput,
                        {
                          backgroundColor: palette.inputBg,
                          borderColor: palette.border,
                          color: palette.textPrimary,
                          textAlign,
                        },
                      ]}
                    />
                    <Pressable
                      onPress={() => void handleSaveNote()}
                      style={[styles.noteSaveBtn, { backgroundColor: palette.accent }]}
                    >
                      <Ionicons name="add" size={22} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ) : (
                  <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
                    Sign in to save personal lesson notes.
                  </Text>
                )}
                {notes.map((n) => (
                  <View
                    key={n.id}
                    style={[
                      styles.noteCard,
                      { backgroundColor: palette.surface, borderColor: palette.border },
                    ]}
                  >
                    <Text style={[styles.noteStamp, { color: palette.accent }]}>
                      {formatDuration(n.timestampSeconds)} · {n.lessonTitle || ''}
                    </Text>
                    <Text style={[styles.noteText, { color: palette.textPrimary, textAlign }]}>
                      {n.content}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </>
        ) : (
          <View
            style={[
              styles.progressCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.noteText, { color: palette.textSecondary, textAlign }]}>
              {masterclass?.description || 'Standalone YouTube Masterclass (no certificate issued).'}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 12,
  },
  topTitle: { flex: 1, fontSize: 15, fontWeight: '700' },
  topActions: { alignItems: 'center', gap: 14 },
  playerBox: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' },
  webview: { flex: 1, backgroundColor: '#000' },
  body: { padding: 16, gap: 14, paddingBottom: 40 },
  videoTitle: { fontSize: 18, fontWeight: '800', lineHeight: 24 },
  policyRow: { alignItems: 'center', gap: 6 },
  policyText: { fontSize: 12 },
  progressCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  progressHeader: { justifyContent: 'space-between', alignItems: 'center' },
  progressLabel: { fontSize: 13, fontWeight: '600' },
  progressPct: { fontSize: 13, fontWeight: '800' },
  track: { height: 7, borderRadius: 99, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 99 },
  completeBtn: { borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  completeBtnText: { fontSize: 13, fontWeight: '700' },
  panelTabs: { marginTop: 4 },
  panelTab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderBottomWidth: 2 },
  panelTabText: { fontSize: 13, fontWeight: '700' },
  listGap: { gap: 10 },
  lessonRow: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    gap: 10,
  },
  lessonMeta: { flex: 1, gap: 2 },
  lessonTitle: { fontSize: 14, fontWeight: '600' },
  lessonDur: { fontSize: 12 },
  noteComposer: { gap: 8, alignItems: 'center' },
  noteInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  noteSaveBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteCard: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  noteStamp: { fontSize: 11, fontWeight: '700' },
  noteText: { fontSize: 14, lineHeight: 20 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  primaryBtn: { paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 },
  primaryBtnText: { fontSize: 14, fontWeight: '700' },
});
