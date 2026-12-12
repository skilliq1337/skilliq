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
    expect(renderYaml).toContain('key: GOOGLE_OAUTH_CLIENT_SECRET');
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
    expect(envExample).toContain('GOOGLE_OAUTH_CLIENT_SECRET=""');
    expect(envExample).toContain('SESSION_SECRET=""');
    expect(envExample).toContain('ADMIN_EMAIL="skilliq1337@gmail.com"');

    expect(envExample).not.toContain('VITE_YOUTUBE_API_KEY');
    expect(envExample).not.toContain('VITE_GOOGLE_OAUTH_CLIENT_SECRET');
    expect(envExample).not.toContain('VITE_FIREBASE_SERVICE_ACCOUNT');
    expect(envExample).not.toContain('VITE_SESSION_SECRET');
  });

  it('configures Vercel unified Web + Express serverless backend safely in vercel.json and api/index.ts', async () => {
    const vercelJsonRaw = readRepoFile('vercel.json');
    const vercelConfig = JSON.parse(vercelJsonRaw) as {
      framework?: string;
      buildCommand?: string;
      outputDirectory?: string;
      functions?: Record<string, { maxDuration?: number }>;
      rewrites?: Array<{ source: string; destination: string }>;
      headers?: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };

    expect(vercelConfig.framework).toBe('vite');
    expect(vercelConfig.buildCommand).toBe('npm run build');
    expect(vercelConfig.outputDirectory).toBe('dist');
    expect(vercelConfig.functions?.['api/index.ts']?.maxDuration).toBeGreaterThanOrEqual(10);

    const rewrites = vercelConfig.rewrites || [];
    expect(rewrites).toContainEqual({ source: '/api', destination: '/api/index' });
    expect(rewrites).toContainEqual({ source: '/api/(.*)', destination: '/api/index' });
    expect(rewrites).toContainEqual({ source: '/healthz', destination: '/api/index' });
    expect(rewrites).toContainEqual({ source: '/downloads/(.*)', destination: '/api/index' });
    expect(rewrites.some((rule) => rule.destination === '/index.html')).toBe(true);

    const apiIndexSource = readRepoFile('api/index.ts');
    expect(apiIndexSource).toContain("from '../server.ts'");
    expect(apiIndexSource).toContain('createBackendApp({ serverless: true })');
    expect(apiIndexSource).toContain("res.once('finish'");
    expect(apiIndexSource).not.toContain('.listen(');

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
});
