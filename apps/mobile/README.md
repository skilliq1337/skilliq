# SKILLIQ Android App (`@skilliq/mobile`)

Native Expo SDK 53 + React Native + TypeScript Android app inside the SKILLIQ monorepo (`edu.skilliq.mobile`, independent versioning from Desktop).

## Cloud CI/CD (No Local Android Studio Required)
Workflow: `.github/workflows/android-release.yml`
- **Tags**: `android-v*.*.*` (independent from Desktop `v*.*.*` tags and `latest` release).
- **Manual run**: GitHub Actions → **Release — Android (APK & Play Store AAB)** (`build_type`: `both | apk | aab`, `publish_release`: `false` by default).
- **Required GitHub Secrets for signed production releases**:
  - `ANDROID_KEYSTORE_BASE64` — base64-encoded release `.jks` keystore
  - `ANDROID_KEYSTORE_PASSWORD`
  - `ANDROID_KEY_ALIAS`
  - `ANDROID_KEY_PASSWORD`
  - Optional public overrides (repo Variables or Secrets): `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_APP_ID`

## Permanent Android Download Links (Independent from Desktop)
Once the **first signed production** `android-vX.Y.Z` release is published with both APK and AAB, the workflow atomically updates the `android-latest` rolling alias (with `--latest=false` so Desktop's `latest` release is untouched):

- **Direct APK**: `https://github.com/skilliq1337/skilliq/releases/download/android-latest/SKILLIQ-Android.apk`
- **Play Store AAB**: `https://github.com/skilliq1337/skilliq/releases/download/android-latest/SKILLIQ-Android.aab`
- **Release Manifest**: `https://github.com/skilliq1337/skilliq/releases/download/android-latest/android-manifest.json`
- **SHA-256 Checksums**: `https://github.com/skilliq1337/skilliq/releases/download/android-latest/SHA256SUMS-android.txt`

Prereleases (`android-vX.Y.Z-alpha.N` / `android-vX.Y.Z-beta.N`) update `android-alpha` / `android-beta` only and never modify `android-latest`. Do not embed these URLs as live download buttons until the first signed Android release has been published and verified.

## Security & Platform Boundaries
- Official YouTube embeds only (`https://www.youtube.com/embed/...`); no offline audiovisual downloading.
- Conversations use participant-gated Firestore rules over TLS (**no client-side cryptographic E2EE**).
- Firebase Auth persists via React Native `AsyncStorage` (`getReactNativePersistence` from `@firebase/auth/dist/rn/index.js`) inside the app sandbox with `allowBackup: false`.
