import { IS_APP } from "@/app/native/app-target";

const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/**
 * Whether this computer itself serves the site (start-dev.bat): it then works with no network at all,
 * so the browser's "offline" says nothing about reaching the server. Never true in the Android app,
 * whose pages are also on http://localhost while its server is another computer.
 */
export function servedLocally(hostname: string = window.location.hostname, isApp: boolean = IS_APP): boolean {
  return !isApp && LOOPBACK_HOSTS.includes(hostname);
}
