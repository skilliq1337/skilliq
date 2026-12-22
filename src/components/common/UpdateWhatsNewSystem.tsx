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
  BUILD_ID,
  checkForWebUpdate,
  type WebUpdateCheckResult,
} from '../../lib/webUpdater.ts';
import {
  CHANGELOG_RELEASES,
  getChangelogEntryForVersion,
  normalizeChangelogVersion,
  parseMarkdownReleaseNotes,
  resolveChangelogEntryForVersion,
  type ChangelogEntry,
} from '../../shared/changelog.ts';
import { compareSemver, parseSemver } from '../../shared/versioning.ts';

const SEEN_VERSION_STORAGE_KEY = 'skilliq_seen_whats_new_version';
const SEEN_BUILD_STORAGE_KEY = 'skilliq_seen_whats_new_build';
const OPEN_WHATS_NEW_EVENT = 'skilliq:open-whats-new';
const OPEN_UPDATE_POPUP_EVENT = 'skilliq:open-update-popup';
const GITHUB_RELEASES_LIST_API = 'https://api.github.com/repos/skilliq1337/skilliq/releases?per_page=15';
const GITHUB_RELEASES_API_BASE = 'https://api.github.com/repos/skilliq1337/skilliq/releases/tags';
const LIVE_REFRESH_THROTTLE_MS = 15_000;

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

function getEmbeddedBuildWhatsNew(): ChangelogEntry | undefined {
  if (typeof __SKILLIQ_WHATS_NEW__ !== 'object' || !__SKILLIQ_WHATS_NEW__) {
    return undefined;
  }
  const raw = __SKILLIQ_WHATS_NEW__;
  if (
    typeof raw.version === 'string' &&
    raw.version.trim() &&
    Array.isArray(raw.highlights) &&
    raw.highlights.length > 0
  ) {
    return raw;
  }
  return undefined;
}

function getBuildDateFallback(): string {
  if (typeof __SKILLIQ_BUILD_TIME__ === 'string' && /^\d{4}-\d{2}-\d{2}/.test(__SKILLIQ_BUILD_TIME__)) {
    return __SKILLIQ_BUILD_TIME__.slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

interface RemoteReleaseInfo {
  version: string;
  date?: string;
  buildId?: string;
  notes?: string;
  entry?: ChangelogEntry;
  publishedAt?: string;
  updatedAt?: string;
}

interface GitHubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  draft?: boolean;
  published_at?: string;
  updated_at?: string;
  created_at?: string;
}

function parseGitHubReleaseToInfo(release: GitHubReleasePayload): RemoteReleaseInfo | null {
  if (!release || release.draft) return null;
  const tagName = String(release.tag_name || '').trim();
  if (!tagName || /^desktop-/i.test(tagName)) return null;

  const version = normalizeChangelogVersion(tagName);
  if (!/^\d+\.\d+\.\d+/.test(version)) return null;

  const body = typeof release.body === 'string' ? release.body.trim() : '';
  const rawDate = release.updated_at || release.published_at || release.created_at || '';
  const publishedDate = /^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.slice(0, 10) : undefined;
  const parsed = body ? parseMarkdownReleaseNotes(body) : null;
  const releaseTitle =
    parsed?.title ||
    (typeof release.name === 'string' ? release.name.trim() : '') ||
    `SKILLIQ v${version} Update`;
  const effectiveDate = parsed?.date || publishedDate || getBuildDateFallback();
  const hasHighlights = Boolean(parsed && parsed.highlights.length > 0);
  const entry: ChangelogEntry | undefined =
    hasHighlights || parsed?.summary
      ? {
          version,
          date: effectiveDate,
          title: releaseTitle,
          summary: parsed?.summary || `Latest updates and improvements released in v${version}.`,
          highlights: hasHighlights
            ? parsed!.highlights
            : [parsed!.summary || `Updated application build to v${version}.`],
        }
      : undefined;

  return {
    version,
    date: effectiveDate,
    buildId: parsed?.buildId,
    notes: body || undefined,
    entry,
    publishedAt: release.published_at,
    updatedAt: release.updated_at,
  };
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
  const [liveReleaseMap, setLiveReleaseMap] = useState<Record<string, RemoteReleaseInfo>>({});
  const [liveReleaseHistory, setLiveReleaseHistory] = useState<ChangelogEntry[]>([]);
  const [loadingLiveNotes, setLoadingLiveNotes] = useState(false);
  const [liveNotesError, setLiveNotesError] = useState('');
  const lastFetchAtRef = useRef<number>(0);
  const lastFetchedTargetRef = useRef<string>('');
  const inFlightFetchRef = useRef<boolean>(false);
  const autoHideTimerRef = useRef<number | null>(null);

  // Auto-open What's New modal once after upgrading to a new version or a new build on the same version (Desktop only)
  useEffect(() => {
    if (!isElectron) return;
    try {
      const lastSeenVersion = window.localStorage.getItem(SEEN_VERSION_STORAGE_KEY);
      const lastSeenBuild = window.localStorage.getItem(SEEN_BUILD_STORAGE_KEY);
      const isNewVersion = Boolean(lastSeenVersion && lastSeenVersion !== APP_VERSION);
      const isNewSameVersionBuild = Boolean(
        lastSeenVersion === APP_VERSION &&
          lastSeenBuild &&
          BUILD_ID &&
          lastSeenBuild !== BUILD_ID
      );
      if (isNewVersion || isNewSameVersionBuild) {
        setModalOpen(true);
      } else {
        if (!lastSeenVersion) {
          window.localStorage.setItem(SEEN_VERSION_STORAGE_KEY, APP_VERSION);
        }
        if (!lastSeenBuild && BUILD_ID) {
          window.localStorage.setItem(SEEN_BUILD_STORAGE_KEY, BUILD_ID);
        }
      }
    } catch {
      // Ignore storage availability errors
    }
  }, [isElectron]);

  useEffect(() => {
    const onOpenModal = (ev: Event) => {
      const detail = (ev as CustomEvent<{ version?: string; notes?: string } | undefined>).detail;
      setCustomModalContext(detail || null);
      setModalOpen(true);
    };
    window.addEventListener(OPEN_WHATS_NEW_EVENT, onOpenModal);
    return () => window.removeEventListener(OPEN_WHATS_NEW_EVENT, onOpenModal);
  }, []);

  const fetchLiveReleases = useCallback(
    async (targetVersion: string, options?: { force?: boolean }) => {
      const normalizedTarget = normalizeChangelogVersion(targetVersion);
      if (!normalizedTarget) return;

      const now = Date.now();
      const sameTarget = lastFetchedTargetRef.current === normalizedTarget;
      if (
        !options?.force &&
        (inFlightFetchRef.current || (sameTarget && now - lastFetchAtRef.current < LIVE_REFRESH_THROTTLE_MS))
      ) {
        return;
      }

      inFlightFetchRef.current = true;
      lastFetchedTargetRef.current = normalizedTarget;
      lastFetchAtRef.current = now;
      setLoadingLiveNotes(true);
      if (options?.force) {
        setLiveNotesError('');
      }

      let foundAnyData = false;
      const nextMap: Record<string, RemoteReleaseInfo> = {};
      const nextHistory: ChangelogEntry[] = [];

      try {
        if (!isElectron && normalizedTarget === normalizeChangelogVersion(APP_VERSION)) {
          try {
            const verRes = await fetch(`/version.json?t=${Date.now()}`, {
              cache: 'no-store',
              headers: { Accept: 'application/json' },
            });
            if (verRes.ok) {
              const data = (await verRes.json()) as {
                version?: string;
                buildId?: string;
                builtAt?: string;
                whatsNew?: ChangelogEntry;
              };
              const dataVersion = normalizeChangelogVersion(data.version || '');
              if (dataVersion === normalizedTarget && data.whatsNew?.highlights?.length) {
                nextMap[normalizedTarget] = {
                  version: normalizedTarget,
                  date: data.whatsNew.date || data.builtAt?.slice(0, 10),
                  buildId: data.buildId,
                  entry: data.whatsNew,
                };
                foundAnyData = true;
              }
            }
          } catch {
            // Continue to GitHub Releases feed
          }
        }

        const listRes = await fetch(`${GITHUB_RELEASES_LIST_API}&_=${Date.now()}`, {
          cache: 'no-store',
          headers: { Accept: 'application/vnd.github+json' },
        });
        if (listRes.ok) {
          const releases = (await listRes.json()) as GitHubReleasePayload[];
          if (Array.isArray(releases)) {
            const seen = new Set<string>();
            for (const release of releases) {
              const info = parseGitHubReleaseToInfo(release);
              if (!info || seen.has(info.version)) continue;
              seen.add(info.version);
              nextMap[info.version] = info;
              if (info.entry) {
                nextHistory.push(info.entry);
              }
              foundAnyData = true;
            }
          }
        }

        if (!nextMap[normalizedTarget]) {
          const tagRes = await fetch(
            `${GITHUB_RELEASES_API_BASE}/v${encodeURIComponent(normalizedTarget)}?_=${Date.now()}`,
            {
              cache: 'no-store',
              headers: { Accept: 'application/vnd.github+json' },
            }
          );
          if (tagRes.ok) {
            const tagRelease = (await tagRes.json()) as GitHubReleasePayload;
            const info = parseGitHubReleaseToInfo(tagRelease);
            if (info) {
              nextMap[info.version] = info;
              if (info.entry && !nextHistory.some((item) => item.version === info.version)) {
                nextHistory.push(info.entry);
              }
              foundAnyData = true;
            }
          }
        }

        if (Object.keys(nextMap).length > 0) {
          setLiveReleaseMap((prev) => ({ ...prev, ...nextMap }));
          setLiveNotesError('');
        }
        if (nextHistory.length > 0) {
          nextHistory.sort((a, b) => compareSemver(b.version, a.version));
          setLiveReleaseHistory(nextHistory);
        }
        if (!foundAnyData) {
          setLiveNotesError('Showing cached release notes (live feed unavailable).');
        }
      } catch {
        setLiveNotesError('Showing cached release notes (live feed unavailable).');
      } finally {
        inFlightFetchRef.current = false;
        setLoadingLiveNotes(false);
      }
    },
    [isElectron]
  );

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
      void fetchLiveReleases(res.version || APP_VERSION, { force: true });
      return;
    }

    const res = await checkDesktopUpdates();
    void fetchLiveReleases(res.version || APP_VERSION, { force: true });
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
  }, [fetchLiveReleases, isElectron]);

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
      if (BUILD_ID) {
        window.localStorage.setItem(SEEN_BUILD_STORAGE_KEY, BUILD_ID);
      }
    } catch {
      // Ignore storage error
    }
  };

  const runningVersion = normalizeChangelogVersion(
    (isElectron ? desktopState?.currentVersion : undefined) || APP_VERSION
  );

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

  const popupTargetVersion = normalizeChangelogVersion(
    hasActiveDesktopUpdate
      ? desktopState?.version || runningVersion
      : hasWebUpdate
        ? webUpdate?.version || runningVersion
        : runningVersion
  );

  const modalTargetVersion = normalizeChangelogVersion(
    customModalContext?.version ||
      (hasActiveDesktopUpdate
        ? desktopState?.version || runningVersion
        : hasWebUpdate
          ? webUpdate?.version || runningVersion
          : runningVersion)
  );

  const isSameVersionUpdate = Boolean(
    hasActiveDesktopUpdate && popupTargetVersion && popupTargetVersion === runningVersion
  );

  // Fetch live release notes & history whenever the modal or update popup is visible
  useEffect(() => {
    if (!modalOpen && !showPopup) return;
    if (modalOpen && customModalContext?.notes && customModalContext.notes.trim()) return;
    const target = modalOpen ? modalTargetVersion : popupTargetVersion;
    if (!target) return;
    void fetchLiveReleases(target);
  }, [
    modalOpen,
    showPopup,
    modalTargetVersion,
    popupTargetVersion,
    customModalContext?.notes,
    fetchLiveReleases,
  ]);

  const rawModalNotes =
    customModalContext?.notes ||
    liveReleaseMap[modalTargetVersion]?.notes ||
    (hasActiveDesktopUpdate && modalTargetVersion === popupTargetVersion
      ? desktopState?.notes
      : undefined);

  const parsedModalNotes = useMemo(
    () => (rawModalNotes ? parseMarkdownReleaseNotes(rawModalNotes) : null),
    [rawModalNotes]
  );

  const activeChangelogEntry: ChangelogEntry = useMemo(() => {
    const target = modalTargetVersion;
    const liveInfo = liveReleaseMap[target];
    const embedded = getEmbeddedBuildWhatsNew();
    const staticExact = getChangelogEntryForVersion(target);
    const matchingEmbedded =
      embedded && normalizeChangelogVersion(embedded.version) === target ? embedded : undefined;

    const parsedMatchesTarget =
      parsedModalNotes &&
      (!parsedModalNotes.version ||
        normalizeChangelogVersion(parsedModalNotes.version) === target);

    if (customModalContext?.notes?.trim() && parsedMatchesTarget && parsedModalNotes.highlights.length > 0) {
      return {
        version: target,
        date:
          parsedModalNotes.date ||
          liveInfo?.date ||
          staticExact?.date ||
          matchingEmbedded?.date ||
          getBuildDateFallback(),
        title:
          parsedModalNotes.title ||
          liveInfo?.entry?.title ||
          staticExact?.title ||
          matchingEmbedded?.title ||
          `SKILLIQ v${target} Update`,
        summary:
          parsedModalNotes.summary ||
          liveInfo?.entry?.summary ||
          staticExact?.summary ||
          matchingEmbedded?.summary ||
          `Latest updates and improvements released in v${target}.`,
        highlights: parsedModalNotes.highlights,
      };
    }

    if (parsedMatchesTarget && parsedModalNotes.highlights.length > 0) {
      return {
        version: target,
        date:
          parsedModalNotes.date ||
          liveInfo?.date ||
          matchingEmbedded?.date ||
          staticExact?.date ||
          getBuildDateFallback(),
        title:
          parsedModalNotes.title ||
          liveInfo?.entry?.title ||
          matchingEmbedded?.title ||
          staticExact?.title ||
          `SKILLIQ v${target} Update`,
        summary:
          parsedModalNotes.summary ||
          liveInfo?.entry?.summary ||
          matchingEmbedded?.summary ||
          staticExact?.summary ||
          `Latest updates and improvements released in v${target}.`,
        highlights: parsedModalNotes.highlights,
      };
    }

    if (liveInfo?.entry && normalizeChangelogVersion(liveInfo.entry.version) === target) {
      return liveInfo.entry;
    }

    if (hasWebUpdate && webUpdate?.whatsNew && normalizeChangelogVersion(webUpdate.whatsNew.version) === target) {
      return webUpdate.whatsNew;
    }

    if (matchingEmbedded) return matchingEmbedded;
    if (staticExact) return staticExact;

    return resolveChangelogEntryForVersion(target, {
      date: liveInfo?.date || getBuildDateFallback(),
    });
  }, [modalTargetVersion, liveReleaseMap, hasWebUpdate, webUpdate, parsedModalNotes, customModalContext?.notes]);

  const popupPreviewHighlights = useMemo(() => {
    const liveInfo = liveReleaseMap[popupTargetVersion];
    if (liveInfo?.entry?.highlights?.length) {
      return liveInfo.entry.highlights.slice(0, 3);
    }
    if (liveInfo?.notes) {
      const parsedLive = parseMarkdownReleaseNotes(liveInfo.notes);
      const liveMatchesPopup =
        !parsedLive.version ||
        normalizeChangelogVersion(parsedLive.version) === popupTargetVersion;
      if (liveMatchesPopup && parsedLive.highlights.length > 0) {
        return parsedLive.highlights.slice(0, 3);
      }
    }
    if (hasActiveDesktopUpdate && desktopState?.notes) {
      const parsed = parseMarkdownReleaseNotes(desktopState.notes);
      const parsedMatchesPopupTarget =
        !parsed.version ||
        normalizeChangelogVersion(parsed.version) === popupTargetVersion;
      if (parsedMatchesPopupTarget && parsed.highlights.length > 0) {
        return parsed.highlights.slice(0, 3);
      }
    }
    if (hasWebUpdate && webUpdate?.whatsNew?.highlights?.length) {
      return webUpdate.whatsNew.highlights.slice(0, 3);
    }
    const embedded = getEmbeddedBuildWhatsNew();
    const targetEntry =
      (embedded && normalizeChangelogVersion(embedded.version) === popupTargetVersion
        ? embedded
        : undefined) || getChangelogEntryForVersion(popupTargetVersion);
    if (targetEntry?.highlights?.length) {
      return targetEntry.highlights.slice(0, 3);
    }
    return [`Update available for v${popupTargetVersion}. Open What's New Guide for full details.`];
  }, [liveReleaseMap, desktopState?.notes, hasActiveDesktopUpdate, hasWebUpdate, webUpdate, popupTargetVersion]);

  const displayModalVersion = modalTargetVersion || runningVersion;
  const activeBuildId =
    parsedModalNotes?.buildId ||
    liveReleaseMap[displayModalVersion]?.buildId ||
    (displayModalVersion === runningVersion && !hasActiveDesktopUpdate && BUILD_ID
      ? BUILD_ID
      : undefined);

  const previousReleases = useMemo(() => {
    const canCompareCurrent = Boolean(parseSemver(displayModalVersion));
    const mergedByVersion = new Map<string, ChangelogEntry>();

    for (const rel of CHANGELOG_RELEASES) {
      const ver = normalizeChangelogVersion(rel.version);
      if (ver) mergedByVersion.set(ver, rel);
    }
    for (const rel of liveReleaseHistory) {
      const ver = normalizeChangelogVersion(rel.version);
      if (ver) mergedByVersion.set(ver, rel);
    }

    return Array.from(mergedByVersion.values())
      .filter((rel) => {
        const ver = normalizeChangelogVersion(rel.version);
        if (ver === displayModalVersion) {
          return false;
        }
        if (canCompareCurrent && parseSemver(ver)) {
          return compareSemver(ver, displayModalVersion) < 0;
        }
        return true;
      })
      .sort((a, b) => compareSemver(b.version, a.version));
  }, [displayModalVersion, liveReleaseHistory]);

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

  if (!isElectron) {
    return null;
  }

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
                        ? `v${runningVersion}`
                        : isAvailable || isDownloading || isDownloaded
                          ? `${
                              isSameVersionUpdate
                                ? `v${popupTargetVersion} · Updated build`
                                : `v${runningVersion} -> v${popupTargetVersion}`
                            }${isDownloaded ? ` · ${t.desktop.verifiedInstaller}` : ''}`
                          : isUpToDate
                            ? `${manualPhase.note || t.desktop.upToDate} · v${manualPhase.version}`
                            : manualPhase?.kind === 'error'
                              ? manualPhase.message
                              : `v${runningVersion}`}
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
                      v{displayModalVersion} · {activeChangelogEntry.date}
                      {activeBuildId ? ` · Build ${activeBuildId.slice(0, 7)}` : ''}
                      {isSameVersionUpdate && displayModalVersion === runningVersion
                        ? ' · Updated build'
                        : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void fetchLiveReleases(displayModalVersion, { force: true })}
                    disabled={loadingLiveNotes}
                    aria-label="Refresh release notes"
                    title="Refresh release notes"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingLiveNotes ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={closeWhatsNewModal}
                    aria-label="Close"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-5 max-h-[65vh] overflow-y-auto space-y-4">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {activeChangelogEntry.title}
                      </h3>
                      {loadingLiveNotes && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                      )}
                    </div>
                    {liveNotesError && !loadingLiveNotes && (
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {liveNotesError}
                      </p>
                    )}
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

                  {previousReleases.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Previous Releases
                      </p>
                      {previousReleases.map((rel) => (
                        <div
                          key={rel.version}
                          className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3 space-y-1"
                        >
                          <div className="flex items-start justify-between gap-3 text-xs font-medium text-slate-800 dark:text-slate-200">
                            <span>
                              v{rel.version} — {rel.title}
                            </span>
                            <span className="font-mono tabular-nums text-[10px] text-slate-400 whitespace-nowrap shrink-0 pt-0.5">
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
