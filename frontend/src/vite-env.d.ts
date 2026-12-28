/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_USE_MOCKS?: string;
  readonly VITE_API_BASE_URL?: string;
  /** "android": the Capacitor app build (src/app/native). */
  readonly VITE_APP_TARGET?: string;
  /** The server built into the app ("http://192.168.1.20:8000"), set by build-apk.bat. */
  readonly VITE_APP_SERVER?: string;
  readonly VITE_API_PROXY_TARGET?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
