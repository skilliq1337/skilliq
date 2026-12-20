export const GMAIL_ONLY_ERROR_CODE = 'auth/gmail-only' as const;

const GMAIL_DOMAIN = 'gmail.com';
const GMAIL_LOCAL_PART_PATTERN = /^[a-z0-9._%+-]+$/;
const FIREBASE_ERROR_CODE_PATTERN = /\((auth\/[a-z0-9-]+)\)/i;

/**
 * Normalizes an email address by trimming outer whitespace and lowercasing it.
 */
export function normalizeEmailAddress(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Accepts only syntactically valid `@gmail.com` email addresses.
 * Rejects disposable domains, custom domains, subdomains, `@googlemail.com`,
 * and malformed local parts (leading/trailing/consecutive dots or whitespace).
 */
export function isAllowedGmailAddress(email: string): boolean {
  if (typeof email !== 'string') return false;
  const normalized = normalizeEmailAddress(email);
  if (!normalized || /\s/.test(normalized)) return false;

  const atParts = normalized.split('@');
  if (atParts.length !== 2) return false;

  const [localPart, domainPart] = atParts;
  if (domainPart !== GMAIL_DOMAIN) return false;
  if (localPart.length < 1 || localPart.length > 64) return false;
  if (!GMAIL_LOCAL_PART_PATTERN.test(localPart)) return false;
  if (localPart.startsWith('.') || localPart.endsWith('.') || localPart.includes('..')) {
    return false;
  }

  return true;
}

/**
 * Creates a typed error carrying the `auth/gmail-only` code so UI layers can
 * render a localized message consistently.
 */
export function createGmailOnlyError(
  message = 'Only @gmail.com email addresses are allowed.'
): Error & { code: typeof GMAIL_ONLY_ERROR_CODE } {
  const err = new Error(message) as Error & { code: typeof GMAIL_ONLY_ERROR_CODE };
  err.code = GMAIL_ONLY_ERROR_CODE;
  return err;
}

/**
 * Extracts a Firebase Auth error code from either `error.code` or a formatted
 * `Firebase: Error (auth/...).` message string.
 */
export function extractFirebaseErrorCode(err: unknown): string | null {
  if (err && typeof err === 'object') {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && code.startsWith('auth/')) {
      return code;
    }
    const message = (err as { message?: unknown }).message;
    if (typeof message === 'string') {
      const match = message.match(FIREBASE_ERROR_CODE_PATTERN);
      if (match?.[1]) return match[1].toLowerCase();
    }
  }
  if (typeof err === 'string') {
    const match = err.match(FIREBASE_ERROR_CODE_PATTERN);
    if (match?.[1]) return match[1].toLowerCase();
  }
  return null;
}
