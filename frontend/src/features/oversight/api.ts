import type { Paginated, Schemas } from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { api, cleanParams, toPaginated } from "@/api/http-client";

export type OversightSummary = Schemas["OversightSummary"];
export type WorkItem = Schemas["WorkItem"];
export type WorkMeasure = Schemas["WorkMeasure"];
export type StaffWorkload = Schemas["StaffWorkload"];
export type Params = Record<string, string>;

/** Professor's note 5: where the open work stands now (a manager sees their department). */
export async function getOversightSummary(): Promise<OversightSummary> {
  return (await api.get<{ summary: OversightSummary }>(ENDPOINTS.oversightSummary)).data.summary;
}

/** The work register, with the working-time measures of each row (same order). */
export async function listWork(params: Params): Promise<Paginated<WorkItem & { measure?: WorkMeasure }>> {
  const envelope = await api.get<{ work: WorkItem[]; measures: WorkMeasure[] }>(
    ENDPOINTS.oversightWork,
    cleanParams(params),
  );
  const page = toPaginated(envelope as never, "work") as Paginated<WorkItem>;
  const measures = envelope.data.measures ?? [];
  return { ...page, items: page.items.map((item, index) => ({ ...item, measure: measures[index] })) };
}

export async function listStaff(params: Params): Promise<Paginated<StaffWorkload>> {
  const envelope = await api.get<{ staff: StaffWorkload[] }>(ENDPOINTS.oversightStaff, cleanParams(params));
  return toPaginated(envelope, "staff");
}
