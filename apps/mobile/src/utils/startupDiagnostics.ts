/**
 * Zero-PII, zero-secret startup diagnostics helper for SKILLIQ Android.
 * Redacts Firebase API keys, Bearer tokens, JWTs, email addresses, and URL query strings
 * before storing or rendering any error summary.
 */

export type StartupPhase =
  | 'boot'
  | 'firebase-init'
  | 'app-mount'
  | 'navigator-mount'
  | 'ready';

export interface SanitizedStartupError {
  phase: StartupPhase;
  name: string;
  code?: string;
  message: string;
  isFatal: boolean;
  timestampIso: string;
}

const MAX_MESSAGE_LENGTH = 420;
const MAX_RECORDED_ERRORS = 5;

let currentPhase: StartupPhase = 'boot';
const recordedErrors: SanitizedStartupError[] = [];

export function setStartupPhase(phase: StartupPhase): void {
  currentPhase = phase;
}

export function getStartupPhase(): StartupPhase {
  return currentPhase;
}

export function redactSensitiveText(raw: string): string {
  return String(raw || '')
    // Redact Google/Firebase API keys
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_API_KEY]')
    // Redact Bearer tokens
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    // Redact JWTs
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g, '[REDACTED_JWT]')
    // Redact email addresses
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]')
    // Redact URL query strings / fragments that might contain tokens
    .replace(/(https?:\/\/[^\s?#]+)[?#][^\s]*/gi, '$1?[REDACTED]')
    .slice(0, MAX_MESSAGE_LENGTH);
}

export function sanitizeStartupError(
  error: unknown,
  options: { phase?: StartupPhase; isFatal?: boolean } = {}
): SanitizedStartupError {
  const phase = options.phase ?? currentPhase;
  const isFatal = Boolean(options.isFatal);
  const timestampIso = new Date().toISOString();

  if (error instanceof Error) {
    const maybeCode = (error as { code?: unknown }).code;
    return {
      phase,
      name: redactSensitiveText(error.name || 'Error').slice(0, 80),
      ...(typeof maybeCode === 'string' && maybeCode.trim()
        ? { code: redactSensitiveText(maybeCode.trim()).slice(0, 80) }
        : {}),
      message: redactSensitiveText(error.message || 'Unknown startup error'),
      isFatal,
      timestampIso,
    };
  }

  return {
    phase,
    name: 'Error',
    message: redactSensitiveText(typeof error === 'string' ? error : 'Unknown startup error'),
    isFatal,
    timestampIso,
  };
}

export function recordStartupError(
  error: unknown,
  options: { phase?: StartupPhase; isFatal?: boolean } = {}
): SanitizedStartupError {
  const sanitized = sanitizeStartupError(error, options);
  recordedErrors.push(sanitized);
  if (recordedErrors.length > MAX_RECORDED_ERRORS) {
    recordedErrors.shift();
  }
  return sanitized;
}

export function getRecordedStartupErrors(): ReadonlyArray<SanitizedStartupError> {
  return recordedErrors;
}

export function formatStartupErrorReport(entry: SanitizedStartupError): string {
  const codeLine = entry.code ? `\nCode: ${entry.code}` : '';
  return `Phase: ${entry.phase}\nType: ${entry.name}${codeLine}\nMessage: ${entry.message}`;
}
