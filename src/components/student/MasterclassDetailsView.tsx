import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  Clock,
  Eye,
  Flag,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Play,
  PlayCircle,
  ThumbsUp,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { formatDuration } from '../../shared/youtube.ts';
import {
  enterDesktopFullscreen,
  exitDesktopFullscreen,
  openSafeExternalUrl,
} from '../../lib/desktopBridge.ts';
import { apiRequestJson } from '../../lib/apiClient.ts';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import { validateDesktopRuntimeConfig } from '../../lib/runtimeConfig.ts';
import { YouTubeLearningPlayer } from '../player/YouTubeLearningPlayer.tsx';
import { ReportIssueModal } from '../player/ReportIssueModal.tsx';
import type { YouTubeVideoDetailsResponse } from '../../shared/types.ts';

function YouTubePlayIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#FF0000"
        d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"
      />
      <path fill="#FFFFFF" d="m9.545 15.568 6.273-3.568-6.273-3.568v7.136z" />
    </svg>
  );
}

function formatCompactMetric(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value
  );
}

interface MasterclassDetailsViewProps {
  masterclassId: string;
  onBack: () => void;
  onOpenMasterclass: (masterclassId: string) => void;
  onOpenCreator: (channelId: string) => void;
  onRequireLogin?: () => void;
}

export function MasterclassDetailsView({
  masterclassId,
  onBack,
  onOpenMasterclass,
  onOpenCreator,
  onRequireLogin,
}: MasterclassDetailsViewProps) {
  const { t } = useI18n();
  const { firebaseUser } = useAuth();
  const {
    masterclasses,
    creators,
    bookmarks,
    toggleBookmark,
    recordMasterclassStudyTick,
    isLoadingCatalog,
  } = usePlatform();

  const [details, setDetails] = useState<YouTubeVideoDetailsResponse | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const lastWatchedRef = useRef<{ id: string; seconds: number }>({ id: '', seconds: 0 });
  const enteredFullscreenRef = useRef(false);
  const fullscreenActiveRef = useRef(false);

  const mc = masterclasses.find((m) => m.id === masterclassId && m.status === 'published');
  const creator = mc
    ? details?.channel || creators.find((c) => c.channelId === mc.channelId) || null
    : null;
  const isBookmarked = mc
    ? bookmarks.some((b) => b.itemType === 'masterclass' && b.itemId === mc.id)
    : false;

  const setFocusState = (next: boolean) => {
    setFocusMode(next);
    if (next) {
      if (!document.fullscreenElement) {
        enteredFullscreenRef.current = true;
        fullscreenActiveRef.current = false;
      }
      void enterDesktopFullscreen();
    } else if (enteredFullscreenRef.current) {
      enteredFullscreenRef.current = false;
      fullscreenActiveRef.current = false;
      void exitDesktopFullscreen();
    }
  };

  useEffect(() => {
    lastWatchedRef.current = { id: masterclassId, seconds: 0 };
  }, [masterclassId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && focusMode) {
        setFocusState(false);
      }
    };
    const onFullscreenChange = () => {
      if (document.fullscreenElement) {
        if (enteredFullscreenRef.current) {
          fullscreenActiveRef.current = true;
        }
      } else if (focusMode && enteredFullscreenRef.current && fullscreenActiveRef.current) {
        enteredFullscreenRef.current = false;
        fullscreenActiveRef.current = false;
        setFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [focusMode]);

  useEffect(() => {
    return () => {
      if (enteredFullscreenRef.current) {
        enteredFullscreenRef.current = false;
        fullscreenActiveRef.current = false;
        void exitDesktopFullscreen();
      }
    };
  }, []);

  useEffect(() => {
    if (!mc?.videoId) {
      setDetails(null);
      return;
    }
    let active = true;
    setDetailsLoading(true);
    void apiRequestJson<YouTubeVideoDetailsResponse>(
      `/api/youtube/video-details/${encodeURIComponent(mc.videoId)}`
    )
      .then((data) => {
        if (active && data) setDetails(data);
      })
      .catch(() => {
        if (active) setDetails(null);
      })
      .finally(() => {
        if (active) setDetailsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mc?.videoId]);

  const relatedMasterclasses = useMemo(() => {
    if (!mc) return [];
    const others = masterclasses.filter((m) => m.status === 'published' && m.id !== mc.id);
    const sameCategory = others.filter((m) => m.categoryId === mc.categoryId);
    const rest = others.filter((m) => m.categoryId !== mc.categoryId);
    return [...sameCategory, ...rest].slice(0, 6);
  }, [masterclasses, mc]);

  if (!mc) {
    if (isLoadingCatalog) {
      return (
        <div className="w-full max-w-[1440px] mx-auto space-y-6">
          <div className="h-8 w-40 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="aspect-video w-full rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        </div>
      );
    }
    return (
      <div className="w-full max-w-[1440px] mx-auto space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{t.common.back}</span>
        </button>
        <p className="text-sm text-slate-500">{t.common.noResults}</p>
      </div>
    );
  }

  const displayTitle = details?.title || mc.title;
  const displayDescription = details?.description ?? mc.description;
  const displayThumbnail = details?.thumbnailUrl || mc.thumbnailUrl;
  const displayDurationSeconds = details?.durationSeconds || mc.durationSeconds;
  const displayViews = details?.stats.viewCount ?? mc.viewCount;
  const displayLikes = details?.stats.likeCount ?? mc.likeCount;
  const displayCommentsCount = details?.stats.commentCount ?? mc.commentCount;
  const comments = details?.comments || [];
  const subscriberText = creator
    ? creator.subscriberCountHidden || creator.subscriberCount === null
      ? t.common.hiddenByCreator
      : `${formatCompactMetric(creator.subscriberCount)} ${t.learning.subscribersLabel}`
    : t.learning.originalCreator;

  return (
    <div
      className={
        focusMode
          ? 'fixed inset-0 z-50 overflow-y-auto bg-slate-50 dark:bg-[#0B1120] px-3.5 sm:px-6 lg:px-10 py-4 sm:py-6'
          : 'w-full max-w-[1440px] mx-auto space-y-6 pb-8'
      }
    >
      <div className={focusMode ? 'max-w-7xl mx-auto space-y-5' : 'space-y-6'}>
        {/* Top Navigation & Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (focusMode) setFocusState(false);
              onBack();
            }}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            <span>{t.nav.masterclasses}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {firebaseUser && (
              <button
                type="button"
                onClick={() => void toggleBookmark('masterclass', mc.id)}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
              >
                <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-blue-600 text-blue-600' : ''}`} />
                <span>{t.nav.bookmarks}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setFocusState(!focusMode)}
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                focusMode
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {focusMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{focusMode ? t.learning.exitFocusMode : t.learning.focusMode}</span>
            </button>
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:text-amber-600 transition-colors cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>{t.learning.reportIssue}</span>
            </button>
          </div>
        </div>

        {/* Main Split Layout: Player + Details on left, More Masterclasses on right */}
        <div className={focusMode ? 'space-y-5' : 'grid lg:grid-cols-12 gap-6 items-start'}>
          <div className={focusMode ? 'space-y-5' : 'lg:col-span-8 min-w-0 space-y-5'}>
            {/* Embedded Player or Guest Preview */}
            {firebaseUser ? (
              !validateDesktopRuntimeConfig().readyForLearningSession ? (
                <div className="aspect-video w-full rounded-2xl border border-red-200 dark:border-red-900/70 bg-slate-950 text-white flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <AlertCircle className="w-10 h-10 text-red-400" />
                  <h2 className="font-display text-lg font-semibold">Desktop Configuration Error</h2>
                  <p className="text-sm text-slate-300 max-w-lg">
                    {validateDesktopRuntimeConfig().blockingError}
                  </p>
                </div>
              ) : (
                <YouTubeLearningPlayer
                  key={mc.id}
                  videoId={mc.videoId}
                  durationSeconds={displayDurationSeconds}
                  initialPositionSeconds={0}
                  requiredWatchPercent={100}
                  isCompleted={false}
                  allowCompletion={false}
                  isFocusMode={focusMode}
                  onToggleFocusMode={() => setFocusState(!focusMode)}
                  onReportIssue={() => setReportOpen(true)}
                  onProgressTick={(_pos, watchedSeconds) => {
                    const prev =
                      lastWatchedRef.current.id === mc.id ? lastWatchedRef.current.seconds : 0;
                    const delta = Math.max(0, Math.floor(watchedSeconds) - prev);
                    if (delta > 0) {
                      lastWatchedRef.current = {
                        id: mc.id,
                        seconds: Math.floor(watchedSeconds),
                      };
                      recordMasterclassStudyTick(mc, delta);
                    }
                  }}
                />
              )
            ) : (
              <div className="relative aspect-video w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 group">
                <img
                  src={resolveAssetUrl(
                    displayThumbnail ||
                      '/src/assets/images/masterclass_cover_architecture_1796138655318.jpg'
                  )}
                  alt={displayTitle}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-80"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent flex flex-col items-center justify-center p-6 text-center gap-4">
                  <button
                    type="button"
                    onClick={() => onRequireLogin?.()}
                    className="h-12 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg transition-colors cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>{t.learning.signInToLearn}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Title, Metadata, Creator & Real Engagement Stats */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="space-y-2">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>{mc.categoryName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="uppercase font-mono">{mc.language}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {formatDuration(displayDurationSeconds)}
                  </span>
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
                  {displayTitle}
                </h1>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onOpenCreator(mc.channelId)}
                  className="flex items-center gap-3 text-start group cursor-pointer min-w-0"
                >
                  <img
                    src={resolveAssetUrl(creator?.thumbnailUrl || displayThumbnail)}
                    alt={creator?.channelName || mc.channelName}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display font-bold text-sm text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate">
                        {creator?.channelName || mc.channelName}
                      </span>
                      <BadgeCheck className="w-4 h-4 text-blue-500 shrink-0" />
                    </div>
                    <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                      {subscriberText}
                      {creator?.customUrl ? ` · ${creator.customUrl}` : ''}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void openSafeExternalUrl(
                      `https://www.youtube.com/channel/${encodeURIComponent(
                        mc.channelId
                      )}?sub_confirmation=1`
                    )
                  }
                  className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors shrink-0 cursor-pointer"
                >
                  <YouTubePlayIcon className="w-4 h-4" />
                  <span>{t.learning.subscribeOnYouTube}</span>
                </button>
              </div>

              {/* Real Engagement Counters (Unboxed Hairline Strip) */}
              <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="space-y-0.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" />
                    <span>{t.learning.views}</span>
                  </p>
                  <p className="font-display font-bold text-lg tabular-nums text-slate-900 dark:text-white">
                    {formatCompactMetric(displayViews)}
                  </p>
                </div>
                <div className="space-y-0.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span>{t.learning.likes}</span>
                  </p>
                  <p className="font-display font-bold text-lg tabular-nums text-slate-900 dark:text-white">
                    {formatCompactMetric(displayLikes)}
                  </p>
                </div>
                <div className="space-y-0.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{t.learning.comments}</span>
                  </p>
                  <p className="font-display font-bold text-lg tabular-nums text-slate-900 dark:text-white">
                    {formatCompactMetric(displayCommentsCount)}
                  </p>
                </div>
              </div>

              {displayDescription && (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {displayDescription}
                  </p>
                </div>
              )}
            </section>

            {/* Real YouTube Comments */}
            {!focusMode && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display font-bold text-base flex items-center gap-2 text-slate-900 dark:text-white">
                    <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>{t.learning.commentsHeading}</span>
                  </h2>
                  <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                    {formatCompactMetric(displayCommentsCount)}
                  </span>
                </div>

                {detailsLoading ? (
                  <div className="space-y-3">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse"
                      />
                    ))}
                  </div>
                ) : comments.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    {t.learning.noCommentsYet}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {comments.map((comment) => (
                      <div
                        key={comment.id}
                        className="py-3.5 first:pt-0 last:pb-0 flex items-start gap-3"
                      >
                        {comment.authorAvatarUrl ? (
                          <img
                            src={comment.authorAvatarUrl}
                            alt={comment.authorName}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover bg-slate-100 dark:bg-slate-800 shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0">
                            {comment.authorName.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {comment.authorName}
                            </span>
                            <span className="text-slate-400 font-mono text-[11px]">
                              {new Date(comment.publishedAt).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
                            {comment.text}
                          </p>
                          {comment.likeCount > 0 && (
                            <div className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500">
                              <ThumbsUp className="w-3 h-3" />
                              <span>{formatCompactMetric(comment.likeCount)}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Right Sidebar: More Masterclasses */}
          {!focusMode && relatedMasterclasses.length > 0 && (
            <aside className="lg:col-span-4 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                  <PlayCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{t.nav.masterclasses}</span>
                </h2>
                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  {relatedMasterclasses.length}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {relatedMasterclasses.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenMasterclass(item.id)}
                    className="w-full p-3.5 flex items-start gap-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer group"
                  >
                    <div className="relative w-28 aspect-video rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0">
                      <img
                        src={resolveAssetUrl(
                          item.thumbnailUrl ||
                            '/src/assets/images/masterclass_cover_architecture_1796138655318.jpg'
                        )}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                      />
                      <span className="absolute bottom-1 end-1 px-1.5 py-0.5 rounded bg-slate-950/80 text-[10px] font-mono tabular-nums text-white">
                        {formatDuration(item.durationSeconds)}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.channelName}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-400 inline-flex items-center gap-1">
                        <Play className="w-2.5 h-2.5" />
                        <span>{formatCompactMetric(item.viewCount)}</span>
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </aside>
          )}
        </div>
      </div>

      <ReportIssueModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        itemType="masterclass"
        courseTitle={mc.title}
        lessonTitle={mc.title}
        videoId={mc.videoId}
        channelId={mc.channelId}
        channelName={creator?.channelName || mc.channelName}
      />
    </div>
  );
}
