import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { openSafeExternalUrl } from '../../lib/desktopBridge.ts';
import type {
  Course,
  VideoIssueReport,
  VideoIssueStatus,
  VideoIssueType,
} from '../../shared/types.ts';

export interface AdminReportsPanelProps {
  reports: VideoIssueReport[];
  courses: Course[];
  busy: boolean;
  adminNoteDrafts: Record<string, string>;
  setAdminNoteDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onRefreshRecords: () => Promise<void>;
  onRefreshCourseMetadata: (course: Course) => Promise<void>;
  onUpdateReportStatus: (report: VideoIssueReport, status: VideoIssueStatus) => Promise<void>;
  onRequestDeleteReport: (report: VideoIssueReport) => void;
}

export function AdminReportsPanel({
  reports,
  courses,
  busy,
  adminNoteDrafts,
  setAdminNoteDrafts,
  onRefreshRecords,
  onRefreshCourseMetadata,
  onUpdateReportStatus,
  onRequestDeleteReport,
}: AdminReportsPanelProps) {
  const { t } = useI18n();
  const [reportFilter, setReportFilter] = useState<'all' | VideoIssueStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | VideoIssueType>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const getIssueTypeLabel = (type: VideoIssueType): string => {
    switch (type) {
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

  const getReportStatusLabel = (status: VideoIssueStatus): string => {
    switch (status) {
      case 'open':
        return t.admin.reportStatusOpen;
      case 'in_review':
        return t.admin.reportStatusInReview;
      case 'resolved':
        return t.admin.reportStatusResolved;
      case 'dismissed':
        return t.admin.reportStatusDismissed;
    }
  };

  const counts = useMemo(
    () => ({
      total: reports.length,
      open: reports.filter((r) => r.status === 'open').length,
      inReview: reports.filter((r) => r.status === 'in_review').length,
      resolved: reports.filter((r) => r.status === 'resolved').length,
    }),
    [reports]
  );

  const filteredReports = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return reports.filter((r) => {
      if (reportFilter !== 'all' && r.status !== reportFilter) return false;
      if (typeFilter !== 'all' && r.issueType !== typeFilter) return false;
      if (!q) return true;
      return (
        r.courseTitle.toLowerCase().includes(q) ||
        r.lessonTitle.toLowerCase().includes(q) ||
        r.reporterName.toLowerCase().includes(q) ||
        r.videoId.toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q)
      );
    });
  }, [reports, reportFilter, typeFilter, searchTerm]);

  return (
    <div className="space-y-5">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <p className="text-[11px] text-slate-500">{t.common.all}</p>
          <p className="font-mono tabular-nums text-xl font-bold mt-0.5">{counts.total}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <p className="text-[11px] text-amber-600 dark:text-amber-400">{t.admin.reportStatusOpen}</p>
          <p className="font-mono tabular-nums text-xl font-bold mt-0.5">{counts.open}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <p className="text-[11px] text-blue-600 dark:text-blue-400">{t.admin.reportStatusInReview}</p>
          <p className="font-mono tabular-nums text-xl font-bold mt-0.5">{counts.inReview}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400">{t.admin.reportStatusResolved}</p>
          <p className="font-mono tabular-nums text-xl font-bold mt-0.5">{counts.resolved}</p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'open', 'in_review', 'resolved', 'dismissed'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setReportFilter(st)}
              className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors ${
                reportFilter === st
                  ? 'bg-blue-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {st === 'all' ? `${t.common.all} (${reports.length})` : getReportStatusLabel(st)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t.admin.searchReportsPlaceholder}
              className="w-full h-8 ps-8 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | VideoIssueType)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="all">{t.common.all}</option>
            <option value="broken_video">{t.learning.reportBrokenVideo}</option>
            <option value="broken_link">{t.learning.reportBrokenLink}</option>
            <option value="audio_subtitles">{t.learning.reportAudioSubtitles}</option>
            <option value="wrong_order">{t.learning.reportWrongOrder}</option>
            <option value="other">{t.learning.reportOther}</option>
          </select>
          <button
            type="button"
            onClick={() => void onRefreshRecords()}
            className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.common.refresh}</span>
          </button>
        </div>
      </div>

      {/* Reports List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
        {filteredReports.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Flag className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm text-slate-500">{t.common.noResults}</p>
          </div>
        ) : (
          filteredReports.map((report) => {
            const matchedCourse = report.courseId
              ? courses.find((c) => c.id === report.courseId)
              : undefined;
            const noteValue =
              adminNoteDrafts[report.id] !== undefined
                ? adminNoteDrafts[report.id]
                : report.adminNote || '';

            return (
              <div key={report.id} className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold ${
                          report.status === 'resolved'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : report.status === 'in_review'
                            ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                            : report.status === 'dismissed'
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {report.status === 'resolved' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : report.status === 'in_review' ? (
                          <Clock className="w-3 h-3" />
                        ) : report.status === 'dismissed' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <AlertTriangle className="w-3 h-3" />
                        )}
                        <span>{getReportStatusLabel(report.status)}</span>
                      </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {getIssueTypeLabel(report.issueType)}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono text-slate-500">
                        {new Date(report.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 break-words">
                      {report.courseTitle} — {report.lessonTitle}
                    </p>
                    <p className="text-xs font-mono text-slate-500 break-all">
                      Video ID: {report.videoId} · {report.reporterName}
                      {report.reporterEmail ? ` (${report.reporterEmail})` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        void openSafeExternalUrl(
                          `https://www.youtube.com/watch?v=${encodeURIComponent(report.videoId)}`
                        )
                      }
                      className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t.admin.openVideoLink}</span>
                    </button>
                    {matchedCourse && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onRefreshCourseMetadata(matchedCourse)}
                        className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{t.common.refresh}</span>
                      </button>
                    )}
                  </div>
                </div>

                {report.description && (
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 rounded-lg p-3 whitespace-pre-wrap">
                    {report.description}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1">
                  <input
                    type="text"
                    value={noteValue}
                    onChange={(e) =>
                      setAdminNoteDrafts((prev) => ({ ...prev, [report.id]: e.target.value }))
                    }
                    placeholder={t.admin.adminNotePlaceholder}
                    className="flex-1 min-w-0 w-full h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onUpdateReportStatus(report, 'in_review')}
                      className="h-8 px-2.5 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 text-xs font-medium hover:bg-blue-50 dark:hover:bg-blue-950/40"
                    >
                      {t.admin.markInReview}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onUpdateReportStatus(report, 'resolved')}
                      className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      {t.admin.resolveReport}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onUpdateReportStatus(report, 'dismissed')}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium"
                    >
                      {t.admin.dismissReport}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRequestDeleteReport(report)}
                      className="h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 text-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
