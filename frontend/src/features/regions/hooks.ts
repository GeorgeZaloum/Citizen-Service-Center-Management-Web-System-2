import { useQuery } from "@tanstack/react-query";

import { getGovernorate, listGovernorates, listRegions } from "./api";

export const regionKeys = {
  regions: ["regions"] as const,
  governorates: ["regions", "governorates"] as const,
  governorate: (slug: string) => ["regions", "governorates", slug] as const,
};

/** The emblem never changes during a visit: cached for the session. */
const STATIC = { staleTime: 30 * 60_000 } as const;

export function useRegions() {
  return useQuery({ queryKey: regionKeys.regions, queryFn: listRegions, ...STATIC });
}

export function useGovernorates() {
  return useQuery({ queryKey: regionKeys.governorates, queryFn: listGovernorates, ...STATIC });
}

export function useGovernorate(slug: string) {
  return useQuery({ queryKey: regionKeys.governorate(slug), queryFn: () => getGovernorate(slug), ...STATIC });
}
