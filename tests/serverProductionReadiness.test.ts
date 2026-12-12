import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateApiCors } from '../src/shared/cors.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');
}

describe('Express Backend Production Readiness', () => {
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

  it('ships non-root Node 22 Dockerfile without Electron/frontend bloat, strict .dockerignore, and secret-free Render blueprint', () => {
    const dockerfile = readRepoFile('Dockerfile');
    expect(dockerfile).toContain('FROM node:22-slim AS runner');
    expect(dockerfile).toContain('--production');
    expect(dockerfile).toContain('--ignore-scripts');
    expect(dockerfile).toContain('SERVE_WEB_APP=false');
    expect(dockerfile).toContain('USER node');
    expect(dockerfile).toContain('/api/health');
    expect(dockerfile).toContain('CMD ["node", "server.ts"]');
    expect(dockerfile).toContain('COPY src/shared ./src/shared');
    expect(dockerfile).toContain('COPY src/lib/downloadResolver.ts ./src/lib/downloadResolver.ts');
    expect(dockerfile).toContain('COPY electron/oauth.ts ./electron/oauth.ts');
    expect(dockerfile).not.toMatch(/^COPY src \./m);
    expect(dockerfile).not.toMatch(/^COPY electron \./m);

    const dockerignore = readRepoFile('.dockerignore');
    expect(dockerignore).toContain('node_modules/');
    expect(dockerignore).toContain('.env.*');
    expect(dockerignore).toContain('*.p12');
    expect(dockerignore).toContain('*.pem');

    const renderYaml = readRepoFile('render.yaml');
    expect(renderYaml).toContain('runtime: docker');
    expect(renderYaml).toContain('healthCheckPath: /api/health');
    expect(renderYaml).toContain('key: FIREBASE_SERVICE_ACCOUNT_JSON');
    expect(renderYaml).toContain('key: YOUTUBE_API_KEY');
    expect(renderYaml).toContain('key: GOOGLE_OAUTH_CLIENT_ID');
    expect(renderYaml).toContain('key: GOOGLE_OAUTH_CLIENT_SECRET');
    expect(renderYaml).toContain('key: DESKTOP_GOOGLE_OAUTH_CLIENT_ID');
    expect(renderYaml).toContain('key: DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET');
    expect(renderYaml).toContain('sync: false');
    expect(renderYaml).not.toMatch(/AIza[0-9A-Za-z_-]{20,}/);
    expect(renderYaml).not.toContain('BEGIN PRIVATE KEY');
  });

  it('documents server-only secrets safely in .env.example without VITE_ leaks', () => {
    const envExample = readRepoFile('.env.example');
    expect(envExample).toContain('SERVE_WEB_APP="false"');
    expect(envExample).toContain('FIREBASE_PROJECT_ID="skilliq1337school"');
    expect(envExample).toContain('FIREBASE_SERVICE_ACCOUNT_JSON=""');
    expect(envExample).toContain('FIREBASE_SERVICE_ACCOUNT_BASE64=""');
    expect(envExample).toContain('GOOGLE_APPLICATION_CREDENTIALS=""');
    expect(envExample).toContain('YOUTUBE_API_KEY=""');
    expect(envExample).toContain('GOOGLE_OAUTH_CLIENT_ID=""');
    expect(envExample).toContain('GOOGLE_OAUTH_CLIENT_SECRET=""');
    expect(envExample).toContain('DESKTOP_GOOGLE_OAUTH_CLIENT_ID=""');
    expect(envExample).toContain('DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET=""');
    expect(envExample).toContain('SESSION_SECRET=""');
    expect(envExample).toContain('ADMIN_EMAIL="skilliq1337@gmail.com"');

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

    // Build dist-server/server.mjs with esbuild and invoke api/index.mjs end-to-end
    const { execFileSync } = await import('node:child_process');
    execFileSync(
      'npx',
      [
        'esbuild',
        'server.ts',
        '--bundle',
        '--platform=node',
        '--format=esm',
        '--packages=external',
        '--outfile=dist-server/server.mjs',
      ],
      { cwd: ROOT_DIR, stdio: 'pipe' }
    );
    const compiledServer = readRepoFile('dist-server/server.mjs');
    expect(compiledServer).not.toMatch(/\bfrom\s+["'][^"']+\.ts["']/);
    expect(compiledServer).not.toMatch(/\bimport\s*\(\s*["'][^"']+\.ts["']\s*\)/);

    // Guard against ERR_REQUIRE_ESM (e.g. firebase-admin -> jwks-rsa -> jose) in Node serverless loaders
    const strictEsmOutput = execFileSync(
      'node',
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

    const { EventEmitter: VercelEventEmitter } = await import('node:events');
    const { Readable: VercelReadable } = await import('node:stream');
    const readyResponse = await new Promise<{ statusCode: number; body: string }>((resolve) => {
      const req = Object.assign(
        new VercelReadable({
          read() {
            this.push(null);
          },
        }),
        {
          url: '/api/health/ready',
          originalUrl: '/api/health/ready',
          method: 'GET',
          headers: { host: 'skilliq-1337.vercel.app' },
          socket: { remoteAddress: '127.0.0.1' },
        }
      );
      const resHeaders: Record<string, string> = {};
      const chunks: Buffer[] = [];
      const emitter = new VercelEventEmitter();
      const res = Object.assign(emitter, {
        statusCode: 200,
        setHeader(k: string, v: string | number | string[]) {
          resHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(',') : String(v);
        },
        getHeader(k: string) {
          return resHeaders[k.toLowerCase()];
        },
        removeHeader(k: string) {
          delete resHeaders[k.toLowerCase()];
        },
        writeHead(code: number) {
          res.statusCode = code;
          return res;
        },
        write(chunk: Buffer | string) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          return true;
        },
        end(chunk?: Buffer | string) {
          if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          resolve({
            statusCode: res.statusCode,
            body: Buffer.concat(chunks).toString('utf8'),
          });
          emitter.emit('finish');
          return res;
        },
      });
      void vercelHandlerMod.default(req, res);
    });
    expect([200, 503]).toContain(readyResponse.statusCode);
    const readyJson = JSON.parse(readyResponse.body) as {
      projectId?: string;
      firestore?: { state?: string };
    };
    expect(readyJson.projectId).toBe('skilliq1337school');
    expect(typeof readyJson.firestore?.state).toBe('string');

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
    const { createBackendApp } = await import('../server.ts');
    const app = await createBackendApp({ serverless: true });
    expect(typeof app).toBe('function');

    const { EventEmitter } = await import('node:events');
    const invokeMock = (url: string, headers: Record<string, string> = {}) =>
      new Promise<{ statusCode: number; body: string; headers: Record<string, string> }>(
        (resolve) => {
          const req = Object.assign(new EventEmitter(), {
            url,
            originalUrl: url,
            method: 'GET',
            headers: { host: 'skilliq-1337.vercel.app', ...headers },
            socket: { remoteAddress: '127.0.0.1' },
          });
          const resHeaders: Record<string, string> = {};
          const chunks: Buffer[] = [];
          const emitter = new EventEmitter();
          const res = Object.assign(emitter, {
            statusCode: 200,
            setHeader(k: string, v: string | number | string[]) {
              resHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(',') : String(v);
            },
            getHeader(k: string) {
              return resHeaders[k.toLowerCase()];
            },
            removeHeader(k: string) {
              delete resHeaders[k.toLowerCase()];
            },
            writeHead(code: number) {
              res.statusCode = code;
              return res;
            },
            write(chunk: Buffer | string) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
              return true;
            },
            end(chunk?: Buffer | string) {
              if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
              const body = Buffer.concat(chunks).toString('utf8');
              resolve({ statusCode: res.statusCode, body, headers: resHeaders });
              emitter.emit('finish');
              return res;
            },
          });
          app(req as never, res as never);
        }
      );

    const healthRes = await invokeMock('/healthz');
    expect(healthRes.statusCode).toBe(200);
    expect(JSON.parse(healthRes.body).service).toBe('skilliq-api');

    const rootRes = await invokeMock('/');
    expect(rootRes.statusCode).toBe(200);
    expect(JSON.parse(rootRes.body).mode).toBe('vercel-serverless');

    const ytRes = await invokeMock('/api/youtube/status', {
      origin: 'https://skilliq-1337.vercel.app',
    });
    expect(ytRes.statusCode).toBe(200);
    expect(ytRes.headers['access-control-allow-origin']).toBe('https://skilliq-1337.vercel.app');

    const desktopCorsRes = await invokeMock('/api/youtube/status', {
      origin: 'http://127.0.0.1:41234',
    });
    expect(desktopCorsRes.statusCode).toBe(200);
    expect(desktopCorsRes.headers['access-control-allow-origin']).toBe('http://127.0.0.1:41234');

    const blockedCorsRes = await invokeMock('/api/youtube/status', {
      origin: 'https://untrusted-site.example',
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
    const { EventEmitter } = await import('node:events');
    const { Readable } = await import('node:stream');

    const callEndpoint = (
      method: 'GET' | 'POST',
      url: string,
      body?: Record<string, unknown>
    ) =>
      new Promise<{ statusCode: number; body: string }>((resolve) => {
        const payloadBuf = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
        const stream = payloadBuf ? Readable.from([payloadBuf]) : new Readable({ read() { this.push(null); } });
        const req = Object.assign(stream, {
          url,
          originalUrl: url,
          method,
          headers: {
            host: 'skilliq-1337.vercel.app',
            ...(payloadBuf
              ? {
                  'content-type': 'application/json',
                  'content-length': String(payloadBuf.length),
                }
              : {}),
          },
          socket: { remoteAddress: '127.0.0.1' },
        });
        const resHeaders: Record<string, string> = {};
        const chunks: Buffer[] = [];
        const emitter = new EventEmitter();
        const res = Object.assign(emitter, {
          statusCode: 200,
          setHeader(k: string, v: string | number | string[]) {
            resHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(',') : String(v);
          },
          getHeader(k: string) {
            return resHeaders[k.toLowerCase()];
          },
          removeHeader(k: string) {
            delete resHeaders[k.toLowerCase()];
          },
          writeHead(code: number) {
            res.statusCode = code;
            return res;
          },
          write(chunk: Buffer | string) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            return true;
          },
          end(chunk?: Buffer | string) {
            if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            resolve({
              statusCode: res.statusCode,
              body: Buffer.concat(chunks).toString('utf8'),
            });
            emitter.emit('finish');
            return res;
          },
        });

        app(req as never, res as never);
      });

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

      const healthWebOnly = await callEndpoint('GET', '/api/health');
      expect(healthWebOnly.statusCode).toBe(200);
      expect(JSON.parse(healthWebOnly.body).googleDesktopOAuthConfigured).toBe(false);

      const readyWebOnly = await callEndpoint('GET', '/api/health/ready');
      expect(JSON.parse(readyWebOnly.body).googleDesktopOAuthConfigured).toBe(false);

      const exchangeBlocked = await callEndpoint('POST', '/api/auth/google/desktop-exchange', {
        code: '4/0AValidAuthCodeValue',
        codeVerifier: 'verifier_0123456789abcdefghijklmnopqrstuvwxyz',
        redirectUri: 'http://127.0.0.1:52123/oauth/google/callback',
      });
      expect(exchangeBlocked.statusCode).toBe(503);
      const blockedJson = JSON.parse(exchangeBlocked.body) as { code?: string; error?: string };
      expect(blockedJson.code).toBe('GOOGLE_OAUTH_NOT_CONFIGURED');
      expect(blockedJson.error).toContain('DESKTOP_GOOGLE_OAUTH_CLIENT_ID');
      expect(blockedJson.error).toContain('DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET');

      // Scenario B: Desktop credentials set -> googleDesktopOAuthConfigured becomes true
      process.env.DESKTOP_GOOGLE_OAUTH_CLIENT_ID = '122781032523-desktopclient.apps.googleusercontent.com';
      process.env.DESKTOP_GOOGLE_OAUTH_CLIENT_SECRET = 'desktop-secret-value';

      const healthDesktopReady = await callEndpoint('GET', '/api/health');
      expect(JSON.parse(healthDesktopReady.body).googleDesktopOAuthConfigured).toBe(true);

      const readyDesktopReady = await callEndpoint('GET', '/api/health/ready');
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
});
