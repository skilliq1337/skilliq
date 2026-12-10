import { describe, expect, it } from 'vitest';
import {
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  formatDuration,
  parseIso8601Duration,
} from '../src/shared/youtube.ts';
import { buildYouTubePlayerVars, resolveYouTubeEmbedOrigin } from '../src/lib/youtubeOrigin.ts';

describe('YouTube URL & Metadata Parsers', () => {
  it('extracts Playlist IDs from valid YouTube playlist URLs and rejects invalid hosts', () => {
    expect(
      extractYouTubePlaylistId('https://www.youtube.com/playlist?list=PLWKjhJtqVAbnSe1qUNMG7AbPmjIG54u88')
    ).toBe('PLWKjhJtqVAbnSe1qUNMG7AbPmjIG54u88');

    expect(
      extractYouTubePlaylistId('https://youtube.com/watch?v=pQN-pnXPaVg&list=PLWKjhJtqVAbnSe1qUNMG7AbPmjIG54u88')
    ).toBe('PLWKjhJtqVAbnSe1qUNMG7AbPmjIG54u88');

    expect(extractYouTubePlaylistId('https://evil.com/playlist?list=PL1234567890')).toBeNull();
    expect(extractYouTubePlaylistId('javascript:alert(1)')).toBeNull();
  });

  it('extracts Video IDs from standard, youtu.be, embed, and live URLs', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=d56mG7DezGs')).toBe('d56mG7DezGs');
    expect(extractYouTubeVideoId('https://youtu.be/pQN-pnXPaVg?t=30')).toBe('pQN-pnXPaVg');
    expect(extractYouTubeVideoId('https://www.youtube.com/embed/kUMe1FH4CHE')).toBe('kUMe1FH4CHE');
    expect(extractYouTubeVideoId('https://notyoutube.example/watch?v=d56mG7DezGs')).toBeNull();
  });

  it('parses ISO-8601 durations and formats readable timestamps', () => {
    expect(parseIso8601Duration('PT1H12M34S')).toBe(4354);
    expect(parseIso8601Duration('PT15M5S')).toBe(905);
    expect(parseIso8601Duration('PT45S')).toBe(45);
    expect(parseIso8601Duration('INVALID')).toBe(0);

    expect(formatDuration(4354)).toBe('1:12:34');
    expect(formatDuration(905)).toBe('15:05');
  });

  it('resolves valid HTTPS and loopback HTTP YouTube origins and blocks file://, null, and non-loopback HTTP', () => {
    expect(
      resolveYouTubeEmbedOrigin({
        protocol: 'https:',
        origin: 'https://www.skilliq1337.online',
      })
    ).toBe('https://www.skilliq1337.online');

    expect(
      resolveYouTubeEmbedOrigin({
        protocol: 'http:',
        origin: 'http://127.0.0.1:49152',
      })
    ).toBe('http://127.0.0.1:49152');

    expect(
      resolveYouTubeEmbedOrigin({
        protocol: 'http:',
        origin: 'http://localhost:3000',
      })
    ).toBe('http://localhost:3000');

    expect(
      resolveYouTubeEmbedOrigin({
        protocol: 'http:',
        origin: 'http://insecure.example.com',
      })
    ).toBeUndefined();

    expect(
      resolveYouTubeEmbedOrigin({
        protocol: 'file:',
        origin: 'file://',
      })
    ).toBeUndefined();

    expect(
      resolveYouTubeEmbedOrigin({
        protocol: 'file:',
        origin: 'null',
        configuredEmbedOrigin: 'https://embed.skilliq1337.online/player',
      })
    ).toBe('https://embed.skilliq1337.online');

    const electronPlayerVars = buildYouTubePlayerVars({
      startSeconds: 42,
      captionsEnabled: true,
      originContext: { protocol: 'http:', origin: 'http://127.0.0.1:49152' },
    });
    expect(electronPlayerVars.origin).toBe('http://127.0.0.1:49152');
    expect(electronPlayerVars.enablejsapi).toBe(1);
    expect(electronPlayerVars.controls).toBe(0);
    expect(electronPlayerVars.disablekb).toBe(1);
    expect(electronPlayerVars.start).toBe(42);
    expect(electronPlayerVars.cc_load_policy).toBe(1);
  });
});
