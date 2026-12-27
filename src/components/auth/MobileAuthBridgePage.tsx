import React, { useCallback, useEffect, useState } from 'react';
import {
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
} from 'firebase/auth';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { auth } from '../../lib/firebase.ts';
import { BrandLogo } from '../common/BrandLogo.tsx';

const ALLOWED_REDIRECT_URI = 'skilliq://oauth/callback';
const STATE_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

function readBridgeParams(): { redirect: string; state: string } | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const redirect = (params.get('redirect') || '').trim();
    const state = (params.get('state') || '').trim();
    if (redirect !== ALLOWED_REDIRECT_URI || !STATE_PATTERN.test(state)) {
      return null;
    }
    return { redirect, state };
  } catch {
    return null;
  }
}

function buildAppCallbackUrl(params: {
  state: string;
  idToken?: string;
  accessToken?: string;
  error?: string;
  errorDescription?: string;
}): string {
  const fragment = new URLSearchParams();
  fragment.set('state', params.state);
  if (params.idToken) fragment.set('idToken', params.idToken);
  if (params.accessToken) fragment.set('accessToken', params.accessToken);
  if (params.error) fragment.set('error', params.error);
  if (params.errorDescription) fragment.set('error_description', params.errorDescription);
  return `${ALLOWED_REDIRECT_URI}#${fragment.toString()}`;
}

function redirectBackToApp(url: string) {
  try {
    window.location.href = url;
  } catch {
    window.location.replace(url);
  }
}

export function MobileAuthBridgePage() {
  const [bridgeParams] = useState(() => readBridgeParams());
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'checking' | 'idle' | 'redirecting' | 'error'>(() => {
    const params = readBridgeParams();
    if (!params) return 'idle';
    try {
      return sessionStorage.getItem(`skilliq_mobile_oauth_redirect_${params.state}`) === '1'
        ? 'checking'
        : 'idle';
    } catch {
      return 'idle';
    }
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deepLinkUrl, setDeepLinkUrl] = useState<string | null>(null);

  const forwardCredential = useCallback(
    (idToken?: string, accessToken?: string) => {
      if (!bridgeParams || !idToken) {
        setStatus('error');
        setErrorMsg('Google did not return a valid sign-in token. Please try again.');
        return;
      }
      const callbackUrl = buildAppCallbackUrl({
        state: bridgeParams.state,
        idToken,
        accessToken,
      });
      setDeepLinkUrl(callbackUrl);
      setStatus('redirecting');
      redirectBackToApp(callbackUrl);
    },
    [bridgeParams]
  );

  // Only check getRedirectResult when we explicitly fell back to signInWithRedirect
  // (e.g., if popup was blocked). Do NOT auto-launch signInWithRedirect on load because
  // cross-origin storage partitioning (vercel.app vs firebaseapp.com) causes Chrome Android
  // to return null from getRedirectResult, forcing users to pick their Gmail account twice.
  useEffect(() => {
    if (!bridgeParams) return;
    const redirectFlagKey = `skilliq_mobile_oauth_redirect_${bridgeParams.state}`;
    let hadRedirectFallback = false;
    try {
      hadRedirectFallback = sessionStorage.getItem(redirectFlagKey) === '1';
    } catch {
      hadRedirectFallback = false;
    }
    if (!hadRedirectFallback) {
      return;
    }

    let active = true;
    void (async () => {
      try {
        const result = await getRedirectResult(auth);
        if (!active) return;
        try {
          sessionStorage.removeItem(redirectFlagKey);
        } catch {
          // ignore storage errors
        }
        if (result) {
          const cred = GoogleAuthProvider.credentialFromResult(result);
          if (cred?.idToken) {
            forwardCredential(cred.idToken, cred.accessToken);
            return;
          }
        }
        setStatus('idle');
      } catch (err) {
        if (!active) return;
        try {
          sessionStorage.removeItem(redirectFlagKey);
        } catch {
          // ignore storage errors
        }
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : 'Unable to complete Google sign-in.');
      }
    })();

    return () => {
      active = false;
    };
  }, [bridgeParams, forwardCredential]);

  const handleGoogleSignIn = async () => {
    if (!bridgeParams) return;
    setBusy(true);
    setErrorMsg(null);
    setStatus('idle');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const result = await signInWithPopup(auth, provider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      forwardCredential(cred?.idToken, cred?.accessToken);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          sessionStorage.setItem(`skilliq_mobile_oauth_redirect_${bridgeParams.state}`, '1');
        } catch {
          // ignore storage errors
        }
        await signInWithRedirect(auth, provider);
        return;
      }
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setStatus('idle');
        setErrorMsg('Sign-in was cancelled. Tap Continue with Google to try again.');
      } else {
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = () => {
    if (!bridgeParams) return;
    redirectBackToApp(buildAppCallbackUrl({ state: bridgeParams.state, error: 'cancelled' }));
  };

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100 flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0B1120] p-7 space-y-6 shadow-2xl">
        <div className="flex flex-col items-center text-center space-y-2">
          <BrandLogo forceTheme="dark" className="h-10 w-auto" />
          <h1 className="text-xl font-bold text-white">Sign in to SKILLIQ</h1>
          <p className="text-sm text-slate-400">
            Choose your Google (Gmail) account once and you will return straight to the app.
          </p>
        </div>

        {!bridgeParams ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 flex items-start gap-3 text-sm text-red-300">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <p>
              Invalid mobile sign-in link. Please return to the SKILLIQ app and tap Continue with Google again.
            </p>
          </div>
        ) : status === 'checking' ? (
          <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 flex items-center justify-center gap-3 text-sm text-blue-200">
            <Loader2 className="w-5 h-5 animate-spin shrink-0" />
            <p>Finishing Google sign-in...</p>
          </div>
        ) : status === 'redirecting' ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-center gap-3 text-sm text-emerald-300">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <p>Signed in! Returning you to the SKILLIQ app...</p>
            </div>
            {deepLinkUrl && (
              <a
                href={deepLinkUrl}
                className="w-full py-3.5 px-4 rounded-xl bg-blue-600 text-white font-semibold text-sm flex items-center justify-center hover:bg-blue-500 transition"
              >
                Open SKILLIQ App
              </a>
            )}
          </div>
        ) : (
          <>
            {errorMsg && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 flex items-start gap-2.5 text-sm text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>{errorMsg}</p>
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogleSignIn()}
              className="w-full py-3.5 px-4 rounded-xl bg-white text-slate-900 font-semibold text-sm flex items-center justify-center gap-3 hover:bg-slate-100 disabled:opacity-60 transition cursor-pointer"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <span className="font-bold text-base text-[#4285F4]">G</span>
              )}
              <span>Continue with Google (Gmail)</span>
            </button>

            <button
              type="button"
              onClick={handleCancel}
              className="w-full py-2.5 text-sm text-slate-400 hover:text-slate-200 transition cursor-pointer"
            >
              Cancel and return to app
            </button>
          </>
        )}
      </div>
    </div>
  );
}
