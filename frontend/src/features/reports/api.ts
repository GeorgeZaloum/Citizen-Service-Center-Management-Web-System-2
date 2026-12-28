import { isAxiosError } from "axios";

import type {
  ActivityLogEntry,
  ActivityLogFilters,
  ActivityLogParams,
  Dashboard,
  Paginated,
  Report,
  ReportFilterOptions,
  ReportFormat,
  ReportType,
  Revenue,
  ScopeParams,
  StalledRequest,
  TrendParams,
  Trends,
} from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { toApiError } from "@/api/errors";
import { api, cleanParams, http, toPaginated } from "@/api/http-client";

// ---------------------------------------------------------------------- UC-60 – UC-63
export async function getReportFilters(): Promise<ReportFilterOptions> {
  return (await api.get<{ options: ReportFilterOptions }>(ENDPOINTS.reportFilters)).data.options;
}

export async function getDashboard(params: ScopeParams): Promise<Dashboard> {
  return (await api.get<{ dashboard: Dashboard }>(ENDPOINTS.dashboard, cleanParams(params))).data.dashboard;
}

export async function getStalled(
  params: ScopeParams,
): Promise<{ stalled: StalledRequest[]; limit_days: number }> {
  return (
    await api.get<{ stalled: StalledRequest[]; limit_days: number }>(ENDPOINTS.stalled, cleanParams(params))
  ).data;
}

export async function getRevenue(params: ScopeParams): Promise<Revenue> {
  return (await api.get<{ revenue: Revenue }>(ENDPOINTS.revenue, cleanParams(params))).data.revenue;
}

/** The line charts: the indicators per day, week or month of the period. */
export async function getTrends(params: TrendParams): Promise<Trends> {
  return (await api.get<{ trends: Trends }>(ENDPOINTS.trends, cleanParams(params))).data.trends;
}

// ---------------------------------------------------------------------- UC-64, UC-65
export async function runReport(type: ReportType, params: ScopeParams): Promise<Report> {
  return (await api.get<{ report: Report }>(ENDPOINTS.reportRun, cleanParams({ ...params, type }))).data
    .report;
}

/** UC-65: the server runs the report again and returns the file, saved under its own name. */
export async function exportReport(type: ReportType, fileFormat: ReportFormat, params: ScopeParams) {
  try {
    const response = await http.get<Blob>(ENDPOINTS.reportExport, {
      params: cleanParams({ ...params, type, file_format: fileFormat }),
      responseType: "blob",
    });
    const disposition = String(response.headers["content-disposition"] ?? "");
    const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `report.${fileFormat}`;
    const url = URL.createObjectURL(response.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    // The error body of a blob request arrives as a Blob: read it back as the JSON envelope.
    if (isAxiosError(error) && error.response?.data instanceof Blob) {
      try {
        error.response.data = JSON.parse(await error.response.data.text());
      } catch {
        // not JSON: keep the generic error
      }
    }
    throw toApiError(error);
  }
}

// ---------------------------------------------------------------------- UC-66, UC-67
export async function listActivityLogs(params: ActivityLogParams): Promise<Paginated<ActivityLogEntry>> {
  const envelope = await api.get<{ entries: ActivityLogEntry[] }>(
    ENDPOINTS.activityLogs,
    cleanParams(params),
  );
  return toPaginated(envelope, "entries");
}

export async function getActivityLogFilters(): Promise<ActivityLogFilters> {
  return (await api.get<{ filters: ActivityLogFilters }>(ENDPOINTS.activityLogFilters)).data.filters;
}
