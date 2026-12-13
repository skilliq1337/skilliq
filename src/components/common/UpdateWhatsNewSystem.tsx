import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import type { DesktopUpdateStatusPayload } from '../../../electron/preload.ts';
import {
  APP_VERSION,
  cancelDesktopUpdateDownload,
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

export function triggerOpenWhatsNewModal(detail?: { version?: string; notes?: string }): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_WHATS_NEW_EVENT, { detail }));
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

export const UpdateWhatsNewSystem: React.FC = () => {
  const { t } = useI18n();
  const isElectron = isElectronEnvironment();

  const [desktopState, setDesktopState] = useState<DesktopUpdateStatusPayload | null>(null);
  const [webUpdate, setWebUpdate] = useState<WebUpdateCheckResult | null>(null);
  const [bannerDismissedForKey, setBannerDismissedForKey] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [customModalContext, setCustomModalContext] = useState<{
    version?: string;
    notes?: string;
  } | null>(null);
  const [actionError, setActionError] = useState('');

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

  // Desktop Electron update stream subscription
  useEffect(() => {
    if (!isElectron) return;
    let active = true;
    void getDesktopUpdateStatus().then((initial) => {
      if (active && initial) setDesktopState(initial);
    });
    const unsub = subscribeDesktopUpdateStatus((next) => {
      if (active) {
        setDesktopState(next);
        setActionError('');
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, [isElectron]);

  // Web live update polling
  useEffect(() => {
    if (isElectron) return;
    let active = true;
    const runCheck = () => {
      void checkForWebUpdate().then((res) => {
        if (active && res.available) {
          setWebUpdate(res);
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

  const closeWhatsNewModal = () => {
    setModalOpen(false);
    setCustomModalContext(null);
    try {
      window.localStorage.setItem(SEEN_VERSION_STORAGE_KEY, APP_VERSION);
    } catch {
      // Ignore storage error
    }
  };

  const hasDesktopBanner =
    isElectron &&
    desktopState &&
    (desktopState.status === 'available' ||
      desktopState.status === 'downloading' ||
      desktopState.status === 'downloaded');

  const hasWebBanner = !isElectron && Boolean(webUpdate?.available);

  const bannerKey = hasDesktopBanner
    ? `desktop:${desktopState?.status}:${desktopState?.version || ''}`
    : hasWebBanner
      ? `web:${webUpdate?.version || ''}:${webUpdate?.buildId || ''}`
      : null;

  const showBanner = Boolean(bannerKey && bannerDismissedForKey !== bannerKey);

  const activeChangelogEntry: ChangelogEntry = useMemo(() => {
    if (customModalContext?.version) {
      const matched = getChangelogEntryForVersion(customModalContext.version);
      if (matched) return matched;
    }
    if (hasDesktopBanner && desktopState?.version) {
      const matched = getChangelogEntryForVersion(desktopState.version);
      if (matched) return matched;
    }
    if (hasWebBanner && webUpdate?.whatsNew) {
      return webUpdate.whatsNew;
    }
    return getChangelogEntryForVersion(APP_VERSION) || getLatestChangelogEntry();
  }, [customModalContext, desktopState?.version, hasDesktopBanner, hasWebBanner, webUpdate]);

  const dynamicNotesLines = useMemo(() => {
    const raw =
      customModalContext?.notes ||
      (hasDesktopBanner ? desktopState?.notes : undefined);
    if (!raw) return [];
    return parseReleaseNotesLines(raw);
  }, [customModalContext?.notes, desktopState?.notes, hasDesktopBanner]);

  return (
    <>
      {showBanner && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[70] w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-xl p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div
                className={`mt-0.5 p-1.5 rounded-lg shrink-0 ${
                  desktopState?.status === 'downloaded'
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                }`}
              >
                {desktopState?.status === 'downloaded' ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : desktopState?.status === 'downloading' ? (
                  <Download className="w-4 h-4 animate-bounce" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {hasDesktopBanner
                    ? desktopState?.status === 'downloaded'
                      ? `${t.desktop.updateReadyTitle} (v${desktopState.version || ''})`
                      : desktopState?.status === 'downloading'
                        ? `${t.desktop.downloadingUpdate} v${desktopState.version || ''} (${Math.round(desktopState.percent || 0)}%)`
                        : `${t.desktop.updateAvailable} v${desktopState?.version || ''}`
                    : `${t.desktop.webUpdateAvailable} (v${webUpdate?.version || APP_VERSION})`}
                </p>
                {actionError && (
                  <p className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                    {actionError}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setBannerDismissedForKey(bannerKey)}
              aria-label="Dismiss update notification"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {hasDesktopBanner && desktopState?.status === 'downloading' && (
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className="h-full bg-blue-600 transition-all duration-200"
                style={{
                  width: `${Math.min(100, Math.max(0, desktopState.percent || 0))}%`,
                }}
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setCustomModalContext({
                  version: hasDesktopBanner
                    ? desktopState?.version
                    : webUpdate?.version,
                  notes: hasDesktopBanner ? desktopState?.notes : undefined,
                });
                setModalOpen(true);
              }}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t.desktop.whatsNew}
            </button>

            {hasDesktopBanner && desktopState?.status === 'available' && (
              <button
                type="button"
                onClick={async () => {
                  const res = await downloadDesktopUpdate();
                  if (!res.ok && res.message) setActionError(res.message);
                }}
                className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium"
              >
                {t.desktop.updateNow}
              </button>
            )}

            {hasDesktopBanner && desktopState?.status === 'downloading' && (
              <button
                type="button"
                onClick={() => {
                  void cancelDesktopUpdateDownload();
                }}
                className="h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {t.common.cancel}
              </button>
            )}

            {hasDesktopBanner && desktopState?.status === 'downloaded' && (
              <button
                type="button"
                onClick={async () => {
                  const res = await installDesktopUpdate();
                  if (!res.ok && res.message) setActionError(res.message);
                }}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium"
              >
                {desktopState.installMode === 'installer-download'
                  ? t.desktop.openInstaller
                  : t.desktop.restartToUpdate}
              </button>
            )}

            {hasWebBanner && (
              <button
                type="button"
                onClick={() => {
                  void applyWebUpdate();
                }}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{t.desktop.refreshToUpdate}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={closeWhatsNewModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="whats-new-title"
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
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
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

                  {CHANGELOG_RELEASES.filter((r) => r.version !== activeChangelogEntry.version).length > 0 && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Previous Releases
                      </p>
                      {CHANGELOG_RELEASES.filter(
                        (r) => r.version !== activeChangelogEntry.version
                      ).map((rel) => (
                        <div
                          key={rel.version}
                          className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between text-xs font-medium text-slate-800 dark:text-slate-200">
                            <span>v{rel.version} — {rel.title}</span>
                            <span className="font-mono text-[10px] text-slate-400">{rel.date}</span>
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
              {hasDesktopBanner && desktopState?.status === 'downloaded' && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await installDesktopUpdate();
                    if (!res.ok && res.message) setActionError(res.message);
                  }}
                  className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  {desktopState.installMode === 'installer-download'
                    ? t.desktop.openInstaller
                    : t.desktop.restartToUpdate}
                </button>
              )}
              {hasDesktopBanner && desktopState?.status === 'available' && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await downloadDesktopUpdate();
                    if (!res.ok && res.message) setActionError(res.message);
                  }}
                  className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  {t.desktop.updateNow}
                </button>
              )}
              {hasWebBanner && (
                <button
                  type="button"
                  onClick={() => {
                    void applyWebUpdate();
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t.desktop.refreshToUpdate}</span>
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
          </div>
        </div>
      )}
    </>
  );
};
