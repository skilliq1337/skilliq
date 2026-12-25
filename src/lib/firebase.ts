import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import {
  enableNetwork,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer,
} from 'firebase/firestore';

// Client Firebase configuration for SKILLIQ Desktop (skilliq1337school)
// Note: Firebase Web API keys identify the public Firebase project and are protected by Firestore Security Rules.
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCRF2mKBmhkl2h_WOlLikd0jCGZa8Fuqjg',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'skilliq1337school.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'skilliq1337school',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'skilliq1337school.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '122781032523',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:122781032523:web:c63602501c02c7a58aedce',
};

export const FIREBASE_DATABASE_ID = import.meta.env.VITE_FIREBASE_DATABASE_ID || '(default)';
export const INITIAL_ADMIN_EMAIL = 'skilliq1337@gmail.com';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createAuthInstance(): Auth {
  if (typeof window === 'undefined') {
    return getAuth(app);
  }
  try {
    return initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = createAuthInstance();

function createFirestoreInstance() {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        experimentalLongPollingOptions: {
          timeoutSeconds: 15,
        },
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      FIREBASE_DATABASE_ID
    );
  } catch {
    return getFirestore(app, FIREBASE_DATABASE_ID);
  }
}

export const db = createFirestoreInstance();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isTransientOfflineError(error: unknown): boolean {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    code === 'unavailable' ||
    message.includes('the client is offline') ||
    message.includes('unavailable') ||
    message.includes('network')
  );
}

let connectionCheckInFlight: Promise<{ ok: boolean; error?: string }> | null = null;

export async function testFirestoreConnection(): Promise<{ ok: boolean; error?: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'offline' };
  }
  if (connectionCheckInFlight) {
    return connectionCheckInFlight;
  }

  connectionCheckInFlight = (async () => {
    const healthRef = doc(db, 'categories', '_healthcheck_');
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await getDocFromServer(healthRef);
        return { ok: true };
      } catch (error) {
        if (!isTransientOfflineError(error)) {
          // A server-side response (e.g. not-found / permission-denied) confirms connectivity.
          return { ok: true };
        }
        if (attempt === 0) {
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            return { ok: false, error: 'offline' };
          }
          await enableNetwork(db).catch(() => undefined);
          await new Promise((resolve) => setTimeout(resolve, 2000));
          continue;
        }
        const message = error instanceof Error ? error.message : String(error);
        console.warn('Firestore connection check deferred (offline or unavailable):', message);
        return { ok: false, error: message };
      }
    }
    return { ok: false, error: 'offline' };
  })().finally(() => {
    connectionCheckInFlight = null;
  });

  return connectionCheckInFlight;
}
