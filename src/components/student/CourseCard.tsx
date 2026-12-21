import React, { useState } from 'react';
import {
  BadgeCheck,
  Bookmark,
  BookOpen,
  Clock,
  Eye,
  FolderGit2,
  MessageSquare,
  ThumbsUp,
  Users,
} from 'lucide-react';
import { formatDuration } from '../../shared/youtube.ts';
import { isProjectCourse } from '../../shared/learning.ts';
import { useI18n } from '../../i18n/index.tsx';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import type { Course, CreatorChannel } from '../../shared/types.ts';

function formatCompactMetric(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value
  );
}

interface CourseCardStats {
  viewCount?: number | null;
  likeCount?: number | null;
  commentCount?: number | null;
  lessonCount?: number | null;
}

interface CourseCardProps {
  course: Course;
  creator?: CreatorChannel | null;
  stats?: CourseCardStats | null;
  progressPercent?: number;
  isBookmarked?: boolean;
  onOpenCourse: (courseId: string) => void;
  onOpenCreator?: (channelId: string) => void;
  onToggleBookmark?: (courseId: string) => void;
}

export function CourseCard({
  course,
  creator,
  stats,
  progressPercent,
  isBookmarked,
  onOpenCourse,
  onOpenCreator,
  onToggleBookmark,
}: CourseCardProps) {
  const { t } = useI18n();
  const [imgFailed, setImgFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const isProject = isProjectCourse(course);

  const difficultyLabel =
    course.difficulty === 'beginner'
      ? t.learning.difficultyBeginner
      : course.difficulty === 'intermediate'
      ? t.learning.difficultyIntermediate
      : t.learning.difficultyAdvanced;

  const subscriberLabel = creator
    ? creator.subscriberCountHidden || creator.subscriberCount === null
      ? null
      : formatCompactMetric(creator.subscriberCount)
    : null;

  return (
    <article className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col transition-all duration-200 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-sm">
      <div className="relative aspect-video bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => onOpenCourse(course.id)}
          aria-label={course.title}
          className="w-full h-full block text-start cursor-pointer"
        >
          {!imgFailed && course.thumbnailUrl ? (
            <img
              src={resolveAssetUrl(course.thumbnailUrl)}
              alt={course.title}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-slate-100 dark:bg-slate-800 text-slate-500">
              {isProject ? (
                <FolderGit2 className="w-7 h-7 mb-2 text-slate-400" />
              ) : (
                <BookOpen className="w-7 h-7 mb-2 text-slate-400" />
              )}
              <span className="text-xs font-medium line-clamp-2">{course.title}</span>
            </div>
          )}
        </button>

        {/* Bottom-end duration & lesson scrim */}
        <div className="pointer-events-none absolute bottom-2 end-2 px-2 py-0.5 rounded-md bg-slate-950/75 text-white text-[11px] font-mono tabular-nums inline-flex items-center gap-1.5 backdrop-blur-xs">
          <Clock className="w-3 h-3 opacity-80" />
          <span>{formatDuration(course.totalDurationSeconds)}</span>
        </div>

        {onToggleBookmark && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleBookmark(course.id);
            }}
            aria-label={t.nav.bookmarks}
            className="absolute top-2.5 end-2.5 w-8 h-8 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:text-blue-600 transition-colors cursor-pointer"
          >
            <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-blue-600 text-blue-600' : ''}`} />
          </button>
        )}
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-2">
          {/* Unboxed metadata line per zero-pill design standard */}
          <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate max-w-[140px]">{course.categoryName}</span>
            <span aria-hidden="true">·</span>
            <span>{difficultyLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="uppercase font-mono">{course.language}</span>
            {isProject && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[#D97706] dark:text-[#F59E0B] font-semibold">
                  {t.projects.badgeLabel}
                </span>
              </>
            )}
            {course.isFixture && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-600 dark:text-amber-400 font-medium">
                  {t.common.fixtureBadge}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenCourse(course.id)}
            className="text-start block w-full cursor-pointer"
          >
            <h3 className="font-display text-[15px] font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
              {course.title}
            </h3>
          </button>

          {/* Creator row with avatar, verified badge & real subscriber count */}
          <div className="flex items-center gap-2 min-w-0">
            {onOpenCreator ? (
              <button
                type="button"
                onClick={() => onOpenCreator(course.channelId)}
                className="flex items-center gap-2 min-w-0 text-start group/creator cursor-pointer"
                title={course.channelName}
              >
                <span className="w-6 h-6 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                  {!avatarFailed && creator?.thumbnailUrl ? (
                    <img
                      src={resolveAssetUrl(creator.thumbnailUrl)}
                      alt={course.channelName}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    course.channelName.charAt(0).toUpperCase()
                  )}
                </span>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 group-hover/creator:text-blue-600 dark:group-hover/creator:text-blue-400 truncate">
                  {course.channelName}
                </span>
                <BadgeCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              </button>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                  {!avatarFailed && creator?.thumbnailUrl ? (
                    <img
                      src={resolveAssetUrl(creator.thumbnailUrl)}
                      alt={course.channelName}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    course.channelName.charAt(0).toUpperCase()
                  )}
                </span>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                  {course.channelName}
                </span>
                <BadgeCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              </div>
            )}

            {subscriberLabel && (
              <span
                className="ms-auto inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0"
                title={t.learning.subscribersLabel}
              >
                <Users className="w-3 h-3 text-slate-400 shrink-0" />
                <span>{subscriberLabel}</span>
              </span>
            )}
          </div>
        </div>

        <div className="space-y-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
          {typeof progressPercent === 'number' && progressPercent > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>{t.learning.watchProgressLabel}</span>
                <span>{progressPercent}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all"
                  style={{ width: `${Math.min(100, progressPercent)}%` }}
                />
              </div>
            </div>
          )}

          {/* Engagement Metrics Row: lessons · views · likes · comments */}
          <div className="grid grid-cols-4 gap-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span
              className="inline-flex items-center gap-1 truncate font-semibold text-slate-800 dark:text-slate-200"
              title={`${stats?.lessonCount ?? course.lessonCount} ${isProject ? t.projects.practiceVideosLabel : t.common.lessons}`}
            >
              {isProject ? (
                <FolderGit2 className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F59E0B] shrink-0" />
              ) : (
                <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              )}
              <span>{stats?.lessonCount ?? course.lessonCount}</span>
            </span>
            <span className="inline-flex items-center gap-1 truncate" title={t.learning.views}>
              <Eye className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{formatCompactMetric(stats?.viewCount ?? course.viewCount)}</span>
            </span>
            <span className="inline-flex items-center gap-1 truncate" title={t.learning.likes}>
              <ThumbsUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{formatCompactMetric(stats?.likeCount ?? course.likeCount)}</span>
            </span>
            <span className="inline-flex items-center gap-1 truncate" title={t.learning.comments}>
              <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{formatCompactMetric(stats?.commentCount ?? course.commentCount)}</span>
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
