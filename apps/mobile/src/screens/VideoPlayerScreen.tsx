import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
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
import { useMobileNotify } from '../components/MobileNotificationHost.tsx';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';
import { completeLessonViaApi } from '../services/mobileApi.ts';
import {
  fetchMobileLessonNotes,
  saveMobileLessonNote,
  submitMobileVideoReport,
  upsertMobileLessonPosition,
} from '../services/mobileFirestore.ts';
import { enqueueMobileOfflineProgress } from '../services/mobileStorage.ts';
import { formatCompactMetric } from './ExploreScreen.tsx';

const EMBED_APP_ORIGIN = 'https://www.skilliq1337.online';
const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;

function isAllowedYouTubeWebViewRequest(url: string, isTopFrame?: boolean): boolean {
  if (!url || url === 'about:blank' || url.startsWith('data:')) return true;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password || parsed.port) return false;
    const host = parsed.hostname.toLowerCase();

    // Always allow subresources (scripts, fonts, streams, player frames) inside the official embed
    if (isTopFrame === false) return true;

    if (
      host === 'www.skilliq1337.online' ||
      host === 'skilliq1337.online' ||
      host === 'skilliq-1337.vercel.app'
    ) {
      return true;
    }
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
  const insets = useSafeAreaInsets();
  const { showToast, showConfirm } = useMobileNotify();
  const {
    palette,
    isRtl,
    ms,
    user,
    profile,
    creators,
    settings,
    isOnline,
    activePlayback,
    setActivePlayback,
    lessonProgress,
    courseProgress,
    toggleBookmark,
    isBookmarked,
    getIdToken,
    refreshLearningState,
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

  const [panel, setPanel] = useState<'syllabus' | 'notes'>('syllabus');
  const [intervals, setIntervals] = useState<WatchedInterval[]>([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notes, setNotes] = useState<LessonNote[]>([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [useNoCookieHost, setUseNoCookieHost] = useState(false);
  const [playerErrorCode, setPlayerErrorCode] = useState<number | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const lastSampleRef = useRef<number | null>(null);
  const maxReachedRef = useRef<number>(0);
  const autoVerifiedRef = useRef<string | null>(null);
  const webViewRef = useRef<WebView>(null);

  const rowDir = isRtl ? 'row-reverse' : 'row';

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

  const currentLessonIndex = useMemo(
    () => lessonStates.findIndex((ls) => ls.lesson.id === activeLesson?.id),
    [lessonStates, activeLesson?.id]
  );
  const prevLessonEntry = currentLessonIndex > 0 ? lessonStates[currentLessonIndex - 1] : undefined;
  const nextLessonEntry =
    currentLessonIndex >= 0 && currentLessonIndex < lessonStates.length - 1
      ? lessonStates[currentLessonIndex + 1]
      : undefined;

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

  const requiredSeconds = Math.ceil((durationSeconds * requiredWatchPercent) / 100);
  const approxWatchedSeconds = Math.round((durationSeconds * effectiveWatchedPercent) / 100);
  const remainingSeconds = Math.max(0, requiredSeconds - approxWatchedSeconds);

  const itemId = isCourse ? course?.id ?? '' : masterclass?.id ?? '';
  const channelId = isCourse ? course?.channelId ?? '' : masterclass?.channelId ?? '';
  const creator = creators[channelId];
  const saved = itemId ? isBookmarked(isCourse ? 'course' : 'masterclass', itemId) : false;

  const displayViews = isCourse ? activeLesson?.viewCount ?? course?.viewCount : masterclass?.viewCount;
  const displayLikes = isCourse ? activeLesson?.likeCount ?? course?.likeCount : masterclass?.likeCount;
  const displayComments = isCourse
    ? activeLesson?.commentCount ?? course?.commentCount
    : masterclass?.commentCount;
  const displaySubs =
    creator && !creator.subscriberCountHidden && creator.subscriberCount !== null
      ? creator.subscriberCount
      : null;

  useEffect(() => {
    setIntervals([]);
    setCurrentTime(0);
    setIsPlaying(false);
    setIsBuffering(false);
    setHasStarted(false);
    setShowSpeedMenu(false);
    setPlayerErrorCode(null);
    lastSampleRef.current = null;
    maxReachedRef.current = existingLessonProg?.watchedSeconds ?? 0;
    autoVerifiedRef.current = null;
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

  // Send official YouTube IFrame API command into WebView
  const sendPlayerCommand = useCallback((func: string, args: unknown[] = []) => {
    const payload = JSON.stringify({ event: 'command', func, args });
    const js = `
      (function() {
        var iframe = document.getElementById('ytplayer');
        if (iframe && iframe.contentWindow) {
          iframe.contentWindow.postMessage(${JSON.stringify(payload)}, '*');
        }
      })();
      true;
    `;
    webViewRef.current?.injectJavaScript(js);
  }, []);

  const handleTogglePlay = () => {
    if (playerErrorCode !== null) return;
    if (isPlaying) {
      sendPlayerCommand('pauseVideo');
      setIsPlaying(false);
      setIsBuffering(false);
    } else {
      sendPlayerCommand('playVideo');
      setHasStarted(true);
      setIsPlaying(true);
      if (isMuted) {
        sendPlayerCommand('mute');
      }
      if (playbackRate !== 1) {
        sendPlayerCommand('setPlaybackRate', [playbackRate]);
      }
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    sendPlayerCommand(nextMuted ? 'mute' : 'unMute');
  };

  const handleSeekBy = (deltaSeconds: number) => {
    // Allow rewinding anytime; never allow skipping forward past verified watched progress.
    const maxAllowed = alreadyCompleted ? durationSeconds : maxReachedRef.current;
    const rawTarget = currentTime + deltaSeconds;
    const target = Math.max(0, Math.min(maxAllowed, rawTarget));
    sendPlayerCommand('seekTo', [target, true]);
    lastSampleRef.current = target;
    setCurrentTime(target);
  };

  const handleSetSpeed = (rate: number) => {
    setPlaybackRate(rate);
    setShowSpeedMenu(false);
    sendPlayerCommand('setPlaybackRate', [rate]);
    showToast({
      tone: 'info',
      title: `${ms.player.speed}: ${rate}x`,
      durationMs: 1800,
    });
  };

  const handleGoToLesson = useCallback(
    (entry: (typeof lessonStates)[number] | undefined, allowAfterComplete = false) => {
      if (!entry || !activePlayback) return;
      if (entry.state === 'unavailable') return;
      const isLocked = entry.state === 'locked' && !allowAfterComplete;
      if (isLocked) {
        showToast({
          tone: 'warning',
          title: ms.player.lockedLessonTitle,
          message: ms.player.lockedLessonMsg(requiredWatchPercent),
        });
        return;
      }
      setActivePlayback({
        ...activePlayback,
        lesson: entry.lesson,
      });
    },
    [activePlayback, ms.player, requiredWatchPercent, setActivePlayback, showToast]
  );

  // Official YouTube IFrame API wrapper with valid HTTPS app origin & referrer
  // (fixes Android WebView Error 152-4 "This video is unavailable").
  const embedHost = useNoCookieHost ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com';
  const playerHtml = useMemo(() => {
    if (!safeVideoId) return '';
    const encodedId = encodeURIComponent(safeVideoId);
    const encodedOrigin = encodeURIComponent(EMBED_APP_ORIGIN);
    const embedSrc = `${embedHost}/embed/${encodedId}?enablejsapi=1&controls=0&disablekb=1&fs=0&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&origin=${encodedOrigin}&widget_referrer=${encodedOrigin}`;
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<meta name="referrer" content="strict-origin-when-cross-origin" />
<style>
  html, body { margin: 0; padding: 0; background: #000; width: 100%; height: 100%; overflow: hidden; user-select: none; -webkit-user-select: none; }
  iframe { width: 100%; height: 100%; border: 0; display: block; pointer-events: none; }
  #yt-shield { position: fixed; inset: 0; z-index: 10; background: transparent; pointer-events: auto; touch-action: none; }
</style>
</head>
<body>
<div id="yt-shield"></div>
<iframe id="ytplayer"
  src="${embedSrc}"
  tabindex="-1"
  referrerpolicy="strict-origin-when-cross-origin"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture">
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
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      } catch (e) {}
    });
    window.addEventListener('message', function(event) {
      if (event.origin !== 'https://www.youtube.com' && event.origin !== 'https://www.youtube-nocookie.com') return;
      try {
        var data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (!data) return;
        if (data.event === 'onError' && typeof data.info === 'number') {
          post({ type: 'error', code: data.info });
          return;
        }
        if (data.event === 'onStateChange' && typeof data.info === 'number') {
          post({ type: 'state', state: data.info });
          return;
        }
        if (data.event === 'infoDelivery' && data.info) {
          if (typeof data.info.playerState === 'number') {
            post({ type: 'state', state: data.info.playerState });
          }
          if (typeof data.info.currentTime === 'number') {
            post({ type: 'time', currentTime: data.info.currentTime, state: data.info.playerState });
          }
          if (typeof data.info.playbackRate === 'number') {
            post({ type: 'rate', rate: data.info.playbackRate });
          }
          if (typeof data.info.errorCode === 'number') {
            post({ type: 'error', code: data.info.errorCode });
          }
        }
      } catch (e) {}
    });
    setInterval(function() {
      if (ready && iframe.contentWindow) {
        try {
          iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'getCurrentTime', args: [] }), '*');
        } catch (e) {}
      }
    }, 1500);
  })();
</script>
</body>
</html>`;
  }, [safeVideoId, embedHost]);

  const handleCompleteLesson = useCallback(async () => {
    if (!user || !course || !activeLesson || submitting) return;
    setSubmitting(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Sign in required to verify lesson completion.');
      const alreadyIds = courseProgress[course.id]?.completedLessonIds ?? [];
      const suppressProjectCert =
        isProjectCourse(course) && settings?.enableProjectsCertificates === false;

      const res = await completeLessonViaApi({
        token,
        itemType: suppressProjectCert ? 'masterclass' : 'course',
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

      if (res.verified === false && res.validated === false) {
        throw new Error('Lesson completion validation failed.');
      }

      const issuedCertId = res.certificate?.certificateId ?? res.certificateId ?? null;
      await refreshLearningState();

      if (res.courseCompleted) {
        showConfirm({
          tone: 'success',
          title: ms.player.courseCompletedTitle,
          message: ms.player.courseCompletedMsg(res.awardedXp, issuedCertId),
          confirmLabel: ms.common.ok,
          hideCancel: true,
        });
      } else {
        showToast({
          tone: 'success',
          title: ms.player.lessonVerifiedTitle,
          message: ms.player.lessonVerifiedMsg(res.awardedXp),
          durationMs: 5500,
          ...(nextLessonEntry
            ? {
                actionLabel: ms.player.nextLesson,
                onAction: () => handleGoToLesson(nextLessonEntry, true),
              }
            : {}),
        });
      }
    } catch (err) {
      showToast({
        tone: 'error',
        title: ms.player.completionFailedTitle,
        message: err instanceof Error ? err.message : 'Unable to verify completion right now.',
        durationMs: 5500,
      });
    } finally {
      setSubmitting(false);
    }
  }, [
    activeLesson,
    course,
    courseProgress,
    durationSeconds,
    getIdToken,
    handleGoToLesson,
    intervals,
    lessons,
    ms.common.ok,
    ms.player,
    nextLessonEntry,
    profile?.fullName,
    refreshLearningState,
    requiredWatchPercent,
    settings?.enableProjectsCertificates,
    settings?.xpPerCourse,
    settings?.xpPerLesson,
    showConfirm,
    showToast,
    submitting,
    user,
  ]);

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        currentTime?: number;
        state?: number;
        rate?: number;
        code?: number;
      };
      if (payload.type === 'error' && typeof payload.code === 'number') {
        setPlayerErrorCode(payload.code);
        return;
      }
      if (payload.type === 'rate' && typeof payload.rate === 'number') {
        setPlaybackRate(payload.rate);
        return;
      }
      if (payload.type === 'state' && typeof payload.state === 'number') {
        const playing = payload.state === 1;
        setIsPlaying(playing);
        setIsBuffering(payload.state === 3);
        if (playing) setHasStarted(true);
        // Video ended (state === 0) — auto-verify if eligible!
        if (
          payload.state === 0 &&
          isCourse &&
          activeLesson &&
          !alreadyCompleted &&
          eligibleToComplete &&
          autoVerifiedRef.current !== activeLesson.id
        ) {
          autoVerifiedRef.current = activeLesson.id;
          showToast({
            tone: 'info',
            title: ms.player.autoAdvancing,
            durationMs: 2500,
          });
          void handleCompleteLesson();
        }
        return;
      }
      if (payload.type !== 'time' || typeof payload.currentTime !== 'number') return;
      if (playerErrorCode !== null) setPlayerErrorCode(null);
      if (typeof payload.state === 'number') {
        setIsPlaying(payload.state === 1);
        setIsBuffering(payload.state === 3);
        if (payload.state === 1) setHasStarted(true);
      }

      const tSec = Math.max(0, Math.min(durationSeconds, Math.floor(payload.currentTime)));
      const prev = lastSampleRef.current;
      // Only count continuous playback segments (scaled for speed up to 2x) so seeking cannot inflate watch %
      const maxContinuousDelta = Math.max(6, Math.ceil(playbackRate * 4));
      const allowedFrontier =
        Math.max(maxReachedRef.current, existingLessonProg?.watchedSeconds ?? 0) +
        maxContinuousDelta;

      // Prevent jumping ahead past verified progress on uncompleted course lessons
      if (isCourse && !alreadyCompleted && tSec > allowedFrontier + 4) {
        const snapBack = Math.max(0, Math.min(durationSeconds, maxReachedRef.current));
        sendPlayerCommand('seekTo', [snapBack, true]);
        lastSampleRef.current = snapBack;
        setCurrentTime(snapBack);
        return;
      }

      setCurrentTime(tSec);

      if (prev !== null && tSec > prev && tSec - prev <= maxContinuousDelta) {
        setIntervals((curr) => [...curr, { start: prev, end: tSec }]);
        maxReachedRef.current = Math.max(maxReachedRef.current, tSec);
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

  const handleRetryPlayer = (toggleHost = false) => {
    setPlayerErrorCode(null);
    if (toggleHost) setUseNoCookieHost((prev) => !prev);
    setReloadNonce((n) => n + 1);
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
    showToast({
      tone: 'success',
      title: ms.common.saved,
      message: formatDuration(currentTime),
      durationMs: 1800,
    });
  };

  const handleReportBrokenVideo = () => {
    if (!user || !safeVideoId) {
      showToast({
        tone: 'warning',
        title: ms.player.signInRequiredTitle,
        message: ms.player.signInRequiredReportMsg,
      });
      return;
    }
    showConfirm({
      tone: 'warning',
      title: ms.player.reportTitle,
      message: ms.player.reportMsg,
      confirmLabel: ms.player.reportConfirm,
      cancelLabel: ms.common.cancel,
      destructive: true,
      onConfirm: () => {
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
          .then(() =>
            showToast({
              tone: 'success',
              title: ms.player.reportedTitle,
              message: ms.player.reportedMsg,
            })
          )
          .catch(() =>
            showToast({
              tone: 'error',
              title: ms.player.reportTitle,
              message: ms.player.reportErrorMsg,
            })
          );
      },
    });
  };

  if (!activePlayback || !safeVideoId) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: palette.background }]}>
        <View style={styles.emptyWrap}>
          <Ionicons name="play-circle-outline" size={48} color={palette.textMuted} />
          <Text
            style={[
              styles.emptyText,
              { color: palette.textSecondary },
              getMobileTextStyle(isRtl, { align: 'center', lineHeight: 20 }),
            ]}
          >
            {ms.player.emptyMessage}
          </Text>
          <Pressable
            onPress={onClose}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.accentText }]}>
              {ms.common.back}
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
      {/* Clean top bar — YT icon intentionally hidden */}
      <View
        style={[
          styles.topBar,
          { backgroundColor: palette.surface, borderBottomColor: palette.border, flexDirection: rowDir },
        ]}
      >
        <Pressable onPress={onClose} hitSlop={10}>
          <Ionicons
            name={isRtl ? 'arrow-forward' : 'arrow-back'}
            size={24}
            color={palette.textPrimary}
          />
        </Pressable>
        <Text
          style={[styles.topTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
          numberOfLines={1}
        >
          {subtitle}
        </Text>
        <View style={[styles.topActions, { flexDirection: rowDir }]}>
          {user && itemId ? (
            <Pressable
              onPress={() => void toggleBookmark(isCourse ? 'course' : 'masterclass', itemId)}
              hitSlop={10}
            >
              <Ionicons
                name={saved ? 'bookmark' : 'bookmark-outline'}
                size={21}
                color={saved ? palette.accent : palette.textSecondary}
              />
            </Pressable>
          ) : null}
          <Pressable onPress={handleReportBrokenVideo} hitSlop={10}>
            <Ionicons name="flag-outline" size={20} color={palette.textSecondary} />
          </Pressable>
        </View>
      </View>

      {/* Official Embedded Player with Valid HTTPS Origin & Referer */}
      <View style={styles.playerBox}>
        <WebView
          ref={webViewRef}
          key={`${safeVideoId}_${embedHost}_${reloadNonce}`}
          originWhitelist={['https://*', 'about:blank']}
          source={{
            html: playerHtml,
            baseUrl: EMBED_APP_ORIGIN,
            headers: {
              Referer: `${EMBED_APP_ORIGIN}/`,
            },
          }}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          javaScriptEnabled
          domStorageEnabled
          thirdPartyCookiesEnabled
          androidLayerType="hardware"
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          mixedContentMode="never"
          onMessage={handleWebViewMessage}
          onShouldStartLoadWithRequest={(req) =>
            isAllowedYouTubeWebViewRequest(req.url, (req as { isTopFrame?: boolean }).isTopFrame)
          }
          style={styles.webview}
        />

        {/* Interaction-blocking shield prevents tapping/dragging YouTube native timeline, share, or logo */}
        {playerErrorCode === null && (
          <Pressable
            onPress={handleTogglePlay}
            accessibilityLabel={isPlaying ? ms.player.pause : ms.player.play}
            style={[
              styles.playerShield,
              !isPlaying && !isBuffering && {
                backgroundColor: hasStarted ? 'rgba(6, 9, 19, 0.34)' : 'rgba(6, 9, 19, 0.56)',
              },
            ]}
          >
            {isBuffering ? (
              <View style={styles.shieldPlayBadge}>
                <ActivityIndicator size="small" color="#FFFFFF" />
              </View>
            ) : !isPlaying ? (
              <View style={[styles.shieldPlayBadge, { backgroundColor: palette.accent }]}>
                <Ionicons name="play" size={26} color="#FFFFFF" style={{ marginLeft: 3 }} />
              </View>
            ) : null}
          </Pressable>
        )}

        {/* Non-interactive thin SKILLIQ playback position bar */}
        <View pointerEvents="none" style={styles.miniProgressTrack}>
          <View
            style={[
              styles.miniProgressFill,
              {
                backgroundColor: palette.accent,
                width: `${Math.min(100, (currentTime / durationSeconds) * 100)}%`,
              },
            ]}
          />
        </View>

        {playerErrorCode !== null && (
          <View style={styles.errorOverlay}>
            <Ionicons name="alert-circle-outline" size={32} color="#F59E0B" />
            <Text style={styles.errorTitle}>
              {ms.player.playbackInterrupted(playerErrorCode)}
            </Text>
            <Text style={styles.errorSub}>{ms.player.playbackInterruptedSub}</Text>
            <View style={styles.errorBtns}>
              <Pressable
                onPress={() => handleRetryPlayer(false)}
                style={[styles.errorBtn, { backgroundColor: palette.accent }]}
              >
                <Ionicons name="refresh" size={16} color="#FFFFFF" />
                <Text style={styles.errorBtnText}>{ms.common.retry}</Text>
              </Pressable>
              <Pressable
                onPress={() => handleRetryPlayer(true)}
                style={[styles.errorBtn, { backgroundColor: '#1E293B' }]}
              >
                <Ionicons name="swap-horizontal" size={16} color="#FFFFFF" />
                <Text style={styles.errorBtnText}>{ms.player.alternatePlayer}</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      {/* Native Mobile Playback Control Bar (Prev · -10s · Play/Pause · Mute · Speed · Next) */}
      <View
        style={[
          styles.controlsBar,
          { backgroundColor: palette.surface, borderBottomColor: palette.border, flexDirection: rowDir },
        ]}
      >
        <Pressable
          disabled={!prevLessonEntry}
          onPress={() => handleGoToLesson(prevLessonEntry)}
          style={[styles.ctrlIconBtn, { opacity: prevLessonEntry ? 1 : 0.3 }]}
          accessibilityLabel={ms.player.prevLesson}
        >
          <Ionicons
            name={isRtl ? 'play-skip-forward' : 'play-skip-back'}
            size={18}
            color={palette.textPrimary}
          />
        </Pressable>

        <Pressable
          onPress={() => handleSeekBy(-10)}
          style={[styles.ctrlChip, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}
        >
          <Text style={[styles.ctrlChipText, { color: palette.textPrimary }]}>
            {ms.player.rewind10}
          </Text>
        </Pressable>

        <Pressable
          onPress={handleTogglePlay}
          style={[styles.playPauseBtn, { backgroundColor: palette.accent }]}
          accessibilityLabel={isPlaying ? ms.player.pause : ms.player.play}
        >
          <Ionicons name={isPlaying ? 'pause' : 'play'} size={18} color="#FFFFFF" />
        </Pressable>

        <Pressable
          onPress={handleToggleMute}
          style={[
            styles.ctrlIconBtn,
            {
              backgroundColor: isMuted ? palette.errorSoft : palette.surfaceElevated,
              borderColor: isMuted ? palette.error : palette.border,
              borderWidth: 1,
            },
          ]}
          accessibilityLabel={isMuted ? 'Unmute' : 'Mute'}
        >
          <Ionicons
            name={isMuted ? 'volume-mute-outline' : 'volume-high-outline'}
            size={17}
            color={isMuted ? palette.error : palette.textPrimary}
          />
        </Pressable>

        <Pressable
          onPress={() => setShowSpeedMenu((s) => !s)}
          style={[
            styles.speedBtn,
            {
              backgroundColor: showSpeedMenu ? palette.accentSoft : palette.surfaceElevated,
              borderColor: showSpeedMenu ? palette.accent : palette.border,
            },
          ]}
        >
          <Text
            style={[
              styles.speedBtnText,
              { color: showSpeedMenu ? palette.accent : palette.textPrimary },
            ]}
          >
            {playbackRate}x
          </Text>
        </Pressable>

        <Pressable
          disabled={!nextLessonEntry}
          onPress={() => handleGoToLesson(nextLessonEntry, alreadyCompleted)}
          style={[styles.ctrlIconBtn, { opacity: nextLessonEntry ? 1 : 0.3 }]}
          accessibilityLabel={ms.player.nextLesson}
        >
          <Ionicons
            name={isRtl ? 'play-skip-back' : 'play-skip-forward'}
            size={18}
            color={palette.textPrimary}
          />
        </Pressable>
      </View>

      {/* Expandable Speed Picker */}
      {showSpeedMenu && (
        <View
          style={[
            styles.speedMenu,
            { backgroundColor: palette.surfaceElevated, borderBottomColor: palette.border, flexDirection: rowDir },
          ]}
        >
          {SPEED_OPTIONS.map((rate) => {
            const active = Math.abs(playbackRate - rate) < 0.01;
            return (
              <Pressable
                key={rate}
                onPress={() => handleSetSpeed(rate)}
                style={[
                  styles.speedOption,
                  {
                    backgroundColor: active ? palette.accent : palette.surface,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.speedOptionText,
                    { color: active ? '#FFFFFF' : palette.textPrimary },
                  ]}
                >
                  {rate}x
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingBottom: Math.max(insets.bottom, 24) + 20 },
        ]}
      >
        <Text
          style={[
            styles.videoTitle,
            { color: palette.textPrimary },
            getMobileTextStyle(isRtl, { lineHeight: 24 }),
          ]}
        >
          {title}
        </Text>

        {/* Engagement stats bar matching Web & Desktop */}
        <View
          style={[
            styles.statsStrip,
            { backgroundColor: palette.surface, borderColor: palette.border, flexDirection: rowDir },
          ]}
        >
          <View style={[styles.statPill, { flexDirection: rowDir }]}>
            <Ionicons name="eye-outline" size={14} color={palette.textMuted} />
            <Text style={[styles.statText, { color: palette.textPrimary }]}>
              {formatCompactMetric(displayViews)}
            </Text>
          </View>
          <View style={[styles.statPill, { flexDirection: rowDir }]}>
            <Ionicons name="thumbs-up-outline" size={14} color={palette.textMuted} />
            <Text style={[styles.statText, { color: palette.textPrimary }]}>
              {formatCompactMetric(displayLikes)}
            </Text>
          </View>
          <View style={[styles.statPill, { flexDirection: rowDir }]}>
            <Ionicons name="chatbubble-outline" size={13} color={palette.textMuted} />
            <Text style={[styles.statText, { color: palette.textPrimary }]}>
              {formatCompactMetric(displayComments)}
            </Text>
          </View>
          {displaySubs !== null && (
            <View style={[styles.statPill, { flexDirection: rowDir }]}>
              <Ionicons name="people-outline" size={14} color={palette.textMuted} />
              <Text style={[styles.statText, { color: palette.textPrimary }]}>
                {formatCompactMetric(displaySubs)}
              </Text>
            </View>
          )}
        </View>

        <View style={[styles.policyRow, { flexDirection: rowDir }]}>
          <Ionicons name="shield-checkmark-outline" size={14} color={palette.success} />
          <Text style={[styles.policyText, { color: palette.textMuted }, getMobileTextStyle(isRtl)]}>
            {ms.player.policyNote}
          </Text>
          <Pressable
            onPress={() => handleRetryPlayer(true)}
            hitSlop={8}
            style={styles.reloadMiniBtn}
          >
            <Ionicons name="refresh-outline" size={15} color={palette.accent} />
          </Pressable>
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
                {ms.player.watchProgress(requiredWatchPercent)}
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
                    backgroundColor:
                      alreadyCompleted || eligibleToComplete ? palette.success : palette.accent,
                    width: `${Math.min(100, effectiveWatchedPercent)}%`,
                  },
                ]}
              />
            </View>
            {!alreadyCompleted && remainingSeconds > 0 && (
              <Text
                style={[styles.remainingText, { color: palette.textMuted }, getMobileTextStyle(isRtl)]}
              >
                {ms.player.timeLeft(formatDuration(remainingSeconds))} · {formatDuration(currentTime)}{' '}
                / {formatDuration(durationSeconds)}
              </Text>
            )}

            <View style={[styles.actionBtnRow, { flexDirection: rowDir }]}>
              <Pressable
                onPress={() => void handleCompleteLesson()}
                disabled={submitting || alreadyCompleted || !eligibleToComplete}
                style={[
                  styles.completeBtn,
                  {
                    flex: 1,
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
                      ? ms.player.completedVerified
                      : eligibleToComplete
                        ? ms.player.verifyComplete
                        : ms.player.watchToComplete(requiredWatchPercent)}
                  </Text>
                )}
              </Pressable>

              {alreadyCompleted && nextLessonEntry && (
                <Pressable
                  onPress={() => handleGoToLesson(nextLessonEntry, true)}
                  style={[styles.nextLessonBtn, { backgroundColor: palette.accent, flexDirection: rowDir }]}
                >
                  <Text style={styles.nextLessonBtnText}>{ms.player.nextLesson}</Text>
                  <Ionicons
                    name={isRtl ? 'arrow-back' : 'arrow-forward'}
                    size={16}
                    color="#FFFFFF"
                  />
                </Pressable>
              )}
            </View>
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
                  {ms.player.syllabus(lessons.length)}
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
                  {ms.player.notes(notes.length)}
                </Text>
              </Pressable>
            </View>

            {panel === 'syllabus' ? (
              <View style={styles.listGap}>
                {lessonStates.map((entry, idx) => {
                  const { lesson, state } = entry;
                  const isCurrent = lesson.id === activeLesson?.id;
                  const locked = state === 'locked';
                  return (
                    <Pressable
                      key={lesson.id}
                      disabled={state === 'unavailable'}
                      onPress={() => handleGoToLesson(entry)}
                      style={[
                        styles.lessonRow,
                        {
                          backgroundColor: isCurrent ? palette.accentSoft : palette.surface,
                          borderColor: isCurrent ? palette.accent : palette.border,
                          opacity: locked || state === 'unavailable' ? 0.58 : 1,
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
                          style={[
                            styles.lessonTitle,
                            { color: palette.textPrimary },
                            getMobileTextStyle(isRtl, { lineHeight: 20 }),
                          ]}
                          numberOfLines={2}
                        >
                          {idx + 1}. {lesson.title}
                        </Text>
                        <Text
                          style={[
                            styles.lessonDur,
                            { color: palette.textMuted },
                            getMobileTextStyle(isRtl),
                          ]}
                        >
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
                      placeholder={ms.player.notePlaceholder(formatDuration(currentTime))}
                      placeholderTextColor={palette.textMuted}
                      style={[
                        styles.noteInput,
                        {
                          backgroundColor: palette.inputBg,
                          borderColor: palette.border,
                          color: palette.textPrimary,
                        },
                        getMobileTextStyle(isRtl),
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
                  <Text
                    style={[
                      styles.emptyText,
                      { color: palette.textSecondary },
                      getMobileTextStyle(isRtl, { align: 'center' }),
                    ]}
                  >
                    {ms.player.signInForNotes}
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
                    <Text style={[styles.noteStamp, { color: palette.accent }, getMobileTextStyle(isRtl)]}>
                      {formatDuration(n.timestampSeconds)} · {n.lessonTitle || ''}
                    </Text>
                    <Text
                      style={[
                        styles.noteText,
                        { color: palette.textPrimary },
                        getMobileTextStyle(isRtl, { lineHeight: 20 }),
                      ]}
                    >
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
            <Text
              style={[
                styles.noteText,
                { color: palette.textSecondary },
                getMobileTextStyle(isRtl, { lineHeight: 21 }),
              ]}
            >
              {masterclass?.description || ms.player.masterclassDefaultDesc}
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
  playerBox: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#000',
    position: 'relative',
  },
  webview: { flex: 1, backgroundColor: '#000' },
  playerShield: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  shieldPlayBadge: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  miniProgressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.18)',
    zIndex: 3,
  },
  miniProgressFill: {
    height: '100%',
  },
  controlsBar: {
    borderBottomWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ctrlIconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  ctrlChip: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  ctrlChipText: { fontSize: 12, fontWeight: '700' },
  playPauseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedBtn: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minWidth: 48,
    alignItems: 'center',
  },
  speedBtnText: { fontSize: 12, fontWeight: '800' },
  speedMenu: {
    borderBottomWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    justifyContent: 'center',
  },
  speedOption: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 7,
    alignItems: 'center',
  },
  speedOptionText: { fontSize: 12, fontWeight: '700' },
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 5,
    backgroundColor: 'rgba(6,9,19,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 8,
  },
  errorTitle: { color: '#F8FAFC', fontSize: 15, fontWeight: '800', textAlign: 'center' },
  errorSub: { color: '#94A3B8', fontSize: 12, textAlign: 'center', maxWidth: 280 },
  errorBtns: { flexDirection: 'row', gap: 10, marginTop: 6 },
  errorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  errorBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  body: { padding: 16, gap: 12 },
  videoTitle: { fontSize: 18, fontWeight: '800', lineHeight: 24 },
  statsStrip: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statPill: { alignItems: 'center', gap: 5 },
  statText: { fontSize: 12, fontWeight: '700' },
  policyRow: { alignItems: 'center', gap: 6 },
  policyText: { flex: 1, fontSize: 12 },
  reloadMiniBtn: { padding: 4 },
  progressCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 9 },
  progressHeader: { justifyContent: 'space-between', alignItems: 'center' },
  progressLabel: { fontSize: 13, fontWeight: '600' },
  progressPct: { fontSize: 13, fontWeight: '800' },
  remainingText: { fontSize: 11.5, fontWeight: '600' },
  track: { height: 7, borderRadius: 99, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 99 },
  actionBtnRow: { gap: 8, alignItems: 'center' },
  completeBtn: { borderRadius: 10, paddingVertical: 11, alignItems: 'center', paddingHorizontal: 10 },
  completeBtnText: { fontSize: 13, fontWeight: '700' },
  nextLessonBtn: {
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 5,
  },
  nextLessonBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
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
