import React, { useState } from 'react';
import { Bookmark, BookOpen, Clock } from 'lucide-react';
import { formatDuration } from '../../shared/youtube.ts';
import { isProjectCourse } from '../../shared/learning.ts';
import { useI18n } from '../../i18n/index.tsx';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import type { Course } from '../../shared/types.ts';

interface CourseCardProps {
  course: Course;
  progressPercent?: number;
  isBookmarked?: boolean;
  onOpenCourse: (courseId: string) => void;
  onOpenCreator?: (channelId: string) => void;
  onToggleBookmark?: (courseId: string) => void;
}

export function CourseCard({
  course,
  progressPercent,
  isBookmarked,
  onOpenCourse,
  onOpenCreator,
  onToggleBookmark,
}: CourseCardProps) {
  const { t } = useI18n();
  const [imgFailed, setImgFailed] = useState(false);
  const isProject = isProjectCourse(course);

  const difficultyLabel =
    course.difficulty === 'beginner'
      ? t.learning.difficultyBeginner
      : course.difficulty === 'intermediate'
      ? t.learning.difficultyIntermediate
      : t.learning.difficultyAdvanced;

  return (
    <article className="group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col transition-colors hover:border-slate-300 dark:hover:border-slate-700">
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
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-slate-100 dark:bg-slate-800 text-slate-500">
              <BookOpen className="w-7 h-7 mb-2 text-slate-400" />
              <span className="text-xs font-medium line-clamp-2">{course.title}</span>
            </div>
          )}
        </button>

        {onToggleBookmark && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleBookmark(course.id);
            }}
            aria-label={t.nav.bookmarks}
            className="absolute top-2.5 end-2.5 w-8 h-8 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:text-blue-600 transition-colors"
          >
            <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-blue-600 text-blue-600' : ''}`} />
          </button>
        )}
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1.5">
          {/* Unboxed metadata line per zero-pill design standard */}
          <div className="flex items-center flex-wrap gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span>{course.categoryName}</span>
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
            className="text-start block w-full"
          >
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
              {course.title}
            </h3>
          </button>

          {onOpenCreator ? (
            <button
              type="button"
              onClick={() => onOpenCreator(course.channelId)}
              className="text-xs text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 truncate block"
            >
              {course.channelName}
            </button>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
              {course.channelName}
            </p>
          )}
        </div>

        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          {typeof progressPercent === 'number' && (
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

          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>
              {course.lessonCount} {isProject ? t.projects.practiceVideosLabel : t.common.lessons}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {formatDuration(course.totalDurationSeconds)}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
