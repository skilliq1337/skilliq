import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import * as firebaseAuth from 'firebase/auth';
import type { Auth, Persistence } from 'firebase/auth';
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';
import { getMobileFirebaseClientConfig } from '../config/firebaseMobileConfig.ts';

const firebaseConfig = getMobileFirebaseClientConfig();

export const MOBILE_INITIAL_ADMIN_EMAIL = 'skilliq1337@gmail.com';
export const MOBILE_FIREBASE_DATABASE_ID = firebaseConfig.databaseId;

export const mobileFirebaseApp: FirebaseApp = getApps().length
  ? getApp()
  : initializeApp({
      apiKey: firebaseConfig.apiKey,
      authDomain: firebaseConfig.authDomain,
      projectId: firebaseConfig.projectId,
      storageBucket: firebaseConfig.storageBucket,
      messagingSenderId: firebaseConfig.messagingSenderId,
      appId: firebaseConfig.appId,
    });

type GetReactNativePersistenceFn = (storage: typeof AsyncStorage) => Persistence;

export type MobileAuthPersistenceMode =
  | 'firebase-rn-async-storage'
  | 'compat-rn-async-storage'
  | 'existing-instance'
  | 'memory-non-rn';

const STORAGE_PROBE_KEY = '__skilliq_auth_storage_probe__';

function isReactNativeRuntime(): boolean {
  return typeof navigator !== 'undefined' && navigator.product === 'ReactNative';
}

/**
 * Matches `@firebase/auth/dist/rn/index.js`'s `getReactNativePersistence` class contract
 * so Android auth state stays persisted in AsyncStorage even if a bundler resolves a non-RN entrypoint.
 * Returns a constructor whose instances implement the internal Persistence interface (`type: 'LOCAL'`).
 */
export function createAsyncStorageAuthPersistence(storage: typeof AsyncStorage): Persistence {
  class ReactNativeAsyncStoragePersistence {
    static readonly type = 'LOCAL';
    readonly type = 'LOCAL';

    async _isAvailable(): Promise<boolean> {
      try {
        if (!storage) return false;
        await storage.setItem(STORAGE_PROBE_KEY, '1');
        await storage.removeItem(STORAGE_PROBE_KEY);
        return true;
      } catch {
        return false;
      }
    }

    _set(key: string, value: unknown): Promise<void> {
      return storage.setItem(key, JSON.stringify(value));
    }

    async _get(key: string): Promise<unknown> {
      const json = await storage.getItem(key);
      return json ? (JSON.parse(json) as unknown) : null;
    }

    _remove(key: string): Promise<void> {
      return storage.removeItem(key);
    }

    _addListener(_key: string, _listener: () => void): void {
      // Cross-tab listeners are not applicable on React Native.
    }

    _removeListener(_key: string, _listener: () => void): void {
      // Cross-tab listeners are not applicable on React Native.
    }
  }
  return ReactNativeAsyncStoragePersistence as unknown as Persistence;
}

function isAuthAlreadyInitializedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  return code === 'auth/already-initialized';
}

let persistenceMode: MobileAuthPersistenceMode = 'memory-non-rn';

function createMobileAuth(): Auth {
  const rnPersistenceFactory = (
    firebaseAuth as unknown as { getReactNativePersistence?: GetReactNativePersistenceFn }
  ).getReactNativePersistence;

  if (typeof rnPersistenceFactory === 'function') {
    try {
      persistenceMode = 'firebase-rn-async-storage';
      return firebaseAuth.initializeAuth(mobileFirebaseApp, {
        persistence: rnPersistenceFactory(AsyncStorage),
      });
    } catch (err) {
      if (isAuthAlreadyInitializedError(err)) {
        persistenceMode = 'existing-instance';
        return firebaseAuth.getAuth(mobileFirebaseApp);
      }
      console.warn('Firebase RN AsyncStorage Auth initialization failed:', err);
      throw err;
    }
  }

  if (isReactNativeRuntime()) {
    try {
      persistenceMode = 'compat-rn-async-storage';
      return firebaseAuth.initializeAuth(mobileFirebaseApp, {
        persistence: createAsyncStorageAuthPersistence(AsyncStorage),
      });
    } catch (err) {
      if (isAuthAlreadyInitializedError(err)) {
        persistenceMode = 'existing-instance';
        return firebaseAuth.getAuth(mobileFirebaseApp);
      }
      console.warn('Compat React Native Auth persistence initialization failed:', err);
      throw err;
    }
  }

  persistenceMode = 'memory-non-rn';
  return firebaseAuth.getAuth(mobileFirebaseApp);
}

export const mobileAuth: Auth = createMobileAuth();

export function getMobileAuthPersistenceMode(): MobileAuthPersistenceMode {
  return persistenceMode;
}

function createMobileFirestore(): Firestore {
  try {
    return initializeFirestore(
      mobileFirebaseApp,
      {
        experimentalForceLongPolling: true,
      },
      MOBILE_FIREBASE_DATABASE_ID
    );
  } catch {
    return getFirestore(mobileFirebaseApp, MOBILE_FIREBASE_DATABASE_ID);
  }
}

export const mobileDb: Firestore = createMobileFirestore();
