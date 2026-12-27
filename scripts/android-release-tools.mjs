#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

export const ANDROID_RELEASE_REPOSITORY = 'skilliq1337/skilliq';
export const ANDROID_PACKAGE_NAME = 'edu.skilliq.mobile';
export const ANDROID_ALIAS_TAGS = Object.freeze({
  latest: 'android-latest',
  beta: 'android-beta',
  alpha: 'android-alpha',
});
export const ANDROID_STABLE_ASSET_NAMES = Object.freeze({
  apk: 'SKILLIQ-Android.apk',
  aab: 'SKILLIQ-Android.aab',
  manifest: 'android-manifest.json',
  checksums: 'SHA256SUMS-android.txt',
});

const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta)\.(0|[1-9]\d*))?$/;
const SHA256_RE = /^[0-9a-f]{64}$/i;
const COMMIT_SHA_RE = /^[0-9a-f]{7,40}$/i;
const DEBUG_CERT_DN_RE = /\bCN\s*=\s*Android Debug\b/i;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function normalizeSha256Fingerprint(value) {
  if (!value) return null;
  const cleaned = String(value)
    .trim()
    .replace(/^sha256:/i, '')
    .replace(/[:\s-]/g, '')
    .toLowerCase();
  return SHA256_RE.test(cleaned) ? cleaned : null;
}

export function validateExpectedSignerSha256(value) {
  const raw = String(value ?? '').trim();
  if (!raw) {
    throw new Error(
      'Missing required expected signing certificate SHA-256 fingerprint (ANDROID_SIGNING_CERT_SHA256).'
    );
  }
  const normalized = normalizeSha256Fingerprint(raw);
  if (!normalized) {
    throw new Error(
      'Invalid expected signing certificate SHA-256 fingerprint configuration (expected 64 hexadecimal characters).'
    );
  }
  return normalized;
}

export function isAndroidDebugCertificateDn(dn) {
  return DEBUG_CERT_DN_RE.test(String(dn || ''));
}

export function parseAndroidTag(tag) {
  const trimmed = String(tag || '').trim();
  if (!trimmed.startsWith('android-v')) {
    return null;
  }
  const versionPart = trimmed.slice('android-v'.length);
  const match = SEMVER_RE.exec(versionPart);
  if (!match) return null;
  return {
    tag: trimmed,
    version: versionPart,
    channel: match[4] || 'latest',
    isPrerelease: Boolean(match[4]),
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function getAndroidAliasTag(channel = 'latest') {
  if (!Object.prototype.hasOwnProperty.call(ANDROID_ALIAS_TAGS, channel)) {
    throw new Error(`Invalid Android alias channel "${channel}". Expected latest, beta, or alpha.`);
  }
  return ANDROID_ALIAS_TAGS[channel];
}

export function buildAndroidStableDownloadUrls({
  repository = ANDROID_RELEASE_REPOSITORY,
  channel = 'latest',
} = {}) {
  const aliasTag = getAndroidAliasTag(channel);
  const base = `https://github.com/${repository}/releases/download/${encodeURIComponent(aliasTag)}`;
  return {
    aliasTag,
    apk: `${base}/${ANDROID_STABLE_ASSET_NAMES.apk}`,
    aab: `${base}/${ANDROID_STABLE_ASSET_NAMES.aab}`,
    manifest: `${base}/${ANDROID_STABLE_ASSET_NAMES.manifest}`,
    checksums: `${base}/${ANDROID_STABLE_ASSET_NAMES.checksums}`,
  };
}

export function computeExpectedVersionCode(version) {
  const match = SEMVER_RE.exec(String(version || '').trim());
  if (!match) return null;
  return Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]);
}

export function getExpectedArtifactFilenames({ buildType = 'both', version, versionCode }) {
  const files = [];
  if (buildType === 'both' || buildType === 'apk') {
    files.push(`SKILLIQ-Android-${version}-${versionCode}.apk`, ANDROID_STABLE_ASSET_NAMES.apk);
  }
  if (buildType === 'both' || buildType === 'aab') {
    files.push(`SKILLIQ-Android-${version}-${versionCode}.aab`, ANDROID_STABLE_ASSET_NAMES.aab);
  }
  if (files.length === 0) {
    throw new Error(`Invalid buildType "${buildType}". Expected both, apk, or aab.`);
  }
  return files;
}

function sha256FileSync(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

/**
 * Fully validates ZIP archive structure (EOCD, central directory, local file headers,
 * entry bounds, and CRC-32 + decompression integrity for every entry).
 * @param {string} filePath
 * @param {{ requiredEntries?: string[] }} [options]
 */
export function verifyZipArchiveIntegrity(filePath, { requiredEntries = [] } = {}) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 22) {
    throw new Error(`Archive "${path.basename(filePath)}" is too small to be a valid ZIP.`);
  }
  if (buf.readUInt32LE(0) !== 0x04034b50) {
    throw new Error(`Archive "${path.basename(filePath)}" does not start with a valid ZIP local file header.`);
  }

  // Locate End of Central Directory (EOCD) record scanning backward up to max comment length (65535).
  const minEocdOffset = Math.max(0, buf.length - 65557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minEocdOffset; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buf.length) {
        eocdOffset = i;
        break;
      }
    }
  }
  if (eocdOffset === -1) {
    throw new Error(`Archive "${path.basename(filePath)}" is corrupt: missing End of Central Directory (EOCD) record.`);
  }

  const diskNumber = buf.readUInt16LE(eocdOffset + 4);
  const cdDisk = buf.readUInt16LE(eocdOffset + 6);
  const totalEntriesOnDisk = buf.readUInt16LE(eocdOffset + 8);
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (diskNumber !== 0 || cdDisk !== 0 || totalEntriesOnDisk !== totalEntries) {
    throw new Error(`Archive "${path.basename(filePath)}" uses unsupported multi-disk ZIP layout.`);
  }
  if (totalEntries === 0) {
    throw new Error(`Archive "${path.basename(filePath)}" contains zero entries.`);
  }
  if (cdOffset + cdSize > eocdOffset) {
    throw new Error(`Archive "${path.basename(filePath)}" is corrupt: central directory exceeds EOCD bounds.`);
  }

  const entryNames = new Set();
  let cursor = cdOffset;
  let parsedEntries = 0;

  while (cursor < cdOffset + cdSize) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error(`Archive "${path.basename(filePath)}" is corrupt: invalid central directory header at offset ${cursor}.`);
    }
    const method = buf.readUInt16LE(cursor + 10);
    const expectedCrc = buf.readUInt32LE(cursor + 16);
    const compressedSize = buf.readUInt32LE(cursor + 20);
    const uncompressedSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOffset = buf.readUInt32LE(cursor + 42);

    const cdRecordEnd = cursor + 46 + nameLen + extraLen + commentLen;
    if (cdRecordEnd > cdOffset + cdSize) {
      throw new Error(`Archive "${path.basename(filePath)}" is corrupt: truncated central directory entry.`);
    }
    const entryName = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    entryNames.add(entryName);

    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Archive "${path.basename(filePath)}" is corrupt: missing local header for "${entryName}".`);
    }
    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > cdOffset) {
      throw new Error(`Archive "${path.basename(filePath)}" is corrupt: entry "${entryName}" data exceeds archive bounds.`);
    }

    const compressedData = buf.subarray(dataStart, dataEnd);
    let payload;
    if (method === 0) {
      payload = compressedData;
    } else if (method === 8) {
      try {
        payload = zlib.inflateRawSync(compressedData);
      } catch (err) {
        throw new Error(
          `Archive "${path.basename(filePath)}" is corrupt: failed to inflate "${entryName}" (${err instanceof Error ? err.message : String(err)}).`
        );
      }
    } else {
      throw new Error(`Archive "${path.basename(filePath)}" uses unsupported compression method ${method} for "${entryName}".`);
    }

    if (payload.length !== uncompressedSize) {
      throw new Error(
        `Archive "${path.basename(filePath)}" is corrupt: uncompressed size mismatch for "${entryName}" (${payload.length} !== ${uncompressedSize}).`
      );
    }
    const actualCrc = computeCrc32(payload);
    if (actualCrc !== expectedCrc) {
      throw new Error(
        `Archive "${path.basename(filePath)}" is corrupt: CRC-32 mismatch for "${entryName}".`
      );
    }

    cursor = cdRecordEnd;
    parsedEntries += 1;
  }

  if (parsedEntries !== totalEntries) {
    throw new Error(
      `Archive "${path.basename(filePath)}" is corrupt: entry count mismatch (${parsedEntries} !== ${totalEntries}).`
    );
  }

  for (const required of requiredEntries) {
    if (!entryNames.has(required)) {
      throw new Error(`Archive "${path.basename(filePath)}" is missing required entry "${required}".`);
    }
  }

  return { ok: true, entryCount: parsedEntries, entries: [...entryNames] };
}

const APKSIGNER_CERT_LINE_RE =
  /^((?:V\d+(?:\.\d+)?\s+(?:[A-Za-z][A-Za-z0-9-]*\s+)*)?Signer(?:\s+#\d+|\s*:?\s*\((?:[^()]|\([^()]*\))*\))?:?)\s+certificate\s+(DN|SHA-256\s+digest):\s*(.*)$/i;

export function parseApkSignerOutput(output) {
  const raw = String(output || '').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^DOES\s+NOT\s+VERIFY\b/i.test(trimmed)) {
      throw new Error('APK signature rejected: apksigner reported verification failure (DOES NOT VERIFY).');
    }
  }

  /** @type {Map<string, { label: string; dn?: string; sha256?: string }>} */
  const signerMap = new Map();
  /** @type {string[]} */
  const signerOrder = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    // Never treat Source Stamp metadata certificates as the app signing identity.
    if (/^Source\s+Stamp\b/i.test(line)) continue;

    const match = APKSIGNER_CERT_LINE_RE.exec(line);
    if (!match) continue;

    const label = match[1].replace(/\s+/g, ' ').replace(/:$/, '').trim();
    const key = label.toLowerCase();
    const field = match[2].toLowerCase().replace(/\s+/g, ' ');
    const value = match[3].trim();

    if (!signerMap.has(key)) {
      signerMap.set(key, { label });
      signerOrder.push(key);
    }
    const entry = signerMap.get(key);
    if (!entry) continue;

    if (field === 'dn') {
      if (!value) {
        throw new Error(`APK signature verification failed: empty certificate DN for "${label}".`);
      }
      if (entry.dn !== undefined && entry.dn !== value) {
        throw new Error(`APK signature verification failed: conflicting certificate DN entries for "${label}".`);
      }
      entry.dn = value;
    } else if (field === 'sha-256 digest') {
      const normalized = normalizeSha256Fingerprint(value);
      if (!normalized) {
        throw new Error(`APK signature verification failed: invalid signer SHA-256 digest for "${label}".`);
      }
      if (entry.sha256 !== undefined && entry.sha256 !== normalized) {
        throw new Error(`APK signature verification failed: conflicting SHA-256 digest entries for "${label}".`);
      }
      entry.sha256 = normalized;
    }
  }

  if (signerOrder.length === 0) {
    const nonEmptyCount = lines.filter((l) => l.trim().length > 0).length;
    throw new Error(
      `APK signature verification failed: could not parse signer DN and SHA-256 digest from apksigner output (${nonEmptyCount} non-empty line(s)).`
    );
  }

  /** @type {Array<{ label: string; dn: string; sha256: string }>} */
  const signers = [];
  for (const key of signerOrder) {
    const entry = signerMap.get(key);
    if (!entry || !entry.dn || !entry.sha256) {
      throw new Error(
        `APK signature verification failed: incomplete signer record for "${entry?.label || key}" (missing ${!entry?.dn ? 'DN' : 'SHA-256 digest'}).`
      );
    }
    if (isAndroidDebugCertificateDn(entry.dn)) {
      throw new Error(`APK signature rejected: signed with Android debug certificate (${entry.dn}).`);
    }
    signers.push({ label: entry.label, dn: entry.dn, sha256: entry.sha256 });
  }

  const primary = signers[0];
  for (let i = 1; i < signers.length; i += 1) {
    if (signers[i].sha256 !== primary.sha256) {
      throw new Error(
        `APK signature rejected: multiple signers with differing SHA-256 certificates (${primary.label}=${primary.sha256}, ${signers[i].label}=${signers[i].sha256}).`
      );
    }
  }

  return { dn: primary.dn, sha256: primary.sha256, signers };
}

export function verifyJarsignerOutput({ exitCode = 0, stdout = '', stderr = '' }) {
  const combined = `${stdout || ''}\n${stderr || ''}`;
  if (Number(exitCode) !== 0) {
    throw new Error(`AAB signature verification failed: jarsigner exited with code ${exitCode}.`);
  }
  if (/jar is unsigned/i.test(combined)) {
    throw new Error('AAB signature rejected: jarsigner reported that the archive is unsigned.');
  }
  if (!/jar verified\./i.test(combined)) {
    throw new Error('AAB signature rejected: jarsigner output did not confirm "jar verified.".');
  }
  return { ok: true };
}

export function parseKeytoolPrintcertOutput(output) {
  const text = String(output || '');
  if (!text.trim() || /Not a signed jar file/i.test(text)) {
    throw new Error('AAB signature rejected: keytool reported that the AAB is not a signed JAR/bundle.');
  }
  const ownerMatch = /Owner:\s*(.+)/i.exec(text);
  const shaMatch = /SHA256:\s*([0-9a-f:\s-]+)/i.exec(text);
  if (!ownerMatch || !shaMatch) {
    throw new Error('AAB signature verification failed: could not parse signer Owner DN and SHA256 fingerprint from keytool output.');
  }
  const dn = ownerMatch[1].trim();
  const sha256 = normalizeSha256Fingerprint(shaMatch[1]);
  if (!sha256) {
    throw new Error('AAB signature verification failed: invalid signer SHA-256 fingerprint from keytool.');
  }
  if (isAndroidDebugCertificateDn(dn)) {
    throw new Error(`AAB signature rejected: signed with Android debug certificate (${dn}).`);
  }
  return { dn, sha256 };
}

export function verifyProductionSigningIdentity({
  buildType = 'both',
  apkOutput = '',
  jarsignerExitCode = 0,
  jarsignerOutput = '',
  jarsignerStderr = '',
  keytoolOutput = '',
  expectedSha256 = '',
  requireExpectedSha256 = false,
}) {
  if (buildType !== 'both' && buildType !== 'apk' && buildType !== 'aab') {
    throw new Error(`Invalid buildType "${buildType}". Expected both, apk, or aab.`);
  }
  const normalizedExpected = requireExpectedSha256
    ? validateExpectedSignerSha256(expectedSha256)
    : expectedSha256
      ? validateExpectedSignerSha256(expectedSha256)
      : null;

  let apkSigner = null;
  let aabSigner = null;

  if (buildType === 'both' || buildType === 'apk') {
    apkSigner = parseApkSignerOutput(apkOutput);
    if (normalizedExpected) {
      for (const s of apkSigner.signers || [apkSigner]) {
        if (s.sha256 !== normalizedExpected) {
          throw new Error(
            `APK signing certificate mismatch: got ${s.sha256}, expected ${normalizedExpected}.`
          );
        }
      }
    }
  }

  if (buildType === 'both' || buildType === 'aab') {
    verifyJarsignerOutput({
      exitCode: jarsignerExitCode,
      stdout: jarsignerOutput,
      stderr: jarsignerStderr,
    });
    aabSigner = parseKeytoolPrintcertOutput(keytoolOutput);
    if (normalizedExpected && aabSigner.sha256 !== normalizedExpected) {
      throw new Error(
        `AAB signing certificate mismatch: got ${aabSigner.sha256}, expected ${normalizedExpected}.`
      );
    }
  }

  if (apkSigner && aabSigner && apkSigner.sha256 !== aabSigner.sha256) {
    throw new Error(
      `APK and AAB signing identity mismatch: APK=${apkSigner.sha256}, AAB=${aabSigner.sha256}.`
    );
  }

  const signerSha256 = apkSigner?.sha256 || aabSigner?.sha256;
  const signerDn = apkSigner?.dn || aabSigner?.dn;
  return {
    ok: true,
    buildType,
    signerSha256,
    signerDn,
    ...(apkSigner ? { apkSigner } : {}),
    ...(aabSigner ? { aabSigner } : {}),
  };
}

/**
 * Restricts production publishing strictly to refs/heads/main or the exact matching android-vX.Y.Z tag.
 */
export function validatePublishRef({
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
    eventName !== 'push' && (publishRelease === true || publishRelease === 'true');

  if (eventName === 'push') {
    if (publishRelease === true || publishRelease === 'true') {
      throw new Error(
        'Tag pushes cannot publish releases automatically. Use manual workflow_dispatch with publish_release=true.'
      );
    }
    const parsed = parseAndroidTag(normalizedRefName);
    if (!parsed || normalizedRef !== `refs/tags/${parsed.tag}`) {
      throw new Error(
        `Rejected push trigger ref "${normalizedRef}". Android releases only permit valid android-v*.*.* tags.`
      );
    }
    if (normalizedExpected && parsed.tag !== normalizedExpected) {
      throw new Error(
        `Tag mismatch: pushed tag "${parsed.tag}" does not match expected version tag "${normalizedExpected}".`
      );
    }
    return { ok: true, isPublishing: false, refType: 'tag', ref: normalizedRef };
  }

  if (!isPublishing) {
    return { ok: true, isPublishing: false, refType: 'preview', ref: normalizedRef };
  }

  if (normalizedRef === 'refs/heads/main') {
    return { ok: true, isPublishing: true, refType: 'main', ref: normalizedRef };
  }

  if (normalizedRef.startsWith('refs/tags/')) {
    const tagFromRef = normalizedRef.slice('refs/tags/'.length);
    const parsed = parseAndroidTag(tagFromRef);
    if (!parsed) {
      throw new Error(
        `Refusing to publish Android release from unrelated tag "${tagFromRef}". Only refs/heads/main or "${normalizedExpected}" is permitted.`
      );
    }
    if (normalizedExpected && parsed.tag !== normalizedExpected) {
      throw new Error(
        `Refusing to publish Android release from mismatched tag "${parsed.tag}" (expected "${normalizedExpected}").`
      );
    }
    return { ok: true, isPublishing: true, refType: 'tag', ref: normalizedRef };
  }

  throw new Error(
    `Refusing to publish Android release from non-production ref "${normalizedRef}". Only refs/heads/main or a matching android-vX.Y.Z tag is permitted.`
  );
}

/**
 * Protects existing versioned releases against partial overwrites and unsafe clobber operations.
 * @param {{
 *   existingRelease?: { isDraft?: boolean; assets?: Array<{ name?: string }> } | null;
 *   incomingBuildType?: string;
 *   version: string;
 *   versionCode: number | string;
 *   incomingAssetChecksums?: Record<string, string>;
 *   existingManifest?: { version?: string; versionCode?: number | string; gitCommit?: string; signed?: boolean; assets?: Array<{ filename?: string; sha256?: string }> } | null;
 *   expectedCommit?: string;
 * }} params
 */
export function evaluateVersionReleaseUpdate({
  existingRelease = null,
  incomingBuildType = 'both',
  version,
  versionCode,
  incomingAssetChecksums = {},
  existingManifest = null,
  expectedCommit = '',
}) {
  if (!existingRelease) {
    return { action: 'create-and-upload', allowClobber: false };
  }
  const existingNames = new Set(
    (Array.isArray(existingRelease.assets) ? existingRelease.assets : []).map((a) =>
      String(a?.name || '')
    )
  );
  const versionedApk = `SKILLIQ-Android-${version}-${versionCode}.apk`;
  const versionedAab = `SKILLIQ-Android-${version}-${versionCode}.aab`;
  const hasApk = existingNames.has(ANDROID_STABLE_ASSET_NAMES.apk) || existingNames.has(versionedApk);
  const hasAab = existingNames.has(ANDROID_STABLE_ASSET_NAMES.aab) || existingNames.has(versionedAab);
  const isComplete = hasApk && hasAab;

  if (isComplete && incomingBuildType !== 'both') {
    throw new Error(
      `Refusing partial "${incomingBuildType}" build overwrite on complete versioned release (${version}). Manifest and checksums would be corrupted.`
    );
  }

  if (existingRelease.isDraft === true) {
    return { action: 'update-draft', allowClobber: true };
  }

  // Existing published (non-draft) release: never silently clobber published assets!
  const incomingNames = [
    ...getExpectedArtifactFilenames({ buildType: incomingBuildType, version, versionCode }),
    ANDROID_STABLE_ASSET_NAMES.manifest,
    ANDROID_STABLE_ASSET_NAMES.checksums,
  ];
  const overlapping = incomingNames.filter((n) => existingNames.has(n));
  if (overlapping.length === 0) {
    // Allow adding missing complementary binary only? Never overwrite manifest/checksums blindly.
    throw new Error(
      `Refusing to mutate already-published versioned release (${version}). Bump apps/mobile version to publish new assets.`
    );
  }

  // Allow idempotent no-op retry ONLY if the published manifest matches the exact same commit,
  // version, versionCode, and every incoming binary SHA-256 is byte-for-byte identical.
  if (
    existingManifest &&
    existingManifest.version === String(version) &&
    Number(existingManifest.versionCode) === Number(versionCode) &&
    (!expectedCommit || existingManifest.gitCommit === expectedCommit) &&
    existingManifest.signed === true
  ) {
    const manifestMap = new Map(
      (Array.isArray(existingManifest.assets) ? existingManifest.assets : []).map((a) => [
        a.filename,
        String(a.sha256 || '').toLowerCase(),
      ])
    );
    const incomingBinaryNames = getExpectedArtifactFilenames({
      buildType: incomingBuildType,
      version,
      versionCode,
    });
    const allIdentical = incomingBinaryNames.every((name) => {
      const incomingHash = String(incomingAssetChecksums[name] || '').toLowerCase();
      return Boolean(incomingHash) && manifestMap.get(name) === incomingHash;
    });
    if (allIdentical) {
      return { action: 'noop-identical', allowClobber: false };
    }
  }

  throw new Error(
    `Refusing to overwrite assets (${overlapping.join(', ')}) on already-published versioned release (${version}). Bump apps/mobile version instead.`
  );
}

/**
 * Verifies uploaded GitHub Release assets against expected local filenames, sizes, and optional SHA-256 digests.
 * @param {{
 *   uploadedAssets?: Array<{ name?: string; size?: number; digest?: string }>;
 *   expectedAssets?: Array<{ filename: string; sizeBytes: number; sha256?: string }>;
 * }} params
 */
export function verifyUploadedReleaseAssets({ uploadedAssets = [], expectedAssets = [] }) {
  const byName = new Map();
  for (const asset of uploadedAssets) {
    byName.set(String(asset?.name || ''), asset);
  }
  for (const expected of expectedAssets) {
    const found = byName.get(expected.filename);
    if (!found) {
      throw new Error(`Uploaded release is missing expected asset "${expected.filename}".`);
    }
    if (Number(found.size) !== Number(expected.sizeBytes)) {
      throw new Error(
        `Uploaded asset "${expected.filename}" size mismatch: remote=${found.size}, local=${expected.sizeBytes}.`
      );
    }
    if (found.digest) {
      const remoteSha = normalizeSha256Fingerprint(found.digest);
      const localSha = normalizeSha256Fingerprint(expected.sha256);
      if (remoteSha && localSha && remoteSha !== localSha) {
        throw new Error(
          `Uploaded asset "${expected.filename}" SHA-256 digest mismatch: remote=${remoteSha}, local=${localSha}.`
        );
      }
    }
  }
  return { ok: true, count: expectedAssets.length };
}

/**
 * Plans rolling alias release promotion and guarantees draft-recovery always publishes (--draft=false).
 * @param {{
 *   existingRelease?: { isDraft?: boolean; assets?: Array<{ name?: string }> } | null;
 *   channel?: string;
 * }} params
 */
export function planAliasPromotion({ existingRelease = null, channel = 'latest' }) {
  if (!existingRelease) {
    return {
      mode: 'create-draft-then-publish',
      needsDraftCreate: true,
      needsBackup: false,
      needsUnDraft: true,
      requiresBothBinaries: channel === 'latest',
    };
  }
  if (existingRelease.isDraft === true) {
    return {
      mode: 'recover-draft-and-publish',
      needsDraftCreate: false,
      needsBackup: false,
      needsUnDraft: true,
      requiresBothBinaries: channel === 'latest',
    };
  }
  return {
    mode: 'staged-backup-and-replace',
    needsDraftCreate: false,
    needsBackup: true,
    needsUnDraft: false,
    requiresBothBinaries: channel === 'latest',
  };
}

export function runVerifyAndroidVersion({ rootDir = process.cwd(), tag = '' } = {}) {
  const mobileDir = path.join(rootDir, 'apps/mobile');
  const pkgPath = path.join(mobileDir, 'package.json');
  const appJsonPath = path.join(mobileDir, 'app.json');
  const easJsonPath = path.join(mobileDir, 'eas.json');

  for (const p of [pkgPath, appJsonPath, easJsonPath]) {
    if (!fs.existsSync(p)) {
      throw new Error(`Missing required mobile config file: ${path.relative(rootDir, p)}`);
    }
  }

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
  const easJson = JSON.parse(fs.readFileSync(easJsonPath, 'utf8'));
  const expo = appJson.expo || {};

  const pkgVersion = String(pkg.version || '').trim();
  const expoVersion = String(expo.version || '').trim();

  if (!SEMVER_RE.test(pkgVersion)) {
    throw new Error(`Invalid apps/mobile/package.json version "${pkgVersion}".`);
  }
  if (pkgVersion !== expoVersion) {
    throw new Error(
      `Android version mismatch: apps/mobile/package.json (${pkgVersion}) !== apps/mobile/app.json (${expoVersion}).`
    );
  }
  if (expo.android?.package !== ANDROID_PACKAGE_NAME) {
    throw new Error(`apps/mobile/app.json android.package must be "${ANDROID_PACKAGE_NAME}".`);
  }
  const versionCode = expo.android?.versionCode;
  if (!Number.isInteger(versionCode) || versionCode < 1) {
    throw new Error('apps/mobile/app.json android.versionCode must be a positive integer.');
  }
  if (expo.extra?.youtubePolicy !== 'official-embed-only') {
    throw new Error('apps/mobile/app.json extra.youtubePolicy must remain "official-embed-only".');
  }
  if (expo.extra?.firebaseProjectId !== 'skilliq1337school') {
    throw new Error('apps/mobile/app.json extra.firebaseProjectId must match "skilliq1337school".');
  }
  if (easJson.build?.production?.android?.buildType !== 'app-bundle') {
    throw new Error('eas.json production profile must output Play Store app-bundle (AAB).');
  }
  if (easJson.build?.['production-apk']?.android?.buildType !== 'apk') {
    throw new Error('eas.json production-apk profile must output standalone APK.');
  }
  if (expo.android?.allowBackup !== false) {
    throw new Error('apps/mobile/app.json android.allowBackup must be false.');
  }
  const plugins = Array.isArray(expo.plugins) ? expo.plugins : [];
  const bpPlugin = plugins.find(
    (entry) => Array.isArray(entry) && entry[0] === 'expo-build-properties'
  );
  if (!bpPlugin || bpPlugin[1]?.android?.usesCleartextTraffic !== false) {
    throw new Error(
      'apps/mobile/app.json expo-build-properties android.usesCleartextTraffic must be false.'
    );
  }
  if (!plugins.includes('./plugins/withAndroidReleaseSigning.js')) {
    throw new Error(
      'apps/mobile/app.json must register ./plugins/withAndroidReleaseSigning.js for signed APK/AAB builds.'
    );
  }

  let parsedTag = null;
  if (tag && tag.trim()) {
    parsedTag = parseAndroidTag(tag);
    if (!parsedTag) {
      throw new Error(
        `Invalid Android release tag "${tag}". Expected "android-vMAJOR.MINOR.PATCH[-(alpha|beta).N]" (independent from Desktop v* tags).`
      );
    }
    if (parsedTag.version !== pkgVersion) {
      throw new Error(
        `Android tag mismatch: ${tag} resolves to ${parsedTag.version}, but apps/mobile/package.json has ${pkgVersion}.`
      );
    }
  }

  const m = SEMVER_RE.exec(pkgVersion);
  const channel = m?.[4] || 'latest';
  return {
    ok: true,
    version: pkgVersion,
    versionCode,
    packageName: expo.android.package,
    channel,
    isPrerelease: Boolean(m?.[4]),
    gitTag: parsedTag?.tag || `android-v${pkgVersion}`,
    aliasTag: getAndroidAliasTag(channel),
  };
}

export function runGenerateAndroidManifest({
  dir,
  version,
  versionCode,
  gitTag,
  channel = 'latest',
  commit = '',
  signed = false,
  signerSha256 = '',
  repository = ANDROID_RELEASE_REPOSITORY,
}) {
  if (!dir || !fs.existsSync(dir)) {
    throw new Error(`Android artifact directory does not exist: ${dir}`);
  }
  if (!SEMVER_RE.test(String(version || '').trim())) {
    throw new Error(`Invalid Android version: "${version}"`);
  }
  const numericCode = Number(versionCode);
  if (!Number.isInteger(numericCode) || numericCode < 1) {
    throw new Error(`Invalid Android versionCode: "${versionCode}"`);
  }
  const normalizedSignerSha = signerSha256 ? normalizeSha256Fingerprint(signerSha256) : '';
  if (signerSha256 && !normalizedSignerSha) {
    throw new Error(`Invalid signerSha256: "${signerSha256}"`);
  }

  const aliasTag = getAndroidAliasTag(channel);
  const stableUrls = buildAndroidStableDownloadUrls({ repository, channel });
  const normalizedTag = String(gitTag || `android-v${version}`).trim();
  const baseTagUrl = `https://github.com/${repository}/releases/download/${encodeURIComponent(normalizedTag)}`;

  const ignored = new Set([
    ANDROID_STABLE_ASSET_NAMES.manifest,
    ANDROID_STABLE_ASSET_NAMES.checksums,
  ]);
  const files = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && !ignored.has(e.name))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  const assets = [];
  const checksumLines = [];
  const targets = {};

  for (const name of files) {
    const ext = path.extname(name).toLowerCase();
    if (ext !== '.apk' && ext !== '.aab') continue;
    const fullPath = path.join(dir, name);
    const stat = fs.statSync(fullPath);
    if (stat.size <= 0) {
      throw new Error(`Refusing to generate manifest for empty artifact: ${name}`);
    }
    const sha256 = sha256FileSync(fullPath);
    const isAlias =
      name === ANDROID_STABLE_ASSET_NAMES.apk || name === ANDROID_STABLE_ASSET_NAMES.aab;
    checksumLines.push(`${sha256}  ${name}`);
    const entry = {
      filename: name,
      type: ext === '.apk' ? 'apk' : 'aab',
      isStableAlias: isAlias,
      sha256,
      sizeBytes: stat.size,
      downloadUrl: `${baseTagUrl}/${encodeURIComponent(name)}`,
      ...(isAlias
        ? { stableAliasUrl: ext === '.apk' ? stableUrls.apk : stableUrls.aab }
        : {}),
    };
    assets.push(entry);
    if (name === ANDROID_STABLE_ASSET_NAMES.apk) {
      targets.apk = entry;
    } else if (name === ANDROID_STABLE_ASSET_NAMES.aab) {
      targets.aab = entry;
    }
  }

  if (assets.length === 0) {
    throw new Error(`No APK or AAB artifacts found in ${dir}`);
  }

  const manifest = {
    schemaVersion: 1,
    productName: 'SKILLIQ Android',
    packageName: ANDROID_PACKAGE_NAME,
    repository,
    channel,
    aliasTag,
    version: String(version).trim(),
    versionCode: numericCode,
    releaseTag: normalizedTag,
    signed: Boolean(signed),
    ...(normalizedSignerSha ? { signerSha256: normalizedSignerSha } : {}),
    ...(commit ? { gitCommit: String(commit).trim() } : {}),
    publishedAt: new Date().toISOString(),
    stableDownloadUrls: stableUrls,
    targets,
    assets,
  };

  fs.writeFileSync(
    path.join(dir, ANDROID_STABLE_ASSET_NAMES.manifest),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8'
  );
  fs.writeFileSync(
    path.join(dir, ANDROID_STABLE_ASSET_NAMES.checksums),
    `${checksumLines.join('\n')}\n`,
    'utf8'
  );
  return manifest;
}

export function runVerifyAndroidArtifacts({
  dir,
  buildType = 'both',
  version,
  versionCode,
  packageName = ANDROID_PACKAGE_NAME,
  releaseTag = '',
  channel = '',
  commit = '',
  requireSigned = false,
  expectedSignerSha256 = '',
  requireAndroidEntries = false,
}) {
  if (!dir || !fs.existsSync(dir)) {
    throw new Error(`Android artifact directory does not exist: ${dir}`);
  }

  const expectedFiles = getExpectedArtifactFilenames({ buildType, version, versionCode });
  const expectedFileSet = new Set(expectedFiles);
  const allowedDirEntries = new Set([
    ...expectedFiles,
    ANDROID_STABLE_ASSET_NAMES.manifest,
    ANDROID_STABLE_ASSET_NAMES.checksums,
  ]);

  const actualEntries = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name);
  for (const name of actualEntries) {
    if (!allowedDirEntries.has(name)) {
      throw new Error(`Unexpected artifact file in directory: "${name}".`);
    }
  }

  const checksumPath = path.join(dir, ANDROID_STABLE_ASSET_NAMES.checksums);
  if (!fs.existsSync(checksumPath)) {
    throw new Error(`Missing checksum file: ${ANDROID_STABLE_ASSET_NAMES.checksums}`);
  }
  const checksumMap = new Map();
  for (const rawLine of fs.readFileSync(checksumPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(line);
    if (!match) {
      throw new Error(`Malformed line in ${ANDROID_STABLE_ASSET_NAMES.checksums}: "${line}".`);
    }
    const name = match[2];
    if (checksumMap.has(name)) {
      throw new Error(`Duplicate entry in ${ANDROID_STABLE_ASSET_NAMES.checksums}: "${name}".`);
    }
    if (!expectedFileSet.has(name)) {
      throw new Error(`Unexpected checksum entry in ${ANDROID_STABLE_ASSET_NAMES.checksums}: "${name}".`);
    }
    checksumMap.set(name, match[1].toLowerCase());
  }
  if (checksumMap.size !== expectedFileSet.size) {
    throw new Error(
      `Checksum file entry count mismatch: expected ${expectedFileSet.size}, got ${checksumMap.size}.`
    );
  }

  const verified = [];
  const verifiedByName = new Map();
  for (const filename of expectedFiles) {
    const fullPath = path.join(dir, filename);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Missing expected Android artifact: ${filename}`);
    }
    const sizeBytes = fs.statSync(fullPath).size;
    if (sizeBytes < 22) {
      throw new Error(`Android artifact "${filename}" is unexpectedly small (${sizeBytes} bytes).`);
    }
    const requiredEntries = requireAndroidEntries
      ? filename.toLowerCase().endsWith('.apk')
        ? ['AndroidManifest.xml']
        : ['base/manifest/AndroidManifest.xml', 'BundleConfig.pb']
      : [];
    verifyZipArchiveIntegrity(fullPath, { requiredEntries });

    const actualSha = sha256FileSync(fullPath);
    const expectedSha = checksumMap.get(filename);
    if (!expectedSha || expectedSha !== actualSha) {
      throw new Error(`SHA-256 mismatch for "${filename}".`);
    }
    const item = { filename, sizeBytes, sha256: actualSha };
    verified.push(item);
    verifiedByName.set(filename, item);
  }

  // Ensure versioned and alias binaries are byte-for-byte identical.
  if (buildType === 'both' || buildType === 'apk') {
    const vApk = verifiedByName.get(`SKILLIQ-Android-${version}-${versionCode}.apk`);
    const aApk = verifiedByName.get(ANDROID_STABLE_ASSET_NAMES.apk);
    if (vApk.sha256 !== aApk.sha256) {
      throw new Error('Versioned APK and alias SKILLIQ-Android.apk SHA-256 checksums do not match.');
    }
  }
  if (buildType === 'both' || buildType === 'aab') {
    const vAab = verifiedByName.get(`SKILLIQ-Android-${version}-${versionCode}.aab`);
    const aAab = verifiedByName.get(ANDROID_STABLE_ASSET_NAMES.aab);
    if (vAab.sha256 !== aAab.sha256) {
      throw new Error('Versioned AAB and alias SKILLIQ-Android.aab SHA-256 checksums do not match.');
    }
  }

  const manifestPath = path.join(dir, ANDROID_STABLE_ASSET_NAMES.manifest);
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Missing manifest file: ${ANDROID_STABLE_ASSET_NAMES.manifest}`);
  }
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    throw new Error(
      `Invalid JSON in ${ANDROID_STABLE_ASSET_NAMES.manifest}: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!manifest || typeof manifest !== 'object') {
    throw new Error(`Invalid manifest object in ${ANDROID_STABLE_ASSET_NAMES.manifest}.`);
  }
  if (manifest.schemaVersion !== 1) {
    throw new Error(`Unsupported manifest schemaVersion: ${manifest.schemaVersion}.`);
  }
  if (manifest.packageName !== packageName) {
    throw new Error(`Manifest packageName mismatch: got "${manifest.packageName}", expected "${packageName}".`);
  }
  if (manifest.version !== String(version)) {
    throw new Error(`Manifest version mismatch: got "${manifest.version}", expected "${version}".`);
  }
  if (Number(manifest.versionCode) !== Number(versionCode)) {
    throw new Error(`Manifest versionCode mismatch: got "${manifest.versionCode}", expected "${versionCode}".`);
  }
  if (releaseTag && manifest.releaseTag !== releaseTag) {
    throw new Error(`Manifest releaseTag mismatch: got "${manifest.releaseTag}", expected "${releaseTag}".`);
  }
  if (channel && manifest.channel !== channel) {
    throw new Error(`Manifest channel mismatch: got "${manifest.channel}", expected "${channel}".`);
  }
  if (commit) {
    if (!manifest.gitCommit || !COMMIT_SHA_RE.test(String(manifest.gitCommit))) {
      throw new Error(`Manifest is missing a valid gitCommit (expected "${commit}").`);
    }
    if (String(manifest.gitCommit).toLowerCase() !== String(commit).toLowerCase()) {
      throw new Error(`Manifest gitCommit mismatch: got "${manifest.gitCommit}", expected "${commit}".`);
    }
  }
  if (requireSigned) {
    if (manifest.signed !== true) {
      throw new Error('Manifest indicates artifacts are not signed with a production release keystore.');
    }
    const normalizedExpected = validateExpectedSignerSha256(expectedSignerSha256);
    const manifestSigner = normalizeSha256Fingerprint(manifest.signerSha256);
    if (!manifestSigner || manifestSigner !== normalizedExpected) {
      throw new Error(
        `Manifest signerSha256 mismatch: got "${manifest.signerSha256}", expected "${normalizedExpected}".`
      );
    }
  }

  if (!Array.isArray(manifest.assets) || manifest.assets.length !== expectedFileSet.size) {
    throw new Error(
      `Manifest assets count mismatch: expected ${expectedFileSet.size}, got ${Array.isArray(manifest.assets) ? manifest.assets.length : 'non-array'}.`
    );
  }
  const seenManifestAssets = new Set();
  for (const entry of manifest.assets) {
    const filename = String(entry?.filename || '');
    if (!expectedFileSet.has(filename)) {
      throw new Error(`Unexpected asset listed in manifest: "${filename}".`);
    }
    if (seenManifestAssets.has(filename)) {
      throw new Error(`Duplicate asset listed in manifest: "${filename}".`);
    }
    const actual = verifiedByName.get(filename);
    if (String(entry.sha256 || '').toLowerCase() !== actual.sha256) {
      throw new Error(`Manifest SHA-256 mismatch for "${filename}".`);
    }
    if (Number(entry.sizeBytes) !== actual.sizeBytes) {
      throw new Error(`Manifest sizeBytes mismatch for "${filename}".`);
    }
    seenManifestAssets.add(filename);
  }

  if (buildType === 'both' || buildType === 'apk') {
    if (manifest.targets?.apk?.filename !== ANDROID_STABLE_ASSET_NAMES.apk) {
      throw new Error('Manifest targets.apk does not reference SKILLIQ-Android.apk.');
    }
  }
  if (buildType === 'both' || buildType === 'aab') {
    if (manifest.targets?.aab?.filename !== ANDROID_STABLE_ASSET_NAMES.aab) {
      throw new Error('Manifest targets.aab does not reference SKILLIQ-Android.aab.');
    }
  }

  return { ok: true, buildType, verified, manifest };
}

export function hasInterpolatedGitRefInRunBlocks(raw) {
  const lines = String(raw || '').split(/\r?\n/);
  let inRunBlock = false;
  let runIndent = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    const indent = line.length - line.trimStart().length;
    if (inRunBlock) {
      if (trimmed && indent <= runIndent) {
        inRunBlock = false;
      } else if (/\$\{\{\s*github\.(ref|ref_name)\s*\}\}/.test(line)) {
        return true;
      }
    }
    if (!inRunBlock && /^\s*run:\s*/.test(line)) {
      if (/\$\{\{\s*github\.(ref|ref_name)\s*\}\}/.test(line)) {
        return true;
      }
      if (/^\s*run:\s*[|>][-+]?\s*$/.test(line)) {
        inRunBlock = true;
        runIndent = indent;
      }
    }
  }
  return false;
}

/**
 * Checks that a compiled Android JS/Hermes bundle (.hbc or .js) contains the
 * expected Firebase client configuration values without ever printing their values.
 * @param {{
 *   bundlePath: string,
 *   apiKey?: string,
 *   appId?: string,
 *   projectId?: string,
 * }} opts
 */
export function verifyAndroidBundleFirebaseConfig({
  bundlePath,
  apiKey = '',
  appId = '',
  projectId = 'skilliq1337school',
}) {
  const trimmedApiKey = String(apiKey || '').trim();
  const trimmedAppId = String(appId || '').trim();
  const trimmedProjectId = String(projectId || '').trim();

  const missingVars = [];
  if (!trimmedApiKey) missingVars.push('EXPO_PUBLIC_FIREBASE_API_KEY');
  if (!trimmedAppId) missingVars.push('EXPO_PUBLIC_FIREBASE_APP_ID');
  if (missingVars.length > 0) {
    throw new Error(
      `Missing required Android Firebase environment variable(s): ${missingVars.join(', ')}. Configure them as GitHub Actions Repository Variables (preferred for public Firebase client config) or Secrets.`
    );
  }
  if (!bundlePath || !fs.existsSync(bundlePath)) {
    throw new Error(`Android JS/Hermes bundle not found at: ${bundlePath || '(empty)'}`);
  }

  const buf = fs.readFileSync(bundlePath);
  const hasApiKey = buf.includes(Buffer.from(trimmedApiKey, 'utf8'));
  const hasAppId = buf.includes(Buffer.from(trimmedAppId, 'utf8'));
  const hasProjectId = trimmedProjectId
    ? buf.includes(Buffer.from(trimmedProjectId, 'utf8'))
    : true;

  const missingInBundle = [];
  if (!hasApiKey) missingInBundle.push('EXPO_PUBLIC_FIREBASE_API_KEY');
  if (!hasAppId) missingInBundle.push('EXPO_PUBLIC_FIREBASE_APP_ID');
  if (!hasProjectId) missingInBundle.push('EXPO_PUBLIC_FIREBASE_PROJECT_ID');

  if (missingInBundle.length > 0) {
    throw new Error(
      `Android JS/Hermes bundle is missing expected inlined Firebase configuration value(s): ${missingInBundle.join(', ')}. Ensure EXPO_PUBLIC_* values are read via static process.env.EXPO_PUBLIC_* expressions and injected before Metro bundling.`
    );
  }

  return {
    ok: true,
    bundlePath,
    bundleSizeBytes: buf.length,
    verifiedKeys: {
      EXPO_PUBLIC_FIREBASE_API_KEY: true,
      EXPO_PUBLIC_FIREBASE_APP_ID: true,
      EXPO_PUBLIC_FIREBASE_PROJECT_ID: hasProjectId,
    },
  };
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

/**
 * Validates .github/workflows/android-release.yml security and isolation invariants.
 * @param {{ rootDir?: string; workflowContent?: string }} [options]
 */
export function runVerifyAndroidWorkflow({ rootDir = process.cwd(), workflowContent } = {}) {
  let raw = workflowContent;
  if (typeof raw !== 'string') {
    const workflowPath = path.join(rootDir, '.github/workflows/android-release.yml');
    if (!fs.existsSync(workflowPath)) {
      throw new Error('Missing .github/workflows/android-release.yml');
    }
    raw = fs.readFileSync(workflowPath, 'utf8');
  }
  const publishJobBlock = extractWorkflowJobBlock(raw, 'publish-android-release');
  const updateAliasInputMatch = /update_alias:\s*\n(?:\s+[^\n]+\n){0,6}/.exec(raw);
  const updateAliasInputBlock = updateAliasInputMatch ? updateAliasInputMatch[0] : '';
  const publishInputMatch = /publish_release:\s*\n(?:\s+[^\n]+\n){0,6}/.exec(raw);
  const publishInputBlock = publishInputMatch ? publishInputMatch[0] : '';
  const aliasStepMatch = /Stage, verify, and promote rolling Android alias release[\s\S]*?(?=\n      - name:|\n  [A-Za-z0-9_-]+:|\s*$)/.exec(publishJobBlock);
  const aliasStepBlock = aliasStepMatch ? aliasStepMatch[0] : '';
  const unpinnedActions = getUnpinnedWorkflowActions(raw);

  const checks = [
    [raw.includes('android-v*.*.*'), 'android-release.yml must trigger on android-v*.*.* tags'],
    [raw.includes('group: android-release'), 'android-release.yml must use independent concurrency group'],
    [raw.includes('--latest=false'), 'android-release.yml must pass --latest=false to avoid overwriting Desktop latest release'],
    [raw.includes('android-latest'), 'android-release.yml must manage rolling android-latest alias'],
    [raw.includes('SKILLIQ-Android.apk'), 'android-release.yml must publish stable SKILLIQ-Android.apk alias'],
    [raw.includes('SKILLIQ-Android.aab'), 'android-release.yml must publish stable SKILLIQ-Android.aab alias'],
    [raw.includes('assembleRelease'), 'android-release.yml must build standalone APK via assembleRelease'],
    [raw.includes('bundleRelease'), 'android-release.yml must build Play Store AAB via bundleRelease'],
    [raw.includes('ORG_GRADLE_PROJECT_MYAPP_UPLOAD_STORE_PASSWORD'), 'android-release.yml must pass keystore password via env vars'],
    [raw.includes('Refusing to publish a debug-signed release'), 'android-release.yml must block publishing debug-signed releases'],
    [raw.includes('apksigner'), 'android-release.yml must verify APK signatures'],
    [raw.includes('jarsigner -verify'), 'android-release.yml must verify AAB signatures'],
    [raw.includes('verify-signatures'), 'android-release.yml must cross-verify APK/AAB signing identity and reject debug certs'],
    [raw.includes('--require-expected-sha256 true'), 'android-release.yml must require expected signing certificate SHA-256 fingerprint during signature verification'],
    [raw.includes('validate-cert-fingerprint'), 'android-release.yml must validate ANDROID_SIGNING_CERT_SHA256 before signing/publishing'],
    [raw.includes('vars.ANDROID_SIGNING_CERT_SHA256'), 'android-release.yml must support GitHub Environment Variable ANDROID_SIGNING_CERT_SHA256'],
    [!raw.includes('CHECK_SHA="$SIGNER_SHA256"'), 'android-release.yml must not fall back to self-trusting SIGNER_SHA256'],
    [!raw.includes('elif [ -n "$SIGNER_SHA256" ]'), 'android-release.yml must not fall back to self-trusting SIGNER_SHA256 when verifying artifacts'],
    [raw.includes('validate-publish-ref'), 'android-release.yml must restrict production publishing to main or matching android-v* tag'],
    [raw.includes('check-release-update'), 'android-release.yml must protect existing versioned releases from unsafe clobber/partial overwrites'],
    [
      hasWorkflowJobEnvironment(raw, 'build-android', 'android-production'),
      'android-release.yml signing job (build-android) must use protected android-production GitHub Environment',
    ],
    [
      hasWorkflowJobEnvironment(raw, 'publish-android-release', 'android-production'),
      'android-release.yml publish job (publish-android-release) must use protected android-production GitHub Environment',
    ],
    [
      /default:\s*false\b/.test(publishInputBlock),
      'android-release.yml publish_release input must default to false',
    ],
    [
      /default:\s*false\b/.test(updateAliasInputBlock) && !/default:\s*true\b/.test(updateAliasInputBlock),
      'android-release.yml update_alias input must default to false',
    ],
    [
      /^\s{4}if:\s*github\.event_name == 'workflow_dispatch' && inputs\.publish_release == true\s*$/m.test(publishJobBlock),
      'android-release.yml publish-android-release job must require manual workflow_dispatch with inputs.publish_release == true (no auto push publish)',
    ],
    [
      /^\s{8}if:\s*github\.event_name == 'workflow_dispatch' && inputs\.publish_release == true && inputs\.update_alias == true\s*$/m.test(aliasStepBlock),
      'android-release.yml alias promotion step must require manual workflow_dispatch with inputs.publish_release == true && inputs.update_alias == true',
    ],
    [raw.includes('vars.EXPO_PUBLIC_FIREBASE_API_KEY'), 'android-release.yml must prefer GitHub Actions Variable EXPO_PUBLIC_FIREBASE_API_KEY'],
    [raw.includes('vars.EXPO_PUBLIC_FIREBASE_APP_ID'), 'android-release.yml must prefer GitHub Actions Variable EXPO_PUBLIC_FIREBASE_APP_ID'],
    [raw.includes('verify-android-bundle-firebase'), 'android-release.yml must verify Firebase client env vars are inlined into the Android bundle'],
    [/expo(?:\/bin\/cli)?\s+export/.test(raw), 'android-release.yml must validate Android JS/Hermes bundle export'],
    [!raw.includes('>> apps/mobile/android/gradle.properties'), 'android-release.yml must not write plaintext secrets into gradle.properties'],
    [!/^\s*if:[^\n]*\bsecrets\./m.test(raw), 'android-release.yml must never reference secrets.* inside if: expressions'],
    [!/gh\s+release\s+(?:create|edit)[^\n]*--latest(?!=false)\b/.test(raw), 'android-release.yml must never mark an Android release as repository --latest'],
    [!hasInterpolatedGitRefInRunBlocks(raw), 'android-release.yml must pass github.ref/ref_name via env vars rather than interpolating into shell'],
    [
      unpinnedActions.length === 0,
      `android-release.yml must pin all third-party actions to full 40-char commit SHAs (unpinned: ${unpinnedActions.join(', ')})`,
    ],
  ];
  for (const [ok, msg] of checks) {
    if (!ok) throw new Error(msg);
  }
  return { ok: true, workflow: '.github/workflows/android-release.yml', checksPassed: checks.length };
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

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [command, ...rest] = process.argv.slice(2);
  const args = parseCliArgs(rest);
  try {
    if (command === 'verify-android-version') {
      console.log(
        JSON.stringify(
          runVerifyAndroidVersion({ rootDir: args.root || process.cwd(), tag: args.tag || '' }),
          null,
          2
        )
      );
    } else if (command === 'verify-android-workflow') {
      console.log(
        JSON.stringify(runVerifyAndroidWorkflow({ rootDir: args.root || process.cwd() }), null, 2)
      );
    } else if (command === 'validate-publish-ref') {
      console.log(
        JSON.stringify(
          validatePublishRef({
            eventName: args['event-name'] || '',
            ref: args.ref || '',
            refName: args['ref-name'] || '',
            expectedTag: args['expected-tag'] || '',
            publishRelease: args['publish-release'] === 'true',
          }),
          null,
          2
        )
      );
    } else if (command === 'validate-cert-fingerprint') {
      const normalized = validateExpectedSignerSha256(
        args.sha256 ?? process.env.EXPECTED_SIGNER_SHA256 ?? ''
      );
      console.log(JSON.stringify({ ok: true, signerSha256: normalized }, null, 2));
    } else if (command === 'verify-signatures') {
      const readOpt = (p) => (p && fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '');
      console.log(
        JSON.stringify(
          verifyProductionSigningIdentity({
            buildType: args['build-type'] || 'both',
            apkOutput: readOpt(args['apk-certs-file']),
            jarsignerExitCode: Number(args['jarsigner-exit'] ?? 0),
            jarsignerOutput: readOpt(args['jarsigner-file']),
            keytoolOutput: readOpt(args['keytool-file']),
            expectedSha256: args['expected-sha256'] ?? process.env.EXPECTED_SIGNER_SHA256 ?? '',
            requireExpectedSha256: args['require-expected-sha256'] === 'true',
          }),
          null,
          2
        )
      );
    } else if (command === 'check-release-update') {
      const existingRelease =
        args['existing-json-file'] && fs.existsSync(args['existing-json-file'])
          ? JSON.parse(fs.readFileSync(args['existing-json-file'], 'utf8'))
          : null;
      const existingManifest =
        args['existing-manifest-file'] && fs.existsSync(args['existing-manifest-file'])
          ? JSON.parse(fs.readFileSync(args['existing-manifest-file'], 'utf8'))
          : null;
      const incomingAssetChecksums = {};
      if (args['checksums-file'] && fs.existsSync(args['checksums-file'])) {
        for (const line of fs.readFileSync(args['checksums-file'], 'utf8').split(/\r?\n/)) {
          const match = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(line.trim());
          if (match) incomingAssetChecksums[match[2]] = match[1].toLowerCase();
        }
      }
      console.log(
        JSON.stringify(
          evaluateVersionReleaseUpdate({
            existingRelease,
            incomingBuildType: args['build-type'] || 'both',
            version: args.version,
            versionCode: args['version-code'],
            incomingAssetChecksums,
            existingManifest,
            expectedCommit: args.commit || '',
          }),
          null,
          2
        )
      );
    } else if (command === 'verify-uploaded-assets') {
      const remoteJson = JSON.parse(fs.readFileSync(args['remote-json-file'], 'utf8'));
      const manifestJson = JSON.parse(fs.readFileSync(args['manifest-file'], 'utf8'));
      const filterNames = args['names']
        ? new Set(String(args['names']).split(',').map((s) => s.trim()).filter(Boolean))
        : null;
      const expectedAssets = manifestJson.assets.filter(
        (a) => !filterNames || filterNames.has(a.filename)
      );
      if (args['dir']) {
        for (const extraName of [
          ANDROID_STABLE_ASSET_NAMES.manifest,
          ANDROID_STABLE_ASSET_NAMES.checksums,
        ]) {
          if (!filterNames || filterNames.has(extraName)) {
            const p = path.join(args['dir'], extraName);
            if (fs.existsSync(p)) {
              expectedAssets.push({
                filename: extraName,
                sizeBytes: fs.statSync(p).size,
                sha256: sha256FileSync(p),
              });
            }
          }
        }
      }
      console.log(
        JSON.stringify(
          verifyUploadedReleaseAssets({
            uploadedAssets: Array.isArray(remoteJson.assets) ? remoteJson.assets : [],
            expectedAssets,
          }),
          null,
          2
        )
      );
    } else if (command === 'plan-alias-promotion') {
      const existingRelease =
        args['existing-json-file'] && fs.existsSync(args['existing-json-file'])
          ? JSON.parse(fs.readFileSync(args['existing-json-file'], 'utf8'))
          : null;
      console.log(
        JSON.stringify(
          planAliasPromotion({
            existingRelease,
            channel: args.channel || 'latest',
          }),
          null,
          2
        )
      );
    } else if (command === 'generate-android-manifest') {
      console.log(
        JSON.stringify(
          runGenerateAndroidManifest({
            dir: args.dir,
            version: args.version,
            versionCode: args['version-code'],
            gitTag: args.tag,
            channel: args.channel || 'latest',
            commit: args.commit || '',
            signed: args.signed === 'true',
            signerSha256: args['signer-sha256'] || '',
            repository: args.repository || ANDROID_RELEASE_REPOSITORY,
          }),
          null,
          2
        )
      );
    } else if (command === 'verify-android-artifacts') {
      console.log(
        JSON.stringify(
          runVerifyAndroidArtifacts({
            dir: args.dir,
            buildType: args['build-type'] || 'both',
            version: args.version,
            versionCode: args['version-code'],
            packageName: args['package-name'] || ANDROID_PACKAGE_NAME,
            releaseTag: args.tag || '',
            channel: args.channel || '',
            commit: args.commit || '',
            requireSigned: args['require-signed'] === 'true',
            expectedSignerSha256:
              args['expected-signer-sha256'] ?? process.env.EXPECTED_SIGNER_SHA256 ?? '',
            requireAndroidEntries: args['require-android-entries'] === 'true',
          }),
          null,
          2
        )
      );
    } else if (command === 'verify-android-bundle-firebase') {
      console.log(
        JSON.stringify(
          verifyAndroidBundleFirebaseConfig({
            bundlePath: args.bundle || '',
            apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || '',
            appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '',
            projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'skilliq1337school',
          }),
          null,
          2
        )
      );
    } else {
      console.error(
        'Usage: android-release-tools.mjs <verify-android-version|verify-android-workflow|validate-publish-ref|validate-cert-fingerprint|verify-signatures|check-release-update|verify-uploaded-assets|plan-alias-promotion|generate-android-manifest|verify-android-artifacts|verify-android-bundle-firebase> [options]'
      );
      process.exit(1);
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
