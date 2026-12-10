# SKILLIQ Mobile Foundation (`@skilliq/mobile`)

Status: **Architecture & Foundation Prepared (Android / iOS native builds not yet compiled or signed).**

## Shared Contracts Consumed
- `@skilliq/shared-core` — Course, lesson, interval, XP, certificate, telemetry, and SemVer models.
- `@skilliq/platform-adapters` — Strictly isolated native `PlatformAdapterBundle` (no Electron IPC or DOM dependencies).
- Firebase Project (`skilliq1337school`) & Express `/api/*` backend — Consistent user accounts, lesson IDs, progress validation, certificates, and RBAC.

## Compliance Boundaries
- YouTube playback must use official embedded players only (`https://www.youtube.com/embed/...`).
- Unofficial video downloading, extraction, or offline audiovisual caching is explicitly prohibited (`supportsOfflineYouTubeAudiovisualCache: false`).
- Authentication persistence on Android/iOS must use native Firebase Auth persistence with OS Keystore/Keychain-backed storage rather than sharing raw tokens across devices.

## Remaining Native Work Before Mobile Release
1. Install React Native / Expo SDK dependencies (`expo`, `react-native`, `@react-native-async-storage/async-storage`, `react-native-webview`, `@react-native-firebase/auth` or Expo Firebase Auth).
2. Configure Google Play signing keystore & Apple App Store Connect provisioning profiles.
3. Execute native Android Emulator & iOS Simulator runtime verification.
