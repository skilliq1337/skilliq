import React, { useMemo, useState } from 'react';
import { LifeBuoy, Search, Send } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import {
  sendSupportTicketReplyDoc,
  updateSupportTicketStatusDoc,
  writeAuditLog,
} from '../../lib/firestoreService.ts';
import type {
  SupportTicket,
  SupportTicketPriority,
  SupportTicketReply,
  SupportTicketStatus,
} from '../../shared/types.ts';

export interface AdminTicketsPanelProps {
  tickets: SupportTicket[];
  selectedTicketId: string | null;
  setSelectedTicketId: (id: string | null) => void;
  ticketReplies: SupportTicketReply[];
  adminUid: string;
  adminEmail: string;
  adminName: string;
  setError: (msg: string | null) => void;
}

export function AdminTicketsPanel({
  tickets,
  selectedTicketId,
  setSelectedTicketId,
  ticketReplies,
  adminUid,
  adminEmail,
  adminName,
  setError,
}: AdminTicketsPanelProps) {
  const { t } = useI18n();
  const [ticketFilter, setTicketFilter] = useState<'all' | SupportTicketStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | SupportTicketPriority>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [ticketReplyDraft, setTicketReplyDraft] = useState('');
  const [sendingTicketReply, setSendingTicketReply] = useState(false);

  const counts = useMemo(
    () => ({
      total: tickets.length,
      open: tickets.filter((tk) => tk.status === 'open').length,
      inProgress: tickets.filter((tk) => tk.status === 'in_progress').length,
      highPriority: tickets.filter(
        (tk) => tk.priority === 'high' && (tk.status === 'open' || tk.status === 'in_progress')
      ).length,
    }),
    [tickets]
  );

  const filteredTickets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return tickets.filter((tkt) => {
      if (ticketFilter !== 'all' && tkt.status !== ticketFilter) return false;
      if (priorityFilter !== 'all' && tkt.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        tkt.subject.toLowerCase().includes(q) ||
        tkt.userName.toLowerCase().includes(q) ||
        (tkt.userEmail || '').toLowerCase().includes(q) ||
        tkt.id.toLowerCase().includes(q)
      );
    });
  }, [tickets, ticketFilter, priorityFilter, searchTerm]);

  const selectedTicket =
    filteredTickets.find((tkt) => tkt.id === selectedTicketId) || filteredTickets[0] || null;

  return (
    <div className="space-y-5">
      {/* Smart Ticket KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <p className="text-[11px] text-slate-500">{t.common.all}</p>
          <p className="font-mono tabular-nums text-xl font-bold mt-0.5">{counts.total}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <p className="text-[11px] text-amber-600 dark:text-amber-400">{t.community.statusOpen}</p>
          <p className="font-mono tabular-nums text-xl font-bold mt-0.5">{counts.open}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <p className="text-[11px] text-blue-600 dark:text-blue-400">{t.community.statusInProgress}</p>
          <p className="font-mono tabular-nums text-xl font-bold mt-0.5">{counts.inProgress}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <p className="text-[11px] text-red-600 dark:text-red-400">{t.community.prioHigh}</p>
          <p className="font-mono tabular-nums text-xl font-bold mt-0.5">{counts.highPriority}</p>
        </div>
      </div>

      {/* Filters Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'open', 'in_progress', 'resolved', 'closed'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setTicketFilter(st)}
              className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors ${
                ticketFilter === st
                  ? 'bg-blue-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {st === 'all'
                ? `${t.common.all} (${tickets.length})`
                : st === 'open'
                ? t.community.statusOpen
                : st === 'in_progress'
                ? t.community.statusInProgress
                : st === 'resolved'
                ? t.community.statusResolved
                : t.community.statusClosed}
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
              placeholder={t.admin.searchTicketsPlaceholder}
              className="w-full h-8 ps-8 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | SupportTicketPriority)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="all">{t.admin.allPriorities}</option>
            <option value="high">{t.community.prioHigh}</option>
            <option value="medium">{t.community.prioMedium}</option>
            <option value="low">{t.community.prioLow}</option>
          </select>
        </div>
      </div>

      {/* Split Pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
          {filteredTickets.length === 0 ? (
            <div className="p-8 text-center space-y-2 text-slate-400">
              <LifeBuoy className="w-7 h-7 mx-auto" />
              <p className="text-xs">{t.common.noResults}</p>
            </div>
          ) : (
            filteredTickets.map((tkt) => {
              const active = selectedTicket?.id === tkt.id;
              return (
                <button
                  key={tkt.id}
                  type="button"
                  onClick={() => setSelectedTicketId(tkt.id)}
                  className={`w-full p-4 text-start space-y-1 transition-colors ${
                    active
                      ? 'bg-blue-50/90 dark:bg-blue-950/50'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {tkt.subject}
                    </p>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
                        tkt.priority === 'high'
                          ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {tkt.status} · {tkt.priority}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">
                    {tkt.userName} {tkt.userEmail ? `(${tkt.userEmail})` : ''} · {tkt.category}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400">
                    {new Date(tkt.updatedAt).toLocaleString()}
                  </p>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col min-h-[440px]">
          {!selectedTicket ? (
            <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-400">
              {t.common.noResults}
            </div>
          ) : (
            <>
              <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <h3 className="font-display font-bold text-base break-words">
                      {selectedTicket.subject}
                    </h3>
                    <p className="text-xs text-slate-500 font-mono">
                      {selectedTicket.userName}{' '}
                      {selectedTicket.userEmail ? `(${selectedTicket.userEmail})` : ''} ·{' '}
                      {selectedTicket.category} · {selectedTicket.priority}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['open', 'in_progress', 'resolved', 'closed'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={async () => {
                          await updateSupportTicketStatusDoc({
                            ticketId: selectedTicket.id,
                            status: st,
                            adminResponderId: adminUid,
                            adminResponderName: adminName,
                          });
                          if (adminUid) {
                            await writeAuditLog({
                              actorUid: adminUid,
                              actorEmail: adminEmail,
                              action: `Ticket ${st}`,
                              targetType: 'supportTicket',
                              targetId: selectedTicket.id,
                              details: selectedTicket.subject,
                            });
                          }
                        }}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-colors ${
                          selectedTicket.status === st
                            ? 'bg-blue-600 text-white'
                            : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {st === 'open'
                          ? t.community.statusOpen
                          : st === 'in_progress'
                          ? t.community.statusInProgress
                          : st === 'resolved'
                          ? t.community.statusResolved
                          : t.community.statusClosed}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                  {selectedTicket.description}
                </div>
              </div>

              <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-72">
                {ticketReplies.map((rep) => (
                  <div
                    key={rep.id}
                    className={`p-3 rounded-xl border space-y-1 ${
                      rep.senderRole === 'admin'
                        ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900'
                        : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200/70 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold">
                        {rep.senderName}{' '}
                        {rep.senderRole === 'admin' ? `(${t.community.adminResponderLabel})` : ''}
                      </span>
                      <span className="font-mono text-slate-400">
                        {new Date(rep.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                      {rep.message}
                    </p>
                  </div>
                ))}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!adminUid || !ticketReplyDraft.trim() || sendingTicketReply) return;
                  const msg = ticketReplyDraft.trim();
                  setTicketReplyDraft('');
                  setSendingTicketReply(true);
                  try {
                    await sendSupportTicketReplyDoc({
                      ticket: selectedTicket,
                      senderId: adminUid,
                      senderName: adminName,
                      senderRole: 'admin',
                      message: msg,
                    });
                  } catch (err) {
                    setTicketReplyDraft(msg);
                    setError(err instanceof Error ? err.message : 'Unable to send reply');
                  } finally {
                    setSendingTicketReply(false);
                  }
                }}
                className="p-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
              >
                <input
                  type="text"
                  maxLength={2500}
                  value={ticketReplyDraft}
                  onChange={(e) => setTicketReplyDraft(e.target.value)}
                  placeholder={t.community.replyPlaceholder}
                  className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
                <button
                  type="submit"
                  disabled={!ticketReplyDraft.trim() || sendingTicketReply}
                  className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t.community.sendReply}</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
