const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

const PLAYLIST_ID_REGEX = /^[a-zA-Z0-9_-]{10,64}$/;
const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Validates a YouTube playlist URL or bare Playlist ID and extracts the Playlist ID.
 */
export function extractYouTubePlaylistId(input: string): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (PLAYLIST_ID_REGEX.test(trimmed) && (trimmed.startsWith('PL') || trimmed.startsWith('UU') || trimmed.startsWith('OL'))) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!ALLOWED_YOUTUBE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    const listParam = parsed.searchParams.get('list');
    if (listParam && PLAYLIST_ID_REGEX.test(listParam)) {
      return listParam;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validates a YouTube video URL or bare 11-char Video ID and extracts the Video ID.
 */
export function extractYouTubeVideoId(input: string): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YOUTUBE_HOSTS.has(host)) return null;

    if (host === 'youtu.be') {
      const candidate = parsed.pathname.replace(/^\//, '').split('/')[0];
      return candidate && VIDEO_ID_REGEX.test(candidate) ? candidate : null;
    }

    const vParam = parsed.searchParams.get('v');
    if (vParam && VIDEO_ID_REGEX.test(vParam)) {
      return vParam;
    }

    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length >= 2 && (segments[0] === 'embed' || segments[0] === 'live' || segments[0] === 'shorts')) {
      const candidate = segments[1];
      return candidate && VIDEO_ID_REGEX.test(candidate) ? candidate : null;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Parses ISO-8601 duration strings returned by YouTube Data API v3 (e.g. PT1H12M34S) into seconds.
 */
export function parseIso8601Duration(iso: string | undefined | null): number {
  if (!iso || typeof iso !== 'string') return 0;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Formats seconds into HH:MM:SS or MM:SS for UI display.
 */
export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

/**
 * Formats view/like/comment counts compactly without fabricating values when unavailable.
 */
export function formatCompactCount(
  value: number | null | undefined,
  unavailableText = '—'
): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return unavailableText;
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`;
  }
  return value.toLocaleString();
}
