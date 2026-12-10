import React, { useState } from 'react';
import { CheckCircle2, Flag, Loader2, X } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { sanitizeId, submitVideoReportDoc } from '../../lib/firestoreService.ts';
import { apiRequestJson } from '../../lib/apiClient.ts';
import { sanitizePublicDisplayName } from '../../shared/publicProfile.ts';
import type { VideoIssueReport, VideoIssueType } from '../../shared/types.ts';

interface ReportIssueModalProps {
  open: boolean;
  onClose: () => void;
  itemType: 'course' | 'masterclass';
  courseId?: string;
  courseTitle: string;
  lessonId?: string;
  lessonTitle: string;
  videoId: string;
  channelId?: string;
  channelName?: string;
}

const ISSUE_TYPES: VideoIssueType[] = [
  'broken_video',
  'broken_link',
  'audio_subtitles',
  'wrong_order',
  'other',
];

export function ReportIssueModal({
  open,
  onClose,
  itemType,
  courseId,
  courseTitle,
  lessonId,
  lessonTitle,
  videoId,
  channelId,
  channelName,
}: ReportIssueModalProps) {
  const { t } = useI18n();
  const { firebaseUser, account, getIdToken } = useAuth();
  const [issueType, setIssueType] = useState<VideoIssueType>('broken_video');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const getIssueLabel = (val: VideoIssueType): string => {
    switch (val) {
      case 'broken_video':
        return t.learning.reportBrokenVideo;
      case 'broken_link':
        return t.learning.reportBrokenLink;
      case 'audio_subtitles':
        return t.learning.reportAudioSubtitles;
      case 'wrong_order':
        return t.learning.reportWrongOrder;
      case 'other':
        return t.learning.reportOther;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;

    setSubmitting(true);
    setError(null);

    const reporterName = sanitizePublicDisplayName(
      account?.displayName || firebaseUser.displayName || undefined
    );

    try {
      const token = await getIdToken();
      let persisted = false;

      if (token) {
        try {
          const data = await apiRequestJson<{
            persistedByServer?: boolean;
            report?: VideoIssueReport;
          }>('/api/reports', {
            method: 'POST',
            token,
            body: {
              itemType,
              courseId,
              courseTitle,
              lessonId,
              lessonTitle,
              videoId,
              channelId,
              channelName,
              issueType,
              description: description.trim(),
              reporterName,
            },
          });
          if (data.persistedByServer) {
            persisted = true;
          } else if (data.report) {
            await submitVideoReportDoc(data.report);
            persisted = true;
          }
        } catch {
          // Fallback to direct Firestore report submission if backend is unreachable
        }
      }

      if (!persisted) {
        const now = new Date().toISOString();
        const fallbackReport: VideoIssueReport = {
          id: sanitizeId(`rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
          reporterUid: firebaseUser.uid,
          reporterName,
          ...(firebaseUser.email ? { reporterEmail: firebaseUser.email } : {}),
          itemType,
          ...(courseId ? { courseId } : {}),
          courseTitle: courseTitle.slice(0, 220),
          ...(lessonId ? { lessonId } : {}),
          lessonTitle: lessonTitle.slice(0, 220),
          videoId: videoId.slice(0, 64),
          ...(channelId ? { channelId } : {}),
          ...(channelName ? { channelName } : {}),
          issueType,
          description: description.trim().slice(0, 2000),
          status: 'open',
          createdAt: now,
          updatedAt: now,
        };
        await submitVideoReportDoc(fallbackReport);
      }

      setSubmitted(true);
      setDescription('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setSubmitted(false);
    setError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-issue-heading"
        onClick={(e) => e.stopPropagation()}
        className="max-w-lg w-full max-h-[92dvh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl"
      >
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 sticky top-0 bg-white dark:bg-slate-900 z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Flag className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="report-issue-heading" className="font-display font-bold text-base truncate">
                {t.learning.reportIssue}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {t.learning.reportIssueSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t.common.close}
            className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-500 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submitted ? (
          <div className="p-4 sm:p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
              {t.learning.reportSubmitted}
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="h-9 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              {t.common.close}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-3 text-xs space-y-1">
              <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {courseTitle}
              </p>
              <p className="text-slate-600 dark:text-slate-300 truncate">{lessonTitle}</p>
              <p className="font-mono text-[11px] text-slate-400">Video ID: {videoId}</p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.learning.reportTypeLabel}
              </label>
              <div className="grid sm:grid-cols-2 gap-2">
                {ISSUE_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={issueType === type}
                    onClick={() => setIssueType(type)}
                    className={`px-3 py-2 rounded-xl border text-start text-xs font-medium transition-colors ${
                      issueType === type
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {getIssueLabel(type)}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.learning.reportDetailsPlaceholder}
                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>

            {error && (
              <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleClose}
                className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={submitting || !firebaseUser}
                className="h-9 px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Flag className="w-3.5 h-3.5" />}
                <span>{t.learning.submitReport}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
