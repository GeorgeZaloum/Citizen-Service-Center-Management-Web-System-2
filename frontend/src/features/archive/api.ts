import type { ArchiveListParams, ArchivedRequest, ArchivedRequestDetail, Paginated } from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { api, cleanParams, toPaginated } from "@/api/http-client";

/** FR-ARC-02: completed and rejected requests within the caller's scope, last closed first. */
export async function listArchive(params: ArchiveListParams = {}): Promise<Paginated<ArchivedRequest>> {
  const envelope = await api.get<{ requests: ArchivedRequest[] }>(ENDPOINTS.archive, cleanParams(params));
  return toPaginated(envelope, "requests");
}

/** FR-ARC-01: the frozen record; its files open through the request's endpoints (FR-ARC-03). */
export async function getArchiveEntry(id: number): Promise<ArchivedRequestDetail> {
  return (await api.get<{ request: ArchivedRequestDetail }>(ENDPOINTS.archiveEntry(id))).data.request;
}
