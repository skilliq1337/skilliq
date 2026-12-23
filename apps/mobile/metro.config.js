const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Allow Metro to resolve @skilliq/* workspace packages and shared src/ modules
config.watchFolders = [workspaceRoot];

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

config.resolver.extraNodeModules = {
  '@skilliq/shared-core': path.resolve(workspaceRoot, 'packages/shared-core/src/index.ts'),
  '@skilliq/platform-adapters': path.resolve(
    workspaceRoot,
    'packages/platform-adapters/src/index.ts'
  ),
  '@skilliq/release-contracts': path.resolve(
    workspaceRoot,
    'packages/release-contracts/src/index.ts'
  ),
};

// Prefer React Native entrypoints (ensures @firebase/auth resolves to dist/rn/index.js
// which exports getReactNativePersistence for Android session persistence across restarts).
config.resolver.resolverMainFields = ['react-native', 'browser', 'main'];

// Firebase JS SDK ships .cjs entrypoints for React Native Metro bundling
if (!config.resolver.sourceExts.includes('cjs')) {
  config.resolver.sourceExts.push('cjs');
}
config.resolver.unstable_enablePackageExports = false;

module.exports = config;
