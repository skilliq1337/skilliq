import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Eye,
  Lock,
  MessageSquare,
  Play,
  RotateCcw,
  Search,
  ThumbsUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { usePublicYouTubeStats } from '../../hooks/usePublicYouTubeStats.ts';
import { isProjectCourse } from '../../shared/learning.ts';
import { formatDuration } from '../../shared/youtube.ts';
import { openSafeExternalUrl } from '../../lib/desktopBridge.ts';
import { apiRequestJson } from '../../lib/apiClient.ts';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import { CourseCard } from './CourseCard.tsx';
import { PaginationControls } from '../common/PaginationControls.tsx';
import type { Course, CreatorChannel, Masterclass } from '../../shared/types.ts';

const CREATOR_PAGE_SIZE = 12;

type CreatorContentTab = 'all' | 'courses' | 'projects' | 'masterclasses';
type CreatorSortKey = 'recent' | 'popular' | 'duration';

type CreatorFeedItem =
  | {
      kind: 'course' | 'project';
      id: string;
      title: string;
      description: string;
      categoryName: string;
      durationSeconds: number;
      createdAt: string;
      popularityScore: number;
      course: Course;
    }
  | {
      kind: 'masterclass';
      id: string;
      title: string;
      description: string;
      categoryName: string;
      durationSeconds: number;
      createdAt: string;
      popularityScore: number;
      masterclass: Masterclass;
    };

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

function formatTotalHours(totalSeconds: number): string {
  if (!totalSeconds || totalSeconds <= 0) return '0h';
  const hours = totalSeconds / 3600;
  if (hours >= 10) return `${Math.round(hours)}h`;
  return `${hours.toFixed(1)}h`;
}

export interface CreatorProfileViewProps {
  channelId: string;
  onBack: () => void;
  onOpenCourse: (courseId: string) => void;
  onOpenMasterclass: (masterclassId: string) => void;
}

export function CreatorProfileView({
  channelId,
  onBack,
  onOpenCourse,
  onOpenMasterclass,
}: CreatorProfileViewProps) {
  const { t } = useI18n();
  const { firebaseUser } = useAuth();
  const { creators, courses, masterclasses, courseProgress, bookmarks, toggleBookmark } =
    usePlatform();

  const [activeTab, setActiveTab] = useState<CreatorContentTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<CreatorSortKey>('recent');
  const [currentPage, setCurrentPage] = useState(1);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [cardAvatarFailed, setCardAvatarFailed] = useState(false);
  const [syncedCreator, setSyncedCreator] = useState<CreatorChannel | null>(null);
  const [bioExpanded, setBioExpanded] = useState(false);
  const contentTopRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveTab('all');
    setSearchQuery('');
    setSortBy('recent');
    setCurrentPage(1);
    setAvatarFailed(false);
    setBannerFailed(false);
    setCardAvatarFailed(false);
    setSyncedCreator(null);
    setBioExpanded(false);
  }, [channelId]);

  useEffect(() => {
    if (!channelId) return;
    let cancelled = false;
    void apiRequestJson<{ updated?: boolean; channel?: CreatorChannel | null }>(
      `/api/youtube/sync-creator/${encodeURIComponent(channelId)}`,
      { method: 'POST' }
    )
      .then((res) => {
        if (!cancelled && res?.channel) {
          setSyncedCreator(res.channel);
        }
      })
      .catch(() => {
        // Non-blocking fallback to Firestore/live stats cache
      });
    return () => {
      cancelled = true;
    };
  }, [channelId]);

  const creator = useMemo(
    () => creators.find((c) => c.channelId === channelId) || null,
    [creators, channelId]
  );

  const creatorCourses = useMemo(
    () => courses.filter((c) => c.channelId === channelId && c.status === 'published'),
    [courses, channelId]
  );

  const creatorRegularCourses = useMemo(
    () => creatorCourses.filter((c) => !isProjectCourse(c)),
    [creatorCourses]
  );

  const creatorProjects = useMemo(
    () => creatorCourses.filter((c) => isProjectCourse(c)),
    [creatorCourses]
  );

  const creatorMasterclasses = useMemo(
    () => masterclasses.filter((m) => m.channelId === channelId && m.status === 'published'),
    [masterclasses, channelId]
  );

  const liveChannelStats = usePublicYouTubeStats({
    channelIds: channelId ? [channelId] : [],
    enabled: Boolean(channelId),
  });
  const liveCreator = syncedCreator || liveChannelStats.channels?.[channelId] || creator;

  useEffect(() => {
    setBannerFailed(false);
  }, [liveCreator?.bannerUrl]);

  useEffect(() => {
    setAvatarFailed(false);
    setCardAvatarFailed(false);
  }, [liveCreator?.thumbnailUrl]);

  const displayName =
    liveCreator?.channelName ||
    creatorCourses[0]?.channelName ||
    creatorMasterclasses[0]?.channelName ||
    channelId;

  const subscriberLabel = liveCreator
    ? liveCreator.subscriberCountHidden || liveCreator.subscriberCount === null
      ? t.common.hiddenByCreator
      : formatCompactMetric(liveCreator.subscriberCount)
    : t.common.unavailable;

  const compactCardSubscriberLabel = liveCreator
    ? liveCreator.subscriberCountHidden || liveCreator.subscriberCount === null
      ? null
      : formatCompactMetric(liveCreator.subscriberCount)
    : null;

  const totalLessons = useMemo(
    () =>
      creatorCourses.reduce((sum, c) => sum + (c.lessonCount || 0), 0) +
      creatorMasterclasses.length,
    [creatorCourses, creatorMasterclasses]
  );

  const totalDurationSeconds = useMemo(
    () =>
      creatorCourses.reduce((sum, c) => sum + (c.totalDurationSeconds || 0), 0) +
      creatorMasterclasses.reduce((sum, m) => sum + (m.durationSeconds || 0), 0),
    [creatorCourses, creatorMasterclasses]
  );

  const allItems = useMemo<CreatorFeedItem[]>(() => {
    const courseEntries: CreatorFeedItem[] = creatorCourses.map((course) => ({
      kind: isProjectCourse(course) ? 'project' : 'course',
      id: `course:${course.id}`,
      title: course.title,
      description: course.description || '',
      categoryName: course.categoryName || '',
      durationSeconds: course.totalDurationSeconds || 0,
      createdAt: course.updatedAt || course.createdAt || '',
      popularityScore: course.enrollmentCount || course.lessonCount || 0,
      course,
    }));

    const masterclassEntries: CreatorFeedItem[] = creatorMasterclasses.map((mc) => ({
      kind: 'masterclass',
      id: `mc:${mc.id}`,
      title: mc.title,
      description: mc.description || '',
      categoryName: mc.categoryName || '',
      durationSeconds: mc.durationSeconds || 0,
      createdAt: mc.updatedAt || mc.createdAt || '',
      popularityScore: mc.viewCount || mc.likeCount || 0,
      masterclass: mc,
    }));

    return [...courseEntries, ...masterclassEntries];
  }, [creatorCourses, creatorMasterclasses]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allItems.filter((item) => {
      if (activeTab === 'courses' && item.kind !== 'course') return false;
      if (activeTab === 'projects' && item.kind !== 'project') return false;
      if (activeTab === 'masterclasses' && item.kind !== 'masterclass') return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.categoryName.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });

    return list.sort((a, b) => {
      if (sortBy === 'popular') {
        return b.popularityScore - a.popularityScore;
      }
      if (sortBy === 'duration') {
        return b.durationSeconds - a.durationSeconds;
      }
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [allItems, activeTab, searchQuery, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / CREATOR_PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery, sortBy]);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * CREATOR_PAGE_SIZE;
    return filteredItems.slice(start, start + CREATOR_PAGE_SIZE);
  }, [filteredItems, safePage]);

  // Fetch real YouTube engagement stats (views, likes, comments) for all visible items on the page
  const visiblePlaylistIds = useMemo(
    () =>
      paginatedItems
        .filter((i): i is Extract<CreatorFeedItem, { kind: 'course' | 'project' }> => i.kind !== 'masterclass')
        .map((i) => i.course.playlistId)
        .filter(Boolean),
    [paginatedItems]
  );

  const visibleVideoIds = useMemo(
    () =>
      paginatedItems
        .filter((i): i is Extract<CreatorFeedItem, { kind: 'masterclass' }> => i.kind === 'masterclass')
        .map((i) => i.masterclass.videoId)
        .filter(Boolean),
    [paginatedItems]
  );

  const publicStats = usePublicYouTubeStats({
    playlistIds: visiblePlaylistIds,
    videoIds: visibleVideoIds,
    enabled: visiblePlaylistIds.length > 0 || visibleVideoIds.length > 0,
  });

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    contentTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const tabOptions = useMemo(() => {
    const tabs: Array<{ id: CreatorContentTab; label: string; count: number }> = [
      { id: 'all', label: t.common.all, count: allItems.length },
    ];
    if (creatorRegularCourses.length > 0) {
      tabs.push({ id: 'courses', label: t.nav.courses, count: creatorRegularCourses.length });
    }
    if (creatorProjects.length > 0) {
      tabs.push({ id: 'projects', label: t.nav.projects, count: creatorProjects.length });
    }
    if (creatorMasterclasses.length > 0) {
      tabs.push({
        id: 'masterclasses',
        label: t.nav.masterclasses,
        count: creatorMasterclasses.length,
      });
    }
    return tabs;
  }, [allItems.length, creatorRegularCourses.length, creatorProjects.length, creatorMasterclasses.length, t]);

  const descriptionText = liveCreator?.description?.trim() || '';
  const hasLongDescription = descriptionText.length > 180;
  const hasActiveFilters = searchQuery.trim().length > 0 || activeTab !== 'all' || sortBy !== 'recent';

  const resetFilters = () => {
    setSearchQuery('');
    setActiveTab('all');
    setSortBy('recent');
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8">
      {/* Back navigation */}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        <span>{t.common.back}</span>
      </button>

      {/* Modern Creator Hero Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {/* YouTube channel banner with graceful editorial gradient fallback */}
        <div className="relative h-28 sm:h-40 md:h-48 lg:h-52 bg-gradient-to-r from-slate-100 via-blue-50/70 to-slate-100 dark:from-slate-800/80 dark:via-slate-800/40 dark:to-slate-900 border-b border-slate-100 dark:border-slate-800/80 overflow-hidden">
          {!bannerFailed && liveCreator?.bannerUrl && (
            <>
              <img
                src={resolveAssetUrl(liveCreator.bannerUrl)}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                onError={() => setBannerFailed(true)}
                className="w-full h-full object-cover object-center"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-slate-950/35 to-transparent" />
            </>
          )}
        </div>

        <div className="px-4 sm:px-6 lg:px-8 pb-5 sm:pb-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5 pt-0">
            {/* Avatar + Name */}
            <div className="flex flex-col sm:flex-row sm:items-start gap-4 min-w-0">
              <div className="-mt-10 sm:-mt-12 w-20 h-20 sm:w-24 sm:h-24 rounded-full ring-4 ring-white dark:ring-slate-900 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0 flex items-center justify-center relative z-10">
                {!avatarFailed && liveCreator?.thumbnailUrl ? (
                  <img
                    src={resolveAssetUrl(liveCreator.thumbnailUrl)}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-display text-2xl sm:text-3xl font-bold text-slate-600 dark:text-slate-300">
                    {displayName.charAt(0).toUpperCase()}
                  </span>
                )}
              </div>

              <div className="space-y-1 min-w-0 sm:pt-3">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <UserCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>{t.learning.originalCreator}</span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-50 tracking-tight flex items-center gap-2 flex-wrap">
                  <span className="break-words">{displayName}</span>
                  <BadgeCheck
                    className="w-5 h-5 sm:w-6 sm:h-6 text-blue-500 shrink-0"
                    aria-label={t.learning.verifiedCreator}
                  />
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 font-medium">
                    {liveCreator &&
                    !liveCreator.subscriberCountHidden &&
                    liveCreator.subscriberCount !== null
                      ? `${subscriberLabel} ${t.learning.subscribersLabel}`
                      : subscriberLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono truncate max-w-[220px] sm:max-w-none">
                    {liveCreator?.customUrl || channelId}
                  </span>
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0 lg:pt-3">
              <button
                type="button"
                onClick={() =>
                  void openSafeExternalUrl(
                    `https://www.youtube.com/channel/${encodeURIComponent(channelId)}?sub_confirmation=1`
                  )
                }
                className="flex-1 sm:flex-none h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <YouTubePlayIcon className="w-4 h-4 shrink-0" />
                <span>{t.learning.subscribeOnYouTube}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void openSafeExternalUrl(
                    liveCreator?.channelUrl ||
                      `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`
                  )
                }
                className="flex-1 sm:flex-none h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>{t.common.openInYouTube}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          </div>

          {/* Bio description with clickable URLs */}
          {descriptionText && (
            <div className="mt-4 max-w-3xl">
              <p
                className={`text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line ${
                  !bioExpanded && hasLongDescription ? 'line-clamp-2 sm:line-clamp-3' : ''
                }`}
              >
                {descriptionText.split(/(https?:\/\/[^\s]+)/g).map((part, idx) =>
                  /^https?:\/\/[^\s]+$/.test(part) ? (
                    <button
                      key={`url-${idx}`}
                      type="button"
                      onClick={() => void openSafeExternalUrl(part)}
                      className="text-blue-600 dark:text-blue-400 hover:underline break-all cursor-pointer"
                    >
                      {part}
                    </button>
                  ) : (
                    <React.Fragment key={`txt-${idx}`}>{part}</React.Fragment>
                  )
                )}
              </p>
              {hasLongDescription && (
                <button
                  type="button"
                  onClick={() => setBioExpanded((prev) => !prev)}
                  aria-expanded={bioExpanded}
                  aria-label={bioExpanded ? t.common.close : t.learning.originalCreator}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {bioExpanded ? (
                    <>
                      <span>{t.common.close}</span>
                      <ChevronUp className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      <span>…</span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {/* Unboxed KPI Strip (hairline divider, no nested boxes) */}
          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6">
            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 capitalize">
                {t.learning.subscribersLabel}
              </p>
              <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                {subscriberLabel}
              </p>
            </div>

            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t.nav.courses} &amp; {t.nav.projects}
              </p>
              <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                {creatorCourses.length}
                {creatorProjects.length > 0 && (
                  <span className="ms-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                    ({creatorRegularCourses.length} · {creatorProjects.length})
                  </span>
                )}
              </p>
            </div>

            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t.nav.masterclasses}
              </p>
              <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                {creatorMasterclasses.length}
              </p>
            </div>

            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t.common.lessons}
              </p>
              <p className="font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                {totalLessons}
                <span className="ms-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                  · {formatTotalHours(totalDurationSeconds)}
                </span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Filter Toolbar + Content Grid */}
      <div ref={contentTopRef} className="space-y-5 scroll-mt-20">
        {allItems.length > 0 && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            {/* Segmented Content Tabs */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 overflow-x-auto max-w-full">
              {tabOptions.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`font-mono tabular-nums text-[11px] ${
                        isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search + Sort */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1 sm:w-56 md:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.common.searchPlaceholder}
                  className="w-full h-9 ps-9 pe-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as CreatorSortKey)}
                aria-label={t.learning.sortOrder}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 cursor-pointer"
              >
                <option value="recent">{t.learning.sortRecent}</option>
                <option value="popular">{t.learning.sortPopular}</option>
                <option value="duration">{t.learning.sortDuration}</option>
              </select>
            </div>
          </div>
        )}

        {/* Content Results Header */}
        {allItems.length > 0 && (
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
              {filteredItems.length} / {allItems.length} {t.learning.matchingResults}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.learning.clearFilters}</span>
              </button>
            )}
          </div>
        )}

        {/* Grid / Empty States */}
        {allItems.length === 0 ? (
          <div className="py-16 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900/50">
            <BookOpen className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm text-slate-500 dark:text-slate-400">{t.common.noResults}</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-14 text-center space-y-3 border-t border-slate-200/80 dark:border-slate-800">
            <p className="text-sm text-slate-500 dark:text-slate-400">{t.common.noResults}</p>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.learning.clearFilters}</span>
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5">
              {paginatedItems.map((item) => {
                if (item.kind !== 'masterclass') {
                  const course = item.course;
                  const cp = firebaseUser
                    ? courseProgress.find((p) => p.courseId === course.id)
                    : undefined;
                  const isBookmarked = bookmarks.some(
                    (b) => b.itemType === 'course' && b.itemId === course.id
                  );
                  const stats = publicStats.playlists[course.playlistId];

                  return (
                    <CourseCard
                      key={item.id}
                      course={course}
                      creator={liveCreator}
                      stats={stats}
                      progressPercent={firebaseUser ? cp?.progressPercent : undefined}
                      isBookmarked={isBookmarked}
                      onOpenCourse={onOpenCourse}
                      onToggleBookmark={
                        firebaseUser ? (cid) => void toggleBookmark('course', cid) : undefined
                      }
                    />
                  );
                }

                const mc = item.masterclass;
                const isBookmarked = bookmarks.some(
                  (b) => b.itemType === 'masterclass' && b.itemId === mc.id
                );
                const stats = publicStats.videos[mc.videoId];
                const views = stats?.viewCount ?? mc.viewCount;
                const likes = stats?.likeCount ?? mc.likeCount;
                const comments = stats?.commentCount ?? mc.commentCount;

                return (
                  <article
                    key={item.id}
                    className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col transition-all duration-200 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-sm"
                  >
                    <div className="relative aspect-video bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onOpenMasterclass(mc.id)}
                        aria-label={mc.title}
                        className="block w-full h-full cursor-pointer text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                      >
                        <img
                          src={resolveAssetUrl(
                            mc.thumbnailUrl ||
                              '/src/assets/images/masterclass_cover_architecture_1796138655318.jpg'
                          )}
                          alt={mc.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      </button>

                      <div className="pointer-events-none absolute bottom-2 end-2 px-2 py-0.5 rounded-md bg-slate-950/75 text-white text-[11px] font-mono tabular-nums inline-flex items-center gap-1 backdrop-blur-xs">
                        <Clock className="w-3 h-3 opacity-80" />
                        <span>{formatDuration(mc.durationSeconds)}</span>
                      </div>

                      {firebaseUser && (
                        <button
                          type="button"
                          onClick={() => void toggleBookmark('masterclass', mc.id)}
                          aria-label={t.nav.bookmarks}
                          className="absolute top-2.5 end-2.5 w-8 h-8 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:text-blue-600 transition-colors cursor-pointer"
                        >
                          <Bookmark
                            className={`w-4 h-4 ${isBookmarked ? 'fill-blue-600 text-blue-600' : ''}`}
                          />
                        </button>
                      )}
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-2">
                        <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="truncate max-w-[150px]">{mc.categoryName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="uppercase font-mono">{mc.language}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-blue-600 dark:text-blue-400 font-medium">
                            {t.nav.masterclasses}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenMasterclass(mc.id)}
                          className="text-start block w-full cursor-pointer"
                        >
                          <h3 className="font-display text-[15px] font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            {mc.title}
                          </h3>
                        </button>

                        {/* Creator row with real avatar, verified badge & subscriber count */}
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                            {!cardAvatarFailed && liveCreator?.thumbnailUrl ? (
                              <img
                                src={resolveAssetUrl(liveCreator.thumbnailUrl)}
                                alt={displayName}
                                referrerPolicy="no-referrer"
                                onError={() => setCardAvatarFailed(true)}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              displayName.charAt(0).toUpperCase()
                            )}
                          </span>
                          <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                            {displayName}
                          </span>
                          <BadgeCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />

                          {compactCardSubscriberLabel && (
                            <span
                              className="ms-auto inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0"
                              title={t.learning.subscribersLabel}
                            >
                              <Users className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{compactCardSubscriberLabel}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
                        <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1 truncate" title={t.learning.views}>
                            <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{formatCompactMetric(views)}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 truncate" title={t.learning.likes}>
                            <ThumbsUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{formatCompactMetric(likes)}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 truncate" title={t.learning.comments}>
                            <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{formatCompactMetric(comments)}</span>
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenMasterclass(mc.id)}
                          className="w-full h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          {firebaseUser ? (
                            <Play className="w-3.5 h-3.5" />
                          ) : (
                            <Lock className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {firebaseUser ? t.learning.startCourse : t.learning.signInToLearn}
                          </span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            <PaginationControls
              currentPage={safePage}
              totalItems={filteredItems.length}
              pageSize={CREATOR_PAGE_SIZE}
              onPageChange={handlePageChange}
            />
          </>
        )}
      </div>
    </div>
  );
}
