import { useSyncExternalStore } from "react";

import { servedLocally } from "@/lib/served-locally";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/**
 * Whether the site can reach its server as far as the browser knows; updates on the `online` / `offline`
 * events. Always true when this computer serves the site: no network is needed there.
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine || servedLocally(),
    () => true,
  );
}
