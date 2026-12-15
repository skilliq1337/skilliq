import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

export type InstallerVerifyResult =
  | { ok: true; resolvedPath: string; actualSha256: string }
  | { ok: false; reason: string };

/**
 * Verifies that a downloaded installer path resides strictly inside the allowed
 * downloads directory (preventing path traversal or symlink escape) and matches
 * its expected SHA-256 digest on disk immediately before execution.
 */
export function verifyInstallerFileOnDisk(
  installerPath: string,
  allowedDownloadsDir: string,
  expectedSha256: string
): InstallerVerifyResult {
  if (typeof installerPath !== 'string' || !installerPath.trim() || installerPath.includes('\0')) {
    return { ok: false, reason: 'Missing or invalid installer file path.' };
  }
  if (typeof allowedDownloadsDir !== 'string' || !allowedDownloadsDir.trim()) {
    return { ok: false, reason: 'Missing downloads directory boundary.' };
  }
  if (typeof expectedSha256 !== 'string' || !SHA256_HEX_RE.test(expectedSha256.trim())) {
    return { ok: false, reason: 'Missing or invalid expected SHA-256 checksum.' };
  }

  const baseDir = path.resolve(allowedDownloadsDir);
  const candidatePath = path.resolve(installerPath);
  const boundaryPrefix = baseDir.endsWith(path.sep) ? baseDir : `${baseDir}${path.sep}`;
  if (!candidatePath.startsWith(boundaryPrefix)) {
    return { ok: false, reason: 'Installer path is outside the authorized downloads directory.' };
  }

  let realBase: string;
  let realTarget: string;
  try {
    realBase = fs.realpathSync(baseDir);
    realTarget = fs.realpathSync(candidatePath);
  } catch {
    return { ok: false, reason: 'Installer file no longer exists on disk.' };
  }

  const realBoundaryPrefix = realBase.endsWith(path.sep) ? realBase : `${realBase}${path.sep}`;
  if (!realTarget.startsWith(realBoundaryPrefix)) {
    return { ok: false, reason: 'Installer file resolves outside the authorized downloads directory.' };
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(realTarget);
  } catch {
    return { ok: false, reason: 'Unable to inspect installer file metadata.' };
  }
  if (!stat.isFile() || stat.size <= 0) {
    return { ok: false, reason: 'Installer target is not a valid non-empty file.' };
  }

  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(realTarget, 'r');
  try {
    const buffer = Buffer.allocUnsafe(64 * 1024);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }

  const actualSha256 = hash.digest('hex').toLowerCase();
  if (actualSha256 !== expectedSha256.trim().toLowerCase()) {
    return {
      ok: false,
      reason: 'Installer integrity checksum mismatch detected prior to launch.',
    };
  }

  return { ok: true, resolvedPath: realTarget, actualSha256 };
}
