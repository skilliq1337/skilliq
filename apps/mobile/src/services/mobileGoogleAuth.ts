import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import {
  GoogleAuthProvider,
  reauthenticateWithCredential,
  signInWithCredential,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  getOptionalMobileApiBaseUrl,
  validateMobileApiBaseUrl,
} from '../config/firebaseMobileConfig.ts';

export const MOBILE_OAUTH_CALLBACK_URI = 'skilliq://oauth/callback';
const DEFAULT_AUTH_BRIDGE_BASE_URL = 'https://skilliq-1337.vercel.app';
const OAUTH_STATE_STORE_KEY = 'skilliq_mobile_google_oauth_state';
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

interface StoredOAuthState {
  state: string;
  createdAt: number;
}

export interface ParsedGoogleCallback {
  ok: true;
  state: string;
  idToken: string;
  accessToken?: string;
}

export interface ParsedGoogleCallbackError {
  ok: false;
  state?: string;
  error: string;
  cancelled?: boolean;
}

function generateNonce(length = 32): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const cryptoObj = (globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array } })
    .crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(length);
    cryptoObj.getRandomValues(bytes);
    return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  }
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function buildMobileGoogleAuthUrl(state: string, baseUrlOverride?: string): string {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(state)) {
    throw new Error('Invalid OAuth state nonce.');
  }
  const rawBase = baseUrlOverride ?? getOptionalMobileApiBaseUrl() ?? DEFAULT_AUTH_BRIDGE_BASE_URL;
  const safeBase = validateMobileApiBaseUrl(rawBase);
  const url = new URL('/mobile-auth', safeBase);
  url.searchParams.set('redirect', MOBILE_OAUTH_CALLBACK_URI);
  url.searchParams.set('state', state);
  return url.toString();
}

export function parseMobileGoogleCallbackUrl(
  rawUrl: string
): ParsedGoogleCallback | ParsedGoogleCallbackError | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  if (!rawUrl.startsWith(MOBILE_OAUTH_CALLBACK_URI)) return null;

  const rest = rawUrl.slice(MOBILE_OAUTH_CALLBACK_URI.length);
  const hashIdx = rest.indexOf('#');
  const queryIdx = rest.indexOf('?');
  const paramStr =
    hashIdx >= 0
      ? rest.slice(hashIdx + 1)
      : queryIdx >= 0
        ? rest.slice(queryIdx + 1)
        : '';

  const params = new URLSearchParams(paramStr);
  const state = params.get('state')?.trim() || undefined;
  const err = params.get('error')?.trim();

  if (err) {
    const cancelled = err === 'cancelled' || err === 'access_denied' || err === 'popup_closed';
    return {
      ok: false,
      state,
      cancelled,
      error: cancelled
        ? 'Google sign-in was cancelled.'
        : params.get('error_description')?.trim() || 'Google sign-in failed. Please try again.',
    };
  }

  const idToken = params.get('idToken')?.trim() || '';
  const accessToken = params.get('accessToken')?.trim() || undefined;

  if (!state || !/^[A-Za-z0-9_-]{16,128}$/.test(state)) {
    return { ok: false, state, error: 'Missing or invalid sign-in security state.' };
  }
  if (!idToken) {
    return { ok: false, state, error: 'Missing Google sign-in token. Please try again.' };
  }

  return { ok: true, state, idToken, accessToken };
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function startMobileGoogleSignIn(): Promise<string | null> {
  const state = generateNonce(32);
  const payload: StoredOAuthState = { state, createdAt: Date.now() };
  await SecureStore.setItemAsync(OAUTH_STATE_STORE_KEY, JSON.stringify(payload));
  const authUrl = buildMobileGoogleAuthUrl(state);
  const parsedAuth = new URL(authUrl);
  if (
    parsedAuth.protocol !== 'https:' ||
    (parsedAuth.hostname !== 'accounts.google.com' &&
      !parsedAuth.hostname.endsWith('.skilliq1337.online') &&
      parsedAuth.hostname !== 'skilliq1337.online' &&
      parsedAuth.hostname !== 'skilliq-1337.vercel.app')
  ) {
    await SecureStore.deleteItemAsync(OAUTH_STATE_STORE_KEY).catch(() => {});
    throw new Error('Blocked unexpected sign-in redirect URL.');
  }
  try {
    const result = await WebBrowser.openAuthSessionAsync(authUrl, MOBILE_OAUTH_CALLBACK_URI, {
      showInRecents: false,
      preferEphemeralSession: false,
      createTask: false,
    });
    if (result.type === 'success' && result.url) {
      return result.url;
    }
    if (result.type === 'cancel' || result.type === 'dismiss') {
      await SecureStore.deleteItemAsync(OAUTH_STATE_STORE_KEY).catch(() => {});
      return null;
    }
    return null;
  } catch {
    // Fallback to system browser if Custom Tabs auth session is unavailable on this device/build
    try {
      await Linking.openURL(authUrl);
      return null;
    } catch {
      await SecureStore.deleteItemAsync(OAUTH_STATE_STORE_KEY).catch(() => {});
      throw new Error('Unable to open Google sign-in on this device.');
    }
  }
}

const inFlightCallbacks = new Map<string, Promise<'ignored' | 'signed-in'>>();
const completedStates = new Set<string>();

async function consumeValidatedGoogleCallback(rawUrl: string): Promise<ParsedGoogleCallback | null> {
  const parsed = parseMobileGoogleCallbackUrl(rawUrl);
  if (!parsed) return null;

  let stored: StoredOAuthState | null = null;
  try {
    const raw = await SecureStore.getItemAsync(OAUTH_STATE_STORE_KEY);
    if (raw) stored = JSON.parse(raw) as StoredOAuthState;
  } catch {
    stored = null;
  } finally {
    await SecureStore.deleteItemAsync(OAUTH_STATE_STORE_KEY).catch(() => {});
  }

  if (!parsed.ok) {
    throw new Error(parsed.error);
  }

  if (
    !stored ||
    typeof stored.state !== 'string' ||
    typeof stored.createdAt !== 'number' ||
    Date.now() - stored.createdAt > OAUTH_STATE_TTL_MS ||
    !constantTimeEquals(stored.state, parsed.state)
  ) {
    throw new Error('Google sign-in session expired or did not match. Please try again.');
  }

  return parsed;
}

export async function completeMobileGoogleSignInFromUrl(
  rawUrl: string,
  authInstance: Auth
): Promise<'ignored' | 'signed-in'> {
  const parsed = parseMobileGoogleCallbackUrl(rawUrl);
  if (!parsed) return 'ignored';

  const stateKey = parsed.state;
  if (stateKey && completedStates.has(stateKey)) {
    return 'ignored';
  }
  if (stateKey && inFlightCallbacks.has(stateKey)) {
    return inFlightCallbacks.get(stateKey)!;
  }

  const task = (async (): Promise<'ignored' | 'signed-in'> => {
    const validated = await consumeValidatedGoogleCallback(rawUrl);
    if (!validated) return 'ignored';

    const credential = GoogleAuthProvider.credential(validated.idToken, validated.accessToken);
    await signInWithCredential(authInstance, credential);
    completedStates.add(validated.state);
    return 'signed-in';
  })();

  if (stateKey) {
    inFlightCallbacks.set(stateKey, task);
    void task.finally(() => {
      inFlightCallbacks.delete(stateKey);
    });
  }

  return task;
}

export async function reauthenticateMobileGoogleFromUrl(
  rawUrl: string,
  user: User
): Promise<boolean> {
  const validated = await consumeValidatedGoogleCallback(rawUrl);
  if (!validated) return false;
  const credential = GoogleAuthProvider.credential(validated.idToken, validated.accessToken);
  await reauthenticateWithCredential(user, credential);
  completedStates.add(validated.state);
  return true;
}
