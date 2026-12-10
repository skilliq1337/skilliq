import React, { useMemo, useState } from 'react';
import { Download, Search, ShieldCheck } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import type { AuditLog } from '../../shared/types.ts';

export interface AdminAuditLogPanelProps {
  auditLogs: AuditLog[];
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeCsv(val: string): string {
  const safe = String(val ?? '').replace(/"/g, '""');
  return `"${safe}"`;
}

export function AdminAuditLogPanel({ auditLogs }: AdminAuditLogPanelProps) {
  const { t } = useI18n();
  const [searchTerm, setSearchTerm] = useState('');
  const [targetFilter, setTargetFilter] = useState('all');

  const targetTypes = useMemo(() => {
    const set = new Set<string>();
    for (const log of auditLogs) {
      if (log.targetType) set.add(log.targetType);
    }
    return Array.from(set).sort();
  }, [auditLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (targetFilter !== 'all' && log.targetType !== targetFilter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.actorEmail.toLowerCase().includes(q) ||
        log.targetType.toLowerCase().includes(q) ||
        log.targetId.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, targetFilter, searchTerm]);

  const handleExportCsv = () => {
    const headers = ['Timestamp', 'Actor', 'Action', 'TargetType', 'TargetId', 'Details'];
    const rows = filteredLogs.map((l) =>
      [
        escapeCsv(l.createdAt),
        escapeCsv(l.actorEmail),
        escapeCsv(l.action),
        escapeCsv(l.targetType),
        escapeCsv(l.targetId),
        escapeCsv(l.details),
      ].join(',')
    );
    triggerDownload(
      `skilliq-audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
      [headers.join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8;'
    );
  };

  const handleExportJson = () => {
    triggerDownload(
      `skilliq-audit-log-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(filteredLogs, null, 2),
      'application/json;charset=utf-8;'
    );
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="font-display font-bold text-sm flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-blue-600" />
          <span>
            {t.admin.tabAudit} ({filteredLogs.length})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t.admin.searchAuditPlaceholder}
              className="w-full h-8 ps-8 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>
          <select
            value={targetFilter}
            onChange={(e) => setTargetFilter(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          >
            <option value="all">{t.admin.allTargets}</option>
            {targetTypes.map((tt) => (
              <option key={tt} value={tt}>
                {tt}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredLogs.length === 0}
            className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.admin.exportCsv}</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={filteredLogs.length === 0}
            className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.admin.exportJson}</span>
          </button>
        </div>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">{t.common.noResults}</div>
        ) : (
          filteredLogs.map((log) => (
            <div
              key={log.id}
              className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold break-words">
                  {log.action} ·{' '}
                  <span className="font-mono text-slate-500">
                    {log.targetType}/{log.targetId}
                  </span>
                </p>
                <p className="text-slate-500 break-words">
                  {log.actorEmail} — {log.details}
                </p>
              </div>
              <span className="font-mono tabular-nums text-slate-400">
                {new Date(log.createdAt).toLocaleString()}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
