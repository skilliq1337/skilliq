import { describe, expect, it } from 'vitest';
import {
  GMAIL_ONLY_ERROR_CODE,
  createGmailOnlyError,
  extractFirebaseErrorCode,
  isAllowedGmailAddress,
  normalizeEmailAddress,
} from '../src/shared/authValidation.ts';

describe('authValidation (Gmail-only email authentication)', () => {
  it('accepts valid @gmail.com addresses and normalizes whitespace/case', () => {
    expect(isAllowedGmailAddress('learner@gmail.com')).toBe(true);
    expect(isAllowedGmailAddress('  Learner.Name+tag@GMAIL.COM  ')).toBe(true);
    expect(isAllowedGmailAddress('user_123-test@gmail.com')).toBe(true);
    expect(isAllowedGmailAddress('a@gmail.com')).toBe(true);
    expect(normalizeEmailAddress('  MyUser@Gmail.COM ')).toBe('myuser@gmail.com');
  });

  it('rejects non-Gmail and disposable domains', () => {
    const disallowed = [
      'fake@yopmail.com',
      'temp@mailinator.com',
      'user@yahoo.com',
      'user@hotmail.com',
      'user@outlook.com',
      'user@proton.me',
      'user@googlemail.com',
      'user@gmail.com.evil.com',
      'user@sub.gmail.com',
      'user@fakegmail.com',
      'user@gmail.org',
    ];

    for (const email of disallowed) {
      expect(isAllowedGmailAddress(email), `should reject ${email}`).toBe(false);
    }
  });

  it('rejects malformed email addresses', () => {
    const malformed = [
      '',
      '   ',
      '@gmail.com',
      'user@',
      'user@@gmail.com',
      'user@name@gmail.com',
      '.leading@gmail.com',
      'trailing.@gmail.com',
      'double..dot@gmail.com',
      'has space@gmail.com',
      `${'a'.repeat(65)}@gmail.com`,
    ];

    for (const email of malformed) {
      expect(isAllowedGmailAddress(email), `should reject ${email}`).toBe(false);
    }
  });

  it('creates typed gmail-only errors and extracts Firebase auth error codes', () => {
    const gmailErr = createGmailOnlyError('Only Gmail allowed');
    expect(gmailErr.code).toBe(GMAIL_ONLY_ERROR_CODE);
    expect(gmailErr.message).toBe('Only Gmail allowed');
    expect(extractFirebaseErrorCode(gmailErr)).toBe('auth/gmail-only');

    expect(
      extractFirebaseErrorCode(new Error('Firebase: Error (auth/popup-closed-by-user).'))
    ).toBe('auth/popup-closed-by-user');
    expect(extractFirebaseErrorCode({ code: 'auth/invalid-credential' })).toBe(
      'auth/invalid-credential'
    );
    expect(extractFirebaseErrorCode(new Error('Network failure'))).toBeNull();
  });
});
