import fs from 'node:fs';
import path from 'node:path';
import {
  getAliasTagForChannel,
  isReleaseAliasChannel,
  parsePermanentDownloadParams,
  resolveDownloadAssetFromChannelManifest,
  type ChannelReleaseManifest,
  type ReleaseAliasChannel,
} from '../../packages/release-contracts/src/index.ts';

interface CachedManifestEntry {
  manifest: ChannelReleaseManifest | null;
  expiresAt: number;
}

const manifestCache = new Map<string, CachedManifestEntry>();
const MANIFEST_CACHE_TTL_MS = 60_000;

export function clearChannelManifestCache(): void {
  manifestCache.clear();
}

export async function loadChannelReleaseManifest(
  channel: ReleaseAliasChannel,
  options: {
    repository?: string;
    localManifestDir?: string;
    fetchImpl?: typeof fetch;
    bypassCache?: boolean;
  } = {}
): Promise<ChannelReleaseManifest | null> {
  if (!isReleaseAliasChannel(channel)) {
    return null;
  }

  if (options.localManifestDir) {
    const filePath = path.join(
      path.resolve(options.localManifestDir),
      `channel-manifest-${channel}.json`
    );
    if (!fs.existsSync(filePath)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as ChannelReleaseManifest;
      return parsed && parsed.channel === channel ? parsed : null;
    } catch {
      return null;
    }
  }

  const repository = (options.repository || 'skilliq/skilliq-desktop').trim();
  const cacheKey = `${repository}:${channel}`;
  if (!options.bypassCache) {
    const cached = manifestCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.manifest;
    }
  }

  const aliasTag = getAliasTagForChannel(channel);
  const manifestUrl = `https://github.com/${repository}/releases/download/${aliasTag}/channel-manifest-${channel}.json`;
  const fetchFn = options.fetchImpl || fetch;

  try {
    const res = await fetchFn(manifestUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'SKILLIQ-Download-Resolver' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      manifestCache.set(cacheKey, {
        manifest: null,
        expiresAt: Date.now() + 15_000,
      });
      return null;
    }
    const parsed = (await res.json()) as ChannelReleaseManifest;
    if (!parsed || parsed.channel !== channel || !parsed.targets) {
      return null;
    }
    manifestCache.set(cacheKey, {
      manifest: parsed,
      expiresAt: Date.now() + MANIFEST_CACHE_TTL_MS,
    });
    return parsed;
  } catch {
    return null;
  }
}

export async function resolvePermanentDownloadRequest(
  rawChannel: unknown,
  rawTarget: unknown,
  options: {
    repository?: string;
    localManifestDir?: string;
    fetchImpl?: typeof fetch;
    bypassCache?: boolean;
  } = {}
) {
  const parsedParams = parsePermanentDownloadParams(rawChannel, rawTarget);
  if (!parsedParams.ok) {
    return {
      ok: false as const,
      status: 400 as const,
      error: parsedParams.error,
    };
  }

  const manifest = await loadChannelReleaseManifest(parsedParams.channel, options);
  const resolved = resolveDownloadAssetFromChannelManifest(
    manifest,
    parsedParams.channel,
    parsedParams.target
  );
  if (!resolved.ok) {
    return {
      ok: false as const,
      status: resolved.status,
      error: resolved.error,
    };
  }

  return {
    ok: true as const,
    status: 302 as const,
    channel: parsedParams.channel,
    target: parsedParams.target,
    entry: resolved.entry,
  };
}
