import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Captions,
  CheckCircle2,
  Clock,
  Flag,
  Lock,
  Maximize,
  Maximize2,
  Minimize,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import {
  calculateWatchedPercentage,
  calculateWatchedSeconds,
  canCompleteLesson,
} from '../../shared/learning.ts';
import { formatDuration } from '../../shared/youtube.ts';
import { buildYouTubePlayerVars } from '../../lib/youtubeOrigin.ts';
import { useI18n } from '../../i18n/index.tsx';
import type { WatchedInterval } from '../../shared/types.ts';

interface YTTrackOption {
  languageCode?: string;
  languageName?: string;
}

interface YTPlayerInstance {
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getPlaybackRate?: () => number;
  setPlaybackRate?: (suggestedRate: number) => void;
  getAvailableQualityLevels?: () => string[];
  getPlaybackQuality?: () => string;
  setPlaybackQuality?: (suggestedQuality: string) => void;
  setPlaybackQualityRange?: (minQuality: string, maxQuality: string) => void;
  isMuted?: () => boolean;
  mute?: () => void;
  unMute?: () => void;
  loadModule?: (moduleName: string) => void;
  unloadModule?: (moduleName: string) => void;
  getOption?: (moduleName: string, option: string) => unknown;
  setOption?: (moduleName: string, option: string, value: unknown) => void;
  getIframe?: () => HTMLIFrameElement;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          width?: string | number;
          height?: string | number;
          videoId: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (event: { target: YTPlayerInstance }) => void;
            onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
            onPlaybackRateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
            onPlaybackQualityChange?: (event: { data: string; target: YTPlayerInstance }) => void;
            onApiChange?: (event: { target: YTPlayerInstance }) => void;
            onError?: (event: { data: number; target: YTPlayerInstance }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState: {
        UNSTARTED?: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING?: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YouTubeLearningPlayerProps {
  videoId: string;
  durationSeconds: number;
  initialPositionSeconds: number;
  initialWatchedSeconds?: number;
  requiredWatchPercent: number;
  isCompleted: boolean;
  allowCompletion: boolean;
  isFocusMode?: boolean;
  onToggleFocusMode?: () => void;
  onReportIssue?: () => void;
  onVideoUnplayable?: (errorCode: number) => void;
  onTimeUpdate?: (currentSeconds: number) => void;
  onProgressTick?: (position: number, watchedSeconds: number, watchedPercent: number) => void;
  onCompleteLesson?: (watchedIntervals: WatchedInterval[]) => Promise<void>;
}

const QUALITY_LABELS: Record<string, string> = {
  highres: '4K',
  hd2160: '2160p',
  hd1440: '1440p',
  hd1080: '1080p HD',
  hd720: '720p HD',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
  auto: 'Auto',
};

const FALLBACK_QUALITIES = ['auto', 'hd1080', 'hd720', 'large', 'medium', 'small'];
const CAPTION_MODULES = ['captions', 'cc'] as const;

function formatQualityLabel(q: string): string {
  return QUALITY_LABELS[q] || q.toUpperCase();
}

function loadYouTubeIframeApi(timeoutMs = 8000, forceRetry = false): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  if (!forceRetry && typeof navigator !== 'undefined' && !navigator.onLine) {
    return Promise.reject(new Error('offline'));
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );

    const finishResolve = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve();
    };
    const finishReject = (reason: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      // Remove broken/timed-out script tag so subsequent retries cleanly fetch again
      const stale = document.querySelector<HTMLScriptElement>(
        'script[src="https://www.youtube.com/iframe_api"]'
      );
      if (stale && !window.YT?.Player) {
        stale.remove();
      }
      reject(new Error(reason));
    };

    const timer = window.setTimeout(() => {
      finishReject('youtube_api_timeout');
    }, timeoutMs);

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      finishResolve();
    };

    if (forceRetry && existing && !window.YT?.Player) {
      existing.remove();
    }

    const activeScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!activeScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        tag.remove();
        finishReject('youtube_api_load_error');
      };
      document.head.appendChild(tag);
    } else {
      activeScript.addEventListener(
        'error',
        () => {
          activeScript.remove();
          finishReject('youtube_api_load_error');
        },
        { once: true }
      );
    }
  });
}

export function YouTubeLearningPlayer({
  videoId,
  durationSeconds,
  initialPositionSeconds,
  initialWatchedSeconds = 0,
  requiredWatchPercent,
  isCompleted,
  allowCompletion,
  isFocusMode = false,
  onToggleFocusMode,
  onReportIssue,
  onVideoUnplayable,
  onTimeUpdate,
  onProgressTick,
  onCompleteLesson,
}: YouTubeLearningPlayerProps) {
  const { t } = useI18n();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const intervalsRef = useRef<WatchedInterval[]>([]);
  const lastSampleTimeRef = useRef<number | null>(null);
  const authorizedPosRef = useRef<number>(Math.max(0, Math.floor(initialPositionSeconds)));
  const captionsEnabledRef = useRef<boolean>(false);
  const lastCaptionApiSyncAtRef = useRef<number>(0);
  const lastSeekCorrectionAtRef = useRef<number>(0);
  const lastProgressSentAtRef = useRef<number>(0);
  const autoCompleteAttemptedRef = useRef<boolean>(false);

  const [effectiveDuration, setEffectiveDuration] = useState<number>(Math.max(1, durationSeconds));
  const [currentTime, setCurrentTime] = useState<number>(Math.max(0, Math.floor(initialPositionSeconds)));
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [availableQualities, setAvailableQualities] = useState<string[]>(FALLBACK_QUALITIES);
  const [selectedQuality, setSelectedQuality] = useState<string>('auto');
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoErrorCode, setVideoErrorCode] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [apiLoadFailed, setApiLoadFailed] = useState(false);
  const [forceRetry, setForceRetry] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideControlsTimerRef = useRef<number | null>(null);

  const [watchedPercent, setWatchedPercent] = useState<number>(isCompleted ? 100 : 0);
  const [watchedSeconds, setWatchedSeconds] = useState<number>(isCompleted ? durationSeconds : 0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setApiLoadFailed(false);
      setVideoErrorCode(null);
      setForceRetry(true);
      setRetryNonce((n) => n + 1);
    };
    const onOffline = () => {
      setIsOnline(false);
      setIsPlaying(false);
    };
    // Electron desktop windows can report stale navigator.onLine after sleep/VPN switch
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible' && (apiLoadFailed || !isOnline)) {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          onOnline();
        }
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [apiLoadFailed, isOnline]);

  // Keep latest values/callbacks in refs so player is NEVER destroyed mid-playback when props update
  const onTimeUpdateRef = useRef(onTimeUpdate);
  onTimeUpdateRef.current = onTimeUpdate;
  const onProgressTickRef = useRef(onProgressTick);
  onProgressTickRef.current = onProgressTick;
  const onCompleteLessonRef = useRef(onCompleteLesson);
  onCompleteLessonRef.current = onCompleteLesson;
  const onVideoUnplayableRef = useRef(onVideoUnplayable);
  onVideoUnplayableRef.current = onVideoUnplayable;
  const unplayableReportedRef = useRef<string | null>(null);
  const initialPosRef = useRef(initialPositionSeconds);
  initialPosRef.current = initialPositionSeconds;
  const initialWatchedRef = useRef(initialWatchedSeconds);
  initialWatchedRef.current = initialWatchedSeconds;
  const durationRef = useRef(durationSeconds);
  durationRef.current = durationSeconds;
  const requiredWatchPercentRef = useRef(requiredWatchPercent);
  requiredWatchPercentRef.current = requiredWatchPercent;
  const allowCompletionRef = useRef(allowCompletion);
  allowCompletionRef.current = allowCompletion;
  const isCompletedRef = useRef(isCompleted);
  isCompletedRef.current = isCompleted;

  useEffect(() => {
    if (isCompleted) {
      setWatchedPercent(100);
      setWatchedSeconds((prev) => Math.max(prev, durationRef.current));
    }
  }, [isCompleted]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(wrapperRef.current && document.fullscreenElement === wrapperRef.current));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const clearHideTimer = useCallback(() => {
    if (hideControlsTimerRef.current !== null) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
  }, []);

  const revealControlsTemporarily = useCallback(
    (delayMs = 2000) => {
      setControlsVisible(true);
      clearHideTimer();
      hideControlsTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
        setQualityMenuOpen(false);
      }, delayMs);
    },
    [clearHideTimer]
  );

  useEffect(() => {
    clearHideTimer();
    if (!isPlaying) {
      setControlsVisible(true);
    } else if (qualityMenuOpen) {
      setControlsVisible(true);
    } else {
      // Hide control bar right after playback starts for distraction-free learning
      setControlsVisible(false);
    }
    return clearHideTimer;
  }, [clearHideTimer, isPlaying, qualityMenuOpen]);

  const applyCaptionsState = useCallback(
    (p: YTPlayerInstance | null, enabled: boolean, unloadModules = true) => {
      if (!p) return;
      try {
        if (enabled) {
          for (const mod of CAPTION_MODULES) {
            try {
              p.loadModule?.(mod);
            } catch {
              // ignore unsupported module
            }
          }
          let trackApplied = false;
          for (const mod of CAPTION_MODULES) {
            try {
              const trackList = p.getOption?.(mod, 'tracklist') as YTTrackOption[] | undefined;
              const firstTrack =
                Array.isArray(trackList) && trackList.length > 0 ? trackList[0] : null;
              if (firstTrack?.languageCode) {
                p.setOption?.(mod, 'track', { languageCode: firstTrack.languageCode });
                trackApplied = true;
              }
            } catch {
              // ignore
            }
          }
          if (!trackApplied) {
            try {
              p.setOption?.('captions', 'track', { languageCode: 'en' });
            } catch {
              // ignore
            }
          }
        } else {
          for (const mod of CAPTION_MODULES) {
            try {
              p.setOption?.(mod, 'track', {});
              p.setOption?.(mod, 'reload', true);
              if (unloadModules) {
                p.unloadModule?.(mod);
              }
            } catch {
              // ignore unsupported module
            }
          }
        }
      } catch {
        // Ignore if stream does not publish caption tracks
      }
    },
    []
  );

  const submitLessonCompletion = useCallback(async () => {
    if (!onCompleteLessonRef.current || isCompletedRef.current) return;
    setError(null);
    setSubmitting(true);
    try {
      await onCompleteLessonRef.current(intervalsRef.current);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to validate lesson completion');
    } finally {
      setSubmitting(false);
    }
  }, []);

  useEffect(() => {
    const dur = Math.max(1, durationRef.current);
    const startSec = isCompletedRef.current
      ? 0
      : Math.max(0, Math.min(dur > 5 ? dur - 3 : 0, Math.floor(initialPosRef.current)));
    const resumedWatchedSec =
      !isCompletedRef.current && initialWatchedRef.current > 0
        ? Math.min(dur, Math.floor(initialWatchedRef.current))
        : 0;

    intervalsRef.current = isCompletedRef.current
      ? [{ start: 0, end: dur }]
      : resumedWatchedSec > 0
      ? [{ start: 0, end: resumedWatchedSec }]
      : [];
    lastSampleTimeRef.current = null;
    authorizedPosRef.current = startSec;
    lastCaptionApiSyncAtRef.current = 0;
    lastSeekCorrectionAtRef.current = 0;
    lastProgressSentAtRef.current = 0;
    autoCompleteAttemptedRef.current = false;

    const initialSec = isCompletedRef.current
      ? dur
      : calculateWatchedSeconds(intervalsRef.current, dur);
    const initialPct = isCompletedRef.current
      ? 100
      : calculateWatchedPercentage(intervalsRef.current, dur);

    setEffectiveDuration(dur);
    setCurrentTime(startSec);
    setIsPlaying(false);
    setVideoErrorCode(null);
    setApiLoadFailed(false);
    setQualityMenuOpen(false);
    setWatchedPercent(initialPct);
    setWatchedSeconds(initialSec);
    setError(null);

    if (!isOnline && !forceRetry) {
      return;
    }

    let active = true;
    let pollTimer: number | null = null;

    void loadYouTubeIframeApi(8000, forceRetry)
      .then(() => {
        if (!active || !containerRef.current || !window.YT?.Player) return;
        setIsOnline(true);
        setForceRetry(false);

      containerRef.current.replaceChildren();
      const mount = document.createElement('div');
      mount.style.width = '100%';
      mount.style.height = '100%';
      containerRef.current.appendChild(mount);

      const playerVars = buildYouTubePlayerVars({
        startSeconds: startSec,
        captionsEnabled: captionsEnabledRef.current,
      });

      const player = new window.YT.Player(mount, {
        width: '100%',
        height: '100%',
        videoId,
        playerVars,
        events: {
          onReady: (ev) => {
            if (!active) return;
            const iframe = ev.target.getIframe?.();
            if (iframe) {
              iframe.removeAttribute('width');
              iframe.removeAttribute('height');
              iframe.style.width = '100%';
              iframe.style.height = '100%';
              iframe.style.display = 'block';
              iframe.style.border = '0';
            }

            const d = ev.target.getDuration();
            if (d > 0) setEffectiveDuration(Math.round(d));

            // Strictly lock playback speed to 1.0x
            try {
              if (ev.target.getPlaybackRate?.() !== 1) {
                ev.target.setPlaybackRate?.(1);
              }
            } catch {
              // ignore
            }

            // Read initial quality & mute state
            try {
              const levels = ev.target.getAvailableQualityLevels?.();
              if (Array.isArray(levels) && levels.length > 0) {
                setAvailableQualities(levels);
              }
              const q = ev.target.getPlaybackQuality?.();
              if (q) setSelectedQuality(q);
              if (typeof ev.target.isMuted === 'function') {
                setIsMuted(ev.target.isMuted());
              }
            } catch {
              // ignore
            }

            applyCaptionsState(ev.target, captionsEnabledRef.current, true);
          },
          onApiChange: (ev) => {
            if (!active) return;
            const nowMs = Date.now();
            if (nowMs - lastCaptionApiSyncAtRef.current < 350) return;
            lastCaptionApiSyncAtRef.current = nowMs;
            applyCaptionsState(ev.target, captionsEnabledRef.current, false);
          },
          onStateChange: (ev) => {
            if (!active) return;
            const playingState = window.YT?.PlayerState.PLAYING ?? 1;
            const endedState = window.YT?.PlayerState.ENDED ?? 0;

            if (ev.data === playingState) {
              setIsPlaying(true);
              const cur = ev.target.getCurrentTime();
              if (Math.abs(cur - authorizedPosRef.current) > 4.5) {
                const nowMs = Date.now();
                if (nowMs - lastSeekCorrectionAtRef.current > 1500) {
                  lastSeekCorrectionAtRef.current = nowMs;
                  ev.target.seekTo(authorizedPosRef.current, true);
                }
                lastSampleTimeRef.current = authorizedPosRef.current;
              } else {
                if (cur > authorizedPosRef.current && cur - authorizedPosRef.current <= 4.5) {
                  intervalsRef.current.push({ start: authorizedPosRef.current, end: cur });
                  authorizedPosRef.current = cur;
                }
                lastSampleTimeRef.current = cur;
              }

              // Refresh quality levels & enforce 1.0x speed once playback actually begins
              try {
                const levels = ev.target.getAvailableQualityLevels?.();
                if (Array.isArray(levels) && levels.length > 0) {
                  setAvailableQualities(levels);
                }
                const activeQ = ev.target.getPlaybackQuality?.();
                if (activeQ) setSelectedQuality(activeQ);
                if (ev.target.getPlaybackRate?.() !== 1) {
                  ev.target.setPlaybackRate?.(1);
                }
              } catch {
                // ignore
              }

              applyCaptionsState(ev.target, captionsEnabledRef.current, true);
            } else {
              const prevSample = lastSampleTimeRef.current;
              setIsPlaying(false);
              lastSampleTimeRef.current = null;

              if (ev.data === endedState) {
                const playerDur = Math.max(1, Math.round(ev.target.getDuration() || durationRef.current || 1));
                const trackingDur = Math.max(1, durationRef.current || playerDur);
                const completionEnd = Math.max(playerDur, trackingDur);
                const nearEndThreshold = Math.max(0, Math.min(playerDur, trackingDur) - 6);
                const segmentStart = prevSample ?? authorizedPosRef.current;

                if (
                  authorizedPosRef.current >= nearEndThreshold ||
                  segmentStart >= nearEndThreshold
                ) {
                  if (completionEnd > segmentStart) {
                    intervalsRef.current.push({ start: Math.max(0, segmentStart), end: completionEnd });
                  }
                  authorizedPosRef.current = completionEnd;
                }

                const sec = calculateWatchedSeconds(intervalsRef.current, trackingDur);
                const pct = calculateWatchedPercentage(intervalsRef.current, trackingDur);
                setWatchedSeconds(sec);
                setWatchedPercent(pct);
                setCurrentTime(playerDur);
                onTimeUpdateRef.current?.(playerDur);
                onProgressTickRef.current?.(trackingDur, sec, pct);

                if (
                  allowCompletionRef.current &&
                  !isCompletedRef.current &&
                  !autoCompleteAttemptedRef.current &&
                  canCompleteLesson(pct, requiredWatchPercentRef.current)
                ) {
                  autoCompleteAttemptedRef.current = true;
                  void submitLessonCompletion();
                }
              }
            }
          },
          onPlaybackRateChange: (ev) => {
            if (ev.data !== 1) {
              try {
                ev.target.setPlaybackRate?.(1);
              } catch {
                // ignore
              }
            }
          },
          onPlaybackQualityChange: (ev) => {
            if (ev.data) setSelectedQuality(ev.data);
          },
          onError: (ev) => {
            if (!active) return;
            setIsPlaying(false);
            const code = ev.data || 100;
            setVideoErrorCode(code);
            if (
              (code === 100 || code === 101 || code === 150 || code === 152 || code === 153) &&
              unplayableReportedRef.current !== videoId
            ) {
              unplayableReportedRef.current = videoId;
              onVideoUnplayableRef.current?.(code);
            }
          },
        },
      });
      playerRef.current = player;

      pollTimer = window.setInterval(() => {
        const p = playerRef.current;
        if (!p || typeof p.getPlayerState !== 'function') return;

        try {
          if (p.getPlaybackRate?.() !== 1) {
            p.setPlaybackRate?.(1);
          }
        } catch {
          // ignore
        }

        const state = p.getPlayerState();
        const total = Math.max(1, Math.round(p.getDuration() || durationRef.current || 1));
        const trackingDur = Math.max(1, durationRef.current || total);
        setEffectiveDuration((prev) => (prev !== total ? total : prev));

        if (state === (window.YT?.PlayerState.PLAYING ?? 1)) {
          const current = p.getCurrentTime();
          // Strictly prevent seeking / timing manipulation (with cooldown so buffering settles)
          if (Math.abs(current - authorizedPosRef.current) > 4.5) {
            const nowMs = Date.now();
            if (nowMs - lastSeekCorrectionAtRef.current > 1500) {
              lastSeekCorrectionAtRef.current = nowMs;
              p.seekTo(authorizedPosRef.current, true);
            }
            lastSampleTimeRef.current = authorizedPosRef.current;
            return;
          }

          authorizedPosRef.current = current;
          setCurrentTime(current);
          onTimeUpdateRef.current?.(current);

          const prev = lastSampleTimeRef.current;
          if (prev !== null && current > prev && current - prev <= 4.5) {
            intervalsRef.current.push({ start: prev, end: current });
            const sec = calculateWatchedSeconds(intervalsRef.current, trackingDur);
            const pct = calculateWatchedPercentage(intervalsRef.current, trackingDur);
            setWatchedSeconds(sec);
            setWatchedPercent(pct);

            const nowMs = Date.now();
            if (nowMs - lastProgressSentAtRef.current >= 4000) {
              lastProgressSentAtRef.current = nowMs;
              onProgressTickRef.current?.(current, sec, pct);
            }
            if (
              allowCompletionRef.current &&
              !isCompletedRef.current &&
              !autoCompleteAttemptedRef.current &&
              pct >= 100 &&
              current >= Math.max(0, trackingDur - 3)
            ) {
              autoCompleteAttemptedRef.current = true;
              void submitLessonCompletion();
            }
          }
          lastSampleTimeRef.current = current;
        }
      }, 500);
      })
      .catch(() => {
        if (!active) return;
        setIsPlaying(false);
        setForceRetry(false);
        setApiLoadFailed(true);
      });

    return () => {
      active = false;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore YT destroy failure
      }
      playerRef.current = null;
    };
  }, [applyCaptionsState, forceRetry, isOnline, retryNonce, submitLessonCompletion, videoId]);

  const togglePlayPause = () => {
    const p = playerRef.current;
    if (!p || videoErrorCode !== null) return;
    setQualityMenuOpen(false);
    try {
      const state = p.getPlayerState();
      if (state === (window.YT?.PlayerState.PLAYING ?? 1)) {
        p.pauseVideo();
      } else {
        p.playVideo();
      }
    } catch {
      // ignore if player still initializing
    }
  };

  const toggleMute = () => {
    const p = playerRef.current;
    if (!p) return;
    try {
      if (isMuted) {
        p.unMute?.();
        setIsMuted(false);
      } else {
        p.mute?.();
        setIsMuted(true);
      }
    } catch {
      // ignore
    }
  };

  const toggleCaptions = () => {
    const next = !captionsEnabled;
    captionsEnabledRef.current = next;
    setCaptionsEnabled(next);
    applyCaptionsState(playerRef.current, next, true);
    if (!next) {
      window.setTimeout(() => {
        if (!captionsEnabledRef.current) {
          applyCaptionsState(playerRef.current, false, true);
        }
      }, 150);
    }
  };

  const handleSelectQuality = (q: string) => {
    setSelectedQuality(q);
    setQualityMenuOpen(false);
    const p = playerRef.current;
    if (!p) return;
    try {
      p.setPlaybackQuality?.(q);
      if (q !== 'auto') {
        p.setPlaybackQualityRange?.(q, q);
      }
    } catch {
      // ignore
    }
  };

  const toggleFullscreen = () => {
    const target = wrapperRef.current;
    if (!target) return;
    if (document.fullscreenElement === target) {
      void document.exitFullscreen?.();
    } else {
      void target.requestFullscreen?.();
    }
  };

  const thresholdMet = isCompleted || canCompleteLesson(watchedPercent, requiredWatchPercent);
  const timelinePct = Math.min(100, Math.max(0, (currentTime / Math.max(1, effectiveDuration)) * 100));
  const showControlsBar = !isPlaying || qualityMenuOpen || controlsVisible;
  const displayDur = Math.max(1, durationSeconds || effectiveDuration);

  return (
    <div className="space-y-4">
      <div
        ref={wrapperRef}
        onMouseMove={() => {
          if (isPlaying && videoErrorCode === null) {
            revealControlsTemporarily(2000);
          }
        }}
        onTouchStart={() => {
          if (isPlaying && videoErrorCode === null) {
            revealControlsTemporarily(2500);
          }
        }}
        onMouseLeave={() => {
          if (isPlaying && !qualityMenuOpen) {
            clearHideTimer();
            setControlsVisible(false);
          }
        }}
        className="relative aspect-video w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-lg select-none"
      >
        {/* Full-bleed YouTube IFrame Mount */}
        <div
          ref={containerRef}
          className="absolute inset-0 w-full h-full [&_iframe]:!w-full [&_iframe]:!h-full [&_iframe]:!block [&_iframe]:!border-0"
        />

        {/* Protective Play/Pause Shield blocking native scrubbing, speed menu & overlays */}
        {(!isOnline && !forceRetry) || apiLoadFailed ? (
          <div className="absolute inset-0 z-20 bg-slate-950/95 text-white flex flex-col items-center justify-center p-4 sm:p-6 text-center space-y-2.5 sm:space-y-3 overflow-y-auto">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-blue-500/15 border border-blue-400/30 flex items-center justify-center text-blue-400 shrink-0">
              <WifiOff className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <h3 className="font-display text-sm sm:text-lg font-bold">
              {t.learning.offlineVideoTitle}
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 max-w-md">{t.learning.offlineVideoHint}</p>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  // Bypass potentially stale desktop navigator.onLine flag and probe YouTube directly
                  setIsOnline(true);
                  setForceRetry(true);
                  setApiLoadFailed(false);
                  setVideoErrorCode(null);
                  setRetryNonce((n) => n + 1);
                }}
                className="h-8 sm:h-9 px-3.5 sm:px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t.learning.retryConnection}</span>
              </button>
            </div>
          </div>
        ) : videoErrorCode === null ? (
          <div
            role="button"
            tabIndex={0}
            aria-label={isPlaying ? t.learning.pauseVideo : t.learning.playVideo}
            onClick={togglePlayPause}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                togglePlayPause();
              }
            }}
            onContextMenu={(e) => e.preventDefault()}
            className="absolute inset-0 z-10 cursor-pointer flex items-center justify-center focus-visible:outline-none"
          >
            {!isPlaying && (
              <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-slate-950/75 hover:bg-blue-600/90 border border-white/25 backdrop-blur-md text-white flex items-center justify-center shadow-2xl transition-all duration-200">
                <Play className="w-6 h-6 sm:w-8 sm:h-8 fill-current ms-1" />
              </div>
            )}
          </div>
        ) : (
          <div className="absolute inset-0 z-20 bg-slate-950/95 text-white flex flex-col items-center justify-center p-4 sm:p-6 text-center space-y-2.5 sm:space-y-3 overflow-y-auto">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-400 shrink-0">
              <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <h3 className="font-display text-sm sm:text-lg font-bold">
              {t.learning.videoErrorTitle}
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 max-w-md">{t.learning.videoErrorHint}</p>
            {onReportIssue && (
              <button
                type="button"
                onClick={onReportIssue}
                className="mt-1 h-8 sm:h-9 px-3.5 sm:px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{t.learning.reportIssue}</span>
              </button>
            )}
          </div>
        )}

        {/* Locked Custom Control Bar: Auto-hides on playback for distraction-free learning */}
        {(isOnline || forceRetry) && !apiLoadFailed && videoErrorCode === null && (
          <div
            onClick={(e) => e.stopPropagation()}
            onMouseMove={(e) => {
              e.stopPropagation();
              if (isPlaying) revealControlsTemporarily(2500);
            }}
            className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-slate-950/95 via-slate-950/80 to-transparent pt-5 pb-2 px-2.5 sm:pt-8 sm:pb-3 sm:px-4 space-y-1.5 sm:space-y-2 transition-all duration-300 ${
              showControlsBar
                ? 'opacity-100 translate-y-0'
                : 'opacity-0 translate-y-2 pointer-events-none'
            }`}
          >
            {/* Read-only playback progress track (no seeking allowed) */}
            <div
              className="w-full h-1 sm:h-1.5 rounded-full bg-white/20 overflow-hidden pointer-events-none"
              aria-hidden="true"
            >
              <div
                className="h-full bg-blue-500 transition-[width] duration-300"
                style={{ width: `${timelinePct}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-white">
              {/* Left: Play/Pause + Volume + Time + Speed/Seek Lock label */}
              <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={isPlaying ? t.learning.pauseVideo : t.learning.playVideo}
                  className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg bg-white/15 hover:bg-white/25 inline-flex items-center justify-center transition-colors shrink-0"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  ) : (
                    <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? t.learning.unmuteAudio : t.learning.muteAudio}
                  className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center transition-colors shrink-0"
                >
                  {isMuted ? (
                    <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  )}
                </button>

                <span className="font-mono tabular-nums text-[11px] sm:text-xs text-slate-200 whitespace-nowrap">
                  {formatDuration(Math.floor(currentTime))} / {formatDuration(effectiveDuration)}
                </span>

                <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-slate-300/90 whitespace-nowrap">
                  <Lock className="w-3 h-3 text-slate-300" />
                  <span>{t.learning.speedLockedNotice}</span>
                </span>
              </div>

              {/* Right: Subtitles Toggle + Quality Menu + Focus/Fullscreen */}
              <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={toggleCaptions}
                  aria-pressed={captionsEnabled}
                  aria-label={captionsEnabled ? t.learning.subtitlesOn : t.learning.subtitlesOff}
                  className={`h-7 px-2 sm:h-8 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap ${
                    captionsEnabled
                      ? 'bg-blue-600 text-white'
                      : 'bg-white/10 hover:bg-white/20 text-slate-200'
                  }`}
                >
                  <Captions className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">
                    {captionsEnabled ? t.learning.subtitlesOn : t.learning.subtitlesOff}
                  </span>
                  <span className="sm:hidden">{captionsEnabled ? 'ON' : 'OFF'}</span>
                </button>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setQualityMenuOpen((prev) => !prev)}
                    aria-expanded={qualityMenuOpen}
                    className="h-7 px-2 sm:h-8 sm:px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] sm:text-xs font-semibold text-slate-200 inline-flex items-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">{t.learning.qualityLabel}:</span>
                    <span className="font-mono">{formatQualityLabel(selectedQuality)}</span>
                  </button>

                  {qualityMenuOpen && (
                    <div className="absolute bottom-9 sm:bottom-10 end-0 w-36 max-h-40 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900/95 backdrop-blur-md shadow-xl p-1.5 space-y-0.5 z-30">
                      {(availableQualities.length > 0 ? availableQualities : FALLBACK_QUALITIES).map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => handleSelectQuality(q)}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-start text-xs font-medium flex items-center justify-between transition-colors ${
                            selectedQuality === q
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <span>{formatQualityLabel(q)}</span>
                          {selectedQuality === q && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {onToggleFocusMode && (
                  <button
                    type="button"
                    onClick={onToggleFocusMode}
                    title={isFocusMode ? t.learning.exitFocusMode : t.learning.focusMode}
                    aria-pressed={isFocusMode}
                    className={`inline-flex h-7 px-2 sm:h-8 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-semibold items-center gap-1 transition-colors whitespace-nowrap ${
                      isFocusMode
                        ? 'bg-blue-600 text-white'
                        : 'bg-white/10 hover:bg-white/20 text-slate-200'
                    }`}
                  >
                    {isFocusMode ? (
                      <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="hidden sm:inline">
                      {isFocusMode ? t.learning.exitFocusMode : t.learning.focusMode}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label={t.desktop.fullscreen}
                  className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center transition-colors shrink-0"
                >
                  {isFullscreen ? (
                    <Minimize className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  ) : (
                    <Maximize className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {allowCompletion && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{t.learning.watchProgressLabel}</span>
              </span>
              <span className="font-mono tabular-nums text-[11px] sm:text-xs text-slate-600 dark:text-slate-300">
                {watchedPercent}% ({formatDuration(watchedSeconds)} / {formatDuration(displayDur)}) ·{' '}
                {t.learning.requiredToComplete}: {requiredWatchPercent}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  thresholdMet ? 'bg-emerald-600' : 'bg-blue-600'
                }`}
                style={{ width: `${Math.min(100, watchedPercent)}%` }}
              />
            </div>
            {error && <p className="text-xs text-red-600 dark:text-red-400 pt-1">{error}</p>}
          </div>

          <button
            type="button"
            disabled={!thresholdMet || isCompleted || submitting}
            onClick={() => void submitLessonCompletion()}
            className={`w-full sm:w-auto h-10 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              isCompleted
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : thresholdMet
                ? 'bg-blue-600 hover:bg-blue-700 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
            }`}
          >
            {isCompleted ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>{t.learning.completedLesson}</span>
              </>
            ) : thresholdMet ? (
              <>
                <Sparkles className="w-4 h-4" />
                <span>{submitting ? t.common.loading : t.learning.markCompleted}</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>
                  <Play className="w-3 h-3 inline me-1" />
                  {requiredWatchPercent}%
                </span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
