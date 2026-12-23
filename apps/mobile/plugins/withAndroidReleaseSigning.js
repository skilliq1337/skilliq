const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER_START = '// SKILLIQ_RELEASE_SIGNING_CONFIG_START';
const MARKER_END = '// SKILLIQ_RELEASE_SIGNING_CONFIG_END';

const RELEASE_SIGNING_SNIPPET = `        ${MARKER_START}
        release {
            def storeFileProp = project.findProperty('MYAPP_UPLOAD_STORE_FILE') ?: System.getenv('ORG_GRADLE_PROJECT_MYAPP_UPLOAD_STORE_FILE')
            def storePasswordProp = project.findProperty('MYAPP_UPLOAD_STORE_PASSWORD') ?: System.getenv('ORG_GRADLE_PROJECT_MYAPP_UPLOAD_STORE_PASSWORD')
            def keyAliasProp = project.findProperty('MYAPP_UPLOAD_KEY_ALIAS') ?: System.getenv('ORG_GRADLE_PROJECT_MYAPP_UPLOAD_KEY_ALIAS')
            def keyPasswordProp = project.findProperty('MYAPP_UPLOAD_KEY_PASSWORD') ?: System.getenv('ORG_GRADLE_PROJECT_MYAPP_UPLOAD_KEY_PASSWORD')
            if (storeFileProp && storePasswordProp && keyAliasProp && keyPasswordProp) {
                storeFile file(storeFileProp)
                storePassword storePasswordProp
                keyAlias keyAliasProp
                keyPassword keyPasswordProp
            }
        }
        ${MARKER_END}`;

const RELEASE_BUILD_TYPE_SIGNING_LINE = `            signingConfig (signingConfigs.release.storeFile != null ? signingConfigs.release : signingConfigs.debug)`;

/**
 * Expo config plugin that wires Android release keystore signing (`MYAPP_UPLOAD_*` Gradle
 * properties or `ORG_GRADLE_PROJECT_MYAPP_UPLOAD_*` environment variables) into
 * `android/app/build.gradle` during `expo prebuild`.
 *
 * Without this plugin, Expo's generated `build.gradle` always signs `release` builds with
 * `signingConfigs.debug`, which is rejected by Google Play and unsafe for production APKs.
 */
function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (contents.includes(MARKER_START)) {
      return cfg;
    }

    // Insert release signingConfig right after the debug signingConfig block
    const signingBlockPattern = /(signingConfigs\s*\{[\s\S]*?debug\s*\{[\s\S]*?\n\s*\})/;
    if (!signingBlockPattern.test(contents)) {
      throw new Error(
        'withAndroidReleaseSigning: could not locate signingConfigs.debug block in android/app/build.gradle'
      );
    }
    contents = contents.replace(signingBlockPattern, `$1\n${RELEASE_SIGNING_SNIPPET}`);

    // Replace release buildType signingConfig assignment
    const releaseSigningPattern = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/;
    if (!releaseSigningPattern.test(contents)) {
      throw new Error(
        'withAndroidReleaseSigning: could not locate release signingConfig in android/app/build.gradle'
      );
    }
    contents = contents.replace(
      releaseSigningPattern,
      `$1${RELEASE_BUILD_TYPE_SIGNING_LINE.trimStart()}`
    );

    cfg.modResults.contents = contents;
    return cfg;
  });
}

module.exports = withAndroidReleaseSigning;
