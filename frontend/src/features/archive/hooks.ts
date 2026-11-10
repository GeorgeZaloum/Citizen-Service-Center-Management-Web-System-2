import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { ArchiveListParams } from "@/api/contracts";

import { getArchiveEntry, listArchive } from "./api";

export function useArchive(params: ArchiveListParams) {
  return useQuery({
    queryKey: ["archive", "list", params],
    queryFn: () => listArchive(params),
    placeholderData: keepPreviousData,
  });
}

export function useArchiveEntry(id: number) {
  return useQuery({
    queryKey: ["archive", "detail", id],
    queryFn: () => getArchiveEntry(id),
    enabled: Number.isFinite(id),
  });
}
