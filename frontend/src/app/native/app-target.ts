/**
 * The Android app (Capacitor, `npm run build:app`): the same React code, built with VITE_APP_TARGET=android.
 *
 * The app's pages run from the phone (http://localhost inside the app), and the API is the computer
 * that serves the center on the local network: its address is typed once in the app and kept on the
 * phone. Cookies do not travel between those two origins, so the app signs in with a session token
 * (auth/mobile/login/) sent in the `Authorization: Session <token>` header.
 */
export const IS_APP = import.meta.env.VITE_APP_TARGET === "android";

const SERVER_KEY = "csc.app.server";
const TOKEN_KEY = "csc.app.token";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Storage unavailable: the value lasts until the app closes.
  }
}

/** The computer that served the build (build-apk.bat writes its local address into the app), so the app
 * needs no setup on the phone; the address is asked only when that computer cannot be reached. */
const BUILT_IN_SERVER = import.meta.env.VITE_APP_SERVER || null;

/** "http://192.168.1.20:8000" (no trailing slash). */
export function serverUrl(): string | null {
  return read(SERVER_KEY) ?? BUILT_IN_SERVER;
}

/** Accepts "192.168.1.20", "192.168.1.20:8000" or a full URL; port 8000 by default. */
export function normalizeServer(input: string): string {
  let value = input.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
  const url = new URL(value);
  if (!url.port && url.protocol === "http:") url.port = "8000";
  return url.origin;
}

export function setServerUrl(url: string | null): void {
  write(SERVER_KEY, url);
}

export function appToken(): string | null {
  return read(TOKEN_KEY);
}

export function setAppToken(token: string | null): void {
  write(TOKEN_KEY, token);
}

/** A path the server returns ("/api/v1/services/stamp-types/1/image/") as a URL the app can load. */
export function serverAsset(path: string | null | undefined): string | null | undefined {
  if (!IS_APP || !path || !path.startsWith("/api/")) return path;
  const server = serverUrl();
  return server ? `${server}${path}` : path;
}
