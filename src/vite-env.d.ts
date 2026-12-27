/// <reference types="vite/client" />

declare const __SKILLIQ_APP_VERSION__: string | undefined;
declare const __SKILLIQ_DISPLAY_VERSION__: string | undefined;
declare const __SKILLIQ_RELEASE_LABEL__: string | undefined;
declare const __SKILLIQ_RELEASE_STAGE__: string | undefined;
declare const __SKILLIQ_BUILD_ID__: string | undefined;
declare const __SKILLIQ_BUILD_TIME__: string | undefined;
declare const __SKILLIQ_WHATS_NEW__:
  | {
      version: string;
      date: string;
      title: string;
      summary: string;
      highlights: readonly string[];
    }
  | undefined;
