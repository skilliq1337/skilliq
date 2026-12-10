export interface YouTubeEmbedOriginContext {
  protocol?: string;
  origin?: string;
  configuredEmbedOrigin?: string;
}

function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === '127.0.0.1' || lower === 'localhost' || lower === '[::1]';
}

/**
 * Resolves a valid HTTP(S) origin for YouTube IFrame Player API `playerVars.origin`.
 * Preserves validated HTTPS origins on Web and validated loopback HTTP origins
 * (`http://127.0.0.1:<port>`, `http://localhost:<port>`) in Electron/dev, while
 * refusing invalid `file://`, `null`, or insecure non-loopback `http://` origins.
 */
export function resolveYouTubeEmbedOrigin(
  context?: YouTubeEmbedOriginContext
): string | undefined {
  const protocol =
    context?.protocol ??
    (typeof window !== 'undefined' && typeof window.location !== 'undefined'
      ? window.location.protocol
      : '');
  const origin =
    context?.origin ??
    (typeof window !== 'undefined' && typeof window.location !== 'undefined'
      ? window.location.origin
      : '');

  const envEmbedOrigin =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof (import.meta.env as Record<string, unknown>).VITE_YOUTUBE_EMBED_ORIGIN === 'string'
      ? ((import.meta.env as Record<string, string>).VITE_YOUTUBE_EMBED_ORIGIN || '')
      : '';

  const configured = context?.configuredEmbedOrigin ?? envEmbedOrigin;

  if ((protocol === 'http:' || protocol === 'https:') && origin && origin !== 'null') {
    try {
      const parsed = new URL(origin);
      if (
        !parsed.username &&
        !parsed.password &&
        (parsed.protocol === 'https:' ||
          (parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname)))
      ) {
        return parsed.origin;
      }
    } catch {
      return undefined;
    }
  }

  const trimmed = configured.trim();
  if (trimmed) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
        return parsed.origin;
      }
    } catch {
      return undefined;
    }
  }

  return undefined;
}

export function buildYouTubePlayerVars(params: {
  startSeconds: number;
  captionsEnabled: boolean;
  originContext?: YouTubeEmbedOriginContext;
}): Record<string, string | number> {
  const embedOrigin = resolveYouTubeEmbedOrigin(params.originContext);
  const playerVars: Record<string, string | number> = {
    rel: 0,
    modestbranding: 1,
    controls: 0,
    disablekb: 1,
    fs: 0,
    iv_load_policy: 3,
    playsinline: 1,
    cc_load_policy: params.captionsEnabled ? 1 : 0,
    enablejsapi: 1,
    start: params.startSeconds,
  };
  if (embedOrigin) {
    playerVars.origin = embedOrigin;
  }
  return playerVars;
}
