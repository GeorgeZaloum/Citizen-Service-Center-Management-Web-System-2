import type { QueryClient } from "@tanstack/react-query";

import { IS_APP } from "./app-target";

/**
 * Android-only behaviour, loaded on start-up in the app build: the back button follows the
 * in-app history (and closes the app on the first page), the status bar takes the velvet colour,
 * and coming back to the app (after paying in the browser, say) refreshes the data on screen.
 */
export async function startNativeShell(client: QueryClient): Promise<void> {
  if (!IS_APP) return;
  const [{ App }, { StatusBar, Style }] = await Promise.all([
    import("@capacitor/app"),
    import("@capacitor/status-bar"),
  ]);
  void App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack && window.history.length > 1 && window.location.pathname !== "/citizen")
      window.history.back();
    else void App.exitApp();
  });
  void App.addListener("resume", () => void client.invalidateQueries());
  try {
    await StatusBar.setBackgroundColor({ color: "#0D2620" });
    await StatusBar.setStyle({ style: Style.Dark });
  } catch {
    // Not available (web preview): nothing to do.
  }
}

/** Opens a page outside the app (the payment page): the in-app browser tab on Android. */
export async function openExternal(url: string): Promise<void> {
  if (!IS_APP) {
    window.location.assign(url);
    return;
  }
  const { Browser } = await import("@capacitor/browser");
  await Browser.open({ url, toolbarColor: "#0D2620" });
}
