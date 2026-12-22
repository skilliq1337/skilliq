export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  summary: string;
  highlights: readonly string[];
}

export interface ParsedReleaseNotes {
  version?: string;
  date?: string;
  buildId?: string;
  title?: string;
  summary?: string;
  highlights: string[];
}

export const CHANGELOG_RELEASES: readonly ChangelogEntry[] = [
  {
    version: '1.0.4',
    date: '2026-12-22',
    title: 'Automatic Push Releases & Real-Version What\'s New Guide',
    summary:
      'Every push to main now automatically tags, packages, and publishes desktop releases, and the What\'s New guide always displays the exact running or incoming version and its real update notes.',
    highlights: [
      'Automatic GitHub Release publishing and auto-tagging on every git push (supports both bumped and same-version package.json updates).',
      'What\'s New guide now always shows the real version number, release date, and live release notes instead of falling back to older versions.',
      'Automatic commit-based release notes generation when pushing new versions without manually editing the changelog.',
      'Improved same-version update detection so new builds on the same version trigger updated What\'s New guidance cleanly.',
    ],
  },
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
  if (!normalized) return undefined;
  return CHANGELOG_RELEASES.find((entry) => entry.version === normalized);
}

export function getLatestChangelogEntry(): ChangelogEntry {
  return CHANGELOG_RELEASES[0];
}

export function buildDynamicChangelogEntry(
  version: string,
  options?: {
    date?: string;
    title?: string;
    summary?: string;
    highlights?: readonly string[];
  }
): ChangelogEntry {
  const normalized = normalizeChangelogVersion(version) || getLatestChangelogEntry().version;
  const date =
    options?.date && /^\d{4}-\d{2}-\d{2}$/.test(options.date.trim())
      ? options.date.trim()
      : new Date().toISOString().slice(0, 10);
  const cleanedHighlights = (options?.highlights || [])
    .map((line) => String(line || '').trim())
    .filter(Boolean);

  return {
    version: normalized,
    date,
    title: options?.title?.trim() || `SKILLIQ v${normalized} Update`,
    summary:
      options?.summary?.trim() ||
      (cleanedHighlights.length > 0
        ? `Includes the latest changes shipped in v${normalized}.`
        : `Performance improvements, fixes, and stability updates included in v${normalized}.`),
    highlights:
      cleanedHighlights.length > 0
        ? cleanedHighlights
        : [`Updated application build to v${normalized}.`],
  };
}

export function resolveChangelogEntryForVersion(
  version: string,
  options?: {
    date?: string;
    title?: string;
    summary?: string;
    highlights?: readonly string[];
  }
): ChangelogEntry {
  const exact = getChangelogEntryForVersion(version);
  if (exact) return exact;
  return buildDynamicChangelogEntry(version, options);
}

function stripInlineMarkdown(input: string): string {
  return input
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .trim();
}

export function parseMarkdownReleaseNotes(rawNotes: string): ParsedReleaseNotes {
  const result: ParsedReleaseNotes = {
    highlights: [],
  };
  if (!rawNotes || typeof rawNotes !== 'string') {
    return result;
  }

  const lines = rawNotes.split(/\r?\n/);
  let inInstallSection = false;
  const proseLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^#{1,6}\s+Installation\s*&\s*Integrity\s*Notes/i.test(line)) {
      inInstallSection = true;
      continue;
    }
    if (inInstallSection) {
      if (/^#{1,6}\s+/.test(line)) {
        inInstallSection = false;
      } else {
        continue;
      }
    }

    if (
      /^-?\s*Verify installer integrity/i.test(line) ||
      /^-?\s*\*\*Windows \(unsigned/i.test(line) ||
      /^-?\s*\*\*macOS \(unsigned/i.test(line) ||
      /^-?\s*\*\*macOS \(signed/i.test(line) ||
      /^\*\*Full Changelog\*\*\s*:/i.test(line)
    ) {
      continue;
    }

    const headingMatch = /^#{1,6}\s+What's\s+New\s+in\s+v?([0-9]+\.[0-9]+\.[0-9]+(?:-(?:alpha|beta)\.[0-9]+)?)(?:\s*[—–-]\s*(.+))?$/i.exec(
      line
    );
    if (headingMatch) {
      result.version = normalizeChangelogVersion(headingMatch[1]);
      if (headingMatch[2]) {
        result.title = stripInlineMarkdown(headingMatch[2]);
      }
      continue;
    }

    const dateLineMatch = /^(?:Released|Updated|Date)\s*:\s*(\d{4}-\d{2}-\d{2})/i.exec(
      stripInlineMarkdown(line)
    );
    if (dateLineMatch) {
      result.date = dateLineMatch[1];
      continue;
    }

    const buildLineMatch = /^(?:Build|Commit)\s*:\s*([a-f0-9]{7,40})/i.exec(
      stripInlineMarkdown(line)
    );
    if (buildLineMatch) {
      result.buildId = buildLineMatch[1].toLowerCase();
      continue;
    }

    if (/^#{1,6}\s+/.test(line)) {
      const headingText = stripInlineMarkdown(line.replace(/^#{1,6}\s+/, ''));
      if (!result.title && headingText && !/^What's\s+Changed$/i.test(headingText)) {
        result.title = headingText;
      }
      continue;
    }

    if (/^[-*•]\s+/.test(line)) {
      const bullet = stripInlineMarkdown(line.replace(/^[-*•]\s+/, ''))
        .replace(/\s+by\s+@[\w-]+\s+in\s+https?:\/\/\S+$/i, '')
        .replace(/\s+in\s+https?:\/\/github\.com\/\S+\/pull\/\d+$/i, '')
        .trim();
      if (bullet) {
        result.highlights.push(bullet);
      }
      continue;
    }

    const cleanProse = stripInlineMarkdown(line);
    if (cleanProse) {
      proseLines.push(cleanProse);
    }
  }

  if (proseLines.length > 0) {
    result.summary = proseLines[0];
    if (result.highlights.length === 0 && proseLines.length > 1) {
      result.highlights.push(...proseLines.slice(1));
    }
  }

  return result;
}

export function formatChangelogMarkdown(entry: ChangelogEntry): string {
  const lines = [
    `### What's New in v${entry.version} — ${entry.title}`,
    '',
    `Released: ${entry.date}`,
    '',
    entry.summary,
    '',
    ...entry.highlights.map((item) => `- ${item}`),
  ];
  return lines.join('\n');
}
