export type ReleaseChannel = 'latest' | 'beta' | 'alpha';

/**
 * Canonical public launch marketing identity displayed across Web, Desktop, and Android.
 * Kept strictly separate from technical SemVer versions and Android versionCode so
 * auto-updaters, Git tags, and store installs stay strictly monotonic.
 */
export const MARKETING_RELEASE_VERSION = '1.0.0';
export const MARKETING_RELEASE_STAGE = 'GA';
export const MARKETING_RELEASE_NAME = 'SKILLIQ 1.0.0 GA';

export function formatDisplayVersion(technicalVersion?: string): string {
  const clean = String(technicalVersion || '').trim().replace(/^v/i, '');
  if (!clean || clean === '0.0.0-unknown' || clean === 'unknown') {
    return MARKETING_RELEASE_NAME;
  }
  return `${MARKETING_RELEASE_NAME} (build ${clean})`;
}

export interface ParsedSemver {
  raw: string;
  major: number;
  minor: number;
  patch: number;
  prereleaseTag: 'alpha' | 'beta' | null;
  prereleaseNumber: number | null;
  channel: ReleaseChannel;
  normalized: string;
}

const STRICT_SEMVER_RE =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta)\.(0|[1-9]\d*))?$/;

/**
 * Parses and validates a Semantic Versioning string for SKILLIQ Desktop.
 * Supported formats:
 *   - Stable: 1.2.3 or v1.2.3
 *   - Beta:   1.2.3-beta.1 or v1.2.3-beta.1
 *   - Alpha:  1.2.3-alpha.1 or v1.2.3-alpha.1
 */
export function parseSemver(input: string): ParsedSemver | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  const match = STRICT_SEMVER_RE.exec(trimmed);
  if (!match) return null;

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const preTag = (match[4] as 'alpha' | 'beta' | undefined) ?? null;
  const preNum = match[5] !== undefined ? Number(match[5]) : null;

  if (
    !Number.isSafeInteger(major) ||
    !Number.isSafeInteger(minor) ||
    !Number.isSafeInteger(patch) ||
    (preNum !== null && !Number.isSafeInteger(preNum))
  ) {
    return null;
  }

  const channel: ReleaseChannel = preTag ?? 'latest';
  const normalized = preTag
    ? `${major}.${minor}.${patch}-${preTag}.${preNum}`
    : `${major}.${minor}.${patch}`;

  return {
    raw: trimmed,
    major,
    minor,
    patch,
    prereleaseTag: preTag,
    prereleaseNumber: preNum,
    channel,
    normalized,
  };
}

export function isValidSemver(input: string): boolean {
  return parseSemver(input) !== null;
}

export function resolveReleaseChannel(versionOrTag: string): ReleaseChannel {
  const parsed = parseSemver(versionOrTag);
  return parsed ? parsed.channel : 'latest';
}

export function isPrereleaseVersion(versionOrTag: string): boolean {
  const parsed = parseSemver(versionOrTag);
  return parsed ? parsed.prereleaseTag !== null : false;
}

function prereleaseWeight(tag: 'alpha' | 'beta' | null): number {
  if (tag === 'alpha') return 0;
  if (tag === 'beta') return 1;
  return 2; // stable > beta > alpha
}

/**
 * Standard SemVer comparison returning:
 *  -1 if a < b
 *   0 if a == b
 *   1 if a > b
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    throw new Error(`Cannot compare invalid SemVer versions: "${a}" vs "${b}"`);
  }

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  const wa = prereleaseWeight(pa.prereleaseTag);
  const wb = prereleaseWeight(pb.prereleaseTag);
  if (wa !== wb) return wa > wb ? 1 : -1;

  if (pa.prereleaseNumber !== null && pb.prereleaseNumber !== null) {
    if (pa.prereleaseNumber !== pb.prereleaseNumber) {
      return pa.prereleaseNumber > pb.prereleaseNumber ? 1 : -1;
    }
  }
  return 0;
}

export function isCompatibleReleaseChannelUpdate(
  targetVersion: string,
  subscribedChannel: ReleaseChannel
): boolean {
  const parsed = parseSemver(targetVersion);
  if (!parsed) return false;
  if (subscribedChannel === 'latest') {
    return parsed.channel === 'latest';
  }
  if (subscribedChannel === 'beta') {
    return parsed.channel === 'latest' || parsed.channel === 'beta';
  }
  // Alpha channel accepts alpha, beta, or newer stable releases
  return true;
}

export function validateReleaseTagMatchesPackageVersion(
  gitTag: string,
  packageVersion: string
): { ok: true; version: string; channel: ReleaseChannel; isPrerelease: boolean } | { ok: false; reason: string } {
  const cleanTag = gitTag.trim();
  if (!cleanTag.startsWith('v')) {
    return {
      ok: false,
      reason: `Git release tag "${cleanTag}" must begin with "v" (e.g. v1.0.0, v1.1.0-beta.1).`,
    };
  }
  const parsedTag = parseSemver(cleanTag);
  if (!parsedTag) {
    return {
      ok: false,
      reason: `Git release tag "${cleanTag}" is not a valid SKILLIQ SemVer tag (expected vMAJOR.MINOR.PATCH or vMAJOR.MINOR.PATCH-(alpha|beta).N).`,
    };
  }
  const parsedPkg = parseSemver(packageVersion);
  if (!parsedPkg) {
    return {
      ok: false,
      reason: `package.json version "${packageVersion}" is not a valid SKILLIQ SemVer version.`,
    };
  }
  if (parsedTag.normalized !== parsedPkg.normalized) {
    return {
      ok: false,
      reason: `Release tag ${cleanTag} resolves to ${parsedTag.normalized}, which does not match package.json version ${parsedPkg.normalized}.`,
    };
  }
  return {
    ok: true,
    version: parsedPkg.normalized,
    channel: parsedPkg.channel,
    isPrerelease: parsedPkg.prereleaseTag !== null,
  };
}
