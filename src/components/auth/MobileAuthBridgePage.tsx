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

function redirectBackToApp(params: {
  state: string;
  idToken?: string;
  accessToken?: string;
  error?: string;
  errorDescription?: string;
}) {
  const fragment = new URLSearchParams();
  fragment.set('state', params.state);
  if (params.idToken) fragment.set('idToken', params.idToken);
  if (params.accessToken) fragment.set('accessToken', params.accessToken);
  if (params.error) fragment.set('error', params.error);
  if (params.errorDescription) fragment.set('error_description', params.errorDescription);
  window.location.replace(`${ALLOWED_REDIRECT_URI}#${fragment.toString()}`);
}

export function MobileAuthBridgePage() {
  const [bridgeParams] = useState(() => readBridgeParams());
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<'starting' | 'idle' | 'redirecting' | 'error'>(
    () => (readBridgeParams() ? 'starting' : 'idle')
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deepLinkUrl, setDeepLinkUrl] = useState<string | null>(null);

  const forwardCredential = useCallback(
    (idToken?: string, accessToken?: string) => {
      if (!bridgeParams || !idToken) {
        setStatus('error');
        setErrorMsg('Google did not return a valid sign-in token. Please try again.');
        return;
      }
      const fragment = new URLSearchParams();
      fragment.set('state', bridgeParams.state);
      fragment.set('idToken', idToken);
      if (accessToken) fragment.set('accessToken', accessToken);
      setDeepLinkUrl(`${ALLOWED_REDIRECT_URI}#${fragment.toString()}`);
      setStatus('redirecting');
      redirectBackToApp({
        state: bridgeParams.state,
        idToken,
        accessToken,
      });
    },
    [bridgeParams]
  );

  useEffect(() => {
    if (!bridgeParams) return;
    let active = true;
    const autoStartKey = `skilliq_mobile_oauth_autostarted_${bridgeParams.state}`;
    void (async () => {
      try {
        const result = await getRedirectResult(auth);
        if (!active) return;
        if (result) {
          try {
            sessionStorage.removeItem(autoStartKey);
          } catch {
            // ignore storage errors
          }
          const cred = GoogleAuthProvider.credentialFromResult(result);
          if (cred?.idToken) {
            forwardCredential(cred.idToken, cred.accessToken);
            return;
          }
        }
        let alreadyStarted = false;
        try {
          alreadyStarted = sessionStorage.getItem(autoStartKey) === '1';
        } catch {
          alreadyStarted = false;
        }
        if (!alreadyStarted) {
          try {
            sessionStorage.setItem(autoStartKey, '1');
          } catch {
            // ignore storage errors
          }
          const provider = new GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          await signInWithRedirect(auth, provider);
          return;
        }
        setStatus('idle');
      } catch (err) {
        if (!active) return;
        try {
          sessionStorage.removeItem(autoStartKey);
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
    redirectBackToApp({ state: bridgeParams.state, error: 'cancelled' });
  };

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100 flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0B1120] p-7 space-y-6 shadow-2xl">
        <div className="flex flex-col items-center text-center space-y-2">
          <BrandLogo forceTheme="dark" className="h-10 w-auto" />
          <h1 className="text-xl font-bold text-white">Continue to SKILLIQ Android</h1>
          <p className="text-sm text-slate-400">
            Sign in securely with your Google (Gmail) account to return straight to the SKILLIQ mobile app.
          </p>
        </div>

        {!bridgeParams ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 flex items-start gap-3 text-sm text-red-300">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <p>
              Invalid mobile sign-in link. Please return to the SKILLIQ app and tap Continue with Google again.
            </p>
          </div>
        ) : status === 'starting' ? (
          <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-4 flex items-center justify-center gap-3 text-sm text-blue-200">
            <Loader2 className="w-5 h-5 animate-spin shrink-0" />
            <p>Opening Google account selector...</p>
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
                Return to SKILLIQ App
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
