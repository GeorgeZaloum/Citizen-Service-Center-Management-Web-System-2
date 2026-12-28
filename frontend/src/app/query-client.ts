import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "@/api/errors";
import { servedLocally } from "@/lib/served-locally";

export function createQueryClient(): QueryClient {
  // "online" (the default) pauses every request while the browser is offline; a server on this same
  // computer still answers then.
  const networkMode = servedLocally() ? "always" : "online";
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode,
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Client errors (4xx) are answers, not glitches: retrying them changes nothing.
        retry: (failureCount, error) =>
          !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failureCount < 2,
      },
      mutations: { networkMode, retry: false },
    },
  });
}

export const queryClient = createQueryClient();
