#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildPermanentDownloadPath,
  DOWNLOAD_TARGET_SPECS,
  getAliasTagForChannel,
  isChannelCompatibleWithVersionTag,
  isReleaseAliasChannel,
} from '../packages/release-contracts/src/index.ts';
import {
  formatChangelogMarkdown,
  getChangelogEntryForVersion,
  resolveChangelogEntryForVersion,
} from '../src/shared/changelog.ts';
import {
  MARKETING_RELEASE_NAME,
  MARKETING_RELEASE_STAGE,
  MARKETING_RELEASE_VERSION,
} from '../src/shared/versioning.ts';

const SEMVER_RE =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta)\.(0|[1-9]\d*))?$/;

export function parseStrictSemver(input) {
  if (typeof input !== 'string') return null;
  const match = SEMVER_RE.exec(input.trim());
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const prereleaseTag = match[4] || null;
  const prereleaseNumber = match[5] !== undefined ? Number(match[5]) : null;
  const channel = prereleaseTag || 'latest';
  const normalized = prereleaseTag
    ? `${major}.${minor}.${patch}-${prereleaseTag}.${prereleaseNumber}`
    : `${major}.${minor}.${patch}`;
  return {
    major,
    minor,
    patch,
    prereleaseTag,
    prereleaseNumber,
    channel,
    isPrerelease: Boolean(prereleaseTag),
    normalized,
  };
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[key] = 'true';
      } else {
        args[key] = next;
        i += 1;
      }
    }
  }
  return args;
}

function sha256FileSync(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function sha512Base64FileSync(filePath) {
  const hash = crypto.createHash('sha512');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('base64');
}

const UPDATER_FEED_RE = /^(?:latest|beta|alpha)(?:-(?:mac|linux))?(?:-(?:x64|arm64))?\.yml$/i;

export function isUpdaterFeedFilename(filename) {
  return UPDATER_FEED_RE.test(path.basename(filename));
}

function classifyArtifact(filename) {
  const lower = filename.toLowerCase();
  let platform = 'unknown';
  let arch = 'unknown';
  let artifactType = 'other';

  if (lower.endsWith('.exe') || lower === 'latest.yml' || lower === 'beta.yml' || lower === 'alpha.yml' || lower.endsWith('.exe.blockmap')) {
    platform = 'windows';
  } else if (lower.endsWith('.dmg') || lower.endsWith('-mac.zip') || /-mac(?:-(?:x64|arm64))?\.yml$/.test(lower) || lower.endsWith('.dmg.blockmap') || lower.endsWith('.zip.blockmap')) {
    platform = 'macos';
  } else if (lower.endsWith('.appimage') || lower.endsWith('.deb') || /-linux(?:-(?:x64|arm64))?\.yml$/.test(lower)) {
    platform = 'linux';
  }

  if (/(?:^|[-_.])arm64(?:[-_.]|$)/.test(lower)) {
    arch = 'arm64';
  } else if (/(?:^|[-_.])(?:x64|amd64|x86_64)(?:[-_.]|$)/.test(lower)) {
    arch = 'x64';
  } else if (lower.endsWith('.exe') || lower.endsWith('.exe.blockmap')) {
    arch = 'x64+arm64';
  }

  if (lower.endsWith('.yml')) {
    artifactType = 'updater-metadata';
  } else if (lower.endsWith('.blockmap')) {
    artifactType = 'blockmap';
  } else if (lower.endsWith('.exe') || lower.endsWith('.dmg') || lower.endsWith('.appimage') || lower.endsWith('.deb')) {
    artifactType = 'installer';
  } else if (lower.endsWith('.zip')) {
    artifactType = 'archive';
  }

  let updaterFeed = null;
  if (platform === 'windows' && artifactType !== 'updater-metadata') {
    updaterFeed = 'channel.yml';
  } else if (platform === 'macos' && artifactType !== 'updater-metadata') {
    updaterFeed = 'channel-mac.yml';
  } else if (platform === 'linux' && artifactType !== 'updater-metadata') {
    updaterFeed = 'channel-linux.yml';
  }

  return { platform, arch, artifactType, updaterFeed };
}

export function parseUpdaterYaml(rawYaml) {
  const versionMatch = /^version:\s*(.+)$/m.exec(rawYaml);
  const version = versionMatch ? versionMatch[1].trim().replace(/^['"]|['"]$/g, '') : '';
  const files = [];

  const lines = rawYaml.split(/\r?\n/);
  let current = null;
  for (const line of lines) {
    const urlItemMatch = /^\s*-\s*url:\s*(.+)$/.exec(line);
    if (urlItemMatch) {
      if (current) files.push(current);
      current = {
        url: urlItemMatch[1].trim().replace(/^['"]|['"]$/g, ''),
        sha512: '',
        size: undefined,
      };
      continue;
    }
    if (current) {
      const shaMatch = /^\s*sha512:\s*(.+)$/.exec(line);
      if (shaMatch) {
        current.sha512 = shaMatch[1].trim().replace(/^['"]|['"]$/g, '');
        continue;
      }
      const sizeMatch = /^\s*size:\s*(\d+)$/.exec(line);
      if (sizeMatch) {
        current.size = Number(sizeMatch[1]);
        continue;
      }
      if (/^\S/.test(line)) {
        files.push(current);
        current = null;
      }
    }
  }
  if (current) files.push(current);

  if (files.length === 0) {
    const pathMatch = /^path:\s*(.+)$/m.exec(rawYaml);
    const shaMatch = /^sha512:\s*(.+)$/m.exec(rawYaml);
    if (pathMatch) {
      files.push({
        url: pathMatch[1].trim().replace(/^['"]|['"]$/g, ''),
        sha512: shaMatch ? shaMatch[1].trim().replace(/^['"]|['"]$/g, '') : '',
      });
    }
  }

  return { version, files };
}

export function runVerifyVersion({ rootDir = process.cwd(), tag = '' } = {}) {
  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const parsedPkg = parseStrictSemver(pkg.version);
  if (!parsedPkg) {
    throw new Error(`Invalid package.json version "${pkg.version}". Expected SemVer MAJOR.MINOR.PATCH[-(alpha|beta).N].`);
  }

  const normalizedTag = (tag || '').trim();
  if (normalizedTag) {
    if (!normalizedTag.startsWith('v')) {
      throw new Error(`Release tag "${normalizedTag}" must start with "v".`);
    }
    const parsedTag = parseStrictSemver(normalizedTag);
    if (!parsedTag) {
      throw new Error(`Release tag "${normalizedTag}" is not valid SKILLIQ SemVer.`);
    }
    if (parsedTag.normalized !== parsedPkg.normalized) {
      throw new Error(
        `Tag mismatch: ${normalizedTag} resolves to ${parsedTag.normalized}, but package.json has ${parsedPkg.normalized}.`
      );
    }
  }

  const builderYmlPath = path.join(rootDir, 'electron-builder.yml');
  if (!fs.existsSync(builderYmlPath)) {
    throw new Error('Missing electron-builder.yml');
  }
  const builderYml = fs.readFileSync(builderYmlPath, 'utf8');
  if (!/appId:\s*edu\.skilliq\.desktop/.test(builderYml)) {
    throw new Error('electron-builder.yml missing expected appId edu.skilliq.desktop');
  }

  return {
    ok: true,
    version: parsedPkg.normalized,
    channel: parsedPkg.channel,
    isPrerelease: parsedPkg.isPrerelease,
    gitTag: normalizedTag || `v${parsedPkg.normalized}`,
  };
}

export function runGenerateManifest({
  dir,
  version,
  channel,
  gitTag = '',
  gitCommit = '',
}) {
  if (!dir || !fs.existsSync(dir)) {
    throw new Error(`Release directory does not exist: ${dir}`);
  }
  const parsedVersion = parseStrictSemver(version);
  if (!parsedVersion) {
    throw new Error(`Invalid release version for manifest: "${version}"`);
  }
  const resolvedChannel = channel || parsedVersion.channel;

  const IGNORED = new Set([
    'SHA256SUMS.txt',
    'SHA256SUMS.txt.asc',
    'release-manifest.json',
  ]);

  const entries = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !IGNORED.has(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const artifacts = [];
  const checksumLines = [];
  const updaterFeeds = {};

  for (const filename of entries) {
    const ext = path.extname(filename).toLowerCase();
    const isRelevant =
      ext === '.exe' ||
      ext === '.dmg' ||
      ext === '.zip' ||
      ext === '.appimage' ||
      ext === '.deb' ||
      ext === '.blockmap' ||
      (ext === '.yml' && isUpdaterFeedFilename(filename));

    if (!isRelevant) continue;

    const fullPath = path.join(dir, filename);
    const stat = fs.statSync(fullPath);
    const sha256 = sha256FileSync(fullPath);
    const meta = classifyArtifact(filename);

    checksumLines.push(`${sha256}  ${filename}`);

    if (meta.artifactType === 'updater-metadata') {
      const parsedYaml = parseUpdaterYaml(fs.readFileSync(fullPath, 'utf8'));
      updaterFeeds[filename] = {
        platform: meta.platform,
        version: parsedYaml.version,
        files: parsedYaml.files,
      };
    }

    const resolvedFeed =
      meta.updaterFeed === 'channel.yml'
        ? `${resolvedChannel}.yml`
        : meta.updaterFeed === 'channel-mac.yml'
          ? `${resolvedChannel}-mac.yml`
          : meta.updaterFeed === 'channel-linux.yml'
            ? `${resolvedChannel}-linux.yml`
            : meta.updaterFeed;

    artifacts.push({
      file: filename,
      platform: meta.platform,
      arch: meta.arch,
      artifactType: meta.artifactType,
      sizeBytes: stat.size,
      sha256,
      updaterFeed: resolvedFeed,
    });
  }

  if (artifacts.length === 0) {
    throw new Error(`No release artifacts found in ${dir}`);
  }

  const manifest = {
    schemaVersion: 1,
    productName: 'SKILLIQ Desktop',
    appId: 'edu.skilliq.desktop',
    version: parsedVersion.normalized,
    displayVersion: MARKETING_RELEASE_VERSION,
    releaseLabel: MARKETING_RELEASE_NAME,
    stage: MARKETING_RELEASE_STAGE,
    channel: resolvedChannel,
    isPrerelease: parsedVersion.isPrerelease,
    gitTag: gitTag || `v${parsedVersion.normalized}`,
    gitCommit: gitCommit || 'unknown',
    generatedAt: new Date().toISOString(),
    artifactCount: artifacts.length,
    updaterFeeds,
    artifacts,
  };

  fs.writeFileSync(
    path.join(dir, 'SHA256SUMS.txt'),
    `${checksumLines.join('\n')}\n`,
    'utf8'
  );
  fs.writeFileSync(
    path.join(dir, 'release-manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8'
  );

  return manifest;
}

export function parsePlatformsList(rawPlatforms) {
  const defaultList = ['windows', 'macos', 'linux'];
  if (!rawPlatforms) return defaultList;
  const items = Array.isArray(rawPlatforms)
    ? rawPlatforms
    : String(rawPlatforms)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
  if (items.length === 0) return defaultList;
  const normalized = new Set();
  for (const item of items) {
    const lower = item.toLowerCase();
    if (lower === 'win' || lower === 'windows') normalized.add('windows');
    else if (lower === 'mac' || lower === 'macos' || lower === 'darwin') normalized.add('macos');
    else if (lower === 'linux') normalized.add('linux');
    else throw new Error(`Unsupported release platform "${item}".`);
  }
  return Array.from(normalized);
}

export function runVerifyChecksums({
  dir = 'release',
  requireAllPlatforms = false,
  platforms = ['windows', 'macos', 'linux'],
} = {}) {
  if (!dir || !fs.existsSync(dir)) {
    throw new Error(`Release directory does not exist: ${dir}`);
  }

  const sumsPath = path.join(dir, 'SHA256SUMS.txt');
  const manifestPath = path.join(dir, 'release-manifest.json');
  if (!fs.existsSync(sumsPath)) {
    throw new Error('Missing SHA256SUMS.txt');
  }
  if (!fs.existsSync(manifestPath)) {
    throw new Error('Missing release-manifest.json');
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const sumLines = fs
    .readFileSync(sumsPath, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (sumLines.length === 0) {
    throw new Error('SHA256SUMS.txt is empty');
  }

  const checksumMap = new Map();
  for (const line of sumLines) {
    const match = /^([a-f0-9]{64})\s{2}(.+)$/i.exec(line);
    if (!match) {
      throw new Error(`Malformed SHA256SUMS line: "${line}"`);
    }
    const expectedHash = match[1].toLowerCase();
    const filename = match[2];
    const filePath = path.join(dir, filename);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Checksum references missing file: ${filename}`);
    }
    const actualHash = sha256FileSync(filePath);
    if (actualHash !== expectedHash) {
      throw new Error(
        `SHA-256 mismatch for ${filename}: expected ${expectedHash}, got ${actualHash}`
      );
    }
    checksumMap.set(filename, actualHash);
  }

  for (const artifact of manifest.artifacts || []) {
    const filePath = path.join(dir, artifact.file);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Manifest references missing file: ${artifact.file}`);
    }
    const stat = fs.statSync(filePath);
    if (stat.size !== artifact.sizeBytes) {
      throw new Error(`Size mismatch for ${artifact.file}: expected ${artifact.sizeBytes}, got ${stat.size}`);
    }
    if (checksumMap.get(artifact.file) !== artifact.sha256) {
      throw new Error(`Manifest SHA-256 mismatch for ${artifact.file}`);
    }
  }

  const ymlFiles = fs
    .readdirSync(dir)
    .filter((name) => isUpdaterFeedFilename(name));

  const activePlatforms = new Set(parsePlatformsList(platforms));
  const expectedChannel = manifest.channel || 'latest';
  if (requireAllPlatforms) {
    const requiredFeeds = [];
    if (activePlatforms.has('windows')) requiredFeeds.push(`${expectedChannel}.yml`);
    if (activePlatforms.has('macos')) requiredFeeds.push(`${expectedChannel}-mac.yml`);
    if (activePlatforms.has('linux')) requiredFeeds.push(`${expectedChannel}-linux.yml`);
    for (const reqFeed of requiredFeeds) {
      if (!ymlFiles.includes(reqFeed)) {
        throw new Error(`Missing required platform updater feed: ${reqFeed}`);
      }
    }
  }

  for (const ymlName of ymlFiles) {
    const parsed = parseUpdaterYaml(fs.readFileSync(path.join(dir, ymlName), 'utf8'));
    if (!parsed.version) {
      throw new Error(`Updater feed ${ymlName} is missing version`);
    }
    if (!parsed.files || parsed.files.length === 0) {
      throw new Error(`Updater feed ${ymlName} has no file entries`);
    }
    for (const entry of parsed.files) {
      const targetPath = path.join(dir, entry.url);
      if (!fs.existsSync(targetPath)) {
        throw new Error(`Updater feed ${ymlName} references missing asset: ${entry.url}`);
      }
      if (entry.sha512) {
        const actual512 = sha512Base64FileSync(targetPath);
        if (actual512 !== entry.sha512) {
          throw new Error(
            `Updater feed ${ymlName} SHA-512 mismatch for ${entry.url}`
          );
        }
      }
    }
  }

  return {
    ok: true,
    verifiedChecksums: checksumMap.size,
    verifiedUpdaterFeeds: ymlFiles.length,
    version: manifest.version,
    channel: manifest.channel,
  };
}

export function runGenerateAliasManifest({
  dir = 'collected-installers',
  channel,
  version,
  gitTag = '',
  repository = 'skilliq1337/skilliq',
  publishedAt = new Date().toISOString(),
  platforms = ['windows', 'macos', 'linux'],
}) {
  if (!isReleaseAliasChannel(channel)) {
    throw new Error(`Invalid alias channel "${channel}". Expected latest, beta, or alpha.`);
  }
  const parsedVersion = parseStrictSemver(version);
  if (!parsedVersion) {
    throw new Error(`Invalid SemVer version "${version}" for alias manifest.`);
  }
  if (!isChannelCompatibleWithVersionTag(channel, parsedVersion.normalized)) {
    throw new Error(
      `Channel isolation violation: version "${parsedVersion.normalized}" cannot be assigned to "${channel}" alias.`
    );
  }

  const activePlatforms = new Set(parsePlatformsList(platforms));

  // Ensure all enabled platform updater feeds and SHA-256 checksums exist and match before alias update
  runVerifyChecksums({ dir, requireAllPlatforms: true, platforms: Array.from(activePlatforms) });

  const manifestPath = path.join(dir, 'release-manifest.json');
  const releaseManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const artifactByFile = new Map(
    (releaseManifest.artifacts || []).map((item) => [item.file, item])
  );

  const normalizedTag = (gitTag || `v${parsedVersion.normalized}`).trim();
  const ver = parsedVersion.normalized;
  const candidateFilesByTarget = {
    'windows-x64': [
      `SKILLIQ-Desktop-Setup-${ver}-x64.exe`,
      `SKILLIQ-Desktop-Setup-${ver}.exe`,
    ],
    'windows-arm64': [
      `SKILLIQ-Desktop-Setup-${ver}-arm64.exe`,
      `SKILLIQ-Desktop-Setup-${ver}.exe`,
    ],
    'macos-x64': [`SKILLIQ-Desktop-${ver}-x64.dmg`],
    'macos-arm64': [`SKILLIQ-Desktop-${ver}-arm64.dmg`],
    'linux-x64': [
      `SKILLIQ-Desktop-${ver}-x86_64.AppImage`,
      `SKILLIQ-Desktop-${ver}-x64.AppImage`,
      `skilliq-desktop_${ver}_amd64.deb`,
    ],
    'linux-arm64': [`SKILLIQ-Desktop-${ver}-arm64.AppImage`, `skilliq-desktop_${ver}_arm64.deb`],
  };

  const targets = {};
  for (const [targetKey, candidates] of Object.entries(candidateFilesByTarget)) {
    const spec = DOWNLOAD_TARGET_SPECS[targetKey];
    if (!activePlatforms.has(spec.platform)) {
      continue;
    }
    const matchedFile = candidates.find((candidate) => artifactByFile.has(candidate));
    if (!matchedFile) {
      throw new Error(
        `Cannot update "${channel}" alias: missing required installer asset for "${targetKey}" (expected one of: ${candidates.join(', ')}).`
      );
    }
    const artifactMeta = artifactByFile.get(matchedFile);
    targets[targetKey] = {
      channel,
      version: ver,
      releaseTag: normalizedTag,
      platform: spec.platform,
      architecture: spec.architecture,
      target: targetKey,
      assetFilename: matchedFile,
      downloadUrl: `https://github.com/${repository}/releases/download/${encodeURIComponent(normalizedTag)}/${encodeURIComponent(matchedFile)}`,
      permanentPath: buildPermanentDownloadPath(channel, targetKey),
      sha256: artifactMeta.sha256,
      sizeBytes: artifactMeta.sizeBytes,
      publishedAt,
    };
  }

  const aliasManifest = {
    schemaVersion: 1,
    productName: 'SKILLIQ Desktop',
    appId: 'edu.skilliq.desktop',
    repository,
    channel,
    aliasTag: getAliasTagForChannel(channel),
    version: ver,
    displayVersion: MARKETING_RELEASE_VERSION,
    releaseLabel: MARKETING_RELEASE_NAME,
    stage: MARKETING_RELEASE_STAGE,
    releaseTag: normalizedTag,
    gitCommit: releaseManifest.gitCommit || 'unknown',
    publishedAt,
    targets,
  };

  const outFilename = `channel-manifest-${channel}.json`;
  fs.writeFileSync(
    path.join(dir, outFilename),
    `${JSON.stringify(aliasManifest, null, 2)}\n`,
    'utf8'
  );
  fs.writeFileSync(
    path.join(dir, 'channel-manifest.json'),
    `${JSON.stringify(aliasManifest, null, 2)}\n`,
    'utf8'
  );

  return aliasManifest;
}

const FORBIDDEN_BUNDLE_EXTENSIONS = new Set([
  '.p12',
  '.pfx',
  '.key',
  '.pem',
  '.asc',
  '.p8',
  '.map',
  '.env',
]);

const FORBIDDEN_SECRET_PATTERNS = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  /-----BEGIN CERTIFICATE-----/,
  /\bDESKTOP_GOOGLE_OAUTH_CLIENT_SECRET\s*=\s*["']?[A-Za-z0-9._-]{8,}/,
  /\bGOOGLE_OAUTH_CLIENT_SECRET\s*=\s*["']?[A-Za-z0-9._-]{8,}/,
  /\bYOUTUBE_API_KEY\s*=\s*["']?[A-Za-z0-9._-]{12,}/,
  /\bCSC_KEY_PASSWORD\s*=\s*["']?[^\s"']{4,}/,
  /\bAPPLE_APP_SPECIFIC_PASSWORD\s*=\s*["']?[a-z]{4}-[a-z]{4}-[a-z]{4}-[a-z]{4}/i,
  /\bGOCSPX-[A-Za-z0-9_-]{12,}/,
];

function walkFiles(dirPath) {
  const results = [];
  if (!fs.existsSync(dirPath)) return results;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

export function runAuditSecrets({ rootDir = process.cwd(), dirs = ['dist', 'dist-electron'] } = {}) {
  const findings = [];
  let scannedFiles = 0;

  for (const relDir of dirs) {
    const absDir = path.join(rootDir, relDir);
    if (!fs.existsSync(absDir)) continue;

    for (const filePath of walkFiles(absDir)) {
      scannedFiles += 1;
      const base = path.basename(filePath).toLowerCase();
      const ext = path.extname(base);
      if (FORBIDDEN_BUNDLE_EXTENSIONS.has(ext) || base.startsWith('.env')) {
        findings.push(`Forbidden file in packaged directory: ${path.relative(rootDir, filePath)}`);
        continue;
      }

      if (base === 'desktop-runtime.json') {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        const allowedKeys = new Set(['apiBaseUrl', 'publicAppUrl', 'googleOAuthClientId']);
        for (const key of Object.keys(parsed)) {
          if (!allowedKeys.has(key)) {
            findings.push(`Unexpected key "${key}" inside desktop-runtime.json`);
          }
        }
      }

      if (ext === '.js' || ext === '.mjs' || ext === '.html' || ext === '.json' || ext === '.css' || ext === '.txt') {
        const content = fs.readFileSync(filePath, 'utf8');
        for (const pattern of FORBIDDEN_SECRET_PATTERNS) {
          if (pattern.test(content)) {
            findings.push(
              `Potential secret material matched ${pattern.source} in ${path.relative(rootDir, filePath)}`
            );
          }
        }
        // Also check against live process.env backend/signing secret values if set in CI runner
        for (const envName of [
          'DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET',
          'GOOGLE_OAUTH_CLIENT_SECRET',
          'YOUTUBE_API_KEY',
          'CSC_KEY_PASSWORD',
          'APPLE_APP_SPECIFIC_PASSWORD',
          'GPG_PASSPHRASE',
        ]) {
          const val = process.env[envName];
          if (typeof val === 'string' && val.trim().length >= 8 && content.includes(val.trim())) {
            findings.push(
              `Live secret value from ${envName} leaked into ${path.relative(rootDir, filePath)}`
            );
          }
        }
      }
    }
  }

  if (findings.length > 0) {
    throw new Error(`Secret hygiene audit failed:\n- ${findings.join('\n- ')}`);
  }

  return { ok: true, scannedFiles };
}

export function extractWorkflowJobBlock(raw, jobName) {
  const lines = String(raw || '').split(/\r?\n/);
  let inJobs = false;
  let inTarget = false;
  const collected = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!inJobs) {
      if (/^jobs:\s*$/.test(line)) inJobs = true;
      continue;
    }
    if (trimmed && !trimmed.startsWith('#') && !line.startsWith(' ')) {
      break;
    }
    if (/^  [A-Za-z0-9_-]+:\s*$/.test(line)) {
      if (inTarget) break;
      if (line.trim() === `${jobName}:`) {
        inTarget = true;
        collected.push(line);
      }
      continue;
    }
    if (inTarget) {
      collected.push(line);
    }
  }
  return collected.join('\n');
}

export function hasWorkflowJobEnvironment(raw, jobName, envName) {
  const block = extractWorkflowJobBlock(raw, jobName);
  if (!block) return false;
  const escaped = envName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const inlineRe = new RegExp(`^    environment:\\s*['"]?${escaped}['"]?\\s*$`, 'm');
  if (inlineRe.test(block)) return true;
  const nestedRe = new RegExp(
    `^    environment:\\s*\\r?\\n(?:      [^\\n]*\\r?\\n)*?      name:\\s*['"]?${escaped}['"]?\\s*$`,
    'm'
  );
  return nestedRe.test(block);
}

export function getUnpinnedWorkflowActions(raw) {
  const unpinned = [];
  const lines = String(raw || '').split(/\r?\n/);
  for (const line of lines) {
    const match = /^\s*-?\s*uses:\s*([^\s#]+)/.exec(line);
    if (!match) continue;
    const ref = match[1].replace(/^['"]|['"]$/g, '');
    if (ref.startsWith('./') || ref.startsWith('docker://')) continue;
    const atIdx = ref.lastIndexOf('@');
    if (atIdx < 0 || !/^[0-9a-f]{40}$/i.test(ref.slice(atIdx + 1))) {
      unpinned.push(ref);
    }
  }
  return unpinned;
}

export function validateDesktopPublishRef({
  eventName,
  ref,
  refName,
  expectedTag,
  publishRelease = false,
}) {
  const normalizedRef = String(ref || '').trim();
  const normalizedRefName = String(refName || '').trim();
  const normalizedExpected = String(expectedTag || '').trim();
  const isPublishing =
    eventName === 'workflow_dispatch' && (publishRelease === true || publishRelease === 'true');

  if (eventName === 'push') {
    if (publishRelease === true || publishRelease === 'true') {
      throw new Error(
        'Push events cannot publish Desktop releases automatically. Use manual workflow_dispatch with publish_release=true.'
      );
    }
    const parsed = parseStrictSemver(normalizedRefName);
    if (!parsed || !normalizedRefName.startsWith('v') || normalizedRef !== `refs/tags/${normalizedRefName}`) {
      throw new Error(
        `Rejected push trigger ref "${normalizedRef}". Desktop push builds only permit valid v*.*.* tags.`
      );
    }
    if (normalizedExpected && normalizedRefName !== normalizedExpected) {
      throw new Error(
        `Desktop tag mismatch: pushed tag "${normalizedRefName}" does not match expected version tag "${normalizedExpected}".`
      );
    }
    return { ok: true, isPublishing: false, refType: 'tag', ref: normalizedRef };
  }

  if (!isPublishing) {
    return { ok: true, isPublishing: false, refType: 'dry-run', ref: normalizedRef };
  }

  if (normalizedRef === 'refs/heads/main' || normalizedRef === 'refs/heads/master') {
    return { ok: true, isPublishing: true, refType: 'branch', ref: normalizedRef };
  }

  if (normalizedRef.startsWith('refs/tags/')) {
    const tagFromRef = normalizedRef.slice('refs/tags/'.length);
    if (tagFromRef.startsWith('android-v')) {
      throw new Error(
        `Refusing to publish Desktop release from Android tag "${tagFromRef}".`
      );
    }
    const parsed = parseStrictSemver(tagFromRef);
    if (!tagFromRef.startsWith('v') || !parsed) {
      throw new Error(
        `Refusing to publish Desktop release from unrelated tag "${tagFromRef}". Only refs/heads/main or "${normalizedExpected}" is permitted.`
      );
    }
    if (normalizedExpected && tagFromRef !== normalizedExpected) {
      throw new Error(
        `Refusing to publish Desktop release from mismatched tag "${tagFromRef}" (expected "${normalizedExpected}").`
      );
    }
    return { ok: true, isPublishing: true, refType: 'tag', ref: normalizedRef };
  }

  throw new Error(
    `Refusing to publish Desktop release from non-production ref "${normalizedRef}". Only refs/heads/main or a matching vX.Y.Z tag is permitted.`
  );
}

const STRICT_SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

function buildStrictDesktopArtifactChecksumMap(source) {
  if (!source || typeof source !== 'object') {
    return null;
  }

  /** @type {Array<[unknown, unknown]>} */
  let entries;
  if (Array.isArray(source)) {
    if (source.length === 0) {
      return null;
    }
    entries = source.map((item) => {
      if (!item || typeof item !== 'object') {
        return ['', ''];
      }
      return [item.file, item.sha256];
    });
  } else {
    entries = Object.entries(source);
    if (entries.length === 0) {
      return null;
    }
  }

  const checksumMap = new Map();
  for (const [rawName, rawHash] of entries) {
    if (typeof rawName !== 'string' || rawName.length === 0 || rawName.trim() !== rawName) {
      return null;
    }
    if (checksumMap.has(rawName)) {
      return null;
    }
    if (typeof rawHash !== 'string' || !STRICT_SHA256_HEX_RE.test(rawHash)) {
      return null;
    }
    checksumMap.set(rawName, rawHash.toLowerCase());
  }

  return checksumMap.size > 0 ? checksumMap : null;
}

/**
 * Protects existing immutable Desktop versioned releases from clobbering or overwriting.
 * @param {{
 *   existingRelease?: { isDraft?: boolean; assets?: Array<{ name?: string }> } | null;
 *   version: string;
 *   incomingAssetChecksums?: Record<string, string> | Array<{ file?: string; sha256?: string }>;
 *   existingManifest?: { version?: string; gitCommit?: string; artifactCount?: number; artifacts?: Array<{ file?: string; sha256?: string }> } | null;
 *   expectedCommit?: string;
 * }} params
 */
export function evaluateDesktopVersionReleaseUpdate({
  existingRelease = null,
  version,
  incomingAssetChecksums = {},
  existingManifest = null,
  expectedCommit = '',
}) {
  if (!existingRelease) {
    return { action: 'create-and-upload', allowClobber: false };
  }
  if (existingRelease.isDraft === true) {
    return { action: 'update-draft', allowClobber: true };
  }

  const canVerifyPublishedNoop =
    existingRelease.isDraft === false &&
    typeof version === 'string' &&
    version.trim().length > 0 &&
    typeof expectedCommit === 'string' &&
    expectedCommit.trim().length > 0 &&
    Boolean(existingManifest) &&
    typeof existingManifest === 'object' &&
    !Array.isArray(existingManifest) &&
    typeof existingManifest.version === 'string' &&
    existingManifest.version === version &&
    typeof existingManifest.gitCommit === 'string' &&
    existingManifest.gitCommit !== 'unknown' &&
    existingManifest.gitCommit === expectedCommit;

  if (canVerifyPublishedNoop && Array.isArray(existingManifest.artifacts)) {
    const incomingMap = buildStrictDesktopArtifactChecksumMap(incomingAssetChecksums);
    const existingMap = buildStrictDesktopArtifactChecksumMap(existingManifest.artifacts);
    const artifactCountConsistent =
      existingManifest.artifactCount === undefined ||
      existingManifest.artifactCount === existingMap?.size;

    if (
      incomingMap &&
      existingMap &&
      artifactCountConsistent &&
      incomingMap.size === existingMap.size
    ) {
      let allMatch = true;
      for (const [filename, incomingHash] of incomingMap.entries()) {
        if (!existingMap.has(filename) || existingMap.get(filename) !== incomingHash) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) {
        return { action: 'noop-identical', allowClobber: false };
      }
    }
  }

  throw new Error(
    `Refusing to overwrite already-published Desktop release v${version}. Historical releases are immutable; bump package.json version instead.`
  );
}

/**
 * @param {{ rootDir?: string; releaseContent?: string; ciContent?: string; winQaContent?: string }} [options]
 */
export function runVerifyWorkflows({
  rootDir = process.cwd(),
  releaseContent,
  ciContent,
  winQaContent,
} = {}) {
  const ciPath = path.join(rootDir, '.github/workflows/ci.yml');
  const releasePath = path.join(rootDir, '.github/workflows/release.yml');
  const winQaPath = path.join(rootDir, '.github/workflows/windows-internal-qa.yml');
  for (const p of [ciPath, releasePath, winQaPath]) {
    if (!fs.existsSync(p)) {
      throw new Error(`Missing workflow file: ${p}`);
    }
  }

  const ciRaw = typeof ciContent === 'string' ? ciContent : fs.readFileSync(ciPath, 'utf8');
  const releaseRaw =
    typeof releaseContent === 'string' ? releaseContent : fs.readFileSync(releasePath, 'utf8');
  const winQaRaw = typeof winQaContent === 'string' ? winQaContent : fs.readFileSync(winQaPath, 'utf8');

  const publishJobBlock = extractWorkflowJobBlock(releaseRaw, 'publish-release');
  const publishInputMatch = /publish_release:\s*\n(?:\s+[^\n]+\n){0,6}/.exec(releaseRaw);
  const publishInputBlock = publishInputMatch ? publishInputMatch[0] : '';
  const updateAliasInputMatch = /update_alias:\s*\n(?:\s+[^\n]+\n){0,6}/.exec(releaseRaw);
  const updateAliasInputBlock = updateAliasInputMatch ? updateAliasInputMatch[0] : '';
  const aliasStepMatch =
    /Atomically update rolling channel alias pointer[\s\S]*?(?=\n      - name:|\n  [A-Za-z0-9_-]+:|\s*$)/.exec(
      publishJobBlock
    );
  const aliasStepBlock = aliasStepMatch ? aliasStepMatch[0] : '';

  const releaseUnpinned = getUnpinnedWorkflowActions(releaseRaw);
  const ciUnpinned = getUnpinnedWorkflowActions(ciRaw);
  const winQaUnpinned = getUnpinnedWorkflowActions(winQaRaw);

  const checks = [
    [ciRaw.includes('bun install --frozen-lockfile'), 'ci.yml must use bun install --frozen-lockfile'],
    [releaseRaw.includes('bun install --frozen-lockfile'), 'release.yml must use bun install --frozen-lockfile'],
    [releaseRaw.includes('concurrency:'), 'release.yml must declare concurrency guard'],
    [releaseRaw.includes('cancel-in-progress: false'), 'release.yml must not cancel in-flight releases'],
    [releaseRaw.includes('verify-version'), 'release.yml must verify SemVer version matching git tag'],
    [!/^\s*branches:\s*$/m.test(releaseRaw.split(/^jobs:/m)[0] || ''), 'release.yml must not auto-trigger releases on push to main/master branches'],
    [/default:\s*false\b/.test(publishInputBlock) && !/default:\s*true\b/.test(publishInputBlock), 'release.yml publish_release input must default to false'],
    [/default:\s*false\b/.test(updateAliasInputBlock) && !/default:\s*true\b/.test(updateAliasInputBlock), 'release.yml update_alias input must default to false'],
    [/^\s{4}if:\s*github\.event_name == 'workflow_dispatch' && inputs\.publish_release == true\s*$/m.test(publishJobBlock), 'release.yml publish-release job must require manual workflow_dispatch with inputs.publish_release == true'],
    [/^\s{8}if:\s*github\.event_name == 'workflow_dispatch' && inputs\.publish_release == true && inputs\.update_alias == true\s*$/m.test(aliasStepBlock), 'release.yml rolling alias step must require manual workflow_dispatch with publish_release == true && update_alias == true'],
    [hasWorkflowJobEnvironment(releaseRaw, 'build', 'desktop-production'), 'release.yml build job must use protected desktop-production GitHub Environment'],
    [hasWorkflowJobEnvironment(releaseRaw, 'publish-release', 'desktop-production'), 'release.yml publish-release job must use protected desktop-production GitHub Environment'],
    [!/git\s+tag\s+(?:-f|--force)\s+"?\$\{?TAG_NAME\}?"?/.test(releaseRaw), 'release.yml must never force-move versioned release tags (git tag -f "$TAG_NAME")'],
    [!/git\s+push[^\n]*(?:--force|-f)\b[^\n]*refs\/tags\/\$\{?TAG_NAME\}?/.test(releaseRaw) && !/git\s+push[^\n]*refs\/tags\/\$\{?TAG_NAME\}?[^\n]*(?:--force|-f)\b/.test(releaseRaw), 'release.yml must never force-push versioned release tags'],
    [
      (() => {
        const versionedSection = publishJobBlock.split('Atomically update rolling channel alias pointer')[0] || '';
        const createBlock = /if \[ "\$ACTION" = "create-and-upload" \]; then[\s\S]*?(?=\n          else|\n          fi)/.exec(versionedSection)?.[0] || '';
        return Boolean(createBlock) && !createBlock.includes('--clobber') && versionedSection.includes('# Draft recovery only');
      })(),
      'release.yml must not pass --clobber when creating/publishing immutable versioned releases (draft recovery only)',
    ],
    [releaseRaw.includes('validate-desktop-publish-ref'), 'release.yml must validate production publish ref'],
    [releaseRaw.includes('check-desktop-release-update'), 'release.yml must check existing versioned releases before uploading'],
    [releaseRaw.includes('needs.verify.outputs.release_tag'), 'release.yml must pass resolved SemVer release_tag to manifest and release steps'],
    [releaseRaw.includes('audit-secrets'), 'release.yml must run secret hygiene audit on built artifacts'],
    [releaseRaw.includes('release_alias:'), 'release.yml must declare release_alias input'],
    [releaseRaw.includes('generate-alias-manifest'), 'release.yml must generate permanent channel-manifest'],
    [releaseRaw.includes('ALIAS_TAG="desktop-${ALIAS_CHANNEL}"'), 'release.yml must update rolling desktop-<channel> alias after verification'],
    [releaseRaw.includes('SHA256SUMS.txt'), 'release.yml must generate and verify SHA256SUMS.txt'],
    [releaseRaw.includes('release-manifest.json'), 'release.yml must generate release-manifest.json'],
    [releaseRaw.includes('windows-latest'), 'release.yml must include Windows runner'],
    [releaseRaw.includes('macos-latest'), 'release.yml must include macOS runner option'],
    [releaseRaw.includes('ubuntu-latest'), 'release.yml must include Linux runner'],
    [releaseRaw.includes('include_macos:'), 'release.yml must declare include_macos input for macOS builds'],
    [releaseRaw.includes('ENABLE_MACOS_RELEASE'), 'release.yml must retain ENABLE_MACOS_RELEASE override support'],
    [releaseRaw.includes('const macosStandbyEnabled = true;'), 'release.yml must keep macOS build enabled alongside Windows and Linux'],
    [releaseRaw.includes('MACOS_STANDBY="false"'), 'release.yml must run macOS signing and notarization validation when macOS builds are enabled'],
    [releaseRaw.includes('const platforms = ["windows", "linux"];'), 'release.yml must always build Windows and Linux installers'],
    [releaseRaw.includes("CSC_IDENTITY_AUTO_DISCOVERY: 'false'"), 'release.yml must support unsigned cross-platform packaging when signing secrets are absent'],
    [!releaseRaw.includes('Missing Windows code-signing secrets'), 'release.yml must not fail builds when optional Windows signing secrets are absent'],
    [!releaseRaw.includes('Missing macOS code-signing secrets'), 'release.yml must not fail builds when optional macOS signing secrets are absent'],
    [!releaseRaw.includes('Missing macOS notarization secrets'), 'release.yml must not fail builds when optional Apple notarization secrets are absent'],
    [!releaseRaw.includes('Missing repository variable VITE_PUBLIC_APP_URL'), 'release.yml must keep VITE_PUBLIC_APP_URL optional for Desktop releases before Web launch'],
    [!releaseRaw.includes('Missing repository variable VITE_GOOGLE_OAUTH_CLIENT_ID'), 'release.yml must keep VITE_GOOGLE_OAUTH_CLIENT_ID optional'],
    [releaseRaw.includes('codesign --verify --deep --strict'), 'release.yml must verify macOS deep codesign signature'],
    [releaseRaw.includes('xcrun stapler validate'), 'release.yml must verify macOS notarization staple'],
    [releaseRaw.includes('/usr/share/applications/skilliq-desktop.desktop'), 'release.yml must verify Linux .desktop entry inside .deb'],
    [!/echo[^\n]*\$\{\{\s*secrets\./i.test(releaseRaw), 'release.yml must never echo secrets'],
    [!/echo[^\n]*\$\{\{\s*secrets\./i.test(ciRaw), 'ci.yml must never echo secrets'],
    [!/^\s*if:[^\n]*\bsecrets\./m.test(releaseRaw), 'release.yml must not reference secrets inside if: expressions'],
    [!/^\s*if:[^\n]*\bsecrets\./m.test(ciRaw), 'ci.yml must not reference secrets inside if: expressions'],
    [!/^\s*if:[^\n]*\bsecrets\./m.test(winQaRaw), 'windows-internal-qa.yml must not reference secrets inside if: expressions'],
    [winQaRaw.includes('workflow_dispatch:'), 'windows-internal-qa.yml must trigger via workflow_dispatch'],
    [!/^\s*(push|pull_request|release):/m.test(winQaRaw), 'windows-internal-qa.yml must remain strictly manual workflow_dispatch'],
    [winQaRaw.includes('contents: read') && !winQaRaw.includes('contents: write'), 'windows-internal-qa.yml must enforce read-only contents permission'],
    [winQaRaw.includes('runs-on: windows-latest'), 'windows-internal-qa.yml must run on windows-latest'],
    [winQaRaw.includes('bun install --frozen-lockfile'), 'windows-internal-qa.yml must use bun install --frozen-lockfile'],
    [winQaRaw.includes('--publish never'), 'windows-internal-qa.yml must pass --publish never'],
    [winQaRaw.includes('retention-days: 7'), 'windows-internal-qa.yml must use short 7-day private artifact retention'],
    [!/gh\s+release/i.test(winQaRaw), 'windows-internal-qa.yml must never invoke gh release'],
    [!/git\s+(tag|push)/i.test(winQaRaw), 'windows-internal-qa.yml must never create or push Git tags'],
    [!/echo[^\n]*\$\{\{\s*secrets\./i.test(winQaRaw), 'windows-internal-qa.yml must never echo secrets'],
    [releaseRaw.includes('release-notes'), 'release.yml must sync What\'s New release notes from changelog'],
    [releaseUnpinned.length === 0, `release.yml must pin all third-party actions to full 40-char commit SHAs (unpinned: ${releaseUnpinned.join(', ')})`],
    [ciUnpinned.length === 0, `ci.yml must pin all third-party actions to full 40-char commit SHAs (unpinned: ${ciUnpinned.join(', ')})`],
    [winQaUnpinned.length === 0, `windows-internal-qa.yml must pin all third-party actions to full 40-char commit SHAs (unpinned: ${winQaUnpinned.join(', ')})`],
  ];

  for (const [passed, message] of checks) {
    if (!passed) {
      throw new Error(`Workflow check failed: ${message}`);
    }
  }

  return { ok: true, checked: ['ci.yml', 'release.yml', 'windows-internal-qa.yml'], checksPassed: checks.length };
}

export function collectGitCommitChanges({
  tag = '',
  commit = 'HEAD',
  maxCount = 12,
  cwd = process.cwd(),
} = {}) {
  try {
    const cleanTarget = String(commit || 'HEAD').trim();
    const safeTarget =
      /^[a-f0-9]{7,40}$/i.test(cleanTarget) || cleanTarget === 'HEAD' ? cleanTarget : 'HEAD';
    const currentTag = String(tag || '').trim();
    let baseRef = '';
    let isSameVersionRebuild = false;

    const resolveSha = (ref) => {
      try {
        return execFileSync('git', ['rev-parse', `${ref}^{commit}`], {
          cwd,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
      } catch {
        return '';
      }
    };

    const targetSha = resolveSha(safeTarget);
    if (currentTag) {
      const existingTagSha = resolveSha(currentTag);
      if (existingTagSha && targetSha && existingTagSha !== targetSha) {
        baseRef = currentTag;
        isSameVersionRebuild = true;
      }
    }

    if (!baseRef) {
      try {
        const tagsRaw = execFileSync(
          'git',
          ['tag', '--list', 'v*', '--sort=-creatordate'],
          { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
        );
        const prevTag = tagsRaw
          .split(/\r?\n/)
          .map((t) => t.trim())
          .find((t) => t && t !== currentTag);
        if (prevTag) {
          baseRef = prevTag;
        }
      } catch {
        baseRef = '';
      }
    }

    const args = baseRef
      ? ['log', `${baseRef}..${safeTarget}`, '--no-merges', '-n', String(maxCount), '--pretty=format:%s']
      : ['log', safeTarget, '--no-merges', '-n', String(maxCount), '--pretty=format:%s'];

    let rawLog = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    if (!rawLog.trim() && baseRef) {
      rawLog = execFileSync(
        'git',
        ['log', safeTarget, '--no-merges', '-n', String(Math.min(maxCount, 6)), '--pretty=format:%s'],
        { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      );
      isSameVersionRebuild = false;
    }

    const seen = new Set();
    const changes = rawLog
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => {
        if (!line) return false;
        const lower = line.toLowerCase();
        if (lower.startsWith('merge pull request') || lower.startsWith('merge branch')) return false;
        if (lower.includes('[skip ci]')) return false;
        if (seen.has(lower)) return false;
        seen.add(lower);
        return true;
      });
    return { changes, isSameVersionRebuild };
  } catch {
    return { changes: [], isSameVersionRebuild: false };
  }
}

export function runBuildReleaseNotes({
  version = '',
  tag = '',
  commit = '',
  winSigned = false,
  macSigned = false,
  macNotarized = false,
  platforms = ['windows', 'linux'],
} = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
  const targetVersion = String(version || pkg.version || '').trim().replace(/^v/i, '');
  const resolvedCommit = String(commit || process.env.GITHUB_SHA || '').trim();
  const shortSha = /^[a-f0-9]{7,40}$/i.test(resolvedCommit) ? resolvedCommit.slice(0, 7) : '';
  const exactEntry = getChangelogEntryForVersion(targetVersion);
  const { changes: gitChanges, isSameVersionRebuild } = collectGitCommitChanges({
    tag: tag || `v${targetVersion}`,
    commit: resolvedCommit || 'HEAD',
  });
  const releaseDate = new Date().toISOString().slice(0, 10);

  const entry =
    gitChanges.length > 0
      ? {
          version: targetVersion,
          date: releaseDate,
          title:
            isSameVersionRebuild && exactEntry
              ? `${exactEntry.title} (Updated Build)`
              : exactEntry?.title || `SKILLIQ v${targetVersion} Update`,
          summary: isSameVersionRebuild
            ? `Updated release build of v${targetVersion} containing the latest changes below.`
            : exactEntry?.summary ||
              `Latest real-time updates and improvements included in v${targetVersion}.`,
          highlights: gitChanges,
        }
      : exactEntry ||
        resolveChangelogEntryForVersion(targetVersion, {
          date: releaseDate,
        });

  const activePlatforms = new Set(parsePlatformsList(platforms));
  const markdownLines = formatChangelogMarkdown(entry).split('\n');
  if (shortSha) {
    const releasedIdx = markdownLines.findIndex((l) => /^Released:\s*/i.test(l));
    if (releasedIdx !== -1) {
      markdownLines.splice(releasedIdx + 1, 0, `Build: ${shortSha}`);
    } else {
      markdownLines.push(`Build: ${shortSha}`);
    }
  }
  const sections = [markdownLines.join('\n'), '', '### Installation & Integrity Notes', ''];
  sections.push('- Verify installer integrity before running by checking `SHA256SUMS.txt`.');
  if (activePlatforms.has('windows') && !winSigned) {
    sections.push(
      '- **Windows (unsigned release)**: Microsoft Defender SmartScreen may show *Windows protected your PC*. Choose **More info -> Run anyway** after verifying SHA-256. In-app automatic update checks verify GitHub Releases via SHA-256 and launch the updated installer.'
    );
  }
  if (activePlatforms.has('macos')) {
    if (!macSigned) {
      sections.push(
        '- **macOS (unsigned / un-notarized release)**: Drag `SKILLIQ Desktop.app` to `/Applications`, then bypass Gatekeeper via **Right-click -> Open** (or **System Settings -> Privacy & Security -> Open Anyway**). In-app update checks download and open verified DMG updates directly.'
      );
    } else if (!macNotarized) {
      sections.push(
        '- **macOS (signed, un-notarized release)**: Gatekeeper may require **Right-click -> Open** on first launch.'
      );
    }
  }
  return `${sections.join('\n')}\n`;
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  const args = parseCliArgs(rest);

  try {
    if (command === 'verify-version') {
      const res = runVerifyVersion({
        rootDir: args.root || process.cwd(),
        tag: args.tag || '',
      });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    if (command === 'generate-manifest') {
      const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
      const res = runGenerateManifest({
        dir: path.resolve(args.dir || 'release'),
        version: args.version || pkg.version,
        channel: args.channel,
        gitTag: args.tag || '',
        gitCommit: args.commit || process.env.GITHUB_SHA || '',
      });
      console.log(JSON.stringify({ ok: true, version: res.version, channel: res.channel, artifactCount: res.artifactCount }, null, 2));
      return;
    }
    if (command === 'verify-checksums') {
      const res = runVerifyChecksums({
        dir: path.resolve(args.dir || 'release'),
        requireAllPlatforms: args['require-all-platforms'] === 'true',
        platforms: args.platforms ? parsePlatformsList(args.platforms) : undefined,
      });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    if (command === 'generate-alias-manifest') {
      const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
      const res = runGenerateAliasManifest({
        dir: path.resolve(args.dir || 'collected-installers'),
        channel: args.channel || parseStrictSemver(args.version || pkg.version)?.channel || 'latest',
        version: args.version || pkg.version,
        gitTag: args.tag || '',
        repository: args.repo || process.env.GITHUB_REPOSITORY || 'skilliq1337/skilliq',
        publishedAt: args['published-at'] || new Date().toISOString(),
        platforms: args.platforms ? parsePlatformsList(args.platforms) : undefined,
      });
      console.log(
        JSON.stringify(
          {
            ok: true,
            channel: res.channel,
            aliasTag: res.aliasTag,
            version: res.version,
            targetCount: Object.keys(res.targets).length,
          },
          null,
          2
        )
      );
      return;
    }
    if (command === 'audit-secrets') {
      const dirs = args.dirs ? args.dirs.split(',') : ['dist', 'dist-electron'];
      const res = runAuditSecrets({ rootDir: process.cwd(), dirs });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    if (command === 'verify-workflows') {
      const res = runVerifyWorkflows({ rootDir: process.cwd() });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    if (command === 'validate-desktop-publish-ref') {
      const res = validateDesktopPublishRef({
        eventName: args['event-name'] || '',
        ref: args.ref || '',
        refName: args['ref-name'] || '',
        expectedTag: args['expected-tag'] || '',
        publishRelease: args['publish-release'] === 'true',
      });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    if (command === 'check-desktop-release-update') {
      const existingRelease =
        args['existing-json-file'] && fs.existsSync(args['existing-json-file'])
          ? JSON.parse(fs.readFileSync(args['existing-json-file'], 'utf8'))
          : null;
      const existingManifest =
        args['existing-manifest-file'] && fs.existsSync(args['existing-manifest-file'])
          ? JSON.parse(fs.readFileSync(args['existing-manifest-file'], 'utf8'))
          : null;
      const incomingArtifacts = [];
      if (args['checksums-file'] && fs.existsSync(args['checksums-file'])) {
        for (const rawLine of fs.readFileSync(args['checksums-file'], 'utf8').split(/\r?\n/)) {
          const line = rawLine.trim();
          if (!line) continue;
          const match = /^(\S+)\s+\*?(.+)$/.exec(line);
          if (match) {
            incomingArtifacts.push({ file: match[2], sha256: match[1] });
          } else {
            incomingArtifacts.push({ file: line, sha256: '' });
          }
        }
      }
      const res = evaluateDesktopVersionReleaseUpdate({
        existingRelease,
        version: args.version,
        incomingAssetChecksums: incomingArtifacts,
        existingManifest,
        expectedCommit: args.commit || '',
      });
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    if (command === 'release-notes') {
      const markdown = runBuildReleaseNotes({
        version: args.version || '',
        tag: args.tag || '',
        commit: args.commit || process.env.GITHUB_SHA || '',
        winSigned: args['win-signed'] === 'true',
        macSigned: args['mac-signed'] === 'true',
        macNotarized: args['mac-notarized'] === 'true',
        platforms: args.platforms ? parsePlatformsList(args.platforms) : undefined,
      });
      if (args.out) {
        fs.writeFileSync(path.resolve(args.out), markdown, 'utf8');
      } else {
        process.stdout.write(markdown);
      }
      return;
    }

    console.error(
      'Usage: release-tools.mjs <verify-version|generate-manifest|verify-checksums|audit-secrets|verify-workflows|validate-desktop-publish-ref|check-desktop-release-update|release-notes> [options]'
    );
    process.exit(1);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main();
}
