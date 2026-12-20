import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FolderGit2,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  Pencil,
  PlaySquare,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
  Youtube,
} from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase.ts';
import { useI18n } from '../../i18n/index.tsx';
import { isProjectCourse } from '../../shared/learning.ts';
import { sanitizeId } from '../../lib/firestoreService.ts';
import { moveItemByDelta, reindexLessons, reorderList } from '../../shared/syllabusOrder.ts';
import {
  categorySupportsSection,
  flattenTaxonomyTree,
  resolveEffectiveSaveStatus,
} from '../../shared/telemetry.ts';
import { formatDuration } from '../../shared/youtube.ts';
import type {
  AppLanguage,
  Category,
  CategorySection,
  Course,
  CreatorChannel,
  DifficultyLevel,
  Masterclass,
  PlatformSettings,
  PublishStatus,
  UserRole,
  VideoLesson,
  YouTubePlaylistImportResult,
  YouTubeVideoImportResult,
} from '../../shared/types.ts';

export type ContentTabMode = 'courses' | 'projects' | 'masterclass';

export interface AdminContentTabProps {
  mode: ContentTabMode;
  role: UserRole;
  isAdmin: boolean;
  isPartner: boolean;
  currentUid: string;
  youtubeConfigured: boolean;
  platformSettings: PlatformSettings;
  categories: Category[];
  creators: CreatorChannel[];
  courses: Course[];
  masterclasses: Masterclass[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  setError: (msg: string | null) => void;
  setSuccess: (msg: string | null) => void;
  ensureCourseLessons: (courseId: string) => Promise<VideoLesson[]>;
  importYouTubePlaylist: (urlOrId: string, forceRefresh?: boolean) => Promise<YouTubePlaylistImportResult>;
  importYouTubeVideo: (urlOrId: string) => Promise<YouTubeVideoImportResult>;
  publishImportedCourse: (course: Course, lessons: VideoLesson[], creator: CreatorChannel) => Promise<void>;
  publishMasterclass: (masterclass: Masterclass, creator: CreatorChannel) => Promise<void>;
  reviewCatalogSubmission: (params: {
    itemType: 'course' | 'masterclass';
    id: string;
    decision: 'published' | 'rejected';
    reviewNote?: string;
  }) => Promise<void>;
  saveCategory: (category: Category) => Promise<void>;
  reloadCatalog: () => Promise<void>;
  onRefreshCourseMetadata: (course: Course) => Promise<void>;
  onRequestDeleteCourse: (course: Course) => void;
  onRequestDeleteMasterclass: (mc: Masterclass) => void;
}

async function compressThumbnailFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read thumbnail image'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image file'));
    image.src = dataUrl;
  });

  const maxWidth = 960;
  const maxHeight = 540;
  const maxChars = 150000;
  const ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
  const w = Math.max(1, Math.round(img.width * ratio));
  const h = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(img, 0, 0, w, h);

  for (const quality of [0.85, 0.72, 0.56, 0.4]) {
    const candidate = canvas.toDataURL('image/jpeg', quality);
    if (candidate.length <= maxChars) return candidate;
  }
  return canvas.toDataURL('image/jpeg', 0.3);
}

function StatusBadge({ status }: { status: PublishStatus }) {
  const { t } = useI18n();
  if (status === 'published') {
    return (
      <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
        {t.common.publish}
      </span>
    );
  }
  if (status === 'pending_review') {
    return (
      <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
        {t.admin.pendingApprovalBadge}
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300">
        {t.admin.rejectedBadge}
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
      {t.common.draft}
    </span>
  );
}

function ManualThumbnailControl({
  value,
  youtubeDefault,
  onChange,
  onError,
}: {
  value: string;
  youtubeDefault?: string;
  onChange: (nextUrl: string) => void;
  onError: (msg: string) => void;
}) {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const compressed = await compressThumbnailFile(file);
      onChange(compressed);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to process thumbnail image');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
          <ImageIcon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          <span>{t.admin.thumbnailLabel}</span>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handleFileUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>{t.admin.uploadThumbnail}</span>
          </button>
          {youtubeDefault && value !== youtubeDefault && (
            <button
              type="button"
              onClick={() => onChange(youtubeDefault)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{t.admin.resetYoutubeThumbnail}</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-start">
        <div className="w-full sm:w-44 aspect-video rounded-lg overflow-hidden bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
          {value ? (
            <img
              src={value}
              alt={t.admin.thumbnailLabel}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-400">
              <ImageIcon className="w-6 h-6" />
            </div>
          )}
        </div>
        <div className="flex-1 w-full space-y-1.5">
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={t.admin.thumbnailUrlPlaceholder}
            className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            16:9 recommended · Supports custom HTTPS URLs or uploaded JPEG/PNG/WebP images.
          </p>
        </div>
      </div>
    </div>
  );
}

function SyllabusLessonEditor<T extends { orderIndex: number; title: string; durationSeconds: number; isAvailable: boolean }>({
  items,
  getKey,
  onChange,
  onResetOrder,
  canResetOrder = false,
}: {
  items: T[];
  getKey: (item: T) => string;
  onChange: (nextItems: T[]) => void;
  onResetOrder?: () => void;
  canResetOrder?: boolean;
}) {
  const { t } = useI18n();
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);

  const handleDropAt = (targetIdx: number) => {
    if (draggingIndex === null || draggingIndex === targetIdx) {
      setDraggingIndex(null);
      setDropTargetIndex(null);
      return;
    }
    onChange(reindexLessons(reorderList(items, draggingIndex, targetIdx)));
    setDraggingIndex(null);
    setDropTargetIndex(null);
  };

  const handleMove = (index: number, delta: number) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= items.length) return;
    onChange(reindexLessons(moveItemByDelta(items, index, delta)));
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>{t.admin.syllabusDragHint}</span>
        {onResetOrder && canResetOrder && (
          <button
            type="button"
            onClick={onResetOrder}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{t.admin.resetLessonOrder}</span>
          </button>
        )}
      </div>

      <div className="max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
        {items.map((item, i) => {
          const isDragging = draggingIndex === i;
          const isDropTarget = dropTargetIndex === i && draggingIndex !== null && draggingIndex !== i;
          const rowKey = getKey(item);
          return (
            <div
              key={rowKey}
              draggable
              onDragStart={(e) => {
                setDraggingIndex(i);
                e.dataTransfer.effectAllowed = 'move';
                try {
                  e.dataTransfer.setData('text/plain', String(i));
                } catch {
                  // ignore unsupported dataTransfer contexts
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dropTargetIndex !== i) {
                  setDropTargetIndex(i);
                }
              }}
              onDragLeave={() => {
                if (dropTargetIndex === i) {
                  setDropTargetIndex(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropAt(i);
              }}
              onDragEnd={() => {
                setDraggingIndex(null);
                setDropTargetIndex(null);
              }}
              className={`px-2.5 sm:px-3 py-2 flex items-center justify-between gap-1.5 sm:gap-2 text-xs transition-colors ${
                isDragging
                  ? 'opacity-45 bg-blue-50/70 dark:bg-blue-950/40'
                  : isDropTarget
                  ? 'bg-blue-50 dark:bg-blue-950/60 ring-2 ring-inset ring-blue-500'
                  : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
              }`}
            >
              <span
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing shrink-0 p-0.5"
                title={t.admin.syllabusDragHint}
                aria-hidden="true"
              >
                <GripVertical className="w-3.5 h-3.5" />
              </span>

              <span className="font-mono tabular-nums text-slate-400 w-6 shrink-0 text-end">
                {i + 1}.
              </span>

              <input
                type="text"
                value={item.title}
                onChange={(e) => {
                  const next = [...items];
                  next[i] = { ...next[i], title: e.target.value };
                  onChange(next);
                }}
                className="flex-1 min-w-0 h-8 px-2 rounded border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-500 bg-transparent focus:bg-white dark:focus:bg-slate-900 text-xs"
              />

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  disabled={i === 0}
                  onClick={() => handleMove(i, -1)}
                  title={t.admin.moveLessonUp}
                  aria-label={t.admin.moveLessonUp}
                  className="w-6 h-6 rounded inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={i === items.length - 1}
                  onClick={() => handleMove(i, 1)}
                  title={t.admin.moveLessonDown}
                  aria-label={t.admin.moveLessonDown}
                  className="w-6 h-6 rounded inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-25 disabled:pointer-events-none transition-colors"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              </div>

              <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={item.isAvailable}
                  onChange={(e) => {
                    const next = [...items];
                    next[i] = { ...next[i], isAvailable: e.target.checked };
                    onChange(next);
                  }}
                  className="rounded border-slate-300"
                />
                <span className="hidden sm:inline">
                  {item.isAvailable ? 'Active' : t.common.unavailable}
                </span>
              </label>

              <span className="font-mono tabular-nums text-slate-500 shrink-0 w-12 text-end">
                {formatDuration(item.durationSeconds)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AdminContentTab({
  mode,
  role,
  isAdmin,
  isPartner,
  currentUid,
  youtubeConfigured,
  platformSettings,
  categories,
  creators,
  courses,
  masterclasses,
  busy,
  setBusy,
  setError,
  setSuccess,
  ensureCourseLessons,
  importYouTubePlaylist,
  importYouTubeVideo,
  publishImportedCourse,
  publishMasterclass,
  reviewCatalogSubmission,
  saveCategory,
  reloadCatalog,
  onRefreshCourseMetadata,
  onRequestDeleteCourse,
  onRequestDeleteMasterclass,
}: AdminContentTabProps) {
  const { t } = useI18n();

  // Playlist / Project Import state (100% default watch percentage)
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [playlistPreview, setPlaylistPreview] = useState<YouTubePlaylistImportResult | null>(null);
  const [courseTitle, setCourseTitle] = useState('');
  const [courseDesc, setCourseDesc] = useState('');
  const [courseCategory, setCourseCategory] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryParentId, setNewCategoryParentId] = useState('');
  const [courseDifficulty, setCourseDifficulty] = useState<DifficultyLevel>('beginner');
  const [courseLang, setCourseLang] = useState<AppLanguage>('en');
  const [courseWatchPct, setCourseWatchPct] = useState<number>(100);
  const [courseThumbUrl, setCourseThumbUrl] = useState('');
  const [importLessonDrafts, setImportLessonDrafts] = useState<
    Array<{
      videoId: string;
      orderIndex: number;
      title: string;
      description: string;
      thumbnailUrl: string;
      durationSeconds: number;
      publishedAt?: string;
      viewCount: number | null;
      likeCount: number | null;
      commentCount?: number | null;
      isAvailable: boolean;
    }>
  >([]);

  // MasterClass Import state
  const [mcUrl, setMcUrl] = useState('');
  const [mcPreview, setMcPreview] = useState<YouTubeVideoImportResult | null>(null);
  const [mcTitle, setMcTitle] = useState('');
  const [mcDesc, setMcDesc] = useState('');
  const [mcCategory, setMcCategory] = useState('');
  const [mcLang, setMcLang] = useState<AppLanguage>('en');
  const [mcThumbUrl, setMcThumbUrl] = useState('');

  // Full Edit Existing Item State (Courses / Projects / MasterClass)
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDifficulty, setEditDifficulty] = useState<DifficultyLevel>('beginner');
  const [editLang, setEditLang] = useState<AppLanguage>('en');
  const [editWatchPct, setEditWatchPct] = useState<number>(100);
  const [editThumbUrl, setEditThumbUrl] = useState('');
  const [editDefaultThumbUrl, setEditDefaultThumbUrl] = useState('');
  const [editLessons, setEditLessons] = useState<VideoLesson[]>([]);
  const [originalEditLessonOrder, setOriginalEditLessonOrder] = useState<string[]>([]);
  const [loadingEditLessons, setLoadingEditLessons] = useState(false);

  const [editingMc, setEditingMc] = useState<Masterclass | null>(null);
  const [editMcTitle, setEditMcTitle] = useState('');
  const [editMcDesc, setEditMcDesc] = useState('');
  const [editMcCategory, setEditMcCategory] = useState('');
  const [editMcLang, setEditMcLang] = useState<AppLanguage>('en');
  const [editMcThumbUrl, setEditMcThumbUrl] = useState('');
  const [editMcDefaultThumbUrl, setEditMcDefaultThumbUrl] = useState('');

  // Manager filters & partner review notes
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PublishStatus>('all');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  const currentSection: CategorySection =
    mode === 'projects' ? 'projects' : mode === 'masterclass' ? 'masterclasses' : 'courses';

  const flattenedTaxonomy = useMemo(() => flattenTaxonomyTree(categories), [categories]);
  const scopedTaxonomy = useMemo(() => {
    const matched = flattenedTaxonomy.filter((node) =>
      categorySupportsSection(node.category, currentSection)
    );
    return matched.length > 0 ? matched : flattenedTaxonomy;
  }, [currentSection, flattenedTaxonomy]);

  const orderedCategories = useMemo(
    () => scopedTaxonomy.map((node) => node.category),
    [scopedTaxonomy]
  );

  const editCardRef = useRef<HTMLDivElement | null>(null);
  const requirePartnerApproval = platformSettings.requireAdminApprovalForPartners ?? true;

  const handleFetchPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const result = await importYouTubePlaylist(playlistUrl);
      setPlaylistPreview(result);
      setCourseTitle(result.playlist.title);
      setCourseDesc(result.playlist.description);
      setCourseThumbUrl(result.playlist.thumbnailUrl);
      setCourseWatchPct(100);
      setImportLessonDrafts(result.videos.map((v) => ({ ...v })));
      if (
        (!courseCategory || !orderedCategories.some((c) => c.id === courseCategory)) &&
        orderedCategories[0]
      ) {
        setCourseCategory(orderedCategories[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch playlist');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCourse = async (requestedStatus: PublishStatus) => {
    if (!playlistPreview) return;
    setError(null);
    setBusy(true);
    try {
      let categoryId = courseCategory;
      let categoryName = categories.find((c) => c.id === categoryId)?.name || 'General';

      if (newCategoryName.trim() && isAdmin) {
        const slug = newCategoryName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const newCat: Category = {
          id: sanitizeId(`cat_${slug || Date.now()}`),
          name: newCategoryName.trim(),
          slug: slug || `cat-${Date.now()}`,
          ...(newCategoryParentId ? { parentId: newCategoryParentId } : {}),
          sections: [currentSection],
          createdAt: new Date().toISOString(),
        };
        await saveCategory(newCat);
        categoryId = newCat.id;
        categoryName = newCat.name;
        setNewCategoryName('');
        setNewCategoryParentId('');
      } else if (!categoryId) {
        const fallback = orderedCategories[0];
        if (fallback) {
          categoryId = fallback.id;
          categoryName = fallback.name;
        } else {
          categoryId = 'cat_general';
          categoryName = 'General';
        }
      }

      const isProject = mode === 'projects';
      const courseId = sanitizeId(
        `${isProject ? 'proj_' : 'course_'}${playlistPreview.playlist.playlistId}`
      );
      const now = new Date().toISOString();
      const sourceVideos = importLessonDrafts.length > 0 ? importLessonDrafts : playlistPreview.videos;
      const totalDuration = sourceVideos.reduce((acc, v) => acc + v.durationSeconds, 0);
      const effectiveStatus = resolveEffectiveSaveStatus(role, requestedStatus, requirePartnerApproval);

      const course: Course = {
        id: courseId,
        courseType: isProject ? 'project' : 'course',
        title: courseTitle.trim() || playlistPreview.playlist.title,
        description: courseDesc.trim(),
        playlistId: playlistPreview.playlist.playlistId,
        categoryId,
        categoryName,
        channelId: playlistPreview.channel.channelId,
        channelName: playlistPreview.channel.channelName,
        thumbnailUrl: courseThumbUrl.trim() || playlistPreview.playlist.thumbnailUrl,
        difficulty: courseDifficulty,
        language: courseLang,
        status: effectiveStatus,
        lessonCount: sourceVideos.length,
        totalDurationSeconds: totalDuration,
        requiredWatchPercent: Math.min(100, Math.max(10, Number(courseWatchPct) || 100)),
        enrollmentCount: 0,
        rating: 5.0,
        createdAt: now,
        updatedAt: now,
      };

      const orderedVideos = reindexLessons(sourceVideos);
      const lessons: VideoLesson[] = orderedVideos.map((v, idx) => ({
        id: sanitizeId(`${courseId}_v_${v.videoId}_${idx}`),
        courseId,
        playlistId: playlistPreview.playlist.playlistId,
        videoId: v.videoId,
        orderIndex: idx,
        title: v.title.trim() || `Lesson ${idx + 1}`,
        description: v.description,
        thumbnailUrl: v.thumbnailUrl,
        durationSeconds: v.durationSeconds,
        channelId: playlistPreview.channel.channelId,
        channelName: playlistPreview.channel.channelName,
        publishedAt: v.publishedAt,
        viewCount: v.viewCount,
        likeCount: v.likeCount,
        commentCount: v.commentCount ?? null,
        isAvailable: v.isAvailable,
      }));

      await publishImportedCourse(course, lessons, playlistPreview.channel);
      setPlaylistPreview(null);
      setPlaylistUrl('');
      setImportLessonDrafts([]);
      setCourseWatchPct(100);
      setSuccess(
        effectiveStatus === 'pending_review'
          ? `${t.admin.pendingApprovalBadge}: "${course.title}"`
          : isProject
          ? `${t.admin.projectSaveSuccess} ("${course.title}")`
          : `Course "${course.title}" saved (${effectiveStatus}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save content');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenEditCourse = async (course: Course) => {
    setError(null);
    setSuccess(null);
    setEditingMc(null);
    setEditingCourse(course);
    setEditTitle(course.title);
    setEditDesc(course.description || '');
    setEditCategory(course.categoryId || orderedCategories[0]?.id || 'cat_general');
    setEditDifficulty(course.difficulty || 'beginner');
    setEditLang(course.language || 'en');
    setEditWatchPct(
      typeof course.requiredWatchPercent === 'number' && course.requiredWatchPercent > 0
        ? course.requiredWatchPercent
        : 100
    );
    setEditThumbUrl(course.thumbnailUrl || '');
    setEditDefaultThumbUrl(course.thumbnailUrl || '');
    setLoadingEditLessons(true);
    setTimeout(() => editCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    try {
      const loadedLessons = await ensureCourseLessons(course.id);
      const sorted = reindexLessons([...loadedLessons].sort((a, b) => a.orderIndex - b.orderIndex));
      setEditLessons(sorted);
      setOriginalEditLessonOrder(sorted.map((l) => l.id));
      if (loadedLessons[0]?.thumbnailUrl && !course.thumbnailUrl) {
        setEditDefaultThumbUrl(loadedLessons[0].thumbnailUrl);
      }
    } catch {
      setEditLessons([]);
      setOriginalEditLessonOrder([]);
    } finally {
      setLoadingEditLessons(false);
    }
  };

  const handleResyncEditSyllabus = async () => {
    if (!editingCourse) return;
    setBusy(true);
    setError(null);
    try {
      const result = await importYouTubePlaylist(editingCourse.playlistId, true);
      const syncedLessons: VideoLesson[] = result.videos.map((v) => ({
        id: sanitizeId(`${editingCourse.id}_v_${v.videoId}_${v.orderIndex}`),
        courseId: editingCourse.id,
        playlistId: editingCourse.playlistId,
        videoId: v.videoId,
        orderIndex: v.orderIndex,
        title: v.title,
        description: v.description,
        thumbnailUrl: v.thumbnailUrl,
        durationSeconds: v.durationSeconds,
        channelId: result.channel.channelId,
        channelName: result.channel.channelName,
        publishedAt: v.publishedAt,
        viewCount: v.viewCount,
        likeCount: v.likeCount,
        commentCount: v.commentCount ?? null,
        isAvailable: v.isAvailable,
      }));
      const reindexedSynced = reindexLessons(syncedLessons);
      setEditLessons(reindexedSynced);
      setOriginalEditLessonOrder(reindexedSynced.map((l) => l.id));
      setEditDefaultThumbUrl(result.playlist.thumbnailUrl);
      if (!editThumbUrl.trim()) {
        setEditThumbUrl(result.playlist.thumbnailUrl);
      }
      setSuccess(`Synced ${syncedLessons.length} lessons from YouTube.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to re-sync playlist from YouTube');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEditedCourse = async (requestedStatus?: PublishStatus) => {
    if (!editingCourse) return;
    setError(null);
    setBusy(true);
    try {
      const cat = categories.find((c) => c.id === editCategory);
      const desiredStatus = requestedStatus || editingCourse.status;
      const effectiveStatus = resolveEffectiveSaveStatus(role, desiredStatus, requirePartnerApproval);
      const existingCreator: CreatorChannel =
        creators.find((c) => c.channelId === editingCourse.channelId) || {
          channelId: editingCourse.channelId,
          channelName: editingCourse.channelName,
          channelUrl: `https://www.youtube.com/channel/${editingCourse.channelId}`,
          description: '',
          thumbnailUrl: editThumbUrl.trim() || editingCourse.thumbnailUrl,
          subscriberCount: null,
          subscriberCountHidden: true,
          videoCount: editingCourse.lessonCount || 0,
          syncedAt: editingCourse.updatedAt || new Date().toISOString(),
        };

      const rawUpdatedLessons =
        editLessons.length > 0 ? editLessons : await ensureCourseLessons(editingCourse.id);
      // Preserve existing lesson IDs so student progress stays linked, while saving new orderIndex
      const updatedLessons = reindexLessons(rawUpdatedLessons);
      const totalDuration =
        updatedLessons.length > 0
          ? updatedLessons.reduce((acc, l) => acc + l.durationSeconds, 0)
          : editingCourse.totalDurationSeconds;

      const updatedCourse: Course = {
        ...editingCourse,
        courseType: isProjectCourse(editingCourse) ? 'project' : 'course',
        title: editTitle.trim() || editingCourse.title,
        description: editDesc.trim(),
        categoryId: cat?.id || editCategory || editingCourse.categoryId,
        categoryName: cat?.name || editingCourse.categoryName,
        difficulty: editDifficulty,
        language: editLang,
        requiredWatchPercent: Math.min(100, Math.max(10, Number(editWatchPct) || 100)),
        thumbnailUrl: editThumbUrl.trim() || editingCourse.thumbnailUrl,
        lessonCount: updatedLessons.length > 0 ? updatedLessons.length : editingCourse.lessonCount,
        totalDurationSeconds: totalDuration,
        status: effectiveStatus,
        updatedAt: new Date().toISOString(),
      };

      await publishImportedCourse(updatedCourse, updatedLessons, existingCreator);
      setEditingCourse(null);
      setEditLessons([]);
      setSuccess(
        effectiveStatus === 'pending_review'
          ? `${t.admin.pendingApprovalBadge}: "${updatedCourse.title}"`
          : `${t.admin.updatedNotice} ("${updatedCourse.title}")`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save edits');
    } finally {
      setBusy(false);
    }
  };

  const handleFetchMasterclass = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      const res = await importYouTubeVideo(mcUrl);
      setMcPreview(res);
      setMcTitle(res.video.title);
      setMcDesc(res.video.description);
      setMcThumbUrl(res.video.thumbnailUrl);
      if (
        (!mcCategory || !orderedCategories.some((c) => c.id === mcCategory)) &&
        orderedCategories[0]
      ) {
        setMcCategory(orderedCategories[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch video');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMasterclass = async (requestedStatus: PublishStatus) => {
    if (!mcPreview) return;
    setError(null);
    setBusy(true);
    try {
      const cat = categories.find((c) => c.id === mcCategory) || orderedCategories[0];
      const now = new Date().toISOString();
      const effectiveStatus = resolveEffectiveSaveStatus(role, requestedStatus, requirePartnerApproval);

      const mc: Masterclass = {
        id: sanitizeId(`mc_${mcPreview.video.videoId}`),
        videoId: mcPreview.video.videoId,
        title: mcTitle.trim() || mcPreview.video.title,
        description: mcDesc.trim(),
        categoryId: cat?.id || 'cat_general',
        categoryName: cat?.name || 'General',
        channelId: mcPreview.channel.channelId,
        channelName: mcPreview.channel.channelName,
        thumbnailUrl: mcThumbUrl.trim() || mcPreview.video.thumbnailUrl,
        durationSeconds: mcPreview.video.durationSeconds,
        language: mcLang,
        status: effectiveStatus,
        viewCount: mcPreview.video.viewCount,
        likeCount: mcPreview.video.likeCount,
        issuesCertificate: false,
        createdAt: now,
        updatedAt: now,
      };
      await publishMasterclass(mc, mcPreview.channel);
      setMcPreview(null);
      setMcUrl('');
      setMcThumbUrl('');
      setSuccess(
        effectiveStatus === 'pending_review'
          ? `${t.admin.pendingApprovalBadge}: "${mc.title}"`
          : `MasterClass "${mc.title}" saved (${effectiveStatus}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save MasterClass');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenEditMasterclass = (mc: Masterclass) => {
    setError(null);
    setSuccess(null);
    setEditingCourse(null);
    setEditingMc(mc);
    setEditMcTitle(mc.title);
    setEditMcDesc(mc.description || '');
    setEditMcCategory(mc.categoryId || orderedCategories[0]?.id || 'cat_general');
    setEditMcLang(mc.language || 'en');
    setEditMcThumbUrl(mc.thumbnailUrl || '');
    setEditMcDefaultThumbUrl(`https://i.ytimg.com/vi/${mc.videoId}/hqdefault.jpg`);
    setTimeout(() => editCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
  };

  const handleSaveEditedMasterclass = async (requestedStatus?: PublishStatus) => {
    if (!editingMc) return;
    setError(null);
    setBusy(true);
    try {
      const cat = categories.find((c) => c.id === editMcCategory);
      const desiredStatus = requestedStatus || editingMc.status;
      const effectiveStatus = resolveEffectiveSaveStatus(role, desiredStatus, requirePartnerApproval);
      const existingCreator: CreatorChannel =
        creators.find((c) => c.channelId === editingMc.channelId) || {
          channelId: editingMc.channelId,
          channelName: editingMc.channelName,
          channelUrl: `https://www.youtube.com/channel/${editingMc.channelId}`,
          description: '',
          thumbnailUrl: editMcThumbUrl.trim() || editingMc.thumbnailUrl,
          subscriberCount: null,
          subscriberCountHidden: true,
          videoCount: 1,
          syncedAt: editingMc.updatedAt || new Date().toISOString(),
        };

      const updatedMc: Masterclass = {
        ...editingMc,
        title: editMcTitle.trim() || editingMc.title,
        description: editMcDesc.trim(),
        categoryId: cat?.id || editMcCategory || editingMc.categoryId,
        categoryName: cat?.name || editingMc.categoryName,
        language: editMcLang,
        thumbnailUrl: editMcThumbUrl.trim() || editingMc.thumbnailUrl,
        status: effectiveStatus,
        updatedAt: new Date().toISOString(),
      };

      await publishMasterclass(updatedMc, existingCreator);
      setEditingMc(null);
      setSuccess(
        effectiveStatus === 'pending_review'
          ? `${t.admin.pendingApprovalBadge}: "${updatedMc.title}"`
          : `${t.admin.updatedNotice} ("${updatedMc.title}")`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update MasterClass');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewDecision = async (
    itemType: 'course' | 'masterclass',
    id: string,
    decision: 'published' | 'rejected'
  ) => {
    setBusy(true);
    setError(null);
    try {
      await reviewCatalogSubmission({
        itemType,
        id,
        decision,
        reviewNote: reviewNotes[id] || '',
      });
      setSuccess(decision === 'published' ? t.admin.approvedNotice : t.admin.rejectedNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review action failed');
    } finally {
      setBusy(false);
    }
  };

  // Items relevant to current tab + role scope
  const relevantCourses = useMemo(() => {
    const base = courses.filter((c) =>
      mode === 'projects' ? isProjectCourse(c) : !isProjectCourse(c)
    );
    return isAdmin ? base : base.filter((c) => c.submittedByUid === currentUid);
  }, [courses, currentUid, isAdmin, mode]);

  const relevantMasterclasses = useMemo(() => {
    return isAdmin ? masterclasses : masterclasses.filter((m) => m.submittedByUid === currentUid);
  }, [currentUid, isAdmin, masterclasses]);

  const pendingCourses = useMemo(
    () => (isAdmin ? relevantCourses.filter((c) => c.status === 'pending_review') : []),
    [isAdmin, relevantCourses]
  );

  const pendingMasterclasses = useMemo(
    () => (isAdmin ? relevantMasterclasses.filter((m) => m.status === 'pending_review') : []),
    [isAdmin, relevantMasterclasses]
  );

  const filteredCourses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return relevantCourses.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.channelName.toLowerCase().includes(q) ||
        c.categoryName.toLowerCase().includes(q) ||
        (c.submittedByName || '').toLowerCase().includes(q)
      );
    });
  }, [relevantCourses, searchTerm, statusFilter]);

  const filteredMasterclasses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return relevantMasterclasses.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.channelName.toLowerCase().includes(q) ||
        m.categoryName.toLowerCase().includes(q) ||
        (m.submittedByName || '').toLowerCase().includes(q)
      );
    });
  }, [relevantMasterclasses, searchTerm, statusFilter]);

  const primaryPublishLabel =
    isPartner && !isAdmin ? t.admin.submitForApproval : t.common.publish;

  return (
    <div className="space-y-6">
      {!youtubeConfigured && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{t.admin.youtubeKeyMissing}</span>
        </div>
      )}

      {isPartner && !isAdmin && (
        <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 text-xs text-blue-800 dark:text-blue-200">
          {t.admin.partnerPendingNotice}
        </div>
      )}

      {/* Importer Form */}
      {mode !== 'masterclass' ? (
        <div className="space-y-5">
          <form
            onSubmit={handleFetchPlaylist}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {mode === 'projects' ? (
                  <FolderGit2 className="w-4 h-4 text-[#F39224]" />
                ) : (
                  <Youtube className="w-4 h-4 text-blue-600" />
                )}
                <h2 className="font-display font-bold text-base">
                  {mode === 'projects' ? t.admin.addProject : t.admin.importPlaylist}
                </h2>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                {mode === 'projects' ? t.admin.trackTypeProject : t.admin.trackTypeCourse}
              </span>
            </div>

            {mode === 'projects' && (
              <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 rounded-lg px-3 py-2">
                {t.admin.projectPlaylistHint}
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                required
                value={playlistUrl}
                onChange={(e) => setPlaylistUrl(e.target.value)}
                placeholder="https://www.youtube.com/playlist?list=PL..."
                className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Youtube className="w-4 h-4" />}
                <span>{t.admin.fetchPlaylist}</span>
              </button>
            </div>
          </form>

          {playlistPreview && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-5">
              <div className="grid md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">
                    {mode === 'projects' ? t.admin.trackTypeProject : t.admin.trackTypeCourse}
                  </label>
                  <input
                    type="text"
                    value={courseTitle}
                    onChange={(e) => setCourseTitle(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div className={`grid gap-3 ${isAdmin ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium">{t.admin.selectCategory}</label>
                    <select
                      value={courseCategory}
                      onChange={(e) => setCourseCategory(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    >
                      {scopedTaxonomy.map((node) => (
                        <option key={node.category.id} value={node.category.id}>
                          {node.breadcrumb}
                        </option>
                      ))}
                    </select>
                  </div>
                  {isAdmin && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium">{t.admin.newCategoryPlaceholder}</label>
                      <input
                        type="text"
                        value={newCategoryName}
                        onChange={(e) => setNewCategoryName(e.target.value)}
                        placeholder="Optional new..."
                        className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                      />
                    </div>
                  )}
                </div>
              </div>

              {isAdmin && newCategoryName.trim() && (
                <div className="space-y-1.5 max-w-lg">
                  <label className="block text-xs font-medium">{t.admin.parentCategoryLabel}</label>
                  <select
                    value={newCategoryParentId}
                    onChange={(e) => setNewCategoryParentId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="">{t.admin.noParentOption}</option>
                    {scopedTaxonomy.map((node) => (
                      <option key={node.category.id} value={node.category.id}>
                        {node.breadcrumb}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium">{t.admin.courseDescription}</label>
                <textarea
                  rows={3}
                  value={courseDesc}
                  onChange={(e) => setCourseDesc(e.target.value)}
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <ManualThumbnailControl
                value={courseThumbUrl}
                youtubeDefault={playlistPreview.playlist.thumbnailUrl}
                onChange={setCourseThumbUrl}
                onError={setError}
              />

              <div className="grid sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">{t.learning.filterDifficulty}</label>
                  <select
                    value={courseDifficulty}
                    onChange={(e) => setCourseDifficulty(e.target.value as DifficultyLevel)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="beginner">{t.learning.difficultyBeginner}</option>
                    <option value="intermediate">{t.learning.difficultyIntermediate}</option>
                    <option value="advanced">{t.learning.difficultyAdvanced}</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">{t.learning.filterLanguage}</label>
                  <select
                    value={courseLang}
                    onChange={(e) => setCourseLang(e.target.value as AppLanguage)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="en">EN</option>
                    <option value="fr">FR</option>
                    <option value="es">ES</option>
                    <option value="ar">AR</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">{t.admin.requiredWatchPercent}</label>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={courseWatchPct}
                    onChange={(e) => setCourseWatchPct(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold">
                    {t.admin.previewSyllabus} ({importLessonDrafts.length}{' '}
                    {mode === 'projects' ? t.projects.practiceVideosLabel : t.common.lessons} · Creator:{' '}
                    {playlistPreview.channel.channelName})
                  </p>
                  <span className="text-[11px] text-slate-500">{t.admin.syllabusEditorHint}</span>
                </div>
                <SyllabusLessonEditor
                  items={importLessonDrafts}
                  getKey={(v) => v.videoId}
                  onChange={setImportLessonDrafts}
                  canResetOrder={
                    importLessonDrafts.map((v) => v.videoId).join(',') !==
                    playlistPreview.videos.map((v) => v.videoId).join(',')
                  }
                  onResetOrder={() => {
                    const byVideoId = new Map(importLessonDrafts.map((v) => [v.videoId, v]));
                    const restored = playlistPreview.videos
                      .map((orig) => byVideoId.get(orig.videoId) || { ...orig });
                    setImportLessonDrafts(reindexLessons(restored));
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveCourse('published')}
                  className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  {primaryPublishLabel}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveCourse('draft')}
                  className="h-10 px-5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  {t.common.draft}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <form
            onSubmit={handleFetchMasterclass}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <PlaySquare className="w-4 h-4 text-blue-600" />
              <h2 className="font-display font-bold text-base">{t.admin.addMasterclass}</h2>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                required
                value={mcUrl}
                onChange={(e) => setMcUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="flex-1 min-w-0 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <PlaySquare className="w-4 h-4" />
                <span>{t.admin.fetchVideo}</span>
              </button>
            </div>
            <p className="text-xs text-slate-500">{t.learning.masterclassNoCertNote}</p>
          </form>

          {mcPreview && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium">{t.admin.tabMasterclass}</label>
                  <input
                    type="text"
                    value={mcTitle}
                    onChange={(e) => setMcTitle(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium">{t.admin.selectCategory}</label>
                    <select
                      value={mcCategory}
                      onChange={(e) => setMcCategory(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    >
                      {scopedTaxonomy.map((node) => (
                        <option key={node.category.id} value={node.category.id}>
                          {node.breadcrumb}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium">{t.learning.filterLanguage}</label>
                    <select
                      value={mcLang}
                      onChange={(e) => setMcLang(e.target.value as AppLanguage)}
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                    >
                      <option value="en">EN</option>
                      <option value="fr">FR</option>
                      <option value="es">ES</option>
                      <option value="ar">AR</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium">{t.admin.courseDescription}</label>
                <textarea
                  rows={3}
                  value={mcDesc}
                  onChange={(e) => setMcDesc(e.target.value)}
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <ManualThumbnailControl
                value={mcThumbUrl}
                youtubeDefault={mcPreview.video.thumbnailUrl}
                onChange={setMcThumbUrl}
                onError={setError}
              />

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveMasterclass('published')}
                  className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  {primaryPublishLabel}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveMasterclass('draft')}
                  className="h-10 px-5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  {t.common.draft}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Full Edit Existing Course / Project Panel */}
      {editingCourse && (
        <div
          ref={editCardRef}
          className="bg-white dark:bg-slate-900 border-2 border-blue-500/70 dark:border-blue-500/50 rounded-xl p-4 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Pencil className="w-4 h-4 text-blue-600 shrink-0" />
              <h3 className="font-display font-bold text-base truncate">
                {t.admin.editContentItem}: {editingCourse.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingCourse(null);
                setEditLessons([]);
              }}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t.common.cancel}</span>
            </button>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">
                {isProjectCourse(editingCourse) ? t.admin.trackTypeProject : t.admin.trackTypeCourse}
              </label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">{t.admin.selectCategory}</label>
              <select
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                {flattenedTaxonomy
                  .filter(
                    (node) =>
                      scopedTaxonomy.some((s) => s.category.id === node.category.id) ||
                      node.category.id === editCategory
                  )
                  .map((node) => (
                    <option key={node.category.id} value={node.category.id}>
                      {node.breadcrumb}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium">{t.admin.courseDescription}</label>
            <textarea
              rows={3}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <ManualThumbnailControl
            value={editThumbUrl}
            youtubeDefault={editDefaultThumbUrl}
            onChange={setEditThumbUrl}
            onError={setError}
          />

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">{t.learning.filterDifficulty}</label>
              <select
                value={editDifficulty}
                onChange={(e) => setEditDifficulty(e.target.value as DifficultyLevel)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="beginner">{t.learning.difficultyBeginner}</option>
                <option value="intermediate">{t.learning.difficultyIntermediate}</option>
                <option value="advanced">{t.learning.difficultyAdvanced}</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">{t.learning.filterLanguage}</label>
              <select
                value={editLang}
                onChange={(e) => setEditLang(e.target.value as AppLanguage)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="en">EN</option>
                <option value="fr">FR</option>
                <option value="es">ES</option>
                <option value="ar">AR</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">{t.admin.requiredWatchPercent}</label>
              <input
                type="number"
                min={10}
                max={100}
                value={editWatchPct}
                onChange={(e) => setEditWatchPct(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold">
                {t.admin.previewSyllabus} ({editLessons.length}{' '}
                {isProjectCourse(editingCourse) ? t.projects.practiceVideosLabel : t.common.lessons} · Creator:{' '}
                {editingCourse.channelName})
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResyncEditSyllabus()}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                <span>{t.admin.resyncSyllabus}</span>
              </button>
            </div>

            {loadingEditLessons ? (
              <div className="p-6 flex items-center justify-center text-xs text-slate-500 gap-2 border border-slate-200 dark:border-slate-800 rounded-lg">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t.common.loading}</span>
              </div>
            ) : (
              <SyllabusLessonEditor
                items={editLessons}
                getKey={(lesson) => lesson.id}
                onChange={setEditLessons}
                canResetOrder={
                  originalEditLessonOrder.length === editLessons.length &&
                  editLessons.map((l) => l.id).join(',') !== originalEditLessonOrder.join(',')
                }
                onResetOrder={() => {
                  const byId = new Map(editLessons.map((l) => [l.id, l]));
                  const restored = originalEditLessonOrder
                    .map((id) => byId.get(id))
                    .filter((l): l is VideoLesson => Boolean(l));
                  setEditLessons(reindexLessons(restored));
                }}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveEditedCourse('published')}
              className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              {isPartner && !isAdmin ? t.admin.submitForApproval : t.admin.saveChanges}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveEditedCourse('draft')}
              className="h-10 px-5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              {t.common.draft}
            </button>
          </div>
        </div>
      )}

      {/* Full Edit Existing MasterClass Panel */}
      {editingMc && (
        <div
          ref={editCardRef}
          className="bg-white dark:bg-slate-900 border-2 border-blue-500/70 dark:border-blue-500/50 rounded-xl p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Pencil className="w-4 h-4 text-blue-600 shrink-0" />
              <h3 className="font-display font-bold text-base truncate">
                {t.admin.editContentItem}: {editingMc.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setEditingMc(null)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t.common.cancel}</span>
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium">{t.admin.tabMasterclass}</label>
              <input
                type="text"
                value={editMcTitle}
                onChange={(e) => setEditMcTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium">{t.admin.selectCategory}</label>
                <select
                  value={editMcCategory}
                  onChange={(e) => setEditMcCategory(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {flattenedTaxonomy
                    .filter(
                      (node) =>
                        scopedTaxonomy.some((s) => s.category.id === node.category.id) ||
                        node.category.id === editMcCategory
                    )
                    .map((node) => (
                      <option key={node.category.id} value={node.category.id}>
                        {node.breadcrumb}
                      </option>
                    ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium">{t.learning.filterLanguage}</label>
                <select
                  value={editMcLang}
                  onChange={(e) => setEditMcLang(e.target.value as AppLanguage)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="en">EN</option>
                  <option value="fr">FR</option>
                  <option value="es">ES</option>
                  <option value="ar">AR</option>
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium">{t.admin.courseDescription}</label>
            <textarea
              rows={3}
              value={editMcDesc}
              onChange={(e) => setEditMcDesc(e.target.value)}
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <ManualThumbnailControl
            value={editMcThumbUrl}
            youtubeDefault={editMcDefaultThumbUrl}
            onChange={setEditMcThumbUrl}
            onError={setError}
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveEditedMasterclass('published')}
              className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              {isPartner && !isAdmin ? t.admin.submitForApproval : t.admin.saveChanges}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveEditedMasterclass('draft')}
              className="h-10 px-5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
            >
              {t.common.draft}
            </button>
          </div>
        </div>
      )}

      {/* Pending Partner Review Queue (Admin-only) */}
      {isAdmin &&
        ((mode !== 'masterclass' && pendingCourses.length > 0) ||
          (mode === 'masterclass' && pendingMasterclasses.length > 0)) && (
          <div className="bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-amber-200 dark:border-amber-900 font-display font-bold text-sm text-amber-900 dark:text-amber-200">
              {t.admin.pendingApprovalTitle} (
              {mode === 'masterclass' ? pendingMasterclasses.length : pendingCourses.length})
            </div>
            <div className="divide-y divide-amber-200/70 dark:divide-amber-900/50">
              {(mode === 'masterclass' ? pendingMasterclasses : pendingCourses).map((item) => {
                const itemType = mode === 'masterclass' ? 'masterclass' : 'course';
                return (
                  <div key={item.id} className="p-4 space-y-3 bg-white/80 dark:bg-slate-900/80">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm">{item.title}</p>
                        <p className="text-xs text-slate-500 font-mono">
                          {item.submittedByName || item.submittedByEmail || 'Partner'} ·{' '}
                          {item.categoryName} · {item.language.toUpperCase()}
                        </p>
                      </div>
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={reviewNotes[item.id] || ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder={t.admin.rejectReasonPlaceholder}
                        className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      />
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewDecision(itemType, item.id, 'published')}
                          className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{t.admin.approveAndPublish}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewDecision(itemType, item.id, 'rejected')}
                          className="h-9 px-3.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>{t.admin.rejectSubmission}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      {/* Searchable Catalog Manager */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="font-display font-bold text-sm">
            {mode === 'projects'
              ? t.admin.tabProjects
              : mode === 'masterclass'
              ? t.admin.tabMasterclass
              : t.admin.tabCourses}{' '}
            (
            {mode === 'masterclass' ? filteredMasterclasses.length : filteredCourses.length})
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t.common.search}
                className="w-full h-8 ps-8 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | PublishStatus)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            >
              <option value="all">{t.common.all}</option>
              <option value="published">{t.common.publish}</option>
              <option value="pending_review">{t.admin.pendingApprovalBadge}</option>
              <option value="draft">{t.common.draft}</option>
              <option value="rejected">{t.admin.rejectedBadge}</option>
            </select>
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {mode !== 'masterclass' ? (
            filteredCourses.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">{t.common.noResults}</div>
            ) : (
              filteredCourses.map((course) => (
                <div key={course.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 flex-1 flex items-center gap-3">
                    {course.thumbnailUrl && (
                      <img
                        src={course.thumbnailUrl}
                        alt={course.title}
                        referrerPolicy="no-referrer"
                        className="hidden sm:block w-16 h-9 rounded object-cover bg-slate-100 dark:bg-slate-800 shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-sm truncate">{course.title}</p>
                        <StatusBadge status={course.status} />
                      </div>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        {course.categoryName} · {course.language.toUpperCase()} · {course.lessonCount}{' '}
                        {mode === 'projects' ? t.projects.practiceVideosLabel : t.common.lessons} ·{' '}
                        {course.requiredWatchPercent || 100}% · {course.channelName}
                        {course.submittedByName ? ` · By ${course.submittedByName}` : ''}
                      </p>
                      {course.reviewNote && course.status === 'rejected' && (
                        <p className="text-xs text-red-600 dark:text-red-400">
                          {course.reviewNote}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleOpenEditCourse(course)}
                      className="h-8 px-3 rounded-lg border border-blue-200 dark:border-blue-900/70 text-blue-600 dark:text-blue-400 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{t.admin.editContentItem}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onRefreshCourseMetadata(course)}
                      className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{t.common.refresh}</span>
                    </button>
                    {isAdmin ? (
                      <>
                        {course.status === 'pending_review' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReviewDecision('course', course.id, 'published')}
                            className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                          >
                            {t.admin.approveAndPublish}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              const nextStatus: PublishStatus =
                                course.status === 'published' ? 'draft' : 'published';
                              await updateDoc(doc(db, 'courses', course.id), {
                                status: nextStatus,
                                updatedAt: new Date().toISOString(),
                              });
                              await reloadCatalog();
                            }}
                            className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                          >
                            {course.status === 'published' ? t.common.unpublish : t.common.publish}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRequestDeleteCourse(course)}
                          className="h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 text-xs"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      course.status !== 'pending_review' &&
                      course.status !== 'published' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateDoc(doc(db, 'courses', course.id), {
                              status: 'pending_review',
                              updatedAt: new Date().toISOString(),
                            });
                            await reloadCatalog();
                          }}
                          className="h-8 px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                        >
                          {t.admin.submitForApproval}
                        </button>
                      )
                    )}
                  </div>
                </div>
              ))
            )
          ) : filteredMasterclasses.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">{t.common.noResults}</div>
          ) : (
            filteredMasterclasses.map((mc) => (
              <div key={mc.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 flex-1 flex items-center gap-3">
                  {mc.thumbnailUrl && (
                    <img
                      src={mc.thumbnailUrl}
                      alt={mc.title}
                      referrerPolicy="no-referrer"
                      className="hidden sm:block w-16 h-9 rounded object-cover bg-slate-100 dark:bg-slate-800 shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-sm truncate">{mc.title}</p>
                      <StatusBadge status={mc.status} />
                    </div>
                    <p className="text-xs text-slate-500 font-mono truncate">
                      {mc.categoryName} · {mc.language.toUpperCase()} · {mc.channelName}
                      {mc.submittedByName ? ` · By ${mc.submittedByName}` : ''}
                    </p>
                    {mc.reviewNote && mc.status === 'rejected' && (
                      <p className="text-xs text-red-600 dark:text-red-400">{mc.reviewNote}</p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleOpenEditMasterclass(mc)}
                    className="h-8 px-3 rounded-lg border border-blue-200 dark:border-blue-900/70 text-blue-600 dark:text-blue-400 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{t.admin.editContentItem}</span>
                  </button>
                  {isAdmin ? (
                    <>
                      {mc.status === 'pending_review' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewDecision('masterclass', mc.id, 'published')}
                          className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                        >
                          {t.admin.approveAndPublish}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStatus: PublishStatus =
                              mc.status === 'published' ? 'draft' : 'published';
                            await updateDoc(doc(db, 'masterclasses', mc.id), {
                              status: nextStatus,
                              updatedAt: new Date().toISOString(),
                            });
                            await reloadCatalog();
                          }}
                          className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          {mc.status === 'published' ? t.common.unpublish : t.common.publish}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRequestDeleteMasterclass(mc)}
                        className="h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 text-xs"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    mc.status !== 'pending_review' &&
                    mc.status !== 'published' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateDoc(doc(db, 'masterclasses', mc.id), {
                            status: 'pending_review',
                            updatedAt: new Date().toISOString(),
                          });
                          await reloadCatalog();
                        }}
                        className="h-8 px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                      >
                        {t.admin.submitForApproval}
                      </button>
                    )
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
