export type UpdateChannel = 'latest' | 'beta' | 'alpha';

export type UpdaterFailureCategory =
  | 'network'
  | 'missing-asset'
  | 'invalid-metadata'
  | 'integrity'
  | 'signature'
  | 'disk-space'
  | 'architecture'
  | 'downgrade-blocked'
  | 'restart-failed'
  | 'cancelled'
  | 'unknown';

export interface ClassifiedUpdaterFailure {
  category: UpdaterFailureCategory;
  recoverable: boolean;
  requiresManualReinstall: boolean;
  userMessage: string;
}

export interface UpdateFileMetadata {
  url: string;
  sha512?: string;
  size?: number;
}

export interface UpdateCandidateMetadata {
  version?: string;
  releaseDate?: string;
  releaseNotes?: string | Array<{ version?: string; note?: string | null }> | null;
  minimumSystemVersion?: string;
  files?: UpdateFileMetadata[];
  path?: string;
  sha512?: string;
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prereleaseTag: 'alpha' | 'beta' | null;
  prereleaseNumber: number | null;
  channel: UpdateChannel;
  normalized: string;
}

const SEMVER_RE =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta)\.(0|[1-9]\d*))?$/;
const BASE64_SHA512_RE = /^[A-Za-z0-9+/]{86}==$/;

export function parseUpdaterSemver(input: string): ParsedSemver | null {
  if (typeof input !== 'string') return null;
  const match = SEMVER_RE.exec(input.trim());
  if (!match) return null;

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const preTag = (match[4] as 'alpha' | 'beta' | undefined) ?? null;
  const preNum = match[5] !== undefined ? Number(match[5]) : null;
  const channel: UpdateChannel = preTag ?? 'latest';

  return {
    major,
    minor,
    patch,
    prereleaseTag: preTag,
    prereleaseNumber: preNum,
    channel,
    normalized: preTag
      ? `${major}.${minor}.${patch}-${preTag}.${preNum}`
      : `${major}.${minor}.${patch}`,
  };
}

export function resolveChannelFromVersion(version: string): UpdateChannel {
  return parseUpdaterSemver(version)?.channel ?? 'latest';
}

export function normalizeUpdateChannel(raw: unknown): UpdateChannel | null {
  if (raw === 'latest' || raw === 'stable') return 'latest';
  if (raw === 'beta') return 'beta';
  if (raw === 'alpha') return 'alpha';
  return null;
}

function preWeight(tag: 'alpha' | 'beta' | null): number {
  if (tag === 'alpha') return 0;
  if (tag === 'beta') return 1;
  return 2;
}

export function compareUpdaterSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseUpdaterSemver(a);
  const pb = parseUpdaterSemver(b);
  if (!pa || !pb) {
    throw new Error(`Invalid SemVer comparison: "${a}" vs "${b}"`);
  }
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  const wa = preWeight(pa.prereleaseTag);
  const wb = preWeight(pb.prereleaseTag);
  if (wa !== wb) return wa > wb ? 1 : -1;

  if (pa.prereleaseNumber !== null && pb.prereleaseNumber !== null) {
    if (pa.prereleaseNumber !== pb.prereleaseNumber) {
      return pa.prereleaseNumber > pb.prereleaseNumber ? 1 : -1;
    }
  }
  return 0;
}

export function isValidSha512Digest(value: unknown): boolean {
  return typeof value === 'string' && BASE64_SHA512_RE.test(value.trim());
}

export function isSafeUpdateFileUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512 || trimmed.includes('..') || trimmed.includes('\\')) {
    return false;
  }
  if (/^https:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return (
        parsed.protocol === 'https:' &&
        !parsed.username &&
        !parsed.password &&
        (parsed.hostname === 'github.com' || parsed.hostname.endsWith('.githubusercontent.com'))
      );
    } catch {
      return false;
    }
  }
  // Relative filename inside GitHub Release asset directory
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(trimmed);
}

export function isArchitectureCompatibleWithAsset(
  assetName: string,
  runtimeArch: string
): boolean {
  const lower = assetName.toLowerCase();
  const hasArm64 = /(?:^|[-_.])arm64(?:[-_.]|$)/.test(lower);
  const hasAmd64 = /(?:^|[-_.])(?:x64|amd64|x86_64)(?:[-_.]|$)/.test(lower);
  if (!hasArm64 && !hasAmd64) {
    // Universal / dual-arch asset (e.g., Windows multi-arch NSIS Setup)
    return true;
  }
  if (runtimeArch === 'arm64') return hasArm64;
  if (runtimeArch === 'x64') return hasAmd64;
  return false;
}

export function extractReleaseNotesText(
  notes: UpdateCandidateMetadata['releaseNotes']
): string | undefined {
  if (typeof notes === 'string') {
    return notes.slice(0, 4000);
  }
  if (Array.isArray(notes)) {
    const joined = notes
      .map((entry) => (typeof entry?.note === 'string' ? entry.note : ''))
      .filter(Boolean)
      .join('\n')
      .trim();
    return joined ? joined.slice(0, 4000) : undefined;
  }
  return undefined;
}

export function validateUpdateMetadata(
  currentVersion: string,
  candidate: UpdateCandidateMetadata | null | undefined,
  subscribedChannel: UpdateChannel,
  runtimeArch: string = process.arch,
  allowExplicitDowngrade: boolean = false
):
  | { ok: true; version: string; channel: UpdateChannel }
  | { ok: false; category: UpdaterFailureCategory; reason: string } {
  const parsedCurrent = parseUpdaterSemver(currentVersion);
  if (!parsedCurrent) {
    return {
      ok: false,
      category: 'invalid-metadata',
      reason: `Current application version "${currentVersion}" is not valid SemVer.`,
    };
  }

  if (!candidate || typeof candidate !== 'object' || typeof candidate.version !== 'string') {
    return {
      ok: false,
      category: 'invalid-metadata',
      reason: 'Update metadata is missing a valid target version.',
    };
  }

  const parsedTarget = parseUpdaterSemver(candidate.version);
  if (!parsedTarget) {
    return {
      ok: false,
      category: 'invalid-metadata',
      reason: `Update version "${candidate.version}" is not a valid SKILLIQ SemVer release.`,
    };
  }

  if (subscribedChannel === 'latest' && parsedTarget.channel !== 'latest') {
    return {
      ok: false,
      category: 'invalid-metadata',
      reason: `Prerelease build ${parsedTarget.normalized} rejected on stable update channel.`,
    };
  }
  if (subscribedChannel === 'beta' && parsedTarget.channel === 'alpha') {
    return {
      ok: false,
      category: 'invalid-metadata',
      reason: `Alpha build ${parsedTarget.normalized} rejected on beta update channel.`,
    };
  }

  const cmp = compareUpdaterSemver(parsedTarget.normalized, parsedCurrent.normalized);
  if (cmp === 0) {
    return {
      ok: false,
      category: 'invalid-metadata',
      reason: `Candidate version ${parsedTarget.normalized} is identical to running version.`,
    };
  }
  if (cmp < 0 && !allowExplicitDowngrade) {
    return {
      ok: false,
      category: 'downgrade-blocked',
      reason: `Automatic downgrade from ${parsedCurrent.normalized} to ${parsedTarget.normalized} is blocked.`,
    };
  }

  const files = Array.isArray(candidate.files) && candidate.files.length > 0
    ? candidate.files
    : candidate.path
      ? [{ url: candidate.path, sha512: candidate.sha512 }]
      : [];

  if (files.length === 0) {
    return {
      ok: false,
      category: 'invalid-metadata',
      reason: 'Update metadata does not declare any downloadable release files.',
    };
  }

  let hasArchCompatibleFile = false;
  for (const file of files) {
    if (!isSafeUpdateFileUrl(file?.url)) {
      return {
        ok: false,
        category: 'invalid-metadata',
        reason: `Unsafe or invalid update asset reference in metadata: "${String(file?.url ?? '')}".`,
      };
    }
    if (!isValidSha512Digest(file?.sha512)) {
      return {
        ok: false,
        category: 'integrity',
        reason: `Update asset "${file.url}" is missing a valid SHA-512 integrity digest.`,
      };
    }
    if (file.size !== undefined && (typeof file.size !== 'number' || !Number.isFinite(file.size) || file.size <= 0)) {
      return {
        ok: false,
        category: 'invalid-metadata',
        reason: `Update asset "${file.url}" declared an invalid byte size.`,
      };
    }
    if (isArchitectureCompatibleWithAsset(file.url, runtimeArch)) {
      hasArchCompatibleFile = true;
    }
  }

  if (!hasArchCompatibleFile) {
    return {
      ok: false,
      category: 'architecture',
      reason: `No update installer in release ${parsedTarget.normalized} matches CPU architecture "${runtimeArch}".`,
    };
  }

  return {
    ok: true,
    version: parsedTarget.normalized,
    channel: parsedTarget.channel,
  };
}

export function classifyUpdaterError(err: unknown): ClassifiedUpdaterFailure {
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const lower = rawMessage.toLowerCase();

  if (lower.includes('cancel')) {
    return {
      category: 'cancelled',
      recoverable: true,
      requiresManualReinstall: false,
      userMessage: 'Update download was cancelled. Your current version and learning data remain unchanged.',
    };
  }

  if (lower.includes('downgrade')) {
    return {
      category: 'downgrade-blocked',
      recoverable: false,
      requiresManualReinstall: false,
      userMessage: 'Installing an older version over a newer installation is blocked to protect local data.',
    };
  }

  if (
    lower.includes('signature') ||
    lower.includes('authenticode') ||
    lower.includes('publisher') ||
    lower.includes('not signed') ||
    lower.includes('code object is not signed') ||
    lower.includes('did not pass validation')
  ) {
    return {
      category: 'signature',
      recoverable: false,
      requiresManualReinstall: true,
      userMessage:
        'Update code-signature verification failed. The update was aborted cleanly. Please download the official signed installer from GitHub Releases.',
    };
  }

  if (
    lower.includes('sha512') ||
    lower.includes('checksum') ||
    lower.includes('digest') ||
    lower.includes('integrity')
  ) {
    return {
      category: 'integrity',
      recoverable: true,
      requiresManualReinstall: false,
      userMessage:
        'The downloaded update failed SHA-512 integrity verification and was discarded. Please retry the download.',
    };
  }

  if (lower.includes('enospc') || lower.includes('no space') || lower.includes('disk full')) {
    return {
      category: 'disk-space',
      recoverable: true,
      requiresManualReinstall: false,
      userMessage:
        'Not enough free disk space to download or extract the update. Free disk space and try again.',
    };
  }

  if (lower.includes('architecture') || lower.includes('arm64') || lower.includes('x64')) {
    return {
      category: 'architecture',
      recoverable: false,
      requiresManualReinstall: true,
      userMessage:
        'No installer matching your CPU architecture was found in this release. Please download the matching installer manually.',
    };
  }

  if (
    lower.includes('404') ||
    lower.includes('cannot find latest') ||
    lower.includes('no published versions') ||
    lower.includes('not found')
  ) {
    return {
      category: 'missing-asset',
      recoverable: true,
      requiresManualReinstall: false,
      userMessage:
        'Update metadata or installer assets are not yet available for this channel. Please try again later.',
    };
  }

  if (
    lower.includes('yaml') ||
    lower.includes('cannot parse') ||
    lower.includes('invalid update') ||
    lower.includes('missing')
  ) {
    return {
      category: 'invalid-metadata',
      recoverable: true,
      requiresManualReinstall: false,
      userMessage:
        'Received invalid update metadata from the release server. Your installed app was not modified.',
    };
  }

  if (
    lower.includes('enotfound') ||
    lower.includes('etimedout') ||
    lower.includes('econnreset') ||
    lower.includes('econnrefused') ||
    lower.includes('err_network') ||
    lower.includes('net::err_') ||
    lower.includes('timed out') ||
    lower.includes('502') ||
    lower.includes('503') ||
    lower.includes('504')
  ) {
    return {
      category: 'network',
      recoverable: true,
      requiresManualReinstall: false,
      userMessage:
        'Network error while checking or downloading the update. Check your connection and retry.',
    };
  }

  if (
    lower.includes('appimage env is not defined') ||
    lower.includes('neither dpkg nor apt') ||
    lower.includes('applications folder') ||
    lower.includes('read-only') ||
    lower.includes('translocat') ||
    lower.includes('pkexec') ||
    lower.includes('polkit') ||
    lower.includes('eacces') ||
    lower.includes('permission denied')
  ) {
    return {
      category: 'restart-failed',
      recoverable: false,
      requiresManualReinstall: true,
      userMessage: rawMessage || 'Automatic updates are unavailable for this installation path or permissions.',
    };
  }

  if (
    lower.includes('restart') ||
    lower.includes('quitandinstall') ||
    lower.includes('spawn') ||
    lower.includes('squirrel') ||
    lower.includes('shipit')
  ) {
    return {
      category: 'restart-failed',
      recoverable: false,
      requiresManualReinstall: true,
      userMessage:
        'Unable to launch the downloaded installer automatically. Quit SKILLIQ Desktop and re-run the installer if needed.',
    };
  }

  return {
    category: 'unknown',
    recoverable: true,
    requiresManualReinstall: false,
    userMessage:
      'Update operation could not be completed safely. Your current version and user data remain intact.',
  };
}

export interface WindowsUpdaterTrustInspection {
  trusted: boolean;
  publishers: string[];
  reason?: string;
}

/**
 * Verifies that `app-update.yml` on Windows defines at least one non-empty
 * `publisherName` entry so `NsisUpdater` enforces Authenticode publisher
 * validation instead of relying solely on SHA-512 checksums.
 */
export function inspectWindowsAppUpdateTrust(
  rawAppUpdateYml: string | null | undefined
): WindowsUpdaterTrustInspection {
  if (typeof rawAppUpdateYml !== 'string' || !rawAppUpdateYml.trim()) {
    return {
      trusted: false,
      publishers: [],
      reason: 'Missing app-update.yml publisher configuration for Windows Authenticode verification.',
    };
  }

  const lines = rawAppUpdateYml.split(/\r?\n/);
  const publishers: string[] = [];
  let inPublisherList = false;

  for (const line of lines) {
    const inlineMatch = /^\s*publisherName:\s*(.+)$/.exec(line);
    if (inlineMatch) {
      const value = inlineMatch[1].trim().replace(/^['"]|['"]$/g, '');
      if (value && value !== '[]' && value !== 'null' && value !== '~') {
        publishers.push(value);
        inPublisherList = false;
      } else {
        inPublisherList = value === '';
      }
      continue;
    }

    if (/^\s*publisherName:\s*$/.test(line)) {
      inPublisherList = true;
      continue;
    }

    if (inPublisherList) {
      const itemMatch = /^\s*-\s+(.+)$/.exec(line);
      if (itemMatch) {
        const cleaned = itemMatch[1].trim().replace(/^['"]|['"]$/g, '');
        if (cleaned) {
          publishers.push(cleaned);
        }
        continue;
      }
      if (/^\S/.test(line)) {
        inPublisherList = false;
      }
    }
  }

  if (publishers.length === 0) {
    return {
      trusted: false,
      publishers: [],
      reason:
        'Automatic updates require a signed Windows build with a configured publisherName in app-update.yml.',
    };
  }

  return {
    trusted: true,
    publishers,
  };
}

export interface DesktopUpdaterRuntimeInspection {
  supported: boolean;
  category?: UpdaterFailureCategory;
  reason?: string;
}

/**
 * Verifies platform-specific packaging & security prerequisites before invoking `autoUpdater`.
 */
export function inspectDesktopUpdaterRuntime(input: {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  rawAppUpdateYml: string | null | undefined;
  linuxPackageType?: string | null;
  appImagePath?: string | null;
  snapEnv?: string | null;
  isInApplicationsFolder?: boolean;
}): DesktopUpdaterRuntimeInspection {
  if (!input.isPackaged) {
    return { supported: true };
  }

  if (input.platform === 'win32') {
    const winTrust = inspectWindowsAppUpdateTrust(input.rawAppUpdateYml);
    if (!winTrust.trusted) {
      return {
        supported: false,
        category: 'signature',
        reason: winTrust.reason,
      };
    }
    return { supported: true };
  }

  if (typeof input.rawAppUpdateYml !== 'string' || !input.rawAppUpdateYml.trim()) {
    return {
      supported: false,
      category: 'invalid-metadata',
      reason: 'Missing app-update.yml updater configuration inside packaged application resources.',
    };
  }

  if (
    !/^\s*provider:\s*github\b/m.test(input.rawAppUpdateYml) ||
    !/^\s*owner:\s*skilliq\b/m.test(input.rawAppUpdateYml) ||
    !/^\s*repo:\s*skilliq-desktop\b/m.test(input.rawAppUpdateYml)
  ) {
    return {
      supported: false,
      category: 'invalid-metadata',
      reason: 'Packaged app-update.yml does not point to the official SKILLIQ GitHub repository.',
    };
  }

  if (input.platform === 'darwin') {
    if (input.isInApplicationsFolder === false) {
      return {
        supported: false,
        category: 'restart-failed',
        reason:
          'Move SKILLIQ Desktop.app to your Applications folder before installing automatic macOS updates.',
      };
    }
    return { supported: true };
  }

  if (input.platform === 'linux') {
    if (input.snapEnv && input.snapEnv.trim().length > 0) {
      return {
        supported: false,
        category: 'restart-failed',
        reason: 'Updates for Snap installations are managed automatically by Snapcraft.',
      };
    }
    const pkgType = (input.linuxPackageType || '').trim().toLowerCase();
    const hasPackageType = pkgType === 'deb' || pkgType === 'rpm' || pkgType === 'pacman';
    const hasAppImage =
      typeof input.appImagePath === 'string' &&
      input.appImagePath.trim().startsWith('/') &&
      !input.appImagePath.includes('\0');

    if (!hasPackageType && !hasAppImage) {
      return {
        supported: false,
        category: 'restart-failed',
        reason:
          'Automatic Linux updates are supported when running from an AppImage or installed .deb package.',
      };
    }
  }

  return { supported: true };
}


