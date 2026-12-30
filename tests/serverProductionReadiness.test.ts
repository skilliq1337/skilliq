import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { evaluateApiCors } from '../src/shared/cors.ts';

type MockFirestoreProbeMode = 'ready' | 'credentials_missing';

const firebaseAdminMockState = vi.hoisted(() => ({
  apps: [] as Array<{ name: string; options: Record<string, unknown> }>,
  probeMode: 'ready' as MockFirestoreProbeMode,
  healthGetCount: 0,
}));

vi.mock('firebase-admin/app', () => ({
  cert: vi.fn((account: Record<string, unknown>) => ({ type: 'service_account', ...account })),
  getApps: vi.fn(() => firebaseAdminMockState.apps),
  getApp: vi.fn(() => {
    if (firebaseAdminMockState.apps.length === 0) {
      throw new Error('No Firebase app initialized');
    }
    return firebaseAdminMockState.apps[0];
  }),
  initializeApp: vi.fn((options: Record<string, unknown> = {}) => {
    const app = { name: '[DEFAULT]', options };
    firebaseAdminMockState.apps.push(app);
    return app;
  }),
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    verifyIdToken: vi.fn(async () => ({ uid: 'mock-user', email_verified: true })),
    getUser: vi.fn(async (uid: string) => ({ uid, email: 'student@example.com' })),
    setCustomUserClaims: vi.fn(async () => undefined),
  })),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: (collectionName: string) => ({
      doc: (docId: string) => ({
        get: async () => {
          if (collectionName === 'platformSettings' && docId === 'global') {
            firebaseAdminMockState.healthGetCount += 1;
            if (firebaseAdminMockState.probeMode === 'credentials_missing') {
              throw new Error('Could not load the default credentials.');
            }
          }
          return { exists: false, data: () => undefined };
        },
        set: async () => undefined,
      }),
    }),
    runTransaction: async (
      fn: (tx: {
        get: () => Promise<{ exists: boolean; data: () => undefined }>;
        set: () => void;
      }) => Promise<unknown>
    ) =>
      fn({
        get: async () => ({ exists: false, data: () => undefined }),
        set: () => undefined,
      }),
    terminate: async () => undefined,
  })),
}));

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');
}

async function invokeHandler(
  handler: (req: never, res: never) => unknown,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';
    url: string;
    headers?: Record<string, string>;
    body?: Record<string, unknown>;
  }
): Promise<{ statusCode: number; body: string; headers: Record<string, string> }> {
  const payloadBuf = options.body ? Buffer.from(JSON.stringify(options.body), 'utf8') : null;
  const reqStream = payloadBuf
    ? Readable.from([payloadBuf])
    : new Readable({
        read() {
          this.push(null);
        },
      });

  const mockSocket = Object.assign(new PassThrough(), { remoteAddress: '127.0.0.1' });

  const req = Object.assign(reqStream, {
    url: options.url,
    originalUrl: options.url,
    method: options.method || 'GET',
    headers: {
      host: 'skilliq-1337.vercel.app',
      ...(payloadBuf
        ? {
            'content-type': 'application/json',
            'content-length': String(payloadBuf.length),
          }
        : {}),
      ...(options.headers || {}),
    },
    socket: mockSocket,
  });

  const resHeaders: Record<string, string> = {};
  const chunks: Buffer[] = [];
  const emitter = new EventEmitter();

  return await new Promise<{ statusCode: number; body: string; headers: Record<string, string> }>(
    (resolve, reject) => {
      const res = Object.assign(emitter, {
        statusCode: 200,
        headersSent: false,
        writableEnded: false,
        setHeader(k: string, v: string | number | string[]) {
          resHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(',') : String(v);
        },
        getHeader(k: string) {
          return resHeaders[k.toLowerCase()];
        },
        removeHeader(k: string) {
          delete resHeaders[k.toLowerCase()];
        },
        writeHead(code: number, hdrs?: Record<string, string | number | string[]>) {
          res.statusCode = code;
          res.headersSent = true;
          if (hdrs) {
            for (const [k, v] of Object.entries(hdrs)) {
              res.setHeader(k, v);
            }
          }
          return res;
        },
        write(chunk: Buffer | string) {
          res.headersSent = true;
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          return true;
        },
        end(chunk?: Buffer | string) {
          if (res.writableEnded) {
            return res;
          }
          if (chunk) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          res.headersSent = true;
          res.writableEnded = true;
          const result = {
            statusCode: res.statusCode,
            body: Buffer.concat(chunks).toString('utf8'),
            headers: resHeaders,
          };
          emitter.emit('finish');
          reqStream.destroy();
          mockSocket.destroy();
          resolve(result);
          return res;
        },
      });

      try {
        const maybePromise = handler(req as never, res as never);
        if (maybePromise && typeof (maybePromise as Promise<unknown>).catch === 'function') {
          (maybePromise as Promise<unknown>).catch((err) => {
            reqStream.destroy();
            mockSocket.destroy();
            reject(err);
          });
        }
      } catch (err) {
        reqStream.destroy();
        mockSocket.destroy();
        reject(err);
      }
    }
  );
}

describe('Express Backend Production Readiness', () => {
  beforeEach(() => {
    firebaseAdminMockState.probeMode = 'ready';
    firebaseAdminMockState.healthGetCount = 0;
  });

  afterEach(() => {
    vi.clearAllMocks();
  });
  it('uses native Node 22 start command without devDependencies in package.json', () => {
    const pkg = JSON.parse(readRepoFile('package.json')) as {
      type?: string;
      engines?: { node?: string };
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      overrides?: Record<string, string>;
    };

    expect(pkg.type).toBe('module');
    expect(pkg.engines?.node).toBe('>=22.18.0');
    expect(pkg.scripts?.start).toBe('node server.ts');
    expect(pkg.scripts?.dev).toBe('tsx server.ts');
    expect(pkg.scripts?.['build:server']).toContain('esbuild server.ts');

    // Runtime dependencies used by server.ts in NODE_ENV=production must stay in dependencies
    expect(pkg.dependencies?.express).toBeTruthy();
    expect(pkg.dependencies?.['firebase-admin']).toBeTruthy();
    expect(pkg.dependencies?.dotenv).toBeTruthy();

    // Prevent firebase-admin transitive jwks-rsa/jose from triggering ERR_REQUIRE_ESM on Vercel Node runtimes
    expect(pkg.overrides?.['jwks-rsa']).toBe('3.2.2');
    expect(pkg.overrides?.jose).toBe('4.15.9');

    // Heavy desktop/build tools must not be required at backend production runtime
    expect(pkg.dependencies?.electron).toBeUndefined();
    expect(pkg.dependencies?.['electron-builder']).toBeUndefined();
    expect(pkg.dependencies?.tsx).toBeUndefined();
  });

  it('configures server.ts cleanly for API-only production hosting, proxy headers, and health checks', () => {
    const serverSource = readRepoFile('server.ts');

    // Reverse proxy & header hardening
    expect(serverSource).toContain("app.set('trust proxy', 1)");
    expect(serverSource).toContain("app.disable('x-powered-by')");

    // Flexible Firebase Admin credential & database loading (ADC + Service Account JSON/Base64)
    expect(serverSource).toContain('FIREBASE_SERVICE_ACCOUNT_JSON');
    expect(serverSource).toContain('FIREBASE_SERVICE_ACCOUNT_BASE64');
    expect(serverSource).toContain('GOOGLE_APPLICATION_CREDENTIALS');
    expect(serverSource).toContain('FIREBASE_DATABASE_ID');

    // Health and readiness probes
    expect(serverSource).toContain("app.get('/healthz'");
    expect(serverSource).toContain("app.get('/api/health'");
    expect(serverSource).toContain("app.get('/api/health/ready'");
    expect(serverSource).toContain('probeFirestoreHealth');

    // Desktop-first API-only and Vercel serverless modes do not assume Vite dist/index.html is built
    expect(serverSource).toContain('SERVE_WEB_APP');
    expect(serverSource).toContain("'api-only'");
    expect(serverSource).toContain("'vercel-serverless'");

    // Graceful shutdown, proxy keep-alive tuning, and JSON error handling on cloud container signals
    expect(serverSource).toContain("process.once('SIGTERM'");
    expect(serverSource).toContain("process.once('SIGINT'");
    expect(serverSource).toContain('httpServer.keepAliveTimeout = 65_000');
    expect(serverSource).toContain('sessionSecretConfigured');
    expect(serverSource).toContain("res.status(400).json({ error: 'Invalid JSON request body' })");
    expect(serverSource).toContain("res.status(500).json({ error: 'Internal server error' })");

    // Never imports electron runtime or top-level vite in production paths
    expect(serverSource).not.toMatch(/from ['"]electron['"]/);
    expect(serverSource).not.toMatch(/^import .* from ['"]vite['"]/m);
  });

  it('executes all Firestore transaction reads before writes in complete-lesson', () => {
    const serverSource = readRepoFile('server.ts');
    const txStart = serverSource.indexOf("app.post(\n    '/api/learning/complete-lesson'");
    const syncStart = serverSource.indexOf("app.post(\n    '/api/learning/sync-progress'");
    expect(txStart).toBeGreaterThan(-1);
    expect(syncStart).toBeGreaterThan(txStart);

    const completeLessonSection = serverSource.slice(txStart, syncStart);
    const runTxIdx = completeLessonSection.indexOf('adminDb.runTransaction');
    const txBlock = completeLessonSection.slice(runTxIdx);

    const lastTxGet = txBlock.lastIndexOf('tx.get(');
    const firstTxSet = txBlock.indexOf('tx.set(');
    expect(lastTxGet).toBeGreaterThan(-1);
    expect(firstTxSet).toBeGreaterThan(lastTxGet);
  });

  it('supports Electron loopback, Vercel same-origin proxy headers, and explicit CORS_ALLOWED_ORIGINS without wildcards', () => {
    const desktopOrigin = evaluateApiCors({
      originHeader: 'http://127.0.0.1:28473',
      hostHeader: 'api.example.com',
      method: 'POST',
      isDev: false,
      appUrl: '',
      extraAllowedOrigins: '',
    });
    expect(desktopOrigin.allowed).toBe(true);
    expect(desktopOrigin.allowOriginHeader).toBe('http://127.0.0.1:28473');

    // Vercel same-origin rewrite preserving X-Forwarded-Host / multi-value X-Forwarded-Proto
    const proxiedWithForwardedHost = evaluateApiCors({
      originHeader: 'https://web-preview.example',
      hostHeader: 'cloud-run-backend.example',
      forwardedHostHeader: 'web-preview.example',
      forwardedProtoHeader: 'https, http',
      method: 'POST',
      isDev: false,
      appUrl: '',
      extraAllowedOrigins: '',
    });
    expect(proxiedWithForwardedHost.allowed).toBe(true);
    expect(proxiedWithForwardedHost.allowOriginHeader).toBe('https://web-preview.example');

    // Vercel external rewrite overwriting Host/X-Forwarded-Host works via CORS_ALLOWED_ORIGINS
    const proxiedWithAllowlist = evaluateApiCors({
      originHeader: 'https://web-preview.example',
      hostHeader: 'cloud-run-backend.example',
      forwardedHostHeader: 'cloud-run-backend.example',
      forwardedProtoHeader: 'https',
      method: 'POST',
      isDev: false,
      appUrl: '',
      extraAllowedOrigins: 'https://web-preview.example',
    });
    expect(proxiedWithAllowlist.allowed).toBe(true);
    expect(proxiedWithAllowlist.allowOriginHeader).toBe('https://web-preview.example');

    const nativeMainProcessFetch = evaluateApiCors({
      originHeader: undefined,
      hostHeader: 'api.example.com',
      method: 'POST',
      isDev: false,
      appUrl: '',
      extraAllowedOrigins: '',
    });
    expect(nativeMainProcessFetch.allowed).toBe(true);

    const untrustedBrowserOrigin = evaluateApiCors({
      originHeader: 'https://evil-attacker.example',
      hostHeader: 'api.example.com',
      method: 'POST',
      isDev: false,
      appUrl: '',
      extraAllowedOrigins: '',
    });
    expect(untrustedBrowserOrigin.allowed).toBe(false);
  });

  it('enforces secret-free Vercel configuration, gitignore hygiene, and serverless error isolation without Docker/Render dependencies', () => {
    const gitignore = readRepoFile('.gitignore');
    expect(gitignore).toContain('node_modules/');
    expect(gitignore).toContain('dist/');
    expect(gitignore).toContain('dist-server/');
    expect(gitignore).toContain('.env*');
    expect(gitignore).toContain('!.env.example');
    expect(gitignore).toContain('*.p12');
    expect(gitignore).toContain('*.pfx');
    expect(gitignore).toContain('*.key');
    expect(gitignore).toContain('*.pem');

    const vercelJsonRaw = readRepoFile('vercel.json');
    expect(vercelJsonRaw).not.toMatch(/AIza[0-9A-Za-z_-]{20,}/);
    expect(vercelJsonRaw).not.toContain('BEGIN PRIVATE KEY');
    expect(vercelJsonRaw).not.toContain('GOCSPX-');

    const vercelConfig = JSON.parse(vercelJsonRaw) as {
      headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };
    const securityHeaderKeys = (vercelConfig.headers || [])
      .flatMap((rule) => rule.headers.map((h) => h.key));
    expect(securityHeaderKeys).toContain('X-Content-Type-Options');
    expect(securityHeaderKeys).toContain('Referrer-Policy');
    expect(securityHeaderKeys).toContain('Permissions-Policy');

    const apiIndexSource = readRepoFile('api/index.mjs');
    expect(apiIndexSource).toContain("stage = 'import_server'");
    expect(apiIndexSource).toContain("stage = 'resolve_export'");
    expect(apiIndexSource).toContain("stage = 'create_app'");
    expect(apiIndexSource).toContain('cachedAppPromise = null');
    expect(apiIndexSource).toContain("res.off('finish', onComplete)");
    expect(apiIndexSource).toContain("res.off('close', onComplete)");
    expect(apiIndexSource).toContain("res.off('error', onError)");
    expect(apiIndexSource).not.toMatch(/from ['"]electron['"]/);
    expect(apiIndexSource).not.toMatch(/from ['"]vite['"]/);
  });

  it('documents server-only secrets safely in .env.example without VITE_ leaks', () => {
    const envExample = readRepoFile('.env.example');
    const entries = new Map<string, string>();
    for (const rawLine of envExample.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      entries.set(key, val);
    }

    const requiredKeys = [
      'SERVE_WEB_APP',
      'FIREBASE_PROJECT_ID',
      'FIREBASE_SERVICE_ACCOUNT_JSON',
      'FIREBASE_SERVICE_ACCOUNT_BASE64',
      'GOOGLE_APPLICATION_CREDENTIALS',
      'YOUTUBE_API_KEY',
      'GOOGLE_OAUTH_CLIENT_ID',
      'GOOGLE_OAUTH_CLIENT_SECRET',
      'DESKTOP_GOOGLE_OAUTH_CLIENT_ID',
      'DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET',
      'SESSION_SECRET',
      'ADMIN_EMAIL',
    ];
    for (const key of requiredKeys) {
      expect(entries.has(key), `Missing ${key} in .env.example`).toBe(true);
    }

    const secretKeys = [
      'FIREBASE_SERVICE_ACCOUNT_JSON',
      'FIREBASE_SERVICE_ACCOUNT_BASE64',
      'GOOGLE_APPLICATION_CREDENTIALS',
      'YOUTUBE_API_KEY',
      'GOOGLE_OAUTH_CLIENT_ID',
      'GOOGLE_OAUTH_CLIENT_SECRET',
      'DESKTOP_GOOGLE_OAUTH_CLIENT_ID',
      'DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET',
      'SESSION_SECRET',
    ];
    for (const key of secretKeys) {
      expect(entries.get(key), `${key} must be empty in .env.example`).toBe('');
    }

    expect(envExample).not.toContain('VITE_YOUTUBE_API_KEY');
    expect(envExample).not.toContain('VITE_GOOGLE_OAUTH_CLIENT_SECRET');
    expect(envExample).not.toContain('VITE_DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET');
    expect(envExample).not.toContain('VITE_FIREBASE_SERVICE_ACCOUNT');
    expect(envExample).not.toContain('VITE_SESSION_SECRET');
  });

  it('configures Vercel unified Web + Express serverless backend safely in vercel.json and api/index.mjs', async () => {
    const pkg = JSON.parse(readRepoFile('package.json')) as {
      scripts?: Record<string, string>;
    };
    expect(pkg.scripts?.['build:vercel']).toBe('npm run build && npm run build:server');

    const vercelJsonRaw = readRepoFile('vercel.json');
    const vercelConfig = JSON.parse(vercelJsonRaw) as {
      framework?: string;
      installCommand?: string;
      buildCommand?: string;
      outputDirectory?: string;
      functions?: Record<string, { maxDuration?: number; includeFiles?: string | string[] }>;
      rewrites?: Array<{ source: string; destination: string }>;
      headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };

    expect(vercelConfig.framework).toBe('vite');
    expect(vercelConfig.installCommand).toBe('bun install --linker=hoisted');
    expect(vercelConfig.buildCommand).toBe('npm run build:vercel');
    expect(vercelConfig.outputDirectory).toBe('dist');
    expect(vercelConfig.functions?.['api/index.mjs']?.maxDuration).toBeGreaterThanOrEqual(10);
    expect(vercelConfig.functions?.['api/index.mjs']?.includeFiles).toBe('dist-server/**');

    const rewrites = vercelConfig.rewrites || [];
    expect(rewrites).toContainEqual({ source: '/api', destination: '/api/index' });
    expect(rewrites).toContainEqual({ source: '/api/(.*)', destination: '/api/index' });
    expect(rewrites).toContainEqual({ source: '/healthz', destination: '/api/index' });
    expect(rewrites).toContainEqual({ source: '/downloads/(.*)', destination: '/api/index' });
    expect(rewrites.some((rule) => rule.destination === '/index.html')).toBe(true);

    const apiIndexSource = readRepoFile('api/index.mjs');
    expect(apiIndexSource).toContain("import('../dist-server/server.mjs')");
    expect(apiIndexSource).not.toMatch(/^import\s+/m);
    expect(apiIndexSource).not.toContain('.ts');
    expect(apiIndexSource).toContain('createBackendApp({ serverless: true })');
    expect(apiIndexSource).toContain("res.once('finish'");
    expect(apiIndexSource).not.toContain('.listen(');
    expect(fs.existsSync(path.join(ROOT_DIR, 'api/index.ts'))).toBe(false);

    // Build dist-server/server.mjs with esbuild (matching build:server) and invoke api/index.mjs end-to-end
    const esbuild = await import('esbuild');
    await esbuild.build({
      entryPoints: [path.join(ROOT_DIR, 'server.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: path.join(ROOT_DIR, 'dist-server/server.mjs'),
    });

    const compiledServer = readRepoFile('dist-server/server.mjs');
    expect(compiledServer).not.toMatch(/\bfrom\s+["'][^"']+\.ts["']/);
    expect(compiledServer).not.toMatch(/\bimport\s*\(\s*["'][^"']+\.ts["']\s*\)/);

    // Guard against ERR_REQUIRE_ESM (e.g. firebase-admin -> jwks-rsa -> jose) in Node serverless loaders
    const { execFileSync } = await import('node:child_process');
    const strictEsmOutput = execFileSync(
      process.execPath,
      [
        '--no-experimental-require-module',
        '-e',
        'import("./dist-server/server.mjs").then(m => m.createBackendApp({ serverless: true })).then(app => { if (typeof app !== "function") process.exit(1); process.stdout.write("OK"); })',
      ],
      {
        cwd: ROOT_DIR,
        env: { ...process.env, VERCEL: '1', NODE_ENV: 'production' },
        encoding: 'utf8',
      }
    );
    expect(strictEsmOutput).toBe('OK');

    const vercelHandlerMod = (await import('../api/index.mjs')) as {
      default: (req: unknown, res: unknown) => Promise<void>;
    };
    expect(typeof vercelHandlerMod.default).toBe('function');

    // Ready response when mocked Firestore succeeds
    firebaseAdminMockState.probeMode = 'ready';
    const readyResponse = await invokeHandler(vercelHandlerMod.default, {
      method: 'GET',
      url: '/api/health/ready',
    });
    expect(readyResponse.statusCode).toBe(200);
    const readyJson = JSON.parse(readyResponse.body) as {
      ready?: boolean;
      projectId?: string;
      firestore?: { connected?: boolean; state?: string };
    };
    expect(readyJson.ready).toBe(true);
    expect(readyJson.projectId).toBe('skilliq1337school');
    expect(readyJson.firestore).toEqual({ connected: true, state: 'ready' });
    expect(firebaseAdminMockState.healthGetCount).toBe(1);

    // Graceful 503 degradation when mocked Firestore reports missing ADC credentials
    firebaseAdminMockState.probeMode = 'credentials_missing';
    const degradedResponse = await invokeHandler(vercelHandlerMod.default, {
      method: 'GET',
      url: '/api/health/ready',
    });
    expect(degradedResponse.statusCode).toBe(503);
    const degradedJson = JSON.parse(degradedResponse.body) as {
      ready?: boolean;
      firestore?: { connected?: boolean; state?: string };
    };
    expect(degradedJson.ready).toBe(false);
    expect(degradedJson.firestore).toEqual({ connected: false, state: 'credentials_missing' });

    const vercelProductionCors = evaluateApiCors({
      originHeader: 'https://skilliq-1337.vercel.app',
      hostHeader: 'skilliq-1337.vercel.app',
      forwardedHostHeader: 'skilliq-1337.vercel.app',
      forwardedProtoHeader: 'https',
      method: 'POST',
      isDev: false,
      appUrl: '',
      extraAllowedOrigins: '',
    });
    expect(vercelProductionCors.allowed).toBe(true);
    expect(vercelProductionCors.allowOriginHeader).toBe('https://skilliq-1337.vercel.app');

    // Verify serverless Express app initializes cleanly without binding a port
    firebaseAdminMockState.probeMode = 'ready';
    const { createBackendApp } = await import('../server.ts');
    const app = await createBackendApp({ serverless: true });
    expect(typeof app).toBe('function');

    const healthRes = await invokeHandler(app, { url: '/healthz' });
    expect(healthRes.statusCode).toBe(200);
    expect(JSON.parse(healthRes.body).service).toBe('skilliq-api');

    const rootRes = await invokeHandler(app, { url: '/' });
    expect(rootRes.statusCode).toBe(200);
    expect(JSON.parse(rootRes.body).mode).toBe('vercel-serverless');

    const ytRes = await invokeHandler(app, {
      url: '/api/youtube/status',
      headers: { origin: 'https://skilliq-1337.vercel.app' },
    });
    expect(ytRes.statusCode).toBe(200);
    expect(ytRes.headers['access-control-allow-origin']).toBe('https://skilliq-1337.vercel.app');

    const desktopCorsRes = await invokeHandler(app, {
      url: '/api/youtube/status',
      headers: { origin: 'http://127.0.0.1:41234' },
    });
    expect(desktopCorsRes.statusCode).toBe(200);
    expect(desktopCorsRes.headers['access-control-allow-origin']).toBe('http://127.0.0.1:41234');

    const blockedCorsRes = await invokeHandler(app, {
      url: '/api/youtube/status',
      headers: { origin: 'https://untrusted-site.example' },
    });
    expect(blockedCorsRes.statusCode).toBe(403);
  });

  it('isolates Web and Desktop Google OAuth credentials across health checks, desktop exchange, Electron, and CI', async () => {
    const { createBackendApp, resolveDesktopGoogleOAuthCredentials } = await import('../server.ts');

    // Web-only credentials must NOT configure Desktop OAuth
    expect(
      resolveDesktopGoogleOAuthCredentials({
        GOOGLE_OAUTH_CLIENT_ID: '122781032523-webonly.apps.googleusercontent.com',
        GOOGLE_OAUTH_CLIENT_SECRET: 'web-secret-value',
        VITE_GOOGLE_OAUTH_CLIENT_ID: '122781032523-desktop.apps.googleusercontent.com',
      }).configured
    ).toBe(false);

    // Mixed Web Client ID + Desktop Client Secret must NOT configure Desktop OAuth
    expect(
      resolveDesktopGoogleOAuthCredentials({
        GOOGLE_OAUTH_CLIENT_ID: '122781032523-webonly.apps.googleusercontent.com',
        DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET: 'desktop-secret-value',
      }).configured
    ).toBe(false);

    // Dedicated Desktop credentials configure Desktop OAuth independently
    const desktopOnly = resolveDesktopGoogleOAuthCredentials({
      GOOGLE_OAUTH_CLIENT_ID: '122781032523-webonly.apps.googleusercontent.com',
      GOOGLE_OAUTH_CLIENT_SECRET: 'web-secret-value',
      DESKTOP_GOOGLE_OAUTH_CLIENT_ID: '122781032523-desktopclient.apps.googleusercontent.com',
      DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET: 'desktop-secret-value',
    });
    expect(desktopOnly).toEqual({
      clientId: '122781032523-desktopclient.apps.googleusercontent.com',
      clientSecret: 'desktop-secret-value',
      configured: true,
    });

    const app = await createBackendApp({ serverless: true });

    const envKeys = [
      'GOOGLE_OAUTH_CLIENT_ID',
      'GOOGLE_OAUTH_CLIENT_SECRET',
      'DESKTOP_GOOGLE_OAUTH_CLIENT_ID',
      'DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET',
      'VITE_GOOGLE_OAUTH_CLIENT_ID',
    ] as const;
    const savedEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]));

    try {
      // Scenario A: Only Web credentials set -> Desktop OAuth status false and exchange returns 503
      process.env.GOOGLE_OAUTH_CLIENT_ID = '122781032523-webonly.apps.googleusercontent.com';
      process.env.GOOGLE_OAUTH_CLIENT_SECRET = 'web-only-secret';
      process.env.VITE_GOOGLE_OAUTH_CLIENT_ID = '122781032523-desktopclient.apps.googleusercontent.com';
      delete process.env.DESKTOP_GOOGLE_OAUTH_CLIENT_ID;
      delete process.env.DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET;

      const healthWebOnly = await invokeHandler(app, { method: 'GET', url: '/api/health' });
      expect(healthWebOnly.statusCode).toBe(200);
      expect(JSON.parse(healthWebOnly.body).googleDesktopOAuthConfigured).toBe(false);

      const readyWebOnly = await invokeHandler(app, { method: 'GET', url: '/api/health/ready' });
      expect(readyWebOnly.statusCode).toBe(200);
      expect(JSON.parse(readyWebOnly.body).googleDesktopOAuthConfigured).toBe(false);

      const exchangeBlocked = await invokeHandler(app, {
        method: 'POST',
        url: '/api/auth/google/desktop-exchange',
        body: {
          code: '4/0AValidAuthCodeValue',
          codeVerifier: 'verifier_0123456789abcdefghijklmnopqrstuvwxyz',
          redirectUri: 'http://127.0.0.1:52123/oauth/google/callback',
        },
      });
      expect(exchangeBlocked.statusCode).toBe(503);
      const blockedJson = JSON.parse(exchangeBlocked.body) as { code?: string; error?: string };
      expect(blockedJson.code).toBe('GOOGLE_OAUTH_NOT_CONFIGURED');
      expect(blockedJson.error).toContain('DESKTOP_GOOGLE_OAUTH_CLIENT_ID');
      expect(blockedJson.error).toContain('DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET');

      // Scenario B: Desktop credentials set -> googleDesktopOAuthConfigured becomes true
      process.env.DESKTOP_GOOGLE_OAUTH_CLIENT_ID = '122781032523-desktopclient.apps.googleusercontent.com';
      process.env.DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET = 'desktop-secret-value';

      const healthDesktopReady = await invokeHandler(app, { method: 'GET', url: '/api/health' });
      expect(healthDesktopReady.statusCode).toBe(200);
      expect(JSON.parse(healthDesktopReady.body).googleDesktopOAuthConfigured).toBe(true);

      const readyDesktopReady = await invokeHandler(app, { method: 'GET', url: '/api/health/ready' });
      expect(readyDesktopReady.statusCode).toBe(200);
      expect(JSON.parse(readyDesktopReady.body).googleDesktopOAuthConfigured).toBe(true);
    } finally {
      for (const key of envKeys) {
        if (savedEnv[key] === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = savedEnv[key];
        }
      }
    }

    // Electron main.ts never reads Web GOOGLE_OAUTH_CLIENT_ID; workflows never expose client secrets
    const mainTs = readRepoFile('electron/main.ts');
    expect(mainTs).toContain('DESKTOP_GOOGLE_OAUTH_CLIENT_ID');
    expect(mainTs).not.toContain('process.env.GOOGLE_OAUTH_CLIENT_ID');
    expect(mainTs).not.toContain('GOOGLE_OAUTH_CLIENT_SECRET');

    const releaseYml = readRepoFile('.github/workflows/release.yml');
    const winQaYml = readRepoFile('.github/workflows/windows-internal-qa.yml');
    for (const wf of [releaseYml, winQaYml]) {
      expect(wf).not.toContain('GOOGLE_OAUTH_CLIENT_SECRET');
      expect(wf).not.toContain('DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET');
    }
  });

  it('retries transient YouTube 500 errors, summarizes upstream errors, and applies playlistItems cooldown safely', async () => {
    const { fetchYouTubeJson, fetchPlaylistItemsAllPages, YouTubeApiError } = await import(
      '../server.ts'
    );
    const savedKey = process.env.YOUTUBE_API_KEY;
    const savedFetch = globalThis.fetch;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    process.env.YOUTUBE_API_KEY = 'test-youtube-api-key-value';

    try {
      // 1. Transient 500 followed by 200 succeeds after retry without console.error spam
      let transientCalls = 0;
      globalThis.fetch = vi.fn(async () => {
        transientCalls += 1;
        if (transientCalls === 1) {
          return new Response(
            JSON.stringify({
              error: {
                message: 'Internal error encountered.',
                errors: [{ reason: 'backendError', message: 'Internal error encountered.' }],
              },
            }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ items: [{ id: 'ok' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof fetch;

      const recovered = await fetchYouTubeJson<{ items: Array<{ id: string }> }>(
        'playlistItems',
        { part: 'snippet', playlistId: 'PL_RECOVER_TEST' },
        { maxRetries: 2, baseDelayMs: 0 }
      );
      expect(recovered.items[0]?.id).toBe('ok');
      expect(transientCalls).toBe(2);
      expect(errorSpy).not.toHaveBeenCalled();

      // 2. Non-retryable 404 fails immediately with YouTubeApiError and single-line warning
      let notFoundCalls = 0;
      globalThis.fetch = vi.fn(async () => {
        notFoundCalls += 1;
        return new Response(
          '{\n  "error": {\n    "message": "Playlist not found.",\n    "errors": [{ "reason": "playlistNotFound" }]\n  }\n}',
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      await expect(
        fetchYouTubeJson(
          'playlistItems',
          { part: 'snippet', playlistId: 'PL_MISSING_TEST' },
          { maxRetries: 2, baseDelayMs: 0 }
        )
      ).rejects.toMatchObject({
        name: 'YouTubeApiError',
        status: 404,
        reason: 'playlistNotFound',
      });
      expect(notFoundCalls).toBe(1);
      expect(errorSpy).not.toHaveBeenCalled();
      expect(String(warnSpy.mock.calls.at(-1)?.[0] || '')).toContain(
        '[youtube-api] Upstream 404 on playlistItems [playlistNotFound]: Playlist not found.'
      );

      // 3. Persistent 500 puts playlist into cooldown; subsequent non-forced call skips upstream
      let persistentCalls = 0;
      globalThis.fetch = vi.fn(async () => {
        persistentCalls += 1;
        return new Response(
          JSON.stringify({
            error: {
              message: 'Internal error encountered.',
              errors: [{ reason: 'backendError' }],
            },
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      await expect(
        fetchPlaylistItemsAllPages('PL_COOLDOWN_TEST_123', 2, { maxRetries: 1, baseDelayMs: 0 })
      ).rejects.toBeInstanceOf(YouTubeApiError);
      expect(persistentCalls).toBe(2);

      // Second call hits cooldown without hitting fetch
      await expect(
        fetchPlaylistItemsAllPages('PL_COOLDOWN_TEST_123', 2, { maxRetries: 1, baseDelayMs: 0 })
      ).rejects.toMatchObject({
        status: 503,
        reason: 'cooldown_active',
      });
      expect(persistentCalls).toBe(2);

      // Forced call bypasses cooldown
      await expect(
        fetchPlaylistItemsAllPages('PL_COOLDOWN_TEST_123', 2, {
          bypassCooldown: true,
          maxRetries: 0,
          baseDelayMs: 0,
        })
      ).rejects.toMatchObject({ status: 500 });
      expect(persistentCalls).toBe(3);

      // 4. Page 2 upstream 500: partial mode returns page 1 items; strict mode rejects
      const mockPageThenFail = (playlistId: string) => {
        let reqCount = 0;
        globalThis.fetch = vi.fn(async () => {
          reqCount += 1;
          if (reqCount === 1) {
            return new Response(
              JSON.stringify({
                nextPageToken: 'PAGE2',
                items: [
                  {
                    snippet: {
                      position: 0,
                      title: 'Lesson 1',
                      resourceId: { videoId: 'vid00000001' },
                    },
                  },
                ],
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response(JSON.stringify({ error: { message: 'Internal error encountered.' } }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }) as typeof fetch;
        return playlistId;
      };

      const partialItems = await fetchPlaylistItemsAllPages(
        mockPageThenFail('PL_PARTIAL_OK_123'),
        4,
        { allowPartialOnUpstreamError: true, maxRetries: 0, baseDelayMs: 0 }
      );
      expect(partialItems).toHaveLength(1);
      expect(partialItems[0]?.videoId).toBe('vid00000001');

      await expect(
        fetchPlaylistItemsAllPages(mockPageThenFail('PL_STRICT_FAIL_123'), 4, {
          allowPartialOnUpstreamError: false,
          maxRetries: 0,
          baseDelayMs: 0,
        })
      ).rejects.toMatchObject({ status: 500 });
    } finally {
      globalThis.fetch = savedFetch;
      warnSpy.mockRestore();
      errorSpy.mockRestore();
      if (savedKey === undefined) {
        delete process.env.YOUTUBE_API_KEY;
      } else {
        process.env.YOUTUBE_API_KEY = savedKey;
      }
    }
  });
});
