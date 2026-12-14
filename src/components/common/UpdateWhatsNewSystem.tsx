import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import type { DesktopUpdateStatusPayload } from '../../../electron/preload.ts';
import {
  APP_VERSION,
  cancelDesktopUpdateDownload,
  checkDesktopUpdates,
  downloadDesktopUpdate,
  getDesktopUpdateStatus,
  installDesktopUpdate,
  isElectronEnvironment,
  subscribeDesktopUpdateStatus,
} from '../../lib/desktopBridge.ts';
import {
  applyWebUpdate,
  checkForWebUpdate,
  type WebUpdateCheckResult,
} from '../../lib/webUpdater.ts';
import {
  CHANGELOG_RELEASES,
  getChangelogEntryForVersion,
  getLatestChangelogEntry,
  type ChangelogEntry,
} from '../../shared/changelog.ts';

const SEEN_VERSION_STORAGE_KEY = 'skilliq_seen_whats_new_version';
const OPEN_WHATS_NEW_EVENT = 'skilliq:open-whats-new';
const OPEN_UPDATE_POPUP_EVENT = 'skilliq:open-update-popup';

export function triggerOpenWhatsNewModal(detail?: { version?: string; notes?: string }): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_WHATS_NEW_EVENT, { detail }));
  }
}

export function triggerOpenUpdatePopup(options?: { checkNow?: boolean }): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_UPDATE_POPUP_EVENT, { detail: options }));
  }
}

function parseReleaseNotesLines(rawNotes: string): string[] {
  return rawNotes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false;
      if (line.startsWith('### Installation & Integrity Notes')) return false;
      if (line.startsWith('- Verify installer integrity')) return false;
      if (line.startsWith('- **Windows (unsigned')) return false;
      if (line.startsWith('- **macOS (unsigned') || line.startsWith('- **macOS (signed')) return false;
      return true;
    })
    .map((line) => line.replace(/^[-*•]\s+/, '').replace(/^#+\s+/, '').trim())
    .filter(Boolean);
}

function formatBytesCompact(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

type ManualCheckPhase =
  | null
  | { kind: 'checking' }
  | { kind: 'up-to-date'; version: string; note?: string }
  | { kind: 'error'; message: string };

export const UpdateWhatsNewSystem: React.FC = () => {
  const { t } = useI18n();
  const isElectron = isElectronEnvironment();
  const prefersReducedMotion = useReducedMotion();

  const [desktopState, setDesktopState] = useState<DesktopUpdateStatusPayload | null>(null);
  const [webUpdate, setWebUpdate] = useState<WebUpdateCheckResult | null>(null);
  const [manualPhase, setManualPhase] = useState<ManualCheckPhase>(null);
  const [popupDismissedKey, setPopupDismissedKey] = useState<string | null>(null);
  const [popupPausedAutoHide, setPopupPausedAutoHide] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [customModalContext, setCustomModalContext] = useState<{
    version?: string;
    notes?: string;
  } | null>(null);
  const [actionError, setActionError] = useState('');
  const autoHideTimerRef = useRef<number | null>(null);

  // Auto-open What's New modal once after upgrading to a new version
  useEffect(() => {
    try {
      const lastSeen = window.localStorage.getItem(SEEN_VERSION_STORAGE_KEY);
      if (lastSeen && lastSeen !== APP_VERSION) {
        setModalOpen(true);
      } else if (!lastSeen) {
        window.localStorage.setItem(SEEN_VERSION_STORAGE_KEY, APP_VERSION);
      }
    } catch {
      // Ignore storage availability errors
    }
  }, []);

  useEffect(() => {
    const onOpenModal = (ev: Event) => {
      const detail = (ev as CustomEvent<{ version?: string; notes?: string } | undefined>).detail;
      setCustomModalContext(detail || null);
      setModalOpen(true);
    };
    window.addEventListener(OPEN_WHATS_NEW_EVENT, onOpenModal);
    return () => window.removeEventListener(OPEN_WHATS_NEW_EVENT, onOpenModal);
  }, []);

  const runManualUpdateCheck = useCallback(async () => {
    setPopupDismissedKey(null);
    setActionError('');
    setManualPhase({ kind: 'checking' });

    if (!isElectron) {
      const res = await checkForWebUpdate();
      if (res.available) {
        setWebUpdate(res);
        setManualPhase(null);
      } else {
        setManualPhase({
          kind: 'up-to-date',
          version: res.version || APP_VERSION,
        });
      }
      return;
    }

    const res = await checkDesktopUpdates();
    if (res.status === 'available' || res.status === 'downloaded' || res.status === 'downloading') {
      setManualPhase(null);
      return;
    }
    if (res.status === 'error') {
      setManualPhase({
        kind: 'error',
        message: res.message || 'Unable to check for updates right now.',
      });
      return;
    }
    setManualPhase({
      kind: 'up-to-date',
      version: res.version || APP_VERSION,
      note: res.status === 'dev-build' ? res.message : undefined,
    });
  }, [isElectron]);

  useEffect(() => {
    const onOpenPopup = (ev: Event) => {
      const detail = (ev as CustomEvent<{ checkNow?: boolean } | undefined>).detail;
      setPopupDismissedKey(null);
      if (detail?.checkNow) {
        void runManualUpdateCheck();
      } else {
        setManualPhase((prev) => prev || { kind: 'up-to-date', version: APP_VERSION });
      }
    };
    window.addEventListener(OPEN_UPDATE_POPUP_EVENT, onOpenPopup);
    return () => window.removeEventListener(OPEN_UPDATE_POPUP_EVENT, onOpenPopup);
  }, [runManualUpdateCheck]);

  // Desktop Electron update stream subscription
  useEffect(() => {
    if (!isElectron) return;
    let active = true;
    void getDesktopUpdateStatus().then((initial) => {
      if (active && initial) setDesktopState(initial);
    });
    const unsub = subscribeDesktopUpdateStatus((next) => {
      if (!active) return;
      setDesktopState(next);
      setActionError('');
      if (
        next.status === 'available' ||
        next.status === 'downloading' ||
        next.status === 'downloaded'
      ) {
        setManualPhase(null);
        setPopupDismissedKey((prev) =>
          prev && prev.startsWith(`desktop:${next.status}:${next.version || ''}`) ? prev : null
        );
      } else if (next.status === 'error' && manualPhase?.kind === 'checking') {
        setManualPhase({
          kind: 'error',
          message: next.message || 'Unable to check for updates.',
        });
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [isElectron, manualPhase?.kind]);

  // Web live update polling
  useEffect(() => {
    if (isElectron) return;
    let active = true;
    const runCheck = () => {
      void checkForWebUpdate().then((res) => {
        if (active && res.available) {
          setWebUpdate(res);
          setManualPhase(null);
        }
      });
    };

    const initialTimer = window.setTimeout(runCheck, 2500);
    const intervalId = window.setInterval(runCheck, 3 * 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runCheck();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isElectron]);

  // Auto-hide transient "up-to-date" toast gently unless hovered or modal open
  useEffect(() => {
    if (autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
    if (manualPhase?.kind === 'up-to-date' && !popupPausedAutoHide && !modalOpen) {
      autoHideTimerRef.current = window.setTimeout(() => {
        setManualPhase(null);
      }, 9000);
    }
    return () => {
      if (autoHideTimerRef.current !== null) {
        window.clearTimeout(autoHideTimerRef.current);
        autoHideTimerRef.current = null;
      }
    };
  }, [manualPhase, popupPausedAutoHide, modalOpen]);

  const closeWhatsNewModal = () => {
    setModalOpen(false);
    setCustomModalContext(null);
    try {
      window.localStorage.setItem(SEEN_VERSION_STORAGE_KEY, APP_VERSION);
    } catch {
      // Ignore storage error
    }
  };

  const hasActiveDesktopUpdate =
    isElectron &&
    desktopState &&
    (desktopState.status === 'available' ||
      desktopState.status === 'downloading' ||
      desktopState.status === 'downloaded');

  const hasWebUpdate = !isElectron && Boolean(webUpdate?.available);

  const popupStateKey = manualPhase
    ? `manual:${manualPhase.kind}:${manualPhase.kind === 'up-to-date' ? manualPhase.version : ''}`
    : hasActiveDesktopUpdate
      ? `desktop:${desktopState?.status}:${desktopState?.version || ''}`
      : hasWebUpdate
        ? `web:${webUpdate?.version || ''}:${webUpdate?.buildId || ''}`
        : null;

  const showPopup = Boolean(popupStateKey && popupDismissedKey !== popupStateKey);

  const popupTargetVersion = hasActiveDesktopUpdate
    ? desktopState?.version || APP_VERSION
    : hasWebUpdate
      ? webUpdate?.version || APP_VERSION
      : APP_VERSION;

  const activeChangelogEntry: ChangelogEntry = useMemo(() => {
    if (customModalContext?.version) {
      const matched = getChangelogEntryForVersion(customModalContext.version);
      if (matched) return matched;
    }
    if (hasActiveDesktopUpdate && desktopState?.version) {
      const matched = getChangelogEntryForVersion(desktopState.version);
      if (matched) return matched;
    }
    if (hasWebUpdate && webUpdate?.whatsNew) {
      return webUpdate.whatsNew;
    }
    return getChangelogEntryForVersion(APP_VERSION) || getLatestChangelogEntry();
  }, [customModalContext, desktopState?.version, hasActiveDesktopUpdate, hasWebUpdate, webUpdate]);

  const popupPreviewHighlights = useMemo(() => {
    if (hasActiveDesktopUpdate && desktopState?.notes) {
      const parsed = parseReleaseNotesLines(desktopState.notes).filter(
        (line) => !line.toLowerCase().startsWith("what's new in v")
      );
      if (parsed.length > 0) return parsed.slice(0, 3);
    }
    if (hasWebUpdate && webUpdate?.whatsNew?.highlights?.length) {
      return webUpdate.whatsNew.highlights.slice(0, 3);
    }
    return activeChangelogEntry.highlights.slice(0, 3);
  }, [activeChangelogEntry, desktopState?.notes, hasActiveDesktopUpdate, hasWebUpdate, webUpdate]);

  const dynamicNotesLines = useMemo(() => {
    const raw =
      customModalContext?.notes ||
      (hasActiveDesktopUpdate ? desktopState?.notes : undefined);
    if (!raw) return [];
    return parseReleaseNotesLines(raw);
  }, [customModalContext?.notes, desktopState?.notes, hasActiveDesktopUpdate]);

  const dismissPopup = () => {
    if (manualPhase) {
      setManualPhase(null);
    } else if (popupStateKey) {
      setPopupDismissedKey(popupStateKey);
    }
  };

  const openGuideModal = () => {
    setCustomModalContext({
      version: popupTargetVersion,
      notes: hasActiveDesktopUpdate ? desktopState?.notes : undefined,
    });
    setModalOpen(true);
  };

  const popupMotion = prefersReducedMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, y: 18, scale: 0.96 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: 14, scale: 0.96 },
      };

  const modalMotion = prefersReducedMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, y: 16, scale: 0.97 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: 12, scale: 0.97 },
      };

  const isDownloaded = Boolean(hasActiveDesktopUpdate && desktopState?.status === 'downloaded');
  const isDownloading = Boolean(hasActiveDesktopUpdate && desktopState?.status === 'downloading');
  const isAvailable = Boolean((hasActiveDesktopUpdate && desktopState?.status === 'available') || hasWebUpdate);
  const isUpToDate = manualPhase?.kind === 'up-to-date' && !hasActiveDesktopUpdate && !hasWebUpdate;
  const isChecking = manualPhase?.kind === 'checking';
  const isError = manualPhase?.kind === 'error' && !hasActiveDesktopUpdate && !hasWebUpdate;

  return (
    <>
      <AnimatePresence mode="wait">
        {showPopup && (
          <motion.aside
            key={popupStateKey || 'update-popup'}
            role="status"
            aria-live="polite"
            initial={popupMotion.initial}
            animate={popupMotion.animate}
            exit={popupMotion.exit}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onMouseEnter={() => setPopupPausedAutoHide(true)}
            onMouseLeave={() => setPopupPausedAutoHide(false)}
            className="fixed bottom-5 right-5 z-[75] w-[calc(100vw-2rem)] max-w-[400px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.24)] dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.7)] overflow-hidden"
          >
            {/* Top accent progress/status strip */}
            <div
              className={`h-1 w-full ${
                isDownloaded || isUpToDate
                  ? 'bg-emerald-600'
                  : isError
                    ? 'bg-red-600'
                    : 'bg-blue-600'
              }`}
            />

            <div className="p-4 space-y-3.5">
              {/* Header row */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`mt-0.5 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isDownloaded || isUpToDate
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                        : isError
                          ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400'
                          : 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    {isChecking ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : isDownloaded || isUpToDate ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : isDownloading ? (
                      <Download className="w-4 h-4 animate-bounce" />
                    ) : isError ? (
                      <AlertCircle className="w-4 h-4" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white leading-tight">
                      {isChecking
                        ? t.desktop.checkingUpdates
                        : isDownloaded
                          ? t.desktop.updateReadyTitle
                          : isDownloading
                            ? t.desktop.downloadingUpdate
                            : isAvailable
                              ? t.desktop.updateAvailable
                              : isError
                                ? 'Update Check Failed'
                                : t.desktop.upToDateHeading}
                    </h3>

                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                      {isChecking
                        ? `v${APP_VERSION}`
                        : isAvailable || isDownloading || isDownloaded
                          ? `v${APP_VERSION} -> v${popupTargetVersion}${
                              isDownloaded ? ` · ${t.desktop.verifiedInstaller}` : ''
                            }`
                          : isUpToDate
                            ? `${manualPhase.note || t.desktop.upToDate} · v${manualPhase.version}`
                            : manualPhase?.kind === 'error'
                              ? manualPhase.message
                              : `v${APP_VERSION}`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={dismissPopup}
                  aria-label="Close update notification"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Embedded What's New Guide preview when update is available or ready */}
              {(isAvailable || isDownloaded) && popupPreviewHighlights.length > 0 && (
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                      <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{t.desktop.whatsNewGuide}</span>
                    </span>
                    <button
                      type="button"
                      onClick={openGuideModal}
                      className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                    >
                      {t.desktop.whatsNew}
                    </button>
                  </div>
                  <ul className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {popupPreviewHighlights.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold leading-4">
                          ·
                        </span>
                        <span className="line-clamp-2">{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Smooth animated download progress bar */}
              {isDownloading && desktopState && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    <span>{Math.round(desktopState.percent || 0)}%</span>
                    <span>
                      {desktopState.transferred && desktopState.total
                        ? `${formatBytesCompact(desktopState.transferred)} / ${formatBytesCompact(desktopState.total)}`
                        : desktopState.bytesPerSecond
                          ? `${formatBytesCompact(desktopState.bytesPerSecond)}/s`
                          : ''}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{
                        width: `${Math.min(100, Math.max(2, desktopState.percent || 0))}%`,
                      }}
                      transition={{ duration: 0.25, ease: 'easeOut' }}
                      className="h-full bg-blue-600 rounded-full"
                    />
                  </div>
                </div>
              )}

              {actionError && (
                <p className="text-[11px] text-red-600 dark:text-red-400 leading-snug">
                  {actionError}
                </p>
              )}

              {/* Footer Action Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={openGuideModal}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{t.desktop.whatsNewGuide}</span>
                </button>

                <div className="flex items-center gap-2 ms-auto">
                  {isChecking && (
                    <span className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    </span>
                  )}

                  {isUpToDate && (
                    <button
                      type="button"
                      onClick={dismissPopup}
                      className="h-9 px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
                    >
                      {t.desktop.gotIt}
                    </button>
                  )}

                  {isError && (
                    <button
                      type="button"
                      onClick={() => void runManualUpdateCheck()}
                      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{t.desktop.retryCheck}</span>
                    </button>
                  )}

                  {hasActiveDesktopUpdate && desktopState?.status === 'available' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await downloadDesktopUpdate();
                        if (!res.ok && res.message) setActionError(res.message);
                      }}
                      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t.desktop.downloadUpdate}</span>
                    </button>
                  )}

                  {isDownloading && (
                    <button
                      type="button"
                      onClick={() => {
                        void cancelDesktopUpdateDownload();
                      }}
                      className="h-9 px-3.5 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      {t.common.cancel}
                    </button>
                  )}

                  {isDownloaded && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await installDesktopUpdate();
                        if (!res.ok && res.message) setActionError(res.message);
                      }}
                      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{t.desktop.installNewUpdate}</span>
                    </button>
                  )}

                  {hasWebUpdate && (
                    <button
                      type="button"
                      onClick={() => {
                        void applyWebUpdate();
                      }}
                      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{t.desktop.installNewUpdate}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* What's New Release Guide Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[85] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={closeWhatsNewModal}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="whats-new-title"
              initial={modalMotion.initial}
              animate={modalMotion.animate}
              exit={modalMotion.exit}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h2
                      id="whats-new-title"
                      className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-white"
                    >
                      {t.desktop.whatsNewTitle}
                    </h2>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      v{customModalContext?.version || activeChangelogEntry.version} ·{' '}
                      {activeChangelogEntry.date}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeWhatsNewModal}
                  aria-label="Close"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 max-h-[65vh] overflow-y-auto space-y-4">
                {dynamicNotesLines.length > 0 ? (
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {activeChangelogEntry.title}
                    </p>
                    <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                      {dynamicNotesLines.map((line, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 text-emerald-500 shrink-0" />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {activeChangelogEntry.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {activeChangelogEntry.summary}
                      </p>
                      <ul className="space-y-2 pt-1 text-xs text-slate-700 dark:text-slate-200">
                        {activeChangelogEntry.highlights.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 text-emerald-500 shrink-0" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {CHANGELOG_RELEASES.filter((r) => r.version !== activeChangelogEntry.version)
                      .length > 0 && (
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Previous Releases
                        </p>
                        {CHANGELOG_RELEASES.filter(
                          (r) => r.version !== activeChangelogEntry.version
                        ).map((rel) => (
                          <div
                            key={rel.version}
                            className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3 space-y-1"
                          >
                            <div className="flex items-center justify-between text-xs font-medium text-slate-800 dark:text-slate-200">
                              <span>
                                v{rel.version} — {rel.title}
                              </span>
                              <span className="font-mono tabular-nums text-[10px] text-slate-400">
                                {rel.date}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {rel.summary}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900 flex flex-wrap items-center justify-end gap-2">
                {isDownloaded && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await installDesktopUpdate();
                      if (!res.ok && res.message) setActionError(res.message);
                    }}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{t.desktop.installNewUpdate}</span>
                  </button>
                )}
                {hasActiveDesktopUpdate && desktopState?.status === 'available' && (
                  <button
                    type="button"
                    onClick={async () => {
                      closeWhatsNewModal();
                      const res = await downloadDesktopUpdate();
                      if (!res.ok && res.message) setActionError(res.message);
                    }}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t.desktop.downloadUpdate}</span>
                  </button>
                )}
                {hasWebUpdate && (
                  <button
                    type="button"
                    onClick={() => {
                      void applyWebUpdate();
                    }}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{t.desktop.installNewUpdate}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeWhatsNewModal}
                  className="h-9 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {t.desktop.gotIt}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
