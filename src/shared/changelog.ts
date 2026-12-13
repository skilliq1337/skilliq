export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  summary: string;
  highlights: readonly string[];
}

export const CHANGELOG_RELEASES: readonly ChangelogEntry[] = [
  {
    version: '1.0.2',
    date: '2026-12-13',
    title: 'Automatic Updates, What\'s New & Cross-Platform Fixes',
    summary:
      'Seamless automatic update checks across Windows, macOS, Linux, and Web, plus built-in release notes and smoother Focus Mode.',
    highlights: [
      'Automatic in-app update notifications and verified downloads across Windows, macOS, Linux, and Web.',
      'New "What\'s New" release notes modal and update banner so you can see every change before and after updating.',
      'Full-screen Focus Mode in the learning player and a dedicated desktop navbar fullscreen toggle.',
      'Automatic Original Creators directory pagination and live course previews across Web, Desktop, and Mobile mockups.',
      'Fixed macOS CI packaging so Windows, macOS, and Linux installers build and publish together automatically on git push.',
    ],
  },
  {
    version: '1.0.1',
    date: '2026-12-12',
    title: 'Initial Cross-Platform Desktop & Web Release',
    summary:
      'Unified SKILLIQ Desktop experience for Windows, macOS, and Linux with structured courses, progress sync, and certificates.',
    highlights: [
      'Native desktop apps for Windows (x64/ARM64), macOS (Apple Silicon & Intel), and Linux (AppImage & .deb).',
      'Offline progress queue with automatic cloud sync on reconnect.',
      'Verified course completion certificates and community study rooms.',
    ],
  },
] as const;

export function normalizeChangelogVersion(rawVersion: string): string {
  return String(rawVersion || '')
    .trim()
    .replace(/^v/i, '');
}

export function getChangelogEntryForVersion(version: string): ChangelogEntry | undefined {
  const normalized = normalizeChangelogVersion(version);
  return CHANGELOG_RELEASES.find((entry) => entry.version === normalized);
}

export function getLatestChangelogEntry(): ChangelogEntry {
  return CHANGELOG_RELEASES[0];
}

export function formatChangelogMarkdown(entry: ChangelogEntry): string {
  const lines = [
    `### What's New in v${entry.version} — ${entry.title}`,
    '',
    entry.summary,
    '',
    ...entry.highlights.map((item) => `- ${item}`),
  ];
  return lines.join('\n');
}
