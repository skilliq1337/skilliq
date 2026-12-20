import fs from 'node:fs';
import http from 'node:http';
import type net from 'node:net';
import path from 'node:path';

export const PACKAGED_LOOPBACK_PORT = 28473;

export interface LoopbackAssetServerOptions {
  distDir: string;
  csp?: string;
  port?: number;
}

export interface LoopbackAssetServerInstance {
  host: '127.0.0.1';
  port: number;
  origin: string;
  close: () => Promise<void>;
}

export function formatLoopbackStartupError(port: number, err: unknown): Error {
  const nodeErr = err as NodeJS.ErrnoException | undefined;
  const code = nodeErr?.code || '';
  if (code === 'EADDRINUSE') {
    return new Error(
      `Loopback port 127.0.0.1:${port} is already in use by another process. Close the conflicting application and relaunch SKILLIQ Desktop (silent port fallback is disabled to preserve persistent local storage).`
    );
  }
  if (code === 'EACCES') {
    return new Error(
      `Permission denied while binding loopback port 127.0.0.1:${port}.`
    );
  }
  return err instanceof Error ? err : new Error(String(err || 'Unable to start loopback server'));
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const BLOCKED_INTERNAL_PATHS = new Set(['/desktop-runtime.json']);

export function getMimeTypeForPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

export function isValidLoopbackHostHeader(
  hostHeader: string | undefined,
  expectedPort: number
): boolean {
  if (typeof hostHeader !== 'string' || !hostHeader) {
    return false;
  }
  return hostHeader.trim() === `127.0.0.1:${expectedPort}`;
}

export function isAllowedLoopbackBrowserRequest(
  headers: http.IncomingHttpHeaders,
  expectedOrigin: string
): boolean {
  const originHeader = typeof headers.origin === 'string' ? headers.origin.trim() : '';
  if (originHeader && originHeader !== expectedOrigin) {
    return false;
  }

  const secFetchSite =
    typeof headers['sec-fetch-site'] === 'string'
      ? headers['sec-fetch-site'].trim().toLowerCase()
      : '';
  if (secFetchSite && secFetchSite !== 'none' && secFetchSite !== 'same-origin') {
    return false;
  }

  return true;
}

export type ResolvedLoopbackPath =
  | { ok: true; filePath: string; isHtmlFallback: boolean }
  | { ok: false; status: 400 | 403 | 404; reason: string };

/**
 * Safely normalizes and resolves an incoming HTTP request path strictly within `realDistDir`.
 * Rejects traversal (`..`, encoded `%2e%2e`, backslashes), null bytes, hidden dotfiles,
 * internal config files, and symlink escapes outside `realDistDir`.
 */
export function resolveLoopbackAssetPath(
  realDistDir: string,
  rawRequestUrl: string | undefined
): ResolvedLoopbackPath {
  if (typeof rawRequestUrl !== 'string' || !rawRequestUrl.startsWith('/')) {
    return { ok: false, status: 400, reason: 'Malformed request path' };
  }
  if (rawRequestUrl.includes('\0') || rawRequestUrl.includes('\\')) {
    return { ok: false, status: 403, reason: 'Blocked invalid path characters' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawRequestUrl, 'http://127.0.0.1');
  } catch {
    return { ok: false, status: 400, reason: 'Invalid request URL' };
  }

  const rawPathname = parsed.pathname;
  if (/%5c/i.test(rawPathname) || /%2e/i.test(rawPathname) || rawPathname.includes('..')) {
    return { ok: false, status: 403, reason: 'Path traversal sequence rejected' };
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(rawPathname);
  } catch {
    return { ok: false, status: 400, reason: 'Malformed URL encoding' };
  }

  if (decodedPath.includes('\0') || decodedPath.includes('\\') || decodedPath.includes('..')) {
    return { ok: false, status: 403, reason: 'Path traversal sequence rejected' };
  }

  const normalizedPosix = path.posix.normalize(decodedPath);
  if (!normalizedPosix.startsWith('/')) {
    return { ok: false, status: 403, reason: 'Path escapes root directory' };
  }

  const segments = normalizedPosix.split('/').filter(Boolean);
  if (segments.some((seg) => seg === '.' || seg === '..' || seg.startsWith('.'))) {
    return { ok: false, status: 403, reason: 'Hidden or traversal path segment blocked' };
  }

  const lowerPosix = normalizedPosix.toLowerCase();
  if (BLOCKED_INTERNAL_PATHS.has(lowerPosix)) {
    return { ok: false, status: 404, reason: 'Internal metadata file not exposed' };
  }

  if (lowerPosix === '/api' || lowerPosix.startsWith('/api/')) {
    return { ok: false, status: 404, reason: 'API routes are not served by local loopback asset server' };
  }

  const indexPath = path.join(realDistDir, 'index.html');
  const distPrefix = realDistDir.endsWith(path.sep) ? realDistDir : realDistDir + path.sep;

  const isInsideDist = (candidateRealPath: string): boolean => {
    return candidateRealPath === realDistDir || candidateRealPath.startsWith(distPrefix);
  };

  if (normalizedPosix === '/') {
    try {
      const realIndex = fs.realpathSync(indexPath);
      if (!isInsideDist(realIndex) || !fs.statSync(realIndex).isFile()) {
        return { ok: false, status: 404, reason: 'Application entry document missing' };
      }
      return { ok: true, filePath: realIndex, isHtmlFallback: false };
    } catch {
      return { ok: false, status: 404, reason: 'Application entry document missing' };
    }
  }

  const relativeTarget = segments.join(path.sep);
  const candidatePath = path.resolve(realDistDir, relativeTarget);
  if (!isInsideDist(candidatePath)) {
    return { ok: false, status: 403, reason: 'Path escapes packaged dist directory' };
  }

  try {
    const realTarget = fs.realpathSync(candidatePath);
    if (!isInsideDist(realTarget)) {
      return { ok: false, status: 403, reason: 'Symlink target outside packaged dist directory' };
    }
    const stat = fs.statSync(realTarget);
    if (stat.isFile()) {
      return { ok: true, filePath: realTarget, isHtmlFallback: false };
    }
  } catch {
    // Fall through to check SPA HTML fallback rules
  }

  const ext = path.posix.extname(normalizedPosix);
  if (!ext && !normalizedPosix.startsWith('/assets/')) {
    try {
      const realIndex = fs.realpathSync(indexPath);
      if (isInsideDist(realIndex) && fs.statSync(realIndex).isFile()) {
        return { ok: true, filePath: realIndex, isHtmlFallback: true };
      }
    } catch {
      return { ok: false, status: 404, reason: 'Application entry document missing' };
    }
  }

  return { ok: false, status: 404, reason: 'Asset not found' };
}

function sendTextError(res: http.ServerResponse, status: number, message: string): void {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.end(message);
}

/**
 * Starts a read-only local HTTP server bound exclusively to 127.0.0.1
 * to serve packaged Electron frontend assets from `distDir`.
 * Defaults to the stable documented `PACKAGED_LOOPBACK_PORT` (`28473`) and never
 * silently falls back to a random port on conflict.
 */
export async function startLoopbackAssetServer(
  options: LoopbackAssetServerOptions
): Promise<LoopbackAssetServerInstance> {
  const resolvedInputDir = path.resolve(options.distDir);
  if (!fs.existsSync(resolvedInputDir)) {
    throw new Error(`Packaged dist directory does not exist: ${resolvedInputDir}`);
  }
  const realDistDir = fs.realpathSync(resolvedInputDir);
  if (!fs.statSync(realDistDir).isDirectory()) {
    throw new Error(`Packaged dist path is not a directory: ${realDistDir}`);
  }
  const entryHtmlPath = path.join(realDistDir, 'index.html');
  if (!fs.existsSync(entryHtmlPath) || !fs.statSync(entryHtmlPath).isFile()) {
    throw new Error(`Packaged entry HTML not found: ${entryHtmlPath}`);
  }

  const requestedPort = options.port ?? PACKAGED_LOOPBACK_PORT;
  if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) {
    throw new Error(`Invalid loopback server port: ${requestedPort}`);
  }
  const sockets = new Set<net.Socket>();
  let assignedPort = 0;
  let origin = '';

  const server = http.createServer((req, res) => {
    const method = (req.method || '').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      sendTextError(res, 405, 'Method Not Allowed');
      return;
    }

    if (!isValidLoopbackHostHeader(req.headers.host, assignedPort)) {
      sendTextError(res, 403, 'Invalid Host header');
      return;
    }

    if (!isAllowedLoopbackBrowserRequest(req.headers, origin)) {
      sendTextError(res, 403, 'Cross-origin request blocked');
      return;
    }

    const resolved = resolveLoopbackAssetPath(realDistDir, req.url);
    if (!resolved.ok) {
      sendTextError(res, resolved.status, resolved.reason);
      return;
    }

    let content: Buffer;
    try {
      content = fs.readFileSync(resolved.filePath);
    } catch {
      sendTextError(res, 404, 'Unable to read asset');
      return;
    }

    const mimeType = getMimeTypeForPath(resolved.filePath);
    const isHtml = mimeType.startsWith('text/html');
    const isServiceWorker = path.basename(resolved.filePath) === 'sw.js';
    const isHashedAsset = resolved.filePath.startsWith(path.join(realDistDir, 'assets') + path.sep);

    res.statusCode = 200;
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Length', String(content.byteLength));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Cache-Control',
      isHtml
        ? 'no-store'
        : isServiceWorker
        ? 'no-cache'
        : isHashedAsset
        ? 'private, max-age=31536000, immutable'
        : 'private, max-age=3600'
    );
    if (isHtml && options.csp) {
      res.setHeader('Content-Security-Policy', options.csp);
    }

    if (method === 'HEAD') {
      res.end();
      return;
    }
    res.end(content);
  });

  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => {
      sockets.delete(socket);
    });
  });

  await new Promise<void>((resolve, reject) => {
    const onStartupError = (err: Error) => {
      server.removeListener('listening', onListening);
      reject(formatLoopbackStartupError(requestedPort, err));
    };
    const onListening = () => {
      server.removeListener('error', onStartupError);
      const addr = server.address();
      if (
        !addr ||
        typeof addr === 'string' ||
        addr.address !== '127.0.0.1' ||
        addr.port < 1 ||
        addr.port > 65535 ||
        (requestedPort !== 0 && addr.port !== requestedPort)
      ) {
        server.close(() => {
          reject(
            new Error(
              `Loopback server failed to bind exclusively to 127.0.0.1:${requestedPort}`
            )
          );
        });
        return;
      }
      assignedPort = addr.port;
      origin = `http://127.0.0.1:${assignedPort}`;
      resolve();
    };

    server.once('error', onStartupError);
    server.once('listening', onListening);
    server.listen(requestedPort, '127.0.0.1');
  });

  let closePromise: Promise<void> | null = null;
  const close = () => {
    if (closePromise) return closePromise;
    closePromise = new Promise<void>((resolve) => {
      for (const socket of sockets) {
        socket.destroy();
      }
      sockets.clear();
      server.closeIdleConnections?.();
      server.close(() => {
        resolve();
      });
    });
    return closePromise;
  };

  return {
    host: '127.0.0.1',
    port: assignedPort,
    origin,
    close,
  };
}
