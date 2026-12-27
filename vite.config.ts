import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {execFileSync} from 'child_process';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {
  getChangelogEntryForVersion,
  resolveChangelogEntryForVersion,
} from './src/shared/changelog.ts';
import {
  MARKETING_RELEASE_NAME,
  MARKETING_RELEASE_STAGE,
  MARKETING_RELEASE_VERSION,
} from './src/shared/versioning.ts';

function readRecentGitHighlights(maxCount = 8): string[] {
  try {
    const raw = execFileSync(
      'git',
      ['log', '--no-merges', '-n', String(maxCount), '--pretty=format:%s'],
      { cwd: __dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    );
    const seen = new Set<string>();
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => {
        if (!line) return false;
        const lower = line.toLowerCase();
        if (lower.startsWith('merge pull request') || lower.startsWith('merge branch')) {
          return false;
        }
        if (seen.has(lower)) return false;
        seen.add(lower);
        return true;
      });
  } catch {
    return [];
  }
}

export default defineConfig(({ mode }) => {
  const isElectronBuild =
    mode === 'electron' || process.env.BUILD_TARGET === 'electron';

  let packageVersion = '0.0.0-unknown';
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')
    ) as { version?: unknown };
    if (typeof pkg.version === 'string' && pkg.version.trim()) {
      packageVersion = pkg.version.trim();
    }
  } catch {
    // Keep default fallback when package.json cannot be read
  }

  const buildTimeIso = new Date().toISOString();
  const resolvedBuildId = (
    process.env.GITHUB_SHA ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.SKILLIQ_BUILD_ID ||
    `${packageVersion}-${buildTimeIso}`
  ).trim();
  const changelogEntry =
    getChangelogEntryForVersion(packageVersion) ||
    resolveChangelogEntryForVersion(packageVersion, {
      date: buildTimeIso.slice(0, 10),
      highlights: readRecentGitHighlights(8),
    });

  return {
    base: '/',
    define: {
      __SKILLIQ_APP_VERSION__: JSON.stringify(packageVersion),
      __SKILLIQ_DISPLAY_VERSION__: JSON.stringify(MARKETING_RELEASE_VERSION),
      __SKILLIQ_RELEASE_LABEL__: JSON.stringify(MARKETING_RELEASE_NAME),
      __SKILLIQ_RELEASE_STAGE__: JSON.stringify(MARKETING_RELEASE_STAGE),
      __SKILLIQ_BUILD_ID__: JSON.stringify(resolvedBuildId),
      __SKILLIQ_BUILD_TIME__: JSON.stringify(buildTimeIso),
      __SKILLIQ_WHATS_NEW__: JSON.stringify(changelogEntry),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so local asset URLs like
      // "/src/assets/images/..." / "./src/assets/images/..." still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const aistudioScreenshots = path.resolve(distDir, 'assets/aistudio');
          if (fs.existsSync(aistudioScreenshots)) {
            fs.rmSync(aistudioScreenshots, { recursive: true, force: true });
          }
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          if (isElectronBuild && fs.existsSync(distDir)) {
            const isPrivateOrLoopback = (hostname: string): boolean => {
              const lower = hostname.toLowerCase();
              return (
                lower === 'localhost' ||
                lower === '0.0.0.0' ||
                lower === '::1' ||
                lower === '[::1]' ||
                /^127\./.test(lower) ||
                /^10\./.test(lower) ||
                /^192\.168\./.test(lower) ||
                /^169\.254\./.test(lower) ||
                /^172\.(1[6-9]|2\d|3[0-1])\./.test(lower) ||
                /\.local$/i.test(lower) ||
                /\.internal$/i.test(lower)
              );
            };
            const sanitizePublicHttpsUrl = (rawVal: string): string => {
              const trimmed = rawVal.trim();
              if (!trimmed || trimmed.includes('*')) return '';
              try {
                const parsed = new URL(trimmed);
                if (
                  parsed.protocol !== 'https:' ||
                  parsed.username ||
                  parsed.password ||
                  parsed.search ||
                  parsed.hash ||
                  isPrivateOrLoopback(parsed.hostname)
                ) {
                  return '';
                }
                return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
              } catch {
                return '';
              }
            };

            const safeApiBase = sanitizePublicHttpsUrl(process.env.VITE_API_BASE_URL || '');
            const safePublicAppUrl = sanitizePublicHttpsUrl(process.env.VITE_PUBLIC_APP_URL || '');
            const rawClientId = (process.env.VITE_GOOGLE_OAUTH_CLIENT_ID || '').trim();
            const safeClientId = /^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(
              rawClientId
            )
              ? rawClientId
              : '';
            fs.writeFileSync(
              path.join(distDir, 'desktop-runtime.json'),
              JSON.stringify(
                {
                  apiBaseUrl: safeApiBase,
                  publicAppUrl: safePublicAppUrl,
                  googleOAuthClientId: safeClientId,
                },
                null,
                2
              ),
              'utf8'
            );
          }
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(
              path.join(distDir, 'version.json'),
              JSON.stringify(
                {
                  version: packageVersion,
                  displayVersion: MARKETING_RELEASE_VERSION,
                  releaseLabel: MARKETING_RELEASE_NAME,
                  stage: MARKETING_RELEASE_STAGE,
                  buildId: resolvedBuildId,
                  builtAt: buildTimeIso,
                  whatsNew: changelogEntry,
                },
                null,
                2
              ),
              'utf8'
            );
          }
        },
      },
    ],
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 900,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
              { name: 'vendor-firebase', test: /node_modules[\\/](firebase|@firebase)[\\/]/ },
              { name: 'vendor-motion', test: /node_modules[\\/](motion|framer-motion)[\\/]/ },
              { name: 'vendor-icons', test: /node_modules[\\/]lucide-react[\\/]/ },
              { name: 'vendor-pdf', test: /node_modules[\\/]jspdf[\\/]/ },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
        '@skilliq/shared-core': path.resolve(__dirname, 'packages/shared-core/src/index.ts'),
        '@skilliq/platform-adapters': path.resolve(__dirname, 'packages/platform-adapters/src/index.ts'),
        '@skilliq/release-contracts': path.resolve(__dirname, 'packages/release-contracts/src/index.ts'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
