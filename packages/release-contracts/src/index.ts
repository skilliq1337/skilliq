export type ReleaseAliasChannel = 'latest' | 'beta' | 'alpha';

export type DownloadPlatform = 'windows' | 'macos' | 'linux';
export type DownloadArchitecture = 'x64' | 'arm64';

export type DownloadPlatformTarget =
  | 'windows-x64'
  | 'windows-arm64'
  | 'macos-x64'
  | 'macos-arm64'
  | 'linux-x64'
  | 'linux-arm64';

export interface PermanentDownloadTargetSpec {
  target: DownloadPlatformTarget;
  platform: DownloadPlatform;
  architecture: DownloadArchitecture;
  permanentPath: string;
}

export interface ChannelManifestTargetEntry {
  channel: ReleaseAliasChannel;
  version: string;
  releaseTag: string;
  platform: DownloadPlatform;
  architecture: DownloadArchitecture;
  target: DownloadPlatformTarget;
  assetFilename: string;
  downloadUrl: string;
  permanentPath: string;
  sha256: string;
  sizeBytes: number;
  publishedAt: string;
}

export interface ChannelReleaseManifest {
  schemaVersion: 1;
  productName: 'SKILLIQ Desktop';
  appId: 'edu.skilliq.desktop';
  repository: string;
  channel: ReleaseAliasChannel;
  aliasTag: `desktop-${ReleaseAliasChannel}`;
  version: string;
  releaseTag: string;
  gitCommit?: string;
  publishedAt: string;
  targets: Record<DownloadPlatformTarget, ChannelManifestTargetEntry>;
}

export const RELEASE_ALIAS_CHANNELS: readonly ReleaseAliasChannel[] = [
  'latest',
  'beta',
  'alpha',
] as const;

export const DOWNLOAD_TARGET_SPECS: Record<
  DownloadPlatformTarget,
  PermanentDownloadTargetSpec
> = {
  'windows-x64': {
    target: 'windows-x64',
    platform: 'windows',
    architecture: 'x64',
    permanentPath: '/downloads/latest/windows-x64',
  },
  'windows-arm64': {
    target: 'windows-arm64',
    platform: 'windows',
    architecture: 'arm64',
    permanentPath: '/downloads/latest/windows-arm64',
  },
  'macos-x64': {
    target: 'macos-x64',
    platform: 'macos',
    architecture: 'x64',
    permanentPath: '/downloads/latest/macos-x64',
  },
  'macos-arm64': {
    target: 'macos-arm64',
    platform: 'macos',
    architecture: 'arm64',
    permanentPath: '/downloads/latest/macos-arm64',
  },
  'linux-x64': {
    target: 'linux-x64',
    platform: 'linux',
    architecture: 'x64',
    permanentPath: '/downloads/latest/linux-x64',
  },
  'linux-arm64': {
    target: 'linux-arm64',
    platform: 'linux',
    architecture: 'arm64',
    permanentPath: '/downloads/latest/linux-arm64',
  },
};

export function isReleaseAliasChannel(value: unknown): value is ReleaseAliasChannel {
  return value === 'latest' || value === 'beta' || value === 'alpha';
}

export function isDownloadPlatformTarget(value: unknown): value is DownloadPlatformTarget {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(DOWNLOAD_TARGET_SPECS, value);
}

export function getAliasTagForChannel(
  channel: ReleaseAliasChannel
): `desktop-${ReleaseAliasChannel}` {
  return `desktop-${channel}`;
}

export function buildPermanentDownloadPath(
  channel: ReleaseAliasChannel,
  target: DownloadPlatformTarget
): string {
  return `/downloads/${channel}/${target}`;
}

export function buildPermanentManifestPath(channel: ReleaseAliasChannel): string {
  return `/downloads/${channel}/manifest.json`;
}

export function buildPermanentDownloadUrl(
  channel: ReleaseAliasChannel,
  target: DownloadPlatformTarget,
  baseOrigin?: string
): string {
  const path = buildPermanentDownloadPath(channel, target);
  if (!baseOrigin) return path;
  const cleanOrigin = baseOrigin.trim().replace(/\/+$/, '');
  return `${cleanOrigin}${path}`;
}

export function parsePermanentDownloadParams(
  rawChannel: unknown,
  rawTarget: unknown
):
  | { ok: true; channel: ReleaseAliasChannel; target: DownloadPlatformTarget }
  | { ok: false; error: string } {
  const normalizedChannel = typeof rawChannel === 'string' ? rawChannel.trim().toLowerCase() : '';
  if (!isReleaseAliasChannel(normalizedChannel)) {
    return {
      ok: false,
      error: `Invalid release channel "${String(rawChannel)}". Expected latest, beta, or alpha.`,
    };
  }
  const normalizedTarget = typeof rawTarget === 'string' ? rawTarget.trim().toLowerCase() : '';
  if (!isDownloadPlatformTarget(normalizedTarget)) {
    return {
      ok: false,
      error: `Invalid platform target "${String(rawTarget)}".`,
    };
  }
  return {
    ok: true,
    channel: normalizedChannel,
    target: normalizedTarget,
  };
}

export function isChannelCompatibleWithVersionTag(
  aliasChannel: ReleaseAliasChannel,
  versionOrTag: string
): boolean {
  const clean = versionOrTag.trim().replace(/^v/i, '');
  if (aliasChannel === 'latest') {
    return !clean.includes('-alpha.') && !clean.includes('-beta.');
  }
  if (aliasChannel === 'beta') {
    return !clean.includes('-alpha.');
  }
  return true;
}

export function isTrustedReleaseDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return host === 'github.com' || host.endsWith('.githubusercontent.com');
  } catch {
    return false;
  }
}

export function resolveDownloadAssetFromChannelManifest(
  manifest: ChannelReleaseManifest | null | undefined,
  requestedChannel: ReleaseAliasChannel,
  target: DownloadPlatformTarget
):
  | { ok: true; entry: ChannelManifestTargetEntry }
  | { ok: false; status: 404 | 422 | 502; error: string } {
  if (!manifest || typeof manifest !== 'object') {
    return {
      ok: false,
      status: 404,
      error: `No published release manifest found for channel "${requestedChannel}".`,
    };
  }
  if (manifest.channel !== requestedChannel) {
    return {
      ok: false,
      status: 422,
      error: `Channel mismatch: manifest is for "${manifest.channel}", expected "${requestedChannel}".`,
    };
  }
  const entry = manifest.targets?.[target];
  if (!entry || !entry.assetFilename || !entry.downloadUrl || !entry.sha256) {
    return {
      ok: false,
      status: 404,
      error: `Asset for target "${target}" is missing in "${requestedChannel}" release ${manifest.version || ''}.`,
    };
  }
  if (!isTrustedReleaseDownloadUrl(entry.downloadUrl)) {
    return {
      ok: false,
      status: 502,
      error: `Rejected untrusted download URL for target "${target}".`,
    };
  }
  return { ok: true, entry };
}
