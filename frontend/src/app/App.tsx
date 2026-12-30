import { useEffect, useState } from "react";
import { RouterProvider } from "react-router-dom";

import { OfflineScreen } from "@/components/common/OfflineScreen";
import { useAuthStore } from "@/features/auth/store";

import { NativeGate } from "./native/NativeGate";
import { AppProviders } from "./providers";
import { startNativeShell } from "./native/native-shell";

import { queryClient } from "./query-client";
import { startSplash, useSplashHold } from "./splash";
import { createAppRouter } from "./router";

export function App() {
  const [router] = useState(createAppRouter);
  const bootstrap = useAuthStore((state) => state.bootstrap);

  const status = useAuthStore((state) => state.status);
  useSplashHold(status === "idle" || status === "loading");

  // Start-up: CSRF cookie, then GET /auth/me/ to restore the session.
  useEffect(() => {
    startSplash();
    void bootstrap();
    void startNativeShell(queryClient);
  }, [bootstrap]);

  return (
    <AppProviders client={queryClient}>
      <NativeGate>
        <RouterProvider router={router} future={{ v7_startTransition: true }} />
      </NativeGate>
      <OfflineScreen />
    </AppProviders>
  );
}
