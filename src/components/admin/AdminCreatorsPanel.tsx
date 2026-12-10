import React, { useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  X,
  Youtube,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { sanitizeId } from '../../lib/firestoreService.ts';
import { buildCreatorDirectoryEntries } from '../../shared/learning.ts';
import { formatCompactCount } from '../../shared/youtube.ts';
import { openSafeExternalUrl } from '../../lib/desktopBridge.ts';
import type {
  Course,
  CreatorChannel,
  Masterclass,
  YouTubeVideoImportResult,
} from '../../shared/types.ts';

export interface AdminCreatorsPanelProps {
  creators: CreatorChannel[];
  courses: Course[];
  masterclasses: Masterclass[];
  youtubeConfigured: boolean;
  busy: boolean;
  setBusy: (b: boolean) => void;
  setError: (msg: string | null) => void;
  setSuccess: (msg: string | null) => void;
  importYouTubeVideo: (urlOrId: string) => Promise<YouTubeVideoImportResult>;
  saveCreatorProfile: (creator: CreatorChannel) => Promise<void>;
  onRequestDeleteCreator: (creator: CreatorChannel) => void;
  onRequestPruneOrphans: (orphanIds: string[]) => void;
}

async function compressCreatorAvatar(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image file'));
    image.src = dataUrl;
  });

  const maxDim = 400;
  const ratio = Math.min(maxDim / img.width, maxDim / img.height, 1);
  const w = Math.max(1, Math.round(img.width * ratio));
  const h = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(img, 0, 0, w, h);

  return canvas.toDataURL('image/jpeg', 0.82);
}

export function AdminCreatorsPanel({
  creators,
  courses,
  masterclasses,
  youtubeConfigured,
  busy,
  setBusy,
  setError,
  setSuccess,
  importYouTubeVideo,
  saveCreatorProfile,
  onRequestDeleteCreator,
  onRequestPruneOrphans,
}: AdminCreatorsPanelProps) {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [ytImportInput, setYtImportInput] = useState('');
  const [importingYt, setImportingYt] = useState(false);

  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [channelIdInput, setChannelIdInput] = useState('');
  const [channelName, setChannelName] = useState('');
  const [channelUrl, setChannelUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [description, setDescription] = useState('');
  const [subscriberCountInput, setSubscriberCountInput] = useState('');
  const [subscriberCountHidden, setSubscriberCountHidden] = useState(false);

  const entries = useMemo(
    () => buildCreatorDirectoryEntries(creators, courses, masterclasses),
    [creators, courses, masterclasses]
  );

  const orphanIds = useMemo(
    () => entries.filter((e) => e.totalLinkedCount === 0).map((e) => e.creator.channelId),
    [entries]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (item) =>
        item.creator.channelName.toLowerCase().includes(q) ||
        item.creator.channelId.toLowerCase().includes(q) ||
        (item.creator.description || '').toLowerCase().includes(q)
    );
  }, [entries, searchQuery]);

  const resetForm = () => {
    setEditingChannelId(null);
    setChannelIdInput('');
    setChannelName('');
    setChannelUrl('');
    setThumbnailUrl('');
    setDescription('');
    setSubscriberCountInput('');
    setSubscriberCountHidden(false);
  };

  const handleLoadIntoForm = (creator: CreatorChannel) => {
    setEditingChannelId(creator.channelId);
    setChannelIdInput(creator.channelId);
    setChannelName(creator.channelName);
    setChannelUrl(creator.channelUrl);
    setThumbnailUrl(creator.thumbnailUrl || '');
    setDescription(creator.description || '');
    setSubscriberCountInput(
      creator.subscriberCount !== null && creator.subscriberCount !== undefined
        ? String(creator.subscriberCount)
        : ''
    );
    setSubscriberCountHidden(Boolean(creator.subscriberCountHidden));
  };

  const handleFetchChannelFromVideo = async () => {
    if (!ytImportInput.trim()) return;
    setImportingYt(true);
    setError(null);
    try {
      const res = await importYouTubeVideo(ytImportInput.trim());
      handleLoadIntoForm(res.channel);
      setEditingChannelId(null);
      setSuccess(`Loaded YouTube channel "${res.channel.channelName}" into the form.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch creator from YouTube URL');
    } finally {
      setImportingYt(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressCreatorAvatar(file);
      setThumbnailUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load image');
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = channelName.trim().slice(0, 160);
    if (!cleanName) return;

    const rawId =
      editingChannelId ||
      channelIdInput.trim() ||
      `creator_${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString(36)}`;
    const safeId = sanitizeId(rawId);
    if (!safeId) {
      setError('Channel ID must contain valid alphanumeric, dash, or underscore characters.');
      return;
    }

    const parsedSubs = subscriberCountInput.trim()
      ? Math.max(0, Number.parseInt(subscriberCountInput.trim(), 10))
      : null;

    const finalUrl = (
      channelUrl.trim() || `https://www.youtube.com/channel/${encodeURIComponent(safeId)}`
    ).slice(0, 256);

    const existing = creators.find((c) => c.channelId === safeId);

    setBusy(true);
    setError(null);
    try {
      await saveCreatorProfile({
        channelId: safeId,
        channelName: cleanName,
        description: description.trim().slice(0, 1500),
        thumbnailUrl: thumbnailUrl.trim(),
        subscriberCount: Number.isFinite(parsedSubs) ? parsedSubs : null,
        subscriberCountHidden,
        videoCount: existing?.videoCount ?? null,
        channelUrl: finalUrl,
        syncedAt: new Date().toISOString(),
      });
      setSuccess(
        editingChannelId
          ? `Updated creator profile "${cleanName}".`
          : `Added creator profile "${cleanName}" to Original Creator Program.`
      );
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save creator profile');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* LEFT: Add / Edit Original Creator Form */}
      <form
        onSubmit={handleSave}
        className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display font-bold text-sm">
              {editingChannelId ? t.admin.editCreatorTitle : t.admin.addCreatorTitle}
            </h2>
          </div>
          {editingChannelId && (
            <button
              type="button"
              onClick={resetForm}
              className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t.common.cancel}</span>
            </button>
          )}
        </div>

        {/* Optional YouTube Quick Fetch */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-2">
          <label
            htmlFor="yt-creator-fetch"
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <Youtube className="w-3.5 h-3.5 text-red-600" />
            <span>{t.admin.importCreatorFromYtLabel}</span>
          </label>
          <div className="flex gap-2">
            <input
              id="yt-creator-fetch"
              type="text"
              value={ytImportInput}
              onChange={(e) => setYtImportInput(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              disabled={!youtubeConfigured || importingYt}
              className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="button"
              disabled={!youtubeConfigured || !ytImportInput.trim() || importingYt}
              onClick={() => void handleFetchChannelFromVideo()}
              className="h-9 px-3 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              {importingYt ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{t.admin.fetchChannelBtn}</span>
            </button>
          </div>
          {!youtubeConfigured && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              {t.admin.youtubeNotConfiguredNotice}
            </p>
          )}
        </div>

        <div className="space-y-3">
          <div className="space-y-1">
            <label
              htmlFor="creator-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              {t.admin.creatorNameLabel} *
            </label>
            <input
              id="creator-name"
              type="text"
              required
              maxLength={160}
              value={channelName}
              onChange={(e) => setChannelName(e.target.value)}
              placeholder="e.g. Elzero Web School"
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="creator-id"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {t.admin.creatorIdLabel}
              </label>
              <input
                id="creator-id"
                type="text"
                maxLength={128}
                disabled={Boolean(editingChannelId)}
                value={channelIdInput}
                onChange={(e) => setChannelIdInput(e.target.value)}
                placeholder="UCxxxxxx (auto if blank)"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 disabled:opacity-60 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="creator-subs"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {t.learning.subscribersLabel}
              </label>
              <input
                id="creator-subs"
                type="number"
                min={0}
                value={subscriberCountInput}
                onChange={(e) => setSubscriberCountInput(e.target.value)}
                placeholder="e.g. 1200000"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={subscriberCountHidden}
              onChange={(e) => setSubscriberCountHidden(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700"
            />
            <span>{t.common.hiddenByCreator}</span>
          </label>

          <div className="space-y-1">
            <label
              htmlFor="creator-url"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              {t.admin.creatorUrlLabel}
            </label>
            <input
              id="creator-url"
              type="url"
              maxLength={256}
              value={channelUrl}
              onChange={(e) => setChannelUrl(e.target.value)}
              placeholder="https://www.youtube.com/@channel"
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="creator-avatar"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {t.admin.creatorAvatarLabel}
              </label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
              >
                <ImageIcon className="w-3 h-3" />
                <span>{t.admin.uploadThumbnail}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleAvatarUpload(e)}
                className="hidden"
              />
            </div>
            <div className="flex items-center gap-2.5">
              {thumbnailUrl ? (
                <img
                  src={thumbnailUrl}
                  alt={channelName || 'Creator'}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs font-bold text-slate-500 shrink-0">
                  {(channelName || 'C').slice(0, 1).toUpperCase()}
                </div>
              )}
              <input
                id="creator-avatar"
                type="text"
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                placeholder="https://yt3.ggpht.com/..."
                className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="creator-desc"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              {t.admin.creatorDescLabel}
            </label>
            <textarea
              id="creator-desc"
              rows={3}
              maxLength={1500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Channel focus, language, and educational background..."
              className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs resize-y focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy || !channelName.trim()}
          className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>{editingChannelId ? t.common.save : t.admin.saveCreatorBtn}</span>
        </button>
      </form>

      {/* RIGHT: Live Synced Original Creators List */}
      <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-base flex items-center gap-2">
              <span>{t.admin.tabCreators}</span>
              <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-mono tabular-nums">
                {creators.length}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.admin.creatorsPanelSubtitle}
            </p>
          </div>

          {orphanIds.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onRequestPruneOrphans(orphanIds)}
              className="h-8 px-3 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {t.admin.pruneEmptyCreatorsBtn} ({orphanIds.length})
              </span>
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.publicPages.creatorsSearchPlaceholder}
            className="w-full h-9 ps-9 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        {filteredEntries.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-1">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {t.publicPages.creatorsEmptyTitle}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.publicPages.creatorsEmptyBody}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[640px] overflow-y-auto pe-1">
            {filteredEntries.map((entry) => {
              const cr = entry.creator;
              return (
                <div
                  key={cr.channelId}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {cr.thumbnailUrl ? (
                      <img
                        src={cr.thumbnailUrl}
                        alt={cr.channelName}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-full bg-blue-600 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                        {cr.channelName.slice(0, 1).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-display font-bold text-sm text-slate-900 dark:text-white truncate">
                          {cr.channelName}
                        </span>
                        <BadgeCheck className="w-4 h-4 text-blue-500 shrink-0" />
                        {entry.totalLinkedCount === 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] font-mono text-slate-600 dark:text-slate-400">
                            0 items
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                        {cr.channelId} ·{' '}
                        {cr.subscriberCountHidden || cr.subscriberCount === null
                          ? t.common.hiddenByCreator
                          : `${formatCompactCount(cr.subscriberCount)} ${t.learning.subscribersLabel}`}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <span>
                          {entry.publishedCoursesCount} {t.nav.courses}
                        </span>
                        <span>·</span>
                        <span>
                          {entry.publishedProjectsCount} {t.nav.projects}
                        </span>
                        <span>·</span>
                        <span>
                          {entry.publishedMasterclassesCount} {t.nav.masterclasses}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => void openSafeExternalUrl(cr.channelUrl)}
                      title={t.common.openInYouTube}
                      className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadIntoForm(cr)}
                      title={t.common.edit}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{t.common.edit}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRequestDeleteCreator(cr)}
                      title={t.common.delete}
                      className="h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/50 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.common.delete}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
