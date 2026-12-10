import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Inbox,
  Mail,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { updateContactMessageDoc, writeAuditLog } from '../../lib/firestoreService.ts';
import type {
  ContactMessage,
  ContactMessageStatus,
  ContactMessageTopic,
} from '../../shared/types.ts';

export interface AdminContactMessagesPanelProps {
  messages: ContactMessage[];
  selectedMessageId: string | null;
  setSelectedMessageId: (id: string | null) => void;
  adminUid: string;
  adminEmail: string;
  adminName: string;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  setError: (msg: string | null) => void;
  setSuccess: (msg: string | null) => void;
  onRequestDeleteMessage: (message: ContactMessage) => void;
}

export function AdminContactMessagesPanel({
  messages,
  selectedMessageId,
  setSelectedMessageId,
  adminUid,
  adminEmail,
  adminName,
  busy,
  setBusy,
  setError,
  setSuccess,
  onRequestDeleteMessage,
}: AdminContactMessagesPanelProps) {
  const { t } = useI18n();
  const [statusFilter, setStatusFilter] = useState<'all' | ContactMessageStatus>('all');
  const [topicFilter, setTopicFilter] = useState<'all' | ContactMessageTopic>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const counts = useMemo(
    () => ({
      total: messages.length,
      newCount: messages.filter((m) => m.status === 'new').length,
      inProgress: messages.filter((m) => m.status === 'in_progress').length,
      replied: messages.filter((m) => m.status === 'replied').length,
    }),
    [messages]
  );

  const filteredMessages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return messages.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (topicFilter !== 'all' && m.topic !== topicFilter) return false;
      if (!q) return true;
      return (
        m.senderName.toLowerCase().includes(q) ||
        m.senderEmail.toLowerCase().includes(q) ||
        m.message.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q)
      );
    });
  }, [messages, statusFilter, topicFilter, searchTerm]);

  const selectedMessage =
    filteredMessages.find((m) => m.id === selectedMessageId) || filteredMessages[0] || null;

  useEffect(() => {
    setNoteDraft(selectedMessage?.adminNote || '');
  }, [selectedMessage?.id, selectedMessage?.adminNote]);

  const getTopicLabel = (topic: ContactMessageTopic): string => {
    switch (topic) {
      case 'creator':
        return t.publicPages.contactTopicCreator;
      case 'copyright':
        return t.publicPages.contactTopicCopyright;
      case 'technical':
        return t.publicPages.contactTopicTechnical;
      default:
        return t.publicPages.contactTopicGeneral;
    }
  };

  const getStatusLabel = (status: ContactMessageStatus): string => {
    switch (status) {
      case 'new':
        return t.admin.msgStatusNew;
      case 'in_progress':
        return t.admin.msgStatusInProgress;
      case 'replied':
        return t.admin.msgStatusReplied;
      case 'archived':
        return t.admin.msgStatusArchived;
    }
  };

  const getStatusBadgeClasses = (status: ContactMessageStatus): string => {
    switch (status) {
      case 'new':
        return 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300';
      case 'in_progress':
        return 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300';
      case 'replied':
        return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300';
      case 'archived':
        return 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400';
    }
  };

  const handleUpdateMessage = async (
    msg: ContactMessage,
    nextStatus: ContactMessageStatus,
    nextNote?: string
  ) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await updateContactMessageDoc({
        messageId: msg.id,
        status: nextStatus,
        ...(typeof nextNote === 'string' ? { adminNote: nextNote } : {}),
        handledByUid: adminUid,
        handledByName: adminName,
      });
      if (adminUid) {
        await writeAuditLog({
          actorUid: adminUid,
          actorEmail: adminEmail,
          action: `Contact message ${nextStatus}`,
          targetType: 'contactMessage',
          targetId: msg.id,
          details: `${msg.senderName} (${msg.senderEmail})`,
        });
      }
      setSuccess(t.admin.updatedNotice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update message');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiedId(email);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Subtitle */}
      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
        {t.admin.contactMessagesSubtitle}
      </p>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <p className="text-[11px] text-slate-500">{t.common.all}</p>
          <p className="font-mono tabular-nums text-xl font-bold mt-0.5">{counts.total}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <p className="text-[11px] text-amber-600 dark:text-amber-400">{t.admin.msgStatusNew}</p>
          <p className="font-mono tabular-nums text-xl font-bold mt-0.5">{counts.newCount}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <p className="text-[11px] text-blue-600 dark:text-blue-400">
            {t.admin.msgStatusInProgress}
          </p>
          <p className="font-mono tabular-nums text-xl font-bold mt-0.5">{counts.inProgress}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
            {t.admin.msgStatusReplied}
          </p>
          <p className="font-mono tabular-nums text-xl font-bold mt-0.5">{counts.replied}</p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'new', 'in_progress', 'replied', 'archived'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors ${
                statusFilter === st
                  ? 'bg-blue-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {st === 'all' ? `${t.common.all} (${messages.length})` : getStatusLabel(st)}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t.admin.searchMessagesPlaceholder}
              className="w-full h-8 ps-8 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <select
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value as 'all' | ContactMessageTopic)}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="all">{t.admin.allTopics}</option>
            <option value="general">{t.publicPages.contactTopicGeneral}</option>
            <option value="creator">{t.publicPages.contactTopicCreator}</option>
            <option value="copyright">{t.publicPages.contactTopicCopyright}</option>
            <option value="technical">{t.publicPages.contactTopicTechnical}</option>
          </select>
        </div>
      </div>

      {/* Split Pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 max-h-[560px] overflow-y-auto">
          {filteredMessages.length === 0 ? (
            <div className="p-8 text-center space-y-2 text-slate-400">
              <Inbox className="w-7 h-7 mx-auto" />
              <p className="text-xs">{t.common.noResults}</p>
            </div>
          ) : (
            filteredMessages.map((msg) => {
              const active = selectedMessage?.id === msg.id;
              return (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => setSelectedMessageId(msg.id)}
                  className={`w-full p-4 text-start space-y-1.5 transition-colors ${
                    active
                      ? 'bg-blue-50/90 dark:bg-blue-950/50'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {msg.senderName}
                    </p>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${getStatusBadgeClasses(
                        msg.status
                      )}`}
                    >
                      {getStatusLabel(msg.status)}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 truncate">{msg.senderEmail}</p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                    {msg.message}
                  </p>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 pt-0.5">
                    <span className="truncate font-medium text-blue-600 dark:text-blue-400">
                      {getTopicLabel(msg.topic)}
                    </span>
                    <span className="font-mono shrink-0">
                      {new Date(msg.createdAt).toLocaleString()}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col min-h-[440px]">
          {!selectedMessage ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-xs text-slate-400 space-y-2">
              <Inbox className="w-7 h-7" />
              <span>{t.common.noResults}</span>
            </div>
          ) : (
            <div className="p-4 sm:p-6 space-y-5">
              {/* Top Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${getStatusBadgeClasses(
                        selectedMessage.status
                      )}`}
                    >
                      {getStatusLabel(selectedMessage.status)}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                      {getTopicLabel(selectedMessage.topic)}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {selectedMessage.userId
                        ? t.admin.signedInSenderBadge
                        : t.admin.guestSenderBadge}
                    </span>
                  </div>
                  <h3 className="font-display font-bold text-lg text-slate-900 dark:text-white">
                    {selectedMessage.senderName}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
                    <span>{selectedMessage.senderEmail}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyEmail(selectedMessage.senderEmail)}
                      className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-sans inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {copiedId === selectedMessage.senderEmail ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-500" />
                          <span>{t.publicPages.contactEmailCopied}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>{t.admin.copySenderEmail}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
                    <Clock className="w-3 h-3" />
                    <span>{new Date(selectedMessage.createdAt).toLocaleString()}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`mailto:${encodeURIComponent(
                      selectedMessage.senderEmail
                    )}?subject=${encodeURIComponent(
                      `Re: [SKILLIQ] ${getTopicLabel(selectedMessage.topic)}`
                    )}`}
                    className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{t.admin.replyViaEmail}</span>
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRequestDeleteMessage(selectedMessage)}
                    className="h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs"
                    aria-label={t.common.delete}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Message Body */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 text-xs sm:text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {selectedMessage.message}
              </div>

              {/* Status Actions */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {t.admin.msgStatusLabel}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {(['new', 'in_progress', 'replied', 'archived'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleUpdateMessage(selectedMessage, st, noteDraft)}
                      className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                        selectedMessage.status === st
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {st === 'replied' && <CheckCircle2 className="w-3.5 h-3.5" />}
                      <span>{getStatusLabel(st)}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Internal Admin Note */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleUpdateMessage(selectedMessage, selectedMessage.status, noteDraft);
                }}
                className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800"
              >
                <label
                  htmlFor="admin-contact-note"
                  className="block text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  {t.admin.adminNotePlaceholder}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="admin-contact-note"
                    type="text"
                    maxLength={1000}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder={t.admin.adminNotePlaceholder}
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5 text-blue-600" />
                    <span>{t.admin.saveAdminNote}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
