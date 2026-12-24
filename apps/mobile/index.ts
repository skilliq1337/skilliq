import { registerRootComponent } from 'expo';
import App from './App';
import {
  formatStartupErrorReport,
  recordStartupError,
  setStartupPhase,
} from './src/utils/startupDiagnostics.ts';

type GlobalErrorUtils = {
  getGlobalHandler?: () => ((error: unknown, isFatal?: boolean) => void) | undefined;
  setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
};

const errorUtils = (globalThis as unknown as { ErrorUtils?: GlobalErrorUtils }).ErrorUtils;
if (errorUtils?.getGlobalHandler && errorUtils?.setGlobalHandler) {
  const previousHandler = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    const sanitized = recordStartupError(error, { isFatal: Boolean(isFatal) });
    console.error('[SKILLIQ GlobalError]', formatStartupErrorReport(sanitized));
    previousHandler?.(error, isFatal);
  });
}

setStartupPhase('boot');

// Register directly instead of importing `expo/AppEntry` so Metro resolves `./App`
// reliably inside Bun/workspace monorepos where `expo` lives under `node_modules/.bun/`.
registerRootComponent(App);
