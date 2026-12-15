import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyInstallerFileOnDisk } from '../electron/installerVerify.ts';
import { isSafeHttpsUrl } from '../src/lib/desktopBridge.ts';
import { stripUndefinedDeep } from '../src/lib/firestoreService.ts';

type MockDocRecord = Record<string, unknown> | null;

const mockStore = vi.hoisted(() => ({
  docs: new Map<string, MockDocRecord>(),
  apps: [] as Array<{ name: string; options: Record<string, unknown> }>,
}));

vi.mock('firebase-admin/app', () => ({
  cert: vi.fn((account: Record<string, unknown>) => ({ type: 'service_account', ...account })),
  getApps: vi.fn(() => mockStore.apps),
  getApp: vi.fn(() => {
    if (mockStore.apps.length === 0) {
      throw new Error('No Firebase app initialized');
    }
    return mockStore.apps[0];
  }),
  initializeApp: vi.fn((options: Record<string, unknown> = {}) => {
    const app = { name: '[DEFAULT]', options };
    mockStore.apps.push(app);
    return app;
  }),
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    verifyIdToken: vi.fn(async () => ({
      uid: 'student_poc_uid',
      email: 'student@example.com',
      email_verified: true,
      name: 'Student PoC',
    })),
    getUser: vi.fn(async (uid: string) => ({ uid, email: 'student@example.com' })),
    setCustomUserClaims: vi.fn(async () => undefined),
  })),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: (collectionName: string) => ({
      doc: (docId: string) => ({
        get: async () => {
          const rec = mockStore.docs.get(`${collectionName}/${docId}`);
          return {
            exists: Boolean(rec),
            data: () => rec ?? undefined,
          };
        },
        set: async (data: Record<string, unknown>) => {
          const prev = mockStore.docs.get(`${collectionName}/${docId}`) || {};
          mockStore.docs.set(`${collectionName}/${docId}`, { ...prev, ...data });
        },
      }),
      where: (field: string, op: string, value: unknown) => ({
        get: async () => {
          const prefix = `${collectionName}/`;
          const matching: Array<{ data: () => Record<string, unknown> }> = [];
          for (const [key, docVal] of mockStore.docs.entries()) {
            if (key.startsWith(prefix) && docVal && op === '==' && docVal[field] === value) {
              matching.push({ data: () => docVal });
            }
          }
          return {
            empty: matching.length === 0,
            docs: matching,
          };
        },
      }),
    }),
    runTransaction: async (
      fn: (tx: {
        get: (ref: { get: () => Promise<unknown> }) => Promise<unknown>;
        set: (ref: { set: (data: Record<string, unknown>) => Promise<void> }, data: Record<string, unknown>) => void;
      }) => Promise<unknown>
    ) =>
      fn({
        get: async (ref) => ref.get(),
        set: () => undefined,
      }),
    terminate: async () => undefined,
  })),
}));

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');
}

async function invokeBackend(
  handler: (req: never, res: never) => unknown,
  options: {
    method?: 'GET' | 'POST';
    url: string;
    headers?: Record<string, string>;
    body?: Record<string, unknown>;
  }
): Promise<{ statusCode: number; body: string }> {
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
      host: '127.0.0.1:3000',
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

  return await new Promise((resolve, reject) => {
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
      writeHead(code: number) {
        res.statusCode = code;
        res.headersSent = true;
        return res;
      },
      write(chunk: Buffer | string) {
        res.headersSent = true;
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        return true;
      },
      end(chunk?: Buffer | string) {
        if (res.writableEnded) return res;
        if (chunk) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        res.headersSent = true;
        res.writableEnded = true;
        emitter.emit('finish');
        reqStream.destroy();
        mockSocket.destroy();
        resolve({
          statusCode: res.statusCode,
          body: Buffer.concat(chunks).toString('utf8'),
        });
        return res;
      },
    });

    try {
      const result = handler(req as never, res as never);
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch(reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}

describe('Offline & Security Hardening Verification', () => {
  const tempDirs: string[] = [];

  beforeEach(() => {
    mockStore.docs.clear();
  });

  afterEach(() => {
    vi.clearAllMocks();
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('blocks cleartext HTTP, loopback, private-network, and script URLs via isSafeHttpsUrl', () => {
    expect(isSafeHttpsUrl('https://atlasvcard.vercel.app/')).toBe(true);
    expect(isSafeHttpsUrl('https://www.youtube.com/watch?v=d56mG7DezGs')).toBe(true);

    expect(isSafeHttpsUrl('http://atlasvcard.vercel.app/')).toBe(false);
    expect(isSafeHttpsUrl('http://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isSafeHttpsUrl('https://127.0.0.1:8080/')).toBe(false);
    expect(isSafeHttpsUrl('https://10.0.0.1/internal')).toBe(false);
    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpsUrl('file:///etc/passwd')).toBe(false);
  });

  it('verifies installer SHA-256 on disk, rejects directory escapes, and blocks TOCTOU tampering', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'skilliq-installer-test-'));
    tempDirs.push(tmpRoot);

    const downloadsDir = path.join(tmpRoot, 'downloads');
    const siblingDir = path.join(tmpRoot, 'downloads-evil');
    fs.mkdirSync(downloadsDir, { recursive: true });
    fs.mkdirSync(siblingDir, { recursive: true });

    const installerBytes = Buffer.from('MZ-valid-skilliq-desktop-installer-binary-v1.0.2', 'utf8');
    const expectedSha256 = crypto.createHash('sha256').update(installerBytes).digest('hex');

    const validInstallerPath = path.join(downloadsDir, 'SKILLIQ-Desktop-Setup-1.0.2.exe');
    fs.writeFileSync(validInstallerPath, installerBytes);

    const okResult = verifyInstallerFileOnDisk(validInstallerPath, downloadsDir, expectedSha256);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.actualSha256).toBe(expectedSha256);
    }

    // Sibling prefix confusion and path traversal outside downloads directory
    const siblingInstallerPath = path.join(siblingDir, 'evil.exe');
    fs.writeFileSync(siblingInstallerPath, installerBytes);
    const siblingResult = verifyInstallerFileOnDisk(siblingInstallerPath, downloadsDir, expectedSha256);
    expect(siblingResult.ok).toBe(false);

    const traversalPath = path.join(downloadsDir, '..', 'downloads-evil', 'evil.exe');
    const traversalResult = verifyInstallerFileOnDisk(traversalPath, downloadsDir, expectedSha256);
    expect(traversalResult.ok).toBe(false);

    // Symlink escape out of downloads directory (when OS permits symlinks)
    const symlinkPath = path.join(downloadsDir, 'linked-evil.exe');
    let symlinkCreated = false;
    try {
      fs.symlinkSync(siblingInstallerPath, symlinkPath);
      symlinkCreated = true;
    } catch {
      symlinkCreated = false;
    }
    if (symlinkCreated) {
      const symlinkResult = verifyInstallerFileOnDisk(symlinkPath, downloadsDir, expectedSha256);
      expect(symlinkResult.ok).toBe(false);
    }

    // TOCTOU replacement: attacker modifies installer bytes after download verification
    fs.writeFileSync(validInstallerPath, Buffer.from('tampered-malicious-payload', 'utf8'));
    const tamperedResult = verifyInstallerFileOnDisk(validInstallerPath, downloadsDir, expectedSha256);
    expect(tamperedResult.ok).toBe(false);
    if (!tamperedResult.ok) {
      expect(tamperedResult.reason.toLowerCase()).toContain('checksum mismatch');
    }
  });

  it('strips undefined values recursively without losing nested data or arrays', () => {
    const cleaned = stripUndefinedDeep({
      uid: 'u1',
      bio: undefined,
      profile: {
        theme: 'dark',
        nickname: undefined,
        tags: ['ts', undefined, 'react'],
      },
    });
    expect(cleaned).toEqual({
      uid: 'u1',
      profile: {
        theme: 'dark',
        tags: ['ts', undefined, 'react'],
      },
    });
    expect('bio' in cleaned).toBe(false);
    expect('nickname' in cleaned.profile).toBe(false);
  });

  it('enforces backend PoC safeguards for certificate privacy and authoritative course completion', async () => {
    mockStore.docs.set('platformSettings/global', {
      requiredWatchPercent: 90,
      xpPerLesson: 50,
      xpPerCourse: 250,
      enableProjectsCertificates: true,
    });
    mockStore.docs.set('certificates/cert_public_1234', {
      certificateId: 'cert_public_1234',
      userId: 'private_student_uid_999',
      studentName: 'Jane Student',
      courseId: 'course_ts_101',
      courseTitle: 'TypeScript Mastery',
      creatorName: 'Educator Channel',
      certificateType: 'course',
      issuedAt: '2026-12-10T00:00:00.000Z',
      revoked: false,
    });
    mockStore.docs.set('courses/draft_course_1', {
      id: 'draft_course_1',
      title: 'Unpublished Draft Course',
      status: 'draft',
    });
    mockStore.docs.set('courses/pub_course_1', {
      id: 'pub_course_1',
      title: 'Published Course',
      status: 'published',
    });
    mockStore.docs.set('videos/les_1', {
      id: 'les_1',
      courseId: 'pub_course_1',
      orderIndex: 0,
      title: 'Intro',
      durationSeconds: 100,
      isAvailable: true,
    });
    mockStore.docs.set('videos/les_2', {
      id: 'les_2',
      courseId: 'pub_course_1',
      orderIndex: 1,
      title: 'Advanced',
      durationSeconds: 100,
      isAvailable: true,
    });
    mockStore.docs.set('courseProgress/student_poc_uid_pub_course_1', {
      id: 'student_poc_uid_pub_course_1',
      userId: 'student_poc_uid',
      courseId: 'pub_course_1',
      completedLessonIds: [],
      completed: false,
    });

    const { createBackendApp } = await import('../server.ts');
    const app = await createBackendApp({ serverless: true });

    // 1. Public verification must omit internal userId PII
    const verifyRes = await invokeBackend(app, {
      method: 'GET',
      url: '/api/certificates/verify/cert_public_1234',
    });
    expect(verifyRes.statusCode).toBe(200);
    const verifyJson = JSON.parse(verifyRes.body) as {
      valid?: boolean;
      certificate?: Record<string, unknown>;
    };
    expect(verifyJson.valid).toBe(true);
    expect(verifyJson.certificate?.studentName).toBe('Jane Student');
    expect(verifyJson.certificate?.userId).toBeUndefined();
    expect('userId' in (verifyJson.certificate || {})).toBe(false);

    // 2. Client cannot complete an unpublished course by forging orderedLessons
    const completeDraftRes = await invokeBackend(app, {
      method: 'POST',
      url: '/api/learning/complete-lesson',
      headers: { authorization: 'Bearer valid-mock-token' },
      body: {
        itemType: 'course',
        courseId: 'draft_course_1',
        lessonId: 'les_1',
        durationSeconds: 100,
        watchedIntervals: [{ start: 0, end: 100 }],
        requiredWatchPercent: 10,
        orderedLessons: [{ id: 'les_1', title: 'Intro', orderIndex: 0, isAvailable: true }],
      },
    });
    expect(completeDraftRes.statusCode).toBe(403);

    // 3. Client cannot complete a fabricated non-existent course or lesson
    const missingCourseRes = await invokeBackend(app, {
      method: 'POST',
      url: '/api/learning/complete-lesson',
      headers: { authorization: 'Bearer valid-mock-token' },
      body: {
        itemType: 'course',
        courseId: 'nonexistent_course_999',
        lessonId: 'les_1',
        durationSeconds: 100,
        watchedIntervals: [{ start: 0, end: 100 }],
        requiredWatchPercent: 10,
        orderedLessons: [{ id: 'les_1', title: 'Intro', orderIndex: 0, isAvailable: true }],
      },
    });
    expect(missingCourseRes.statusCode).toBe(404);

    const missingLessonRes = await invokeBackend(app, {
      method: 'POST',
      url: '/api/learning/complete-lesson',
      headers: { authorization: 'Bearer valid-mock-token' },
      body: {
        itemType: 'course',
        courseId: 'pub_course_1',
        lessonId: 'fabricated_lesson_999',
        durationSeconds: 100,
        watchedIntervals: [{ start: 0, end: 100 }],
        requiredWatchPercent: 10,
        orderedLessons: [{ id: 'fabricated_lesson_999', title: 'Fake', orderIndex: 0, isAvailable: true }],
      },
    });
    expect(missingLessonRes.statusCode).toBe(404);

    // 4. Client cannot bypass sequential lock by truncating orderedLessons or spoofing alreadyCompletedLessonIds
    const skipLockRes = await invokeBackend(app, {
      method: 'POST',
      url: '/api/learning/complete-lesson',
      headers: { authorization: 'Bearer valid-mock-token' },
      body: {
        itemType: 'course',
        courseId: 'pub_course_1',
        lessonId: 'les_2',
        durationSeconds: 100,
        watchedIntervals: [{ start: 0, end: 100 }],
        requiredWatchPercent: 90,
        orderedLessons: [{ id: 'les_2', title: 'Advanced', orderIndex: 0, isAvailable: true }],
        alreadyCompletedLessonIds: ['les_1'],
      },
    });
    expect(skipLockRes.statusCode).toBe(409);

    // 5. Client cannot mint a certificate when authoritative courseProgress shows incomplete or missing
    const mintCertRes = await invokeBackend(app, {
      method: 'POST',
      url: '/api/learning/ensure-course-certificate',
      headers: { authorization: 'Bearer valid-mock-token' },
      body: {
        courseId: 'pub_course_1',
        orderedLessons: [{ id: 'les_1', title: 'Intro', orderIndex: 0, isAvailable: true }],
        completedLessonIds: ['les_1'],
      },
    });
    expect(mintCertRes.statusCode).toBe(422);

    mockStore.docs.delete('courseProgress/student_poc_uid_pub_course_1');
    const mintMissingProgRes = await invokeBackend(app, {
      method: 'POST',
      url: '/api/learning/ensure-course-certificate',
      headers: { authorization: 'Bearer valid-mock-token' },
      body: {
        courseId: 'pub_course_1',
        orderedLessons: [{ id: 'les_1', title: 'Intro', orderIndex: 0, isAvailable: true }],
        completedLessonIds: ['les_1'],
      },
    });
    expect(mintMissingProgRes.statusCode).toBe(422);

    // 6. Report and contact endpoints reject malformed identifiers, emails, and topics
    const badReportRes = await invokeBackend(app, {
      method: 'POST',
      url: '/api/reports',
      headers: { authorization: 'Bearer valid-mock-token' },
      body: {
        courseId: '../escape',
        courseTitle: 'Test Course',
        lessonTitle: 'Lesson 1',
        videoId: 'bad/id',
      },
    });
    expect(badReportRes.statusCode).toBe(400);

    const badContactRes = await invokeBackend(app, {
      method: 'POST',
      url: '/api/contact-messages',
      body: {
        senderName: 'Tester',
        senderEmail: 'not-an-email@invalid',
        topic: 'general',
        message: 'Hello world',
      },
    });
    expect(badContactRes.statusCode).toBe(400);

    const badTopicRes = await invokeBackend(app, {
      method: 'POST',
      url: '/api/contact-messages',
      body: {
        senderName: 'Tester',
        senderEmail: 'tester@example.com',
        topic: 'injected_topic',
        message: 'Hello world',
      },
    });
    expect(badTopicRes.statusCode).toBe(400);
  });

  it('keeps legacy duplicate files removed, HTTPS footer links, hardened Firestore rules, and desktop safeguards intact', () => {
    expect(fs.existsSync(path.join(ROOT_DIR, 'src/components/layout/DesktopTitleBar.tsx'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT_DIR, 'src/assets/images/certificate_seal_emblem_1796138656726.jpg'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT_DIR, 'Dockerfile'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT_DIR, '.dockerignore'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT_DIR, 'render.yaml'))).toBe(false);

    const siteFooter = readRepoFile('src/components/layout/SiteFooter.tsx');
    expect(siteFooter).toContain('https://atlasvcard.vercel.app/');
    expect(siteFooter).not.toContain('http://atlasvcard.vercel.app/');

    const firestoreRules = readRepoFile('firestore.rules');
    expect(firestoreRules).toContain('function isValidPlaylist(data)');
    expect(firestoreRules).toContain('function isValidVideoLesson(data)');
    expect(firestoreRules).toContain('function isValidRoleRecord(data, userId)');
    expect(firestoreRules).toContain('function isValidAuditLog(data, logId)');
    expect(firestoreRules).toContain("courses/$(incoming().courseId)).data.status == 'published'");
    expect(firestoreRules).toContain('existing().createdBy in incoming().participantIds');

    const electronMain = readRepoFile('electron/main.ts');
    expect(electronMain).toContain("on('will-attach-webview'");
    expect(electronMain).toContain('setPermissionRequestHandler');
    expect(electronMain).toContain('setPermissionCheckHandler');
    expect(electronMain).toContain('verifyInstallerFileOnDisk');
    expect(electronMain).toContain('if (net.isOnline())');

    const ytPlayer = readRepoFile('src/components/player/YouTubeLearningPlayer.tsx');
    expect(ytPlayer).toContain('navigator.onLine');
    expect(ytPlayer).toContain('offlineVideoTitle');
  });
});
