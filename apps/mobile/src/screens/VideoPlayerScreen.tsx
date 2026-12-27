import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  calculateLevelFromXp,
  calculateWatchedPercentage,
  canCompleteLesson,
  computeLessonStates,
  extractYouTubeVideoId,
  filterPlayableLessons,
  formatDuration,
  isProjectCourse,
  type LessonNote,
  type VideoIssueType,
  type VideoLesson,
  type WatchedInterval,
} from '../../../../packages/shared-core/src/index.ts';
import {
  CourseCelebrationModal,
  type CourseCelebrationData,
} from '../components/CourseCelebrationModal.tsx';
import { useMobileNotify } from '../components/MobileNotificationHost.tsx';
import { getMobileTextStyle } from '../config/mobileStrings.ts';
import { useMobileApp } from '../context/MobileAppContext.tsx';
import {
  completeLessonViaApi,
  reportUnavailableVideoViaApi,
} from '../services/mobileApi.ts';
import {
  deleteMobileLessonNote,
  fetchMobileLessonNotes,
  saveMobileLessonNote,
  submitMobileVideoReport,
  updateMobileLessonNote,
  upsertMobileLessonPosition,
} from '../services/mobileFirestore.ts';
import { enqueueMobileOfflineProgress } from '../services/mobileStorage.ts';
import { formatCompactMetric } from './ExploreScreen.tsx';

const EMBED_APP_ORIGIN = 'https://www.skilliq1337.online';
const QUALITY_IDS = ['auto', 'hd1080', 'hd720', 'large', 'medium'] as const;
type QualityId = (typeof QUALITY_IDS)[number];

function isAllowedYouTubeWebViewRequest(url: string, isTopFrame?: boolean): boolean {
  if (!url || url === 'about:blank') return true;
  if (url.startsWith('data:')) {
    return isTopFrame === false && (url.startsWith('data:image/') || url.startsWith('data:font/'));
  }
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

export function VideoPlayerScreen({
  onClose,
  onOpenCertificates,
}: {
  onClose: () => void;
  onOpenCertificates?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const { showToast, showConfirm } = useMobileNotify();
  const {
    palette,
    isRtl,
    t,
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
  const [focusMode, setFocusMode] = useState(false);
  const [landscapeRotated, setLandscapeRotated] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [selectedQuality, setSelectedQuality] = useState<QualityId>('auto');
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportIssueType, setReportIssueType] = useState<VideoIssueType>('broken_video');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [celebrationData, setCelebrationData] = useState<CourseCelebrationData | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notes, setNotes] = useState<LessonNote[]>([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteDraft, setEditingNoteDraft] = useState('');
  const [savingNoteEdit, setSavingNoteEdit] = useState(false);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [useNoCookieHost, setUseNoCookieHost] = useState(false);
  const embedHost = useNoCookieHost ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com';
  const [playerErrorCode, setPlayerErrorCode] = useState<number | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const intervalsRef = useRef<WatchedInterval[]>([]);
  const lastSampleRef = useRef<number | null>(null);
  const maxReachedRef = useRef<number>(0);
  const autoVerifiedRef = useRef<string | null>(null);
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const captionsSyncedRef = useRef(false);
  const webViewRef = useRef<WebView>(null);

  const qualityOptions = useMemo(
    () => [
      { id: 'auto' as QualityId, label: ms.player.qualityAuto },
      { id: 'hd1080' as QualityId, label: '1080p' },
      { id: 'hd720' as QualityId, label: '720p' },
      { id: 'large' as QualityId, label: '480p' },
      { id: 'medium' as QualityId, label: '360p' },
    ],
    [ms.player.qualityAuto]
  );

  const selectedQualityLabel =
    qualityOptions.find((q) => q.id === selectedQuality)?.label ?? ms.player.qualityAuto;

  const issueOptions = useMemo(
    () =>
      [
        { id: 'broken_video' as VideoIssueType, label: t.learning.reportBrokenVideo },
        { id: 'broken_link' as VideoIssueType, label: t.learning.reportBrokenLink },
        { id: 'audio_subtitles' as VideoIssueType, label: t.learning.reportAudioSubtitles },
        { id: 'wrong_order' as VideoIssueType, label: t.learning.reportWrongOrder },
        { id: 'other' as VideoIssueType, label: t.learning.reportOther },
      ],
    [t.learning]
  );

  const rowDir = isRtl ? 'row-reverse' : 'row';

  const durationSeconds = Math.max(
    1,
    isCourse ? activeLesson?.durationSeconds || 60 : masterclass?.durationSeconds || 60
  );
  const requiredWatchPercent = course?.requiredWatchPercent ?? settings?.requiredWatchPercent ?? 85;
  const strictSequential = settings?.strictSequentialUnlock ?? true;

  const lessonStates = useMemo(
    () =>
      isCourse
        ? computeLessonStates(filterPlayableLessons(lessons), lessonProgress, strictSequential)
        : [],
    [isCourse, lessons, lessonProgress, strictSequential]
  );

  const currentLessonIndex = useMemo(
    () => lessonStates.findIndex((ls) => ls.lesson.id === activeLesson?.id),
    [lessonStates, activeLesson?.id]
  );
  const currentLessonEntry =
    currentLessonIndex >= 0 ? lessonStates[currentLessonIndex] : undefined;
  const firstIncompleteEntry = useMemo(
    () => lessonStates.find((ls) => ls.state === 'unlocked'),
    [lessonStates]
  );
  const firstIncompleteLessonNumber = firstIncompleteEntry
    ? lessonStates.findIndex((ls) => ls.lesson.id === firstIncompleteEntry.lesson.id) + 1
    : 1;
  const isCurrentLocked = Boolean(isCourse && currentLessonEntry?.state === 'locked');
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
  const alreadyCompleted = Boolean(existingLessonProg?.completed);
  const effectiveWatchedPercent = alreadyCompleted ? 100 : watchedPercent;
  const eligibleToComplete =
    isCourse &&
    !alreadyCompleted &&
    !isCurrentLocked &&
    canCompleteLesson(effectiveWatchedPercent, requiredWatchPercent);

  const requiredSeconds = Math.ceil((durationSeconds * requiredWatchPercent) / 100);
  const approxWatchedSeconds = Math.round((durationSeconds * effectiveWatchedPercent) / 100);
  const remainingSeconds = Math.max(0, requiredSeconds - approxWatchedSeconds);

  const itemId = isCourse ? course?.id ?? '' : masterclass?.id ?? '';
  const channelId = isCourse ? course?.channelId ?? '' : masterclass?.channelId ?? '';
  const creator = creators[channelId];
  const isProject = Boolean(course && isProjectCourse(course));
  const certificatesEnabled = isCourse && (!isProject || settings?.enableProjectsCertificates !== false);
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
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    const savedWatchedSec = Math.max(
      0,
      Math.min(durationSeconds, Math.floor(existingLessonProg?.watchedSeconds ?? 0))
    );
    const seededIntervals: WatchedInterval[] = alreadyCompleted
      ? [{ start: 0, end: durationSeconds }]
      : savedWatchedSec > 0
        ? [{ start: 0, end: savedWatchedSec }]
        : [];
    intervalsRef.current = seededIntervals;
    setIntervals(seededIntervals);
    setCurrentTime(0);
    setIsPlaying(false);
    setIsBuffering(false);
    setHasStarted(false);
    setShowQualityMenu(false);
    setCaptionsEnabled(false);
    setPlayerErrorCode(null);
    lastSampleRef.current = null;
    maxReachedRef.current = savedWatchedSec;
    autoVerifiedRef.current = null;
    captionsSyncedRef.current = false;
    return () => {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
    };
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
  const sendPlayerCommand = useCallback(
    (func: string, args: unknown[] = []) => {
      const targetOrigin = embedHost;
      const payload = JSON.stringify({ event: 'command', func, args });
      const js = `
      (function() {
        var iframe = document.getElementById('ytplayer');
        if (iframe && iframe.contentWindow) {
          iframe.contentWindow.postMessage(${JSON.stringify(payload)}, ${JSON.stringify(targetOrigin)});
        }
      })();
      true;
    `;
      webViewRef.current?.injectJavaScript(js);
    },
    [embedHost]
  );

  const applyCaptions = useCallback(
    (enabled: boolean) => {
      const targetOrigin = JSON.stringify(embedHost);
      const js = enabled
        ? `
        (function() {
          var iframe = document.getElementById('ytplayer');
          if (!iframe || !iframe.contentWindow) return;
          var mods = ['captions', 'cc'];
          mods.forEach(function(mod) {
            try {
              iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'loadModule', args: [mod] }), ${targetOrigin});
              iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setOption', args: [mod, 'reload', true] }), ${targetOrigin});
            } catch (e) {}
          });
        })();
        true;
      `
        : `
        (function() {
          var iframe = document.getElementById('ytplayer');
          if (!iframe || !iframe.contentWindow) return;
          function hide() {
            var mods = ['captions', 'cc'];
            mods.forEach(function(mod) {
              try {
                iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setOption', args: [mod, 'track', {}] }), ${targetOrigin});
                iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'unloadModule', args: [mod] }), ${targetOrigin});
              } catch (e) {}
            });
          }
          hide();
          setTimeout(hide, 200);
        })();
        true;
      `;
      webViewRef.current?.injectJavaScript(js);
    },
    [embedHost]
  );

  const handleToggleCaptions = () => {
    const next = !captionsEnabled;
    setCaptionsEnabled(next);
    captionsSyncedRef.current = true;
    applyCaptions(next);
    showToast({
      tone: 'info',
      title: next ? ms.player.subtitlesOn : ms.player.subtitlesOff,
      durationMs: 1800,
    });
  };

  const handleSelectQuality = (qualityId: QualityId, label: string) => {
    setSelectedQuality(qualityId);
    setShowQualityMenu(false);
    if (qualityId === 'auto') {
      sendPlayerCommand('setPlaybackQuality', ['default']);
      sendPlayerCommand('setPlaybackQualityRange', ['small', 'hd1080']);
    } else {
      sendPlayerCommand('setPlaybackQuality', [qualityId]);
      sendPlayerCommand('setPlaybackQualityRange', [qualityId, qualityId]);
    }
    showToast({
      tone: 'info',
      title: ms.player.qualityHint(label),
      durationMs: 2200,
    });
  };

  const handleToggleFocusMode = () => {
    setFocusMode((prev) => {
      const next = !prev;
      if (!next) setLandscapeRotated(false);
      setControlsVisible(true);
      setShowQualityMenu(false);
      return next;
    });
  };

  const handleToggleFavorite = async () => {
    if (!user || !itemId) {
      showToast({
        tone: 'warning',
        title: ms.player.signInRequiredTitle,
        message: ms.player.signInRequiredReportMsg,
      });
      return;
    }
    const willBeSaved = !saved;
    await toggleBookmark(isCourse ? 'course' : 'masterclass', itemId);
    showToast({
      tone: willBeSaved ? 'success' : 'info',
      title: willBeSaved ? ms.player.addedFavoriteToast : ms.player.removedFavoriteToast,
      durationMs: 1900,
    });
  };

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
      // Strictly lock playback speed to 1.0x
      sendPlayerCommand('setPlaybackRate', [1]);
      if (!captionsEnabled) {
        applyCaptions(false);
      }
    }
  };

  const handleShieldPress = () => {
    if (focusMode && isPlaying) {
      setControlsVisible((v) => !v);
      return;
    }
    handleTogglePlay();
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
  const playerHtml = useMemo(() => {
    if (!safeVideoId) return '';
    const encodedId = encodeURIComponent(safeVideoId);
    const encodedOrigin = encodeURIComponent(EMBED_APP_ORIGIN);
    const embedSrc = `${embedHost}/embed/${encodedId}?enablejsapi=1&controls=0&disablekb=1&fs=0&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&cc_load_policy=0&origin=${encodedOrigin}&widget_referrer=${encodedOrigin}`;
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
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '${embedHost}');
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
    var pollId = setInterval(function() {
      if (ready && iframe.contentWindow) {
        try {
          iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'getCurrentTime', args: [] }), '${embedHost}');
        } catch (e) {}
      }
    }, 1500);
    window.addEventListener('pagehide', function() { clearInterval(pollId); });
    window.addEventListener('beforeunload', function() { clearInterval(pollId); });
  })();
</script>
</body>
</html>`;
  }, [safeVideoId, embedHost]);

  const handleCompleteLesson = useCallback(
    async (opts?: { overrideIntervals?: WatchedInterval[] }) => {
      if (!user || !course || !activeLesson || submitting) return;
      if (isCurrentLocked && firstIncompleteEntry) {
        showToast({
          tone: 'warning',
          title: ms.player.lockedLessonTitle,
          message: `Complete lesson ${firstIncompleteLessonNumber} first to unlock this lesson.`,
          durationMs: 3200,
        });
        handleGoToLesson(firstIncompleteEntry, false);
        return;
      }
      const submitIntervals = opts?.overrideIntervals ?? intervalsRef.current;
      const submitPct = calculateWatchedPercentage(submitIntervals, durationSeconds);
      if (!canCompleteLesson(submitPct, requiredWatchPercent)) {
        return;
      }
      setSubmitting(true);
      try {
        const token = await getIdToken();
        if (!token) throw new Error('Sign in required to verify lesson completion.');
        const alreadyIds = courseProgress[course.id]?.completedLessonIds ?? [];

        const res = await completeLessonViaApi({
          token,
          itemType: 'course',
          courseId: course.id,
          courseTitle: course.title,
          creatorName: course.channelName,
          studentName: profile?.fullName || user.displayName || 'SKILLIQ Student',
          certificateType: isProjectCourse(course) ? 'project' : 'course',
          lessonId: activeLesson.id,
          durationSeconds,
          watchedIntervals: submitIntervals,
          requiredWatchPercent,
          orderedLessons: lessons,
          alreadyCompletedLessonIds: alreadyIds,
          xpPerLesson: settings?.xpPerLesson,
          xpPerCourse: settings?.xpPerCourse,
        });

        if (res.verified === false && res.validated === false) {
          throw new Error('Lesson completion validation failed.');
        }

        const prevLevel = calculateLevelFromXp(profile?.totalXp ?? 0).level;
        const issuedCertId = res.certificate?.certificateId ?? res.certificateId ?? null;
        await refreshLearningState();

        if (res.courseCompleted) {
          const nextTotalXp = (profile?.totalXp ?? 0) + res.awardedXp;
          const nextLevel = calculateLevelFromXp(nextTotalXp).level;
          setCelebrationData({
            courseTitle: course.title,
            awardedXp: res.awardedXp,
            certificateId: issuedCertId,
            newLevel: nextLevel,
            leveledUp: nextLevel > prevLevel,
            isProject: isProjectCourse(course),
          });
        } else {
          showToast({
            tone: 'success',
            title: ms.player.lessonVerifiedTitle,
            message: ms.player.lessonVerifiedMsg(res.awardedXp),
            durationMs: 3200,
          });
          if (nextLessonEntry) {
            handleGoToLesson(nextLessonEntry, true);
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to verify completion right now.';
        const isLockErr = msg.toLowerCase().includes('sequential lock');
        if (isLockErr && firstIncompleteEntry) {
          showToast({
            tone: 'warning',
            title: ms.player.lockedLessonTitle,
            message: msg,
            durationMs: 3800,
          });
          handleGoToLesson(firstIncompleteEntry, false);
        } else {
          showToast({
            tone: 'error',
            title: ms.player.completionFailedTitle,
            message: msg,
            durationMs: 4800,
          });
        }
      } finally {
        setSubmitting(false);
      }
    },
    [
      activeLesson,
      course,
      courseProgress,
      durationSeconds,
      firstIncompleteEntry,
      firstIncompleteLessonNumber,
      getIdToken,
      handleGoToLesson,
      isCurrentLocked,
      lessons,
      ms.player,
      nextLessonEntry,
      profile?.fullName,
      profile?.totalXp,
      refreshLearningState,
      requiredWatchPercent,
      settings?.xpPerCourse,
      settings?.xpPerLesson,
      showToast,
      submitting,
      user,
    ]
  );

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
        const code = payload.code;
        setPlayerErrorCode(code);
        if (
          isCourse &&
          course?.id &&
          activeLesson?.id &&
          activeLesson?.videoId &&
          (code === 100 || code === 101 || code === 150 || code === 152 || code === 153)
        ) {
          const deadLessonId = activeLesson.id;
          const deadVideoId = activeLesson.videoId;
          const fallbackEntry =
            (firstIncompleteEntry && firstIncompleteEntry.lesson.id !== deadLessonId
              ? firstIncompleteEntry
              : undefined) || prevLessonEntry;
          void (async () => {
            try {
              const token = await getIdToken().catch(() => null);
              if (!token) return;
              const res = await reportUnavailableVideoViaApi({
                token,
                courseId: course.id,
                lessonId: deadLessonId,
                videoId: deadVideoId,
                errorCode: code,
              });
              if (res?.removed && activePlayback) {
                const updatedLessons = (activePlayback.lessons ?? []).filter(
                  (l) => l.id !== deadLessonId
                );
                setActivePlayback({
                  ...activePlayback,
                  lessons: updatedLessons,
                  lesson: fallbackEntry?.lesson || updatedLessons[0],
                });
              }
            } catch {
              // Non-blocking fallback
            }
          })();
        }
        return;
      }
      if (payload.type === 'rate' && typeof payload.rate === 'number') {
        // Strictly lock playback speed to 1.0x
        if (Math.abs(payload.rate - 1) > 0.01) {
          sendPlayerCommand('setPlaybackRate', [1]);
        }
        return;
      }
      if (payload.type === 'state' && typeof payload.state === 'number') {
        const playing = payload.state === 1;
        setIsPlaying(playing);
        setIsBuffering(payload.state === 3);
        if (playing) {
          setHasStarted(true);
          sendPlayerCommand('setPlaybackRate', [1]);
          if (!captionsEnabled && !captionsSyncedRef.current) {
            captionsSyncedRef.current = true;
            applyCaptions(false);
          }
        }
        // Video ended (state === 0) — close tiny trailing gap and let learner tap Verify & Complete Lesson manually
        if (
          payload.state === 0 &&
          isCourse &&
          activeLesson &&
          !alreadyCompleted &&
          !isCurrentLocked &&
          autoVerifiedRef.current !== activeLesson.id
        ) {
          let finalIntervals = intervalsRef.current;
          const tailPos = Math.max(maxReachedRef.current, lastSampleRef.current ?? 0);
          if (tailPos >= durationSeconds - 6) {
            const closed: WatchedInterval = {
              start: Math.max(0, Math.min(tailPos, durationSeconds - 1)),
              end: durationSeconds,
            };
            finalIntervals = [...finalIntervals, closed];
            intervalsRef.current = finalIntervals;
            setIntervals(finalIntervals);
            maxReachedRef.current = durationSeconds;
            setCurrentTime(durationSeconds);
          }
          const pctNow = calculateWatchedPercentage(finalIntervals, durationSeconds);
          if (canCompleteLesson(pctNow, requiredWatchPercent)) {
            autoVerifiedRef.current = activeLesson.id;
            showToast({
              tone: 'success',
              title: ms.player.verifyComplete,
              message: `${effectiveWatchedPercent}% · 100%`,
              durationMs: 2800,
            });
          }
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
      // Strictly 1.0x speed — only count continuous playback segments so seeking cannot inflate watch %
      const maxContinuousDelta = 6;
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

      let nextIntervals = intervalsRef.current;
      if (prev !== null && tSec > prev && tSec - prev <= maxContinuousDelta) {
        nextIntervals = [...intervalsRef.current, { start: prev, end: tSec }];
        intervalsRef.current = nextIntervals;
        setIntervals(nextIntervals);
        maxReachedRef.current = Math.max(maxReachedRef.current, tSec);
      }
      lastSampleRef.current = tSec;

      const livePct = calculateWatchedPercentage(nextIntervals, durationSeconds);

      // Persist continuous watchedSeconds + livePct every 15s (and never inflate watchedPercent above real intervals)
      if (user && course && activeLesson && tSec > 0 && tSec % 15 === 0) {
        const progressDoc = {
          id: `${user.uid}_${activeLesson.id}`.slice(0, 128),
          userId: user.uid,
          courseId: course.id,
          lessonId: activeLesson.id,
          lastPositionSeconds: tSec,
          watchedSeconds: Math.max(existingLessonProg?.watchedSeconds ?? 0, Math.round(maxReachedRef.current)),
          watchedPercent: Math.max(existingLessonProg?.watchedPercent ?? 0, livePct),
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

      // Notify once when the watch threshold is reached so the learner manually taps Verify & Complete Lesson
      if (
        isCourse &&
        user &&
        activeLesson &&
        !alreadyCompleted &&
        !isCurrentLocked &&
        canCompleteLesson(livePct, requiredWatchPercent) &&
        autoVerifiedRef.current !== activeLesson.id
      ) {
        autoVerifiedRef.current = activeLesson.id;
        showToast({
          tone: 'success',
          title: ms.player.verifyComplete,
          durationMs: 2600,
        });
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

  const handleStartEditNote = (note: LessonNote) => {
    setEditingNoteId(note.id);
    setEditingNoteDraft(note.content);
  };

  const handleCancelEditNote = () => {
    setEditingNoteId(null);
    setEditingNoteDraft('');
  };

  const handleConfirmEditNote = async (note: LessonNote) => {
    const clean = editingNoteDraft.trim();
    if (!clean || savingNoteEdit) return;
    setSavingNoteEdit(true);
    try {
      const updatedAt = await updateMobileLessonNote(note.id, clean);
      setNotes((prev) =>
        prev.map((item) =>
          item.id === note.id ? { ...item, content: clean.slice(0, 4000), updatedAt } : item
        )
      );
      setEditingNoteId(null);
      setEditingNoteDraft('');
      showToast({
        tone: 'success',
        title: ms.player.noteUpdated,
        durationMs: 1800,
      });
    } catch (err) {
      showToast({
        tone: 'error',
        title: 'Update Failed',
        message: err instanceof Error ? err.message : 'Unable to update note.',
      });
    } finally {
      setSavingNoteEdit(false);
    }
  };

  const handleDeleteNote = (note: LessonNote) => {
    showConfirm({
      tone: 'error',
      title: ms.player.deleteNoteTitle,
      message: ms.player.deleteNoteMsg,
      confirmLabel: ms.player.deleteAction,
      cancelLabel: ms.common.cancel,
      onConfirm: () => {
        void (async () => {
          setDeletingNoteId(note.id);
          try {
            await deleteMobileLessonNote(note.id);
            setNotes((prev) => prev.filter((item) => item.id !== note.id));
            if (editingNoteId === note.id) {
              setEditingNoteId(null);
              setEditingNoteDraft('');
            }
            showToast({
              tone: 'success',
              title: ms.player.noteDeleted,
              durationMs: 1800,
            });
          } catch (err) {
            showToast({
              tone: 'error',
              title: 'Delete Failed',
              message: err instanceof Error ? err.message : 'Unable to delete note.',
            });
          } finally {
            setDeletingNoteId(null);
          }
        })();
      },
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
    setReportIssueType('broken_video');
    setReportDetails('');
    setReportModalOpen(true);
  };

  const handleSubmitIssueReport = async () => {
    if (!user || !safeVideoId || reportSubmitting) return;
    setReportSubmitting(true);
    try {
      const now = new Date().toISOString();
      await submitMobileVideoReport({
        id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        reporterUid: user.uid,
        reporterName: profile?.fullName || user.displayName || 'Student',
        itemType: isCourse ? 'course' : 'masterclass',
        courseId: course?.id,
        courseTitle: course?.title || masterclass?.title || 'SKILLIQ Video',
        lessonId: activeLesson?.id,
        lessonTitle: activeLesson?.title || masterclass?.title || 'Video',
        videoId: safeVideoId,
        issueType: reportIssueType,
        description: reportDetails.trim() || 'Reported from Android app video player.',
        status: 'open',
        createdAt: now,
        updatedAt: now,
      });
      setReportModalOpen(false);
      setReportDetails('');
      showToast({
        tone: 'success',
        title: ms.player.reportedTitle,
        message: ms.player.reportedMsg,
      });
    } catch {
      showToast({
        tone: 'error',
        title: ms.player.reportTitle,
        message: ms.player.reportErrorMsg,
      });
    } finally {
      setReportSubmitting(false);
    }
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

  const focusStageStyle = focusMode
    ? landscapeRotated
      ? {
          width: screenHeight,
          height: screenWidth,
          transform: [{ rotate: '90deg' }],
          backgroundColor: '#000',
        }
      : {
          width: screenWidth,
          height: screenHeight,
          backgroundColor: '#000',
          justifyContent: 'center' as const,
        }
    : null;

  return (
    <SafeAreaView
      style={[
        styles.root,
        { backgroundColor: focusMode ? '#000000' : palette.background },
      ]}
      edges={focusMode ? [] : ['top']}
    >
      <StatusBar hidden={focusMode} />

      {/* Clean top bar — YT icon intentionally hidden */}
      {!focusMode && (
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
                onPress={() => void handleToggleFavorite()}
                hitSlop={10}
                accessibilityLabel={saved ? ms.player.favorited : ms.player.favorite}
              >
                <Ionicons
                  name={saved ? 'heart' : 'heart-outline'}
                  size={22}
                  color={saved ? '#F43F5E' : palette.textSecondary}
                />
              </Pressable>
            ) : null}
            <Pressable
              onPress={handleReportBrokenVideo}
              hitSlop={10}
              accessibilityLabel={ms.player.reportIssueBtn}
            >
              <Ionicons name="flag-outline" size={20} color={palette.textSecondary} />
            </Pressable>
          </View>
        </View>
      )}

      {/* Single persistent Player Stage (never unmounts WebView on Focus Mode or Rotate!) */}
      <View style={focusMode ? styles.focusBackdrop : undefined}>
        <View style={focusMode ? focusStageStyle : undefined}>
          <View style={focusMode ? (landscapeRotated ? styles.playerBoxFill : styles.playerBox) : styles.playerBox}>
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
                onPress={handleShieldPress}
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

          {/* Focus Mode Floating Top & Bottom Bars */}
          {focusMode && (controlsVisible || !isPlaying) && (
            <>
              <View
                style={[
                  styles.focusTopBar,
                  {
                    flexDirection: rowDir,
                    paddingTop: landscapeRotated ? 14 : Math.max(insets.top, 14),
                  },
                ]}
              >
                <Pressable onPress={handleToggleFocusMode} style={styles.focusPillBtn}>
                  <Ionicons name="contract-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.focusPillText}>{ms.player.exitFocusMode}</Text>
                </Pressable>
                <Text style={styles.focusTitle} numberOfLines={1}>
                  {title}
                </Text>
                <Pressable
                  onPress={() => setLandscapeRotated((r) => !r)}
                  style={[
                    styles.focusPillBtn,
                    landscapeRotated && { backgroundColor: palette.accent },
                  ]}
                >
                  <Ionicons name="phone-landscape-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.focusPillText}>{ms.player.rotateView}</Text>
                </Pressable>
              </View>

              <View
                style={[
                  styles.focusBottomBar,
                  {
                    paddingBottom: landscapeRotated ? 14 : Math.max(insets.bottom, 14),
                  },
                ]}
              >
                {showQualityMenu && (
                  <View style={[styles.focusPopupRow, { flexDirection: rowDir }]}>
                    {qualityOptions.map((q) => {
                      const active = selectedQuality === q.id;
                      return (
                        <Pressable
                          key={q.id}
                          onPress={() => handleSelectQuality(q.id, q.label)}
                          style={[
                            styles.focusOptionChip,
                            active && { backgroundColor: palette.accent, borderColor: palette.accent },
                          ]}
                        >
                          <Text style={styles.focusOptionText}>{q.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}

                <View style={[styles.focusTimeBar, { flexDirection: rowDir }]}>
                  <Text style={styles.focusTimeText}>{formatDuration(currentTime)}</Text>
                  <View style={styles.focusTimeTrack}>
                    <View
                      style={[
                        styles.focusTimeFill,
                        {
                          width: `${Math.min(
                            100,
                            durationSeconds > 0 ? Math.round((currentTime / durationSeconds) * 100) : 0
                          )}%`,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.focusTimeText}>{formatDuration(durationSeconds)}</Text>
                </View>

                <View style={[styles.focusCtrlRow, { flexDirection: rowDir }]}>
                  <Pressable
                    disabled={!prevLessonEntry}
                    onPress={() => handleGoToLesson(prevLessonEntry)}
                    style={[styles.focusIconBtn, { opacity: prevLessonEntry ? 1 : 0.35 }]}
                  >
                    <Ionicons
                      name={isRtl ? 'play-skip-forward' : 'play-skip-back'}
                      size={18}
                      color="#FFFFFF"
                    />
                  </Pressable>
                  <Pressable onPress={() => handleSeekBy(-10)} style={styles.focusChipBtn}>
                    <Text style={styles.focusChipText}>{ms.player.rewind10}</Text>
                  </Pressable>
                  <Pressable
                    onPress={handleTogglePlay}
                    style={[styles.playPauseBtn, { backgroundColor: palette.accent }]}
                  >
                    <Ionicons name={isPlaying ? 'pause' : 'play'} size={18} color="#FFFFFF" />
                  </Pressable>
                  <Pressable onPress={handleToggleMute} style={styles.focusIconBtn}>
                    <Ionicons
                      name={isMuted ? 'volume-mute-outline' : 'volume-high-outline'}
                      size={18}
                      color={isMuted ? '#F43F5E' : '#FFFFFF'}
                    />
                  </Pressable>
                  <Pressable
                    onPress={handleToggleCaptions}
                    style={[
                      styles.focusChipBtn,
                      captionsEnabled && { backgroundColor: palette.accent, borderColor: palette.accent },
                    ]}
                  >
                    <Text style={styles.focusChipText}>{ms.player.cc}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setShowQualityMenu((v) => !v)}
                    style={[
                      styles.focusChipBtn,
                      showQualityMenu && { backgroundColor: palette.accent, borderColor: palette.accent },
                    ]}
                  >
                    <Text style={styles.focusChipText}>{selectedQualityLabel}</Text>
                  </Pressable>
                  <Pressable
                    disabled={!nextLessonEntry}
                    onPress={() => handleGoToLesson(nextLessonEntry, alreadyCompleted)}
                    style={[styles.focusIconBtn, { opacity: nextLessonEntry ? 1 : 0.35 }]}
                  >
                    <Ionicons
                      name={isRtl ? 'play-skip-back' : 'play-skip-forward'}
                      size={18}
                      color="#FFFFFF"
                    />
                  </Pressable>
                </View>
              </View>
            </>
          )}
        </View>
      </View>

      {/* Normal 2-row Mobile Playback Control Bar (clean & readable on 360px phones) */}
      {!focusMode && (
        <>
          <View
            style={[
              styles.controlsBar,
              { backgroundColor: palette.surface, borderBottomColor: palette.border },
            ]}
          >
            {/* Always-visible video time & learn progress readout (read-only) */}
            <View style={[styles.timeProgressStrip, { flexDirection: rowDir }]}>
              <Text style={[styles.timeReadout, { color: palette.textPrimary }]}>
                {formatDuration(currentTime)}
              </Text>
              <View style={[styles.timeTrack, { backgroundColor: palette.surfaceElevated }]}>
                <View
                  style={[
                    styles.timeFill,
                    {
                      backgroundColor:
                        alreadyCompleted || eligibleToComplete ? palette.success : palette.accent,
                      width: `${Math.min(
                        100,
                        Math.max(
                          isCourse ? effectiveWatchedPercent : 0,
                          durationSeconds > 0 ? Math.round((currentTime / durationSeconds) * 100) : 0
                        )
                      )}%`,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.timeReadout, { color: palette.textSecondary }]}>
                {formatDuration(durationSeconds)}
              </Text>
            </View>

            {/* Row 1: Transport controls */}
            <View style={[styles.ctrlRow, { flexDirection: rowDir }]}>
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
                <Ionicons name={isPlaying ? 'pause' : 'play'} size={19} color="#FFFFFF" />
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

            {/* Row 2: CC · Quality · Focus Mode (playback speed locked to 1x) */}
            <View style={[styles.ctrlSecondaryRow, { flexDirection: rowDir }]}>
              <Pressable
                onPress={handleToggleCaptions}
                style={[
                  styles.secondaryCtrlBtn,
                  {
                    backgroundColor: captionsEnabled ? palette.accentSoft : palette.surfaceElevated,
                    borderColor: captionsEnabled ? palette.accent : palette.border,
                    flexDirection: rowDir,
                  },
                ]}
              >
                <Ionicons
                  name="text-outline"
                  size={14}
                  color={captionsEnabled ? palette.accent : palette.textSecondary}
                />
                <Text
                  style={[
                    styles.secondaryCtrlText,
                    { color: captionsEnabled ? palette.accent : palette.textPrimary },
                  ]}
                >
                  {ms.player.cc}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setShowQualityMenu((v) => !v)}
                style={[
                  styles.secondaryCtrlBtn,
                  {
                    backgroundColor: showQualityMenu ? palette.accentSoft : palette.surfaceElevated,
                    borderColor: showQualityMenu ? palette.accent : palette.border,
                    flexDirection: rowDir,
                  },
                ]}
              >
                <Ionicons
                  name="settings-outline"
                  size={14}
                  color={showQualityMenu ? palette.accent : palette.textSecondary}
                />
                <Text
                  style={[
                    styles.secondaryCtrlText,
                    { color: showQualityMenu ? palette.accent : palette.textPrimary },
                  ]}
                >
                  {selectedQualityLabel}
                </Text>
              </Pressable>

              <Pressable
                onPress={handleToggleFocusMode}
                style={[
                  styles.secondaryCtrlBtn,
                  {
                    backgroundColor: palette.surfaceElevated,
                    borderColor: palette.border,
                    flexDirection: rowDir,
                  },
                ]}
              >
                <Ionicons name="expand-outline" size={14} color={palette.textPrimary} />
                <Text style={[styles.secondaryCtrlText, { color: palette.textPrimary }]}>
                  {ms.player.focusMode}
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Expandable Quality Picker */}
          {showQualityMenu && (
            <View
              style={[
                styles.speedMenu,
                { backgroundColor: palette.surfaceElevated, borderBottomColor: palette.border, flexDirection: rowDir },
              ]}
            >
              {qualityOptions.map((q) => {
                const active = selectedQuality === q.id;
                return (
                  <Pressable
                    key={q.id}
                    onPress={() => handleSelectQuality(q.id, q.label)}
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
                      {q.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </>
      )}

      {!focusMode && (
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

        {/* Quick Learner Actions: Favorite · Report Issue · Focus Mode */}
        <View style={[styles.quickActionRow, { flexDirection: rowDir }]}>
          <Pressable
            onPress={() => void handleToggleFavorite()}
            style={[
              styles.quickActionPill,
              {
                backgroundColor: saved ? 'rgba(244, 63, 94, 0.14)' : palette.surface,
                borderColor: saved ? '#F43F5E' : palette.border,
                flexDirection: rowDir,
              },
            ]}
          >
            <Ionicons
              name={saved ? 'heart' : 'heart-outline'}
              size={15}
              color={saved ? '#F43F5E' : palette.textSecondary}
            />
            <Text
              style={[
                styles.quickActionText,
                { color: saved ? '#F43F5E' : palette.textPrimary },
              ]}
              numberOfLines={1}
            >
              {saved ? ms.player.favorited : ms.player.favorite}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleReportBrokenVideo}
            style={[
              styles.quickActionPill,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                flexDirection: rowDir,
              },
            ]}
          >
            <Ionicons name="flag-outline" size={15} color={palette.textSecondary} />
            <Text style={[styles.quickActionText, { color: palette.textPrimary }]} numberOfLines={1}>
              {ms.player.reportIssueBtn}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleToggleFocusMode}
            style={[
              styles.quickActionPill,
              {
                backgroundColor: palette.surface,
                borderColor: palette.border,
                flexDirection: rowDir,
              },
            ]}
          >
            <Ionicons name="expand-outline" size={15} color={palette.accent} />
            <Text style={[styles.quickActionText, { color: palette.textPrimary }]} numberOfLines={1}>
              {ms.player.focusMode}
            </Text>
          </Pressable>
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

        {/* Original Creator Card & This Course/Project Includes */}
        {isCourse && course && (
          <View style={styles.metaStack}>
            <View
              style={[
                styles.creatorCard,
                { backgroundColor: palette.surface, borderColor: palette.border, flexDirection: rowDir },
              ]}
            >
              <View style={[styles.creatorAvatar, { backgroundColor: palette.surfaceElevated }]}>
                {creator?.thumbnailUrl || course.thumbnailUrl ? (
                  <Image
                    source={{ uri: creator?.thumbnailUrl || course.thumbnailUrl }}
                    style={styles.creatorAvatarImg}
                  />
                ) : (
                  <Text style={[styles.creatorAvatarFallback, { color: palette.textSecondary }]}>
                    {(creator?.channelName || course.channelName || 'C').charAt(0).toUpperCase()}
                  </Text>
                )}
              </View>
              <View style={styles.creatorMeta}>
                <Text
                  style={[styles.creatorEyebrow, { color: palette.textMuted }, getMobileTextStyle(isRtl)]}
                  numberOfLines={1}
                >
                  {t.learning.originalCreator}
                </Text>
                <View style={[styles.creatorNameRow, { flexDirection: rowDir }]}>
                  <Text
                    style={[styles.creatorName, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
                    numberOfLines={1}
                  >
                    {creator?.channelName || course.channelName}
                  </Text>
                  <Ionicons name="checkmark-circle" size={15} color={palette.accent} />
                </View>
                {displaySubs !== null && (
                  <Text
                    style={[styles.creatorSubs, { color: palette.textSecondary }, getMobileTextStyle(isRtl)]}
                    numberOfLines={1}
                  >
                    {formatCompactMetric(displaySubs)} {t.learning.subscribersLabel}
                  </Text>
                )}
              </View>
            </View>

            <View
              style={[
                styles.includesCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text
                style={[styles.includesTitle, { color: palette.textPrimary }, getMobileTextStyle(isRtl)]}
              >
                {isProject ? ms.player.projectIncludesTitle : ms.player.courseIncludesTitle}
              </Text>
              <View style={[styles.includesRow, { flexDirection: rowDir }]}>
                <Ionicons name="laptop-outline" size={17} color={palette.accent} />
                <Text
                  style={[styles.includesText, { color: palette.textSecondary }, getMobileTextStyle(isRtl)]}
                >
                  {ms.player.includesCrossPlatform}
                </Text>
              </View>
              {certificatesEnabled && (
                <View style={[styles.includesRow, { flexDirection: rowDir }]}>
                  <Ionicons name="ribbon-outline" size={17} color="#F59E0B" />
                  <Text
                    style={[styles.includesText, { color: palette.textSecondary }, getMobileTextStyle(isRtl)]}
                  >
                    {ms.player.includesCertificate}
                  </Text>
                </View>
              )}
            </View>
          </View>
        )}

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
              <View style={[styles.progressStatsRight, { flexDirection: rowDir }]}>
                <Text style={[styles.progressTimeInline, { color: palette.textMuted }]}>
                  {formatDuration(currentTime)} / {formatDuration(durationSeconds)}
                </Text>
                <Text style={[styles.progressPct, { color: palette.textPrimary }]}>
                  {effectiveWatchedPercent}%
                </Text>
              </View>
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
            {!alreadyCompleted && !isCurrentLocked && (
              <Text
                style={[styles.remainingText, { color: palette.textMuted }, getMobileTextStyle(isRtl)]}
              >
                {remainingSeconds > 0
                  ? `${ms.player.timeLeft(formatDuration(remainingSeconds))} · ${formatDuration(currentTime)} / ${formatDuration(durationSeconds)}`
                  : `${formatDuration(durationSeconds)} / ${formatDuration(durationSeconds)} · Ready to verify`}
              </Text>
            )}

            <View style={[styles.actionBtnRow, { flexDirection: rowDir }]}>
              {isCurrentLocked && firstIncompleteEntry ? (
                <Pressable
                  onPress={() => handleGoToLesson(firstIncompleteEntry, false)}
                  style={[styles.completeBtn, { flex: 1, backgroundColor: palette.accent }]}
                >
                  <Text style={[styles.completeBtnText, { color: '#FFFFFF' }]}>
                    {`Go to Lesson ${firstIncompleteLessonNumber} to Unlock`}
                  </Text>
                </Pressable>
              ) : (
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
              )}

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
                  const isLastLesson = certificatesEnabled && idx === lessonStates.length - 1;
                  const certDone = state === 'completed';
                  return (
                    <Pressable
                      key={lesson.id}
                      disabled={state === 'unavailable'}
                      onPress={() => handleGoToLesson(entry)}
                      style={[
                        styles.lessonRow,
                        {
                          backgroundColor: isCurrent
                            ? palette.accentSoft
                            : isLastLesson
                              ? certDone
                                ? palette.successSoft
                                : 'rgba(245, 158, 11, 0.08)'
                              : palette.surface,
                          borderColor: isCurrent
                            ? palette.accent
                            : isLastLesson
                              ? certDone
                                ? palette.success
                                : 'rgba(245, 158, 11, 0.4)'
                              : palette.border,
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
                        <View style={[styles.lessonFooterRow, { flexDirection: rowDir }]}>
                          <Text
                            style={[
                              styles.lessonDur,
                              { color: palette.textMuted },
                              getMobileTextStyle(isRtl),
                            ]}
                          >
                            {formatDuration(lesson.durationSeconds)}
                          </Text>
                          {isLastLesson && (
                            <View
                              style={[
                                styles.certBadge,
                                {
                                  backgroundColor: certDone
                                    ? 'rgba(16, 185, 129, 0.16)'
                                    : 'rgba(245, 158, 11, 0.16)',
                                  borderColor: certDone
                                    ? 'rgba(16, 185, 129, 0.45)'
                                    : 'rgba(245, 158, 11, 0.45)',
                                  flexDirection: rowDir,
                                },
                              ]}
                            >
                              <Ionicons
                                name="ribbon"
                                size={12}
                                color={certDone ? palette.success : '#F59E0B'}
                              />
                              <Text
                                style={[
                                  styles.certBadgeText,
                                  { color: certDone ? palette.success : '#F59E0B' },
                                ]}
                              >
                                {ms.player.certificateBadge}
                              </Text>
                            </View>
                          )}
                        </View>
                        {isLastLesson && (
                          <Text
                            style={[
                              styles.certHintText,
                              { color: palette.textSecondary },
                              getMobileTextStyle(isRtl, { lineHeight: 16 }),
                            ]}
                          >
                            {ms.player.finalLessonCertHint}
                          </Text>
                        )}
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
                {notes.map((n) => {
                  const isEditing = editingNoteId === n.id;
                  const isDeleting = deletingNoteId === n.id;
                  return (
                    <View
                      key={n.id}
                      style={[
                        styles.noteCard,
                        { backgroundColor: palette.surface, borderColor: isEditing ? palette.accent : palette.border },
                      ]}
                    >
                      <View style={[styles.noteHeaderRow, { flexDirection: rowDir }]}>
                        <Text
                          style={[styles.noteStamp, { color: palette.accent, flex: 1 }, getMobileTextStyle(isRtl)]}
                          numberOfLines={1}
                        >
                          {formatDuration(n.timestampSeconds)} · {n.lessonTitle || ''}
                        </Text>
                        {user && n.userId === user.uid && !isEditing && (
                          <View style={[styles.noteActionsRow, { flexDirection: rowDir }]}>
                            <Pressable
                              onPress={() => handleStartEditNote(n)}
                              hitSlop={8}
                              accessibilityLabel={ms.player.editNote}
                              style={[styles.noteActionBtn, { backgroundColor: palette.surfaceElevated }]}
                            >
                              <Ionicons name="create-outline" size={15} color={palette.textSecondary} />
                            </Pressable>
                            <Pressable
                              disabled={isDeleting}
                              onPress={() => handleDeleteNote(n)}
                              hitSlop={8}
                              accessibilityLabel={ms.player.deleteNote}
                              style={[styles.noteActionBtn, { backgroundColor: 'rgba(239, 68, 68, 0.12)' }]}
                            >
                              {isDeleting ? (
                                <ActivityIndicator size="small" color={palette.error} />
                              ) : (
                                <Ionicons name="trash-outline" size={15} color={palette.error} />
                              )}
                            </Pressable>
                          </View>
                        )}
                      </View>
                      {isEditing ? (
                        <View style={styles.noteEditWrap}>
                          <TextInput
                            value={editingNoteDraft}
                            onChangeText={setEditingNoteDraft}
                            multiline
                            autoFocus
                            placeholderTextColor={palette.textMuted}
                            style={[
                              styles.noteEditInput,
                              {
                                backgroundColor: palette.inputBg,
                                borderColor: palette.border,
                                color: palette.textPrimary,
                              },
                              getMobileTextStyle(isRtl),
                            ]}
                          />
                          <View style={[styles.noteEditBtns, { flexDirection: rowDir }]}>
                            <Pressable
                              onPress={handleCancelEditNote}
                              disabled={savingNoteEdit}
                              style={[
                                styles.noteEditCancelBtn,
                                { borderColor: palette.border, backgroundColor: palette.surfaceElevated },
                              ]}
                            >
                              <Text style={[styles.noteEditCancelText, { color: palette.textSecondary }]}>
                                {ms.common.cancel}
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() => void handleConfirmEditNote(n)}
                              disabled={savingNoteEdit || !editingNoteDraft.trim()}
                              style={[
                                styles.noteEditSaveBtn,
                                {
                                  backgroundColor: palette.accent,
                                  opacity: savingNoteEdit || !editingNoteDraft.trim() ? 0.6 : 1,
                                },
                              ]}
                            >
                              {savingNoteEdit ? (
                                <ActivityIndicator size="small" color="#FFFFFF" />
                              ) : (
                                <Text style={styles.noteEditSaveText}>{ms.common.save}</Text>
                              )}
                            </Pressable>
                          </View>
                        </View>
                      ) : (
                        <Text
                          style={[
                            styles.noteText,
                            { color: palette.textPrimary },
                            getMobileTextStyle(isRtl, { lineHeight: 20 }),
                          ]}
                        >
                          {n.content}
                        </Text>
                      )}
                    </View>
                  );
                })}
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
      )}

      {/* Rich Report Issue Modal matching Web & Desktop */}
      <Modal
        visible={reportModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReportModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.reportModalCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <View style={[styles.reportHeader, { flexDirection: rowDir }]}>
              <Ionicons name="flag" size={20} color="#F59E0B" />
              <Text
                style={[
                  styles.reportTitle,
                  { color: palette.textPrimary },
                  getMobileTextStyle(isRtl),
                ]}
              >
                {ms.player.reportTitle}
              </Text>
              <Pressable onPress={() => setReportModalOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={palette.textMuted} />
              </Pressable>
            </View>
            <Text
              style={[
                styles.reportSub,
                { color: palette.textSecondary },
                getMobileTextStyle(isRtl, { lineHeight: 19 }),
              ]}
            >
              {ms.player.reportSubtitle}
            </Text>
            <Text
              style={[
                styles.reportLabel,
                { color: palette.textPrimary },
                getMobileTextStyle(isRtl),
              ]}
            >
              {ms.player.reportTypeLabel}
            </Text>
            <View style={styles.issueList}>
              {issueOptions.map((opt) => {
                const active = reportIssueType === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => setReportIssueType(opt.id)}
                    style={[
                      styles.issueChip,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.inputBg,
                        borderColor: active ? palette.accent : palette.border,
                        flexDirection: rowDir,
                      },
                    ]}
                  >
                    <Ionicons
                      name={active ? 'radio-button-on' : 'radio-button-off'}
                      size={16}
                      color={active ? palette.accent : palette.textMuted}
                    />
                    <Text
                      style={[
                        styles.issueChipText,
                        { color: active ? palette.accent : palette.textPrimary },
                        getMobileTextStyle(isRtl),
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={reportDetails}
              onChangeText={setReportDetails}
              placeholder={ms.player.reportDetailsPlaceholder}
              placeholderTextColor={palette.textMuted}
              multiline
              maxLength={500}
              style={[
                styles.reportInput,
                {
                  backgroundColor: palette.inputBg,
                  borderColor: palette.border,
                  color: palette.textPrimary,
                },
                getMobileTextStyle(isRtl),
              ]}
            />
            <View style={[styles.reportBtns, { flexDirection: rowDir }]}>
              <Pressable
                onPress={() => setReportModalOpen(false)}
                style={[
                  styles.reportCancelBtn,
                  { backgroundColor: palette.surfaceElevated, borderColor: palette.border },
                ]}
              >
                <Text style={[styles.reportBtnText, { color: palette.textPrimary }]}>
                  {ms.common.cancel}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void handleSubmitIssueReport()}
                disabled={reportSubmitting}
                style={[
                  styles.reportSubmitBtn,
                  { backgroundColor: palette.accent, opacity: reportSubmitting ? 0.7 : 1 },
                ]}
              >
                {reportSubmitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.reportSubmitText}>{ms.player.submitReport}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Course Completion Celebration Modal */}
      <CourseCelebrationModal
        data={celebrationData}
        onClose={() => setCelebrationData(null)}
        onViewCertificates={() => {
          setCelebrationData(null);
          if (onOpenCertificates) {
            onOpenCertificates();
          } else {
            onClose();
          }
        }}
      />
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
  focusBackdrop: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerBox: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#000',
    position: 'relative',
  },
  playerBoxFill: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000',
    position: 'relative',
  },
  focusTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 12,
    paddingHorizontal: 14,
    paddingBottom: 10,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    alignItems: 'center',
    gap: 10,
  },
  focusTitle: { flex: 1, color: '#F8FAFC', fontSize: 13.5, fontWeight: '700' },
  focusPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: 'rgba(30, 41, 59, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.3)',
  },
  focusPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  focusBottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 12,
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: 'rgba(2, 6, 23, 0.76)',
    gap: 8,
  },
  focusPopupRow: {
    justifyContent: 'center',
    alignItems: 'center',
    gap: 7,
    flexWrap: 'wrap',
  },
  focusOptionChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.35)',
  },
  focusOptionText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  focusTimeBar: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
  },
  focusTimeText: {
    color: '#E2E8F0',
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  focusTimeTrack: {
    flex: 1,
    height: 4,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  focusTimeFill: {
    height: '100%',
    borderRadius: 99,
    backgroundColor: '#3B82F6',
  },
  focusCtrlRow: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  focusIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(30, 41, 59, 0.75)',
  },
  focusChipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.3)',
  },
  focusChipText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '700' },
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
    gap: 8,
  },
  ctrlRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ctrlSecondaryRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  secondaryCtrlBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 9,
    paddingVertical: 7,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  secondaryCtrlText: { fontSize: 11.5, fontWeight: '700' },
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
  speedMenu: {
    borderBottomWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 7,
    justifyContent: 'center',
  },
  speedOption: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 7,
    alignItems: 'center',
  },
  speedOptionText: { fontSize: 11.5, fontWeight: '700' },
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
  metaStack: { gap: 10 },
  creatorCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
    gap: 12,
  },
  creatorAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  creatorAvatarImg: { width: '100%', height: '100%' },
  creatorAvatarFallback: { fontSize: 16, fontWeight: '800' },
  creatorMeta: { flex: 1, gap: 2 },
  creatorEyebrow: { fontSize: 11, fontWeight: '600' },
  creatorNameRow: { alignItems: 'center', gap: 5 },
  creatorName: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  creatorSubs: { fontSize: 11.5, fontWeight: '500' },
  includesCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
    gap: 9,
  },
  includesTitle: { fontSize: 13, fontWeight: '700' },
  includesRow: { alignItems: 'center', gap: 9 },
  includesText: { flex: 1, fontSize: 12.5, fontWeight: '500' },
  progressCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 9 },
  timeProgressStrip: {
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 4,
  },
  timeReadout: {
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  timeTrack: {
    flex: 1,
    height: 4.5,
    borderRadius: 99,
    overflow: 'hidden',
  },
  timeFill: {
    height: '100%',
    borderRadius: 99,
  },
  progressHeader: { justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  progressStatsRight: { alignItems: 'center', gap: 8 },
  progressTimeInline: { fontSize: 11.5, fontWeight: '600', fontVariant: ['tabular-nums'] },
  progressLabel: { fontSize: 13, fontWeight: '600', flex: 1 },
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
  lessonMeta: { flex: 1, gap: 3 },
  lessonTitle: { fontSize: 14, fontWeight: '600' },
  lessonFooterRow: { alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  lessonDur: { fontSize: 12 },
  certBadge: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 99,
    borderWidth: 1,
  },
  certBadgeText: { fontSize: 11, fontWeight: '700' },
  certHintText: { fontSize: 11.5, marginTop: 2 },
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
  noteCard: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  noteHeaderRow: { alignItems: 'center', gap: 8 },
  noteActionsRow: { alignItems: 'center', gap: 6 },
  noteActionBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteStamp: { fontSize: 11, fontWeight: '700' },
  noteText: { fontSize: 14, lineHeight: 20 },
  noteEditWrap: { gap: 8, marginTop: 2 },
  noteEditInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 14,
    minHeight: 68,
    textAlignVertical: 'top',
  },
  noteEditBtns: { justifyContent: 'flex-end', gap: 8 },
  noteEditCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  noteEditCancelText: { fontSize: 12.5, fontWeight: '700' },
  noteEditSaveBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    minWidth: 68,
    alignItems: 'center',
  },
  noteEditSaveText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  primaryBtn: { paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 },
  primaryBtnText: { fontSize: 14, fontWeight: '700' },
  quickActionRow: { gap: 8 },
  quickActionPill: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 11,
    paddingVertical: 9,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  quickActionText: { fontSize: 12, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  reportModalCard: {
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    borderRadius: 20,
    padding: 18,
    gap: 11,
  },
  reportHeader: { alignItems: 'center', gap: 8 },
  reportTitle: { flex: 1, fontSize: 17, fontWeight: '800' },
  reportSub: { fontSize: 12.5, lineHeight: 18 },
  reportLabel: { fontSize: 12.5, fontWeight: '700', marginTop: 2 },
  issueList: { gap: 7 },
  issueChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    alignItems: 'center',
    gap: 8,
  },
  issueChipText: { flex: 1, fontSize: 13, fontWeight: '600' },
  reportInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 74,
    textAlignVertical: 'top',
    fontSize: 13.5,
  },
  reportBtns: { gap: 10, marginTop: 4 },
  reportCancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 11,
    paddingVertical: 12,
    alignItems: 'center',
  },
  reportSubmitBtn: {
    flex: 1.3,
    borderRadius: 11,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportBtnText: { fontSize: 13.5, fontWeight: '700' },
  reportSubmitText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
});
