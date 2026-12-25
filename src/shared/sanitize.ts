/**
 * Shared sanitization & error-classification helpers used across
 * Web, Electron Desktop, Backend, and Android Mobile.
 */

const CONTROL_AND_BIDI_RE =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

/** Converts an arbitrary string into a safe Firestore document ID segment. */
export function sanitizeId(raw: string): string {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
}

/** Strips ASCII control characters and bidi override markers from user/admin text. */
export function sanitizePlainText(raw: string, maxLength: number): string {
  return String(raw || '')
    .replace(CONTROL_AND_BIDI_RE, '')
    .trim()
    .slice(0, maxLength);
}

/** Recursively removes `undefined` keys from plain objects so Firestore accepts payloads cleanly. */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

/** Detects when a backend route fails because Firestore Admin IAM/service is unavailable (503/offline). */
export function isFirestoreAdminUnavailableError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('firestore admin') ||
    msg.includes('service unavailable') ||
    msg.includes('503') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror')
  );
}
