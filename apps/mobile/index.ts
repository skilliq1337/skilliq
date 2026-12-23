import { registerRootComponent } from 'expo';
import App from './App';

// Register directly instead of importing `expo/AppEntry` so Metro resolves `./App`
// reliably inside Bun/workspace monorepos where `expo` lives under `node_modules/.bun/`.
registerRootComponent(App);
