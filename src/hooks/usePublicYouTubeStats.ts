import { useEffect, useMemo, useState } from 'react';
import { apiRequestJson } from '../lib/apiClient.ts';
import type { CreatorChannel, YouTubePublicStatsResponse } from '../shared/types.ts';

interface TimedEntry<T> {
  value: T;
  expiresAt: number;
}

const CLIENT_CACHE_TTL_MS = 10 * 60 * 1000;
const CHUNK_SIZE_PLAYLISTS = 20;
const CHUNK_SIZE_VIDEOS = 25;
const CHUNK_SIZE_CHANNELS = 35;

const EMPTY_STATS: YouTubePublicStatsResponse = {
  videos: {},
  playlists: {},
  channels: {},
};

const playlistCache = new Map<string, TimedEntry<YouTubePublicStatsResponse['playlists'][string]>>();
const videoCache = new Map<string, TimedEntry<YouTubePublicStatsResponse['videos'][string]>>();
const channelCache = new Map<string, TimedEntry<CreatorChannel>>();

function getFresh<T>(cache: Map<string, TimedEntry<T>>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setFresh<T>(cache: Map<string, TimedEntry<T>>, key: string, value: T): void {
  if (cache.size >= 800) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + CLIENT_CACHE_TTL_MS });
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function buildSnapshot(
  playlistIds: string[],
  videoIds: string[],
  channelIds: string[]
): YouTubePublicStatsResponse {
  const playlists: YouTubePublicStatsResponse['playlists'] = {};
  const videos: YouTubePublicStatsResponse['videos'] = {};
  const channels: Record<string, CreatorChannel> = {};

  for (const id of playlistIds) {
    const hit = getFresh(playlistCache, id);
    if (hit) playlists[id] = hit;
  }
  for (const id of videoIds) {
    const hit = getFresh(videoCache, id);
    if (hit) videos[id] = hit;
  }
  for (const id of channelIds) {
    const hit = getFresh(channelCache, id);
    if (hit) channels[id] = hit;
  }
  return { playlists, videos, channels };
}

export function usePublicYouTubeStats(params: {
  playlistIds?: string[];
  videoIds?: string[];
  channelIds?: string[];
  enabled?: boolean;
  refreshIntervalMs?: number;
}): YouTubePublicStatsResponse {
  const {
    playlistIds = [],
    videoIds = [],
    channelIds = [],
    enabled = true,
    refreshIntervalMs = CLIENT_CACHE_TTL_MS,
  } = params;

  const playlistKey = playlistIds.filter(Boolean).sort().join('|');
  const videoKey = videoIds.filter(Boolean).sort().join('|');
  const channelKey = channelIds.filter(Boolean).sort().join('|');

  const uniquePlaylistIds = useMemo(
    () => (playlistKey ? Array.from(new Set(playlistKey.split('|'))) : []),
    [playlistKey]
  );
  const uniqueVideoIds = useMemo(
    () => (videoKey ? Array.from(new Set(videoKey.split('|'))) : []),
    [videoKey]
  );
  const uniqueChannelIds = useMemo(
    () => (channelKey ? Array.from(new Set(channelKey.split('|'))) : []),
    [channelKey]
  );

  const [refreshTick, setRefreshTick] = useState(0);
  const [stats, setStats] = useState<YouTubePublicStatsResponse>(() =>
    buildSnapshot(uniquePlaylistIds, uniqueVideoIds, uniqueChannelIds)
  );

  // Automatic periodic refresh while the tab is visible
  useEffect(() => {
    if (!enabled || refreshIntervalMs <= 0) return;
    if (
      uniquePlaylistIds.length === 0 &&
      uniqueVideoIds.length === 0 &&
      uniqueChannelIds.length === 0
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setRefreshTick((tick) => tick + 1);
      }
    }, refreshIntervalMs);
    return () => window.clearInterval(timer);
  }, [
    enabled,
    refreshIntervalMs,
    uniquePlaylistIds.length,
    uniqueVideoIds.length,
    uniqueChannelIds.length,
  ]);

  useEffect(() => {
    if (!enabled) return;
    if (
      uniquePlaylistIds.length === 0 &&
      uniqueVideoIds.length === 0 &&
      uniqueChannelIds.length === 0
    ) {
      setStats(EMPTY_STATS);
      return;
    }

    const forceRefresh = refreshTick > 0;
    const missingPlaylists = forceRefresh
      ? uniquePlaylistIds
      : uniquePlaylistIds.filter((id) => !getFresh(playlistCache, id));
    const missingVideos = forceRefresh
      ? uniqueVideoIds
      : uniqueVideoIds.filter((id) => !getFresh(videoCache, id));
    const missingChannels = forceRefresh
      ? uniqueChannelIds
      : uniqueChannelIds.filter((id) => !getFresh(channelCache, id));

    setStats(buildSnapshot(uniquePlaylistIds, uniqueVideoIds, uniqueChannelIds));

    if (
      missingPlaylists.length === 0 &&
      missingVideos.length === 0 &&
      missingChannels.length === 0
    ) {
      return;
    }

    const playlistChunks = chunkArray(missingPlaylists, CHUNK_SIZE_PLAYLISTS);
    const videoChunks = chunkArray(missingVideos, CHUNK_SIZE_VIDEOS);
    const channelChunks = chunkArray(missingChannels, CHUNK_SIZE_CHANNELS);
    const maxBatches = Math.max(playlistChunks.length, videoChunks.length, channelChunks.length);

    let cancelled = false;

    const runBatches = async () => {
      const requests: Promise<void>[] = [];
      for (let i = 0; i < maxBatches; i += 1) {
        const pBatch = playlistChunks[i] || [];
        const vBatch = videoChunks[i] || [];
        const cBatch = channelChunks[i] || [];
        if (pBatch.length === 0 && vBatch.length === 0 && cBatch.length === 0) continue;

        requests.push(
          apiRequestJson<YouTubePublicStatsResponse>('/api/youtube/public-stats', {
            method: 'POST',
            body: {
              playlistIds: pBatch,
              videoIds: vBatch,
              channelIds: cBatch,
            },
          })
            .then((data) => {
              if (!data) return;
              for (const [id, entry] of Object.entries(data.playlists || {})) {
                if (
                  entry &&
                  (entry.viewCount !== null ||
                    entry.likeCount !== null ||
                    entry.commentCount !== null)
                ) {
                  setFresh(playlistCache, id, entry);
                }
              }
              for (const [id, entry] of Object.entries(data.videos || {})) {
                if (
                  entry &&
                  (entry.viewCount !== null ||
                    entry.likeCount !== null ||
                    entry.commentCount !== null)
                ) {
                  setFresh(videoCache, id, entry);
                }
              }
              for (const [id, entry] of Object.entries(data.channels || {})) {
                if (entry && entry.channelId) {
                  setFresh(channelCache, id, entry);
                }
              }
              if (!cancelled) {
                setStats(buildSnapshot(uniquePlaylistIds, uniqueVideoIds, uniqueChannelIds));
              }
            })
            .catch(() => {
              // Non-blocking: UI falls back to persisted Firestore fields and retries next cycle.
            })
        );
      }
      await Promise.all(requests);
    };

    void runBatches();

    return () => {
      cancelled = true;
    };
  }, [enabled, refreshTick, uniquePlaylistIds, uniqueVideoIds, uniqueChannelIds]);

  return stats;
}
