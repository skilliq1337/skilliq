import { APP_VERSION, isElectronEnvironment } from './desktopBridge.ts';
import type { ChangelogEntry } from '../shared/changelog.ts';

export const BUILD_ID: string =
  typeof __SKILLIQ_BUILD_ID__ === 'string' && __SKILLIQ_BUILD_ID__.trim()
    ? __SKILLIQ_BUILD_ID__.trim()
    : APP_VERSION;

export interface WebVersionManifest {
  version: string;
  displayVersion?: string;
  releaseLabel?: string;
  stage?: string;
  buildId: string;
  builtAt?: string;
  whatsNew?: ChangelogEntry;
}

export interface WebUpdateCheckResult {
  available: boolean;
  version?: string;
  buildId?: string;
  whatsNew?: ChangelogEntry;
}

export async function checkForWebUpdate(): Promise<WebUpdateCheckResult> {
  if (typeof window === 'undefined' || isElectronEnvironment()) {
    return { available: false };
  }
  const isProd = typeof import.meta !== 'undefined' && Boolean(import.meta.env?.PROD);
  if (!isProd) {
    return { available: false };
  }

  const ts = Date.now();
  const candidates = [`/version.json?t=${ts}`, `/api/app/version?t=${ts}`];

  for (const url of candidates) {
    try {
      const res = await fetch(url, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) continue;
      const data = (await res.json()) as Partial<WebVersionManifest>;
      if (!data || typeof data.version !== 'string' || typeof data.buildId !== 'string') {
        continue;
      }
      const hasNewerVersion = data.version.trim() !== APP_VERSION.trim();
      const hasNewerBuild = data.buildId.trim() !== BUILD_ID.trim();
      if (hasNewerVersion || hasNewerBuild) {
        return {
          available: true,
          version: data.version.trim(),
          buildId: data.buildId.trim(),
          whatsNew: data.whatsNew,
        };
      }
      return {
        available: false,
        version: data.version.trim(),
        buildId: data.buildId.trim(),
        whatsNew: data.whatsNew,
      };
    } catch {
      // Try next endpoint
    }
  }

  return { available: false };
}

export async function applyWebUpdate(): Promise<void> {
  try {
    if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  } catch {
    // Cache Storage cleanup is best-effort
  }
  window.location.reload();
}
