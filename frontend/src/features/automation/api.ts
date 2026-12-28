import type { Paginated, Schemas } from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { api, cleanParams, toPaginated } from "@/api/http-client";

export type DelayPolicy = Schemas["DelayAlertPolicy"];
export type DelayPolicyInput = Schemas["DelayAlertPolicyRequest"];
export type ArchiveSchedule = Schemas["ArchiveSchedule"];
export type ArchivePolicyInput = Schemas["ArchivePolicyRequest"];
export type MonthlyArchive = Schemas["MonthlyArchive"];

/** Professor's note 2: the escalating delay alerts (System Administrator). */
export async function getDelayPolicy(): Promise<DelayPolicy> {
  return (await api.get<{ policy: DelayPolicy }>(ENDPOINTS.delayPolicy)).data.policy;
}

export async function updateDelayPolicy(input: DelayPolicyInput): Promise<DelayPolicy> {
  return (await api.put<{ policy: DelayPolicy }>(ENDPOINTS.delayPolicy, input)).data.policy;
}

/** Professor's note 4: when the monthly archive may run, and the months still due. */
export async function getArchiveSchedule(): Promise<ArchiveSchedule> {
  return (await api.get<{ schedule: ArchiveSchedule }>(ENDPOINTS.monthlyArchiveSchedule)).data.schedule;
}

export async function updateArchiveSchedule(input: ArchivePolicyInput): Promise<ArchiveSchedule> {
  return (await api.put<{ schedule: ArchiveSchedule }>(ENDPOINTS.monthlyArchiveSchedule, input)).data
    .schedule;
}

export async function listMonthlyArchives(
  params: Record<string, string>,
): Promise<Paginated<MonthlyArchive>> {
  const envelope = await api.get<{ archives: MonthlyArchive[] }>(
    ENDPOINTS.monthlyArchives,
    cleanParams(params),
  );
  return toPaginated(envelope, "archives");
}

/** Archives one month now ("2026-11"; the server takes the month's first day). */
export async function runMonthlyArchive(period: string): Promise<MonthlyArchive> {
  const day = period.length === 7 ? `${period}-01` : period;
  return (await api.post<{ archive: MonthlyArchive }>(ENDPOINTS.monthlyArchiveRun, { period: day })).data
    .archive;
}

export async function verifyMonthlyArchive(
  id: number,
): Promise<{ valid: boolean; checks: Record<string, boolean> }> {
  type Result = { verification: { valid: boolean; checks: Record<string, boolean> } };
  return (await api.post<Result>(ENDPOINTS.monthlyArchiveVerify(id))).data.verification;
}

export const monthlyArchiveDownloadPath = (id: number) => ENDPOINTS.monthlyArchiveDownload(id);
