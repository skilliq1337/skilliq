const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Watch monorepo shared packages and canonical domain/i18n modules without bundling Electron/Web UI.
config.watchFolders = [
  path.resolve(workspaceRoot, 'packages/shared-core'),
  path.resolve(workspaceRoot, 'packages/platform-adapters'),
  path.resolve(workspaceRoot, 'packages/release-contracts'),
  path.resolve(workspaceRoot, 'src/shared'),
  path.resolve(workspaceRoot, 'src/i18n'),
];

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// Required for Firebase JS SDK CJS modules on React Native / Hermes.
config.resolver.sourceExts = Array.from(new Set([...config.resolver.sourceExts, 'cjs']));
config.resolver.unstable_enablePackageExports = false;

config.resolver.extraNodeModules = {
  '@skilliq/shared-core': path.resolve(workspaceRoot, 'packages/shared-core/src/index.ts'),
  '@skilliq/platform-adapters': path.resolve(workspaceRoot, 'packages/platform-adapters/src/index.ts'),
  '@skilliq/release-contracts': path.resolve(workspaceRoot, 'packages/release-contracts/src/index.ts'),
};

module.exports = config;
