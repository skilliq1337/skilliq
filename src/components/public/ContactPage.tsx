import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  LifeBuoy,
  Mail,
  MessageSquare,
  Send,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { getLegalPoliciesCopy } from '../../i18n/legalPolicies.ts';
import { useAuth } from '../../contexts/AuthContext.tsx';
import {
  createContactMessageDoc,
  createSupportTicketDoc,
} from '../../lib/firestoreService.ts';
import { apiRequestJson } from '../../lib/apiClient.ts';
import type {
  AppRoute,
  ContactMessageTopic,
  SupportTicketCategory,
} from '../../shared/types.ts';

export type ContactTopic = ContactMessageTopic;

interface ContactPageProps {
  onNavigate: (route: AppRoute) => void;
  onBack: () => void;
  initialTopic?: ContactTopic;
  initialMessage?: string;
  prefillNonce?: number;
}

export function ContactPage({
  onNavigate,
  onBack,
  initialTopic = 'general',
  initialMessage = '',
  prefillNonce = 0,
}: ContactPageProps) {
  const { t, language } = useI18n();
  const legal = getLegalPoliciesCopy(language);
  const prefersReducedMotion = useReducedMotion();
  const { firebaseUser, profile, account } = useAuth();

  const policyLinks: Array<{ route: AppRoute; label: string }> = [
    { route: 'privacy', label: legal.tabs.privacy },
    { route: 'terms', label: legal.tabs.terms },
    { route: 'cookies', label: legal.tabs.cookies },
    { route: 'accessibility', label: legal.tabs.accessibility },
    { route: 'copyright', label: legal.tabs.copyright },
    { route: 'contact', label: legal.tabs.contact },
  ];

  const [contactTopic, setContactTopic] = useState<ContactTopic>(initialTopic);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState(initialMessage);
  const [contactBusy, setContactBusy] = useState(false);
  const [contactResultMode, setContactResultMode] = useState<'email' | 'ticket' | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (prefillNonce > 0) {
      setContactTopic(initialTopic);
      if (initialMessage) setContactMessage(initialMessage);
      setContactResultMode(null);
      setContactError(null);
    }
  }, [initialMessage, initialTopic, prefillNonce]);

  useEffect(() => {
    if (firebaseUser) {
      if (!contactName && (profile?.fullName || account?.displayName)) {
        setContactName(profile?.fullName || account?.displayName || '');
      }
      if (!contactEmail && (account?.email || firebaseUser.email)) {
        setContactEmail(account?.email || firebaseUser.email || '');
      }
    }
  }, [account?.displayName, account?.email, contactEmail, contactName, firebaseUser, profile?.fullName]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const getTopicLabel = (topic: ContactTopic): string => {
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

  const buildFormattedMessage = (): string => {
    const senderName = contactName.trim() || legal.contactExtras.visitorFallback;
    const senderEmail = contactEmail.trim() || 'N/A';
    return [
      `${legal.contactExtras.topicLineLabel}: ${getTopicLabel(contactTopic)}`,
      `${legal.contactExtras.nameLineLabel}: ${senderName}`,
      `${legal.contactExtras.replyEmailLineLabel}: ${senderEmail}`,
      '',
      contactMessage.trim(),
    ].join('\n');
  };

  const handleSubmitContactMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = contactName.trim();
    const cleanEmail = contactEmail.trim();
    const cleanMsg = contactMessage.trim();
    if (!cleanName || !cleanEmail || !cleanMsg || contactBusy) return;

    setContactBusy(true);
    setContactError(null);
    setContactResultMode(null);

    try {
      await createContactMessageDoc({
        senderName: cleanName,
        senderEmail: cleanEmail,
        topic: contactTopic,
        message: cleanMsg,
        userId: firebaseUser?.uid,
      });
      setContactResultMode('email');
      setContactMessage('');
    } catch (err) {
      let deliveredViaFallback = false;

      // Fallback 1: Server endpoint (succeeds when Admin SDK IAM is available)
      try {
        const data = await apiRequestJson<{ persistedByServer?: boolean }>(
          '/api/contact-messages',
          {
            method: 'POST',
            body: {
              senderName: cleanName,
              senderEmail: cleanEmail,
              topic: contactTopic,
              message: cleanMsg,
            },
          }
        );
        if (data.persistedByServer) {
          deliveredViaFallback = true;
          setContactResultMode('email');
          setContactMessage('');
        }
      } catch {
        // continue to next fallback
      }

      // Fallback 2: If signed in and contactMessages rule is not yet deployed, log as support ticket for Admin Console
      if (!deliveredViaFallback && firebaseUser) {
        try {
          const ticketCategory: SupportTicketCategory =
            contactTopic === 'technical'
              ? 'technical'
              : contactTopic === 'copyright' || contactTopic === 'creator'
              ? 'course_content'
              : 'other';
          await createSupportTicketDoc({
            userId: firebaseUser.uid,
            userName: cleanName,
            userEmail: cleanEmail,
            subject: `[${getTopicLabel(contactTopic)}] ${cleanMsg.slice(0, 90)}`,
            category: ticketCategory,
            priority: contactTopic === 'copyright' ? 'high' : 'medium',
            description: buildFormattedMessage(),
          });
          deliveredViaFallback = true;
          setContactResultMode('ticket');
          setContactMessage('');
        } catch {
          // surface original error below
        }
      }

      if (!deliveredViaFallback) {
        setContactError(
          err instanceof Error ? err.message : legal.contactExtras.sendErrorFallback
        );
      }
    } finally {
      setContactBusy(false);
    }
  };

  const handleSubmitAsTicket = async () => {
    if (!firebaseUser || !contactMessage.trim() || contactBusy) return;
    setContactBusy(true);
    setContactError(null);
    setContactResultMode(null);
    try {
      const ticketCategory: SupportTicketCategory =
        contactTopic === 'technical'
          ? 'technical'
          : contactTopic === 'copyright' || contactTopic === 'creator'
          ? 'course_content'
          : 'other';

      await createSupportTicketDoc({
        userId: firebaseUser.uid,
        userName: contactName.trim() || profile?.fullName || account?.displayName || 'Student',
        userEmail: contactEmail.trim() || account?.email || firebaseUser.email || undefined,
        subject: `[${getTopicLabel(contactTopic)}] ${contactMessage.trim().slice(0, 90)}`,
        category: ticketCategory,
        priority: contactTopic === 'copyright' ? 'high' : 'medium',
        description: buildFormattedMessage(),
      });
      setContactResultMode('ticket');
      setContactMessage('');
    } catch (err) {
      setContactError(
        err instanceof Error ? err.message : legal.contactExtras.ticketErrorFallback
      );
    } finally {
      setContactBusy(false);
    }
  };

  const topics: Array<{ id: ContactTopic; label: string; icon: React.ReactNode }> = [
    {
      id: 'general',
      label: t.publicPages.contactTopicGeneral,
      icon: <MessageSquare className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />,
    },
    {
      id: 'creator',
      label: t.publicPages.contactTopicCreator,
      icon: <BadgeCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />,
    },
    {
      id: 'copyright',
      label: t.publicPages.contactTopicCopyright,
      icon: <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />,
    },
    {
      id: 'technical',
      label: t.publicPages.contactTopicTechnical,
      icon: <Wrench className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />,
    },
  ];

  return (
    <div className="w-full overflow-x-clip bg-slate-50 dark:bg-[#060913] text-slate-900 dark:text-slate-100">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden border-b border-slate-200/80 dark:border-white/[0.08]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_50%_-15%,rgba(37,99,235,0.16),transparent_70%)] dark:bg-[radial-gradient(ellipse_75%_55%_at_50%_-15%,rgba(59,130,246,0.24),transparent_70%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(148,163,184,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.08)_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_80%)]"
        />

        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 pt-6 sm:pt-10 pb-14 sm:pb-20 space-y-10">
          <div>
            <button
              type="button"
              onClick={onBack}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 backdrop-blur-sm transition-colors"
            >
              <ArrowLeft aria-hidden="true" className="w-4 h-4 rtl:rotate-180" />
              <span>{t.common.back}</span>
            </button>
          </div>

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="max-w-3xl space-y-5"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-blue-200/80 dark:border-blue-500/25 bg-blue-50/90 dark:bg-blue-500/10 text-xs font-semibold text-blue-700 dark:text-blue-300">
              <Mail className="w-4 h-4 shrink-0" />
              <span>{t.publicPages.contactBadge}</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.06] text-slate-900 dark:text-white text-balance">
              {t.publicPages.contactTitle}
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              {t.publicPages.contactSubtitle}
            </p>
          </motion.div>

          <nav
            aria-label={legal.ariaPolicies}
            className="flex items-center gap-1.5 overflow-x-auto pt-1"
          >
            {policyLinks.map((item) => {
              const active = item.route === 'contact';
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-blue-600 text-white'
                      : 'bg-white/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </section>

      {/* MAIN CONTACT WORKSPACE */}
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 py-12 sm:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Direct Official Email Channels */}
          <aside className="lg:col-span-5 space-y-4">
            <div className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/80 p-6 sm:p-7 space-y-5">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {t.publicPages.contactDirectEmailsTitle}
              </h2>

              {[
                {
                  key: 'primary-email',
                  label: t.publicPages.contactPrimaryEmailLabel,
                  email: 'support@skilliq1337.online',
                },
                {
                  key: 'agency-email',
                  label: t.publicPages.contactAgencyEmailLabel,
                  email: 'support@atlas1337agency.com',
                },
              ].map((item) => (
                <div
                  key={item.key}
                  className="p-4 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] space-y-2.5"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {item.label}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={`mailto:${item.email}`}
                      className="font-mono text-xs sm:text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline break-all"
                    >
                      {item.email}
                    </a>
                    <button
                      type="button"
                      onClick={() => void copyText(item.key, item.email)}
                      className="h-8 px-3 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-[11px] font-semibold inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                    >
                      {copiedKey === item.key ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{t.publicPages.contactEmailCopied}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{t.publicPages.contactCopyEmail}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}

              <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>{t.publicPages.supportResponseSla}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('help-desk')}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {t.publicPages.footerSupport}
                </button>
              </div>
            </div>
          </aside>

          {/* RIGHT: Interactive Message & Ticket Form */}
          <section className="lg:col-span-7 rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/80 p-6 sm:p-8 space-y-5">
            <div className="space-y-1">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {t.publicPages.contactFormTitle}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {t.publicPages.contactFormSubtitle}
              </p>
            </div>

            {contactError && (
              <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {contactError}
              </div>
            )}

            {contactResultMode && (
              <div
                role="status"
                aria-live="polite"
                className="p-4 rounded-2xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 space-y-2.5"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{t.publicPages.contactSubmittedTitle}</span>
                </div>
                <p className="text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 leading-relaxed">
                  {contactResultMode === 'ticket'
                    ? t.publicPages.contactTicketSubmittedBody
                    : t.publicPages.contactSubmittedBody}
                </p>
                {firebaseUser && contactResultMode === 'ticket' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigate('support')}
                      className="h-8 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <LifeBuoy className="w-3.5 h-3.5" />
                      <span>{t.publicPages.supportOpenPortalBtn}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmitContactMessage(e)} className="space-y-4">
              {/* Visual Topic Selector */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.publicPages.contactTopicLabel}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {topics.map((item) => {
                    const active = contactTopic === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setContactTopic(item.id)}
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-start text-xs font-semibold inline-flex items-center gap-2.5 transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        {item.icon}
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label
                    htmlFor="contact-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {t.publicPages.contactNameLabel}
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    maxLength={120}
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950/60 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="contact-email"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {t.publicPages.contactEmailLabel}
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    maxLength={160}
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950/60 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="contact-message"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {t.publicPages.contactMessageLabel}
                </label>
                <textarea
                  id="contact-message"
                  required
                  rows={5}
                  maxLength={3000}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-950/60 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={
                    contactBusy ||
                    !contactName.trim() ||
                    !contactEmail.trim() ||
                    contactMessage.trim().length < 2
                  }
                  className="min-h-[44px] px-6 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {contactBusy
                      ? t.publicPages.contactSendingBtn
                      : t.publicPages.contactSendMessageBtn}
                  </span>
                </button>

                {firebaseUser && (
                  <button
                    type="button"
                    disabled={!contactMessage.trim() || contactBusy}
                    onClick={() => void handleSubmitAsTicket()}
                    className="min-h-[44px] px-5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-white/[0.04] hover:bg-slate-50 dark:hover:bg-white/[0.08] disabled:opacity-50 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 transition-colors"
                  >
                    <LifeBuoy className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>{t.publicPages.contactSubmitTicketBtn}</span>
                  </button>
                )}
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
