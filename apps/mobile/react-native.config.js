/**
 * Explicit React Native autolinking override for `expo` inside Bun's isolated monorepo layout.
 *
 * `expo-modules-autolinking` loads `expo/react-native.config.js` through `require-from-string`
 * using the workspace symlink path (`apps/mobile/node_modules/expo/...`). Because `expo-modules-autolinking`
 * is a transitive dependency of `expo` inside `node_modules/.bun`, resolving it from the symlink path
 * throws MODULE_NOT_FOUND, which autolinking silently catches and falls back to `expo/android/build.gradle`'s
 * `namespace "expo.core"` instead of `expo.modules.ExpoModulesPackage`.
 */
module.exports = {
  dependencies: {
    expo: {
      platforms: {
        android: {
          packageImportPath: 'import expo.modules.ExpoModulesPackage;',
          packageInstance: 'new ExpoModulesPackage()',
        },
      },
    },
  },
};
