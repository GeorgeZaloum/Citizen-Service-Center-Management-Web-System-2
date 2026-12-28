import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";

import type { ActivityLogParams, ReportFormat, ReportType, ScopeParams, TrendParams } from "@/api/contracts";

import {
  exportReport,
  getActivityLogFilters,
  getDashboard,
  getReportFilters,
  getRevenue,
  getStalled,
  getTrends,
  listActivityLogs,
  runReport,
} from "./api";

export function useReportFilters() {
  return useQuery({ queryKey: ["reports", "filters"], queryFn: getReportFilters, staleTime: 60_000 });
}

/** The indicators are calculated on every request (UC-60); the previous ones stay while a new period loads. */
export function useDashboard(params: ScopeParams) {
  return useQuery({
    queryKey: ["reports", "dashboard", params],
    queryFn: () => getDashboard(params),
    placeholderData: keepPreviousData,
  });
}

export function useStalled(params: ScopeParams) {
  return useQuery({ queryKey: ["reports", "stalled", params], queryFn: () => getStalled(params) });
}

export function useRevenue(params: ScopeParams) {
  return useQuery({
    queryKey: ["reports", "revenue", params],
    queryFn: () => getRevenue(params),
    placeholderData: keepPreviousData,
  });
}

export function useTrends(params: TrendParams, enabled = true) {
  return useQuery({
    queryKey: ["reports", "trends", params],
    queryFn: () => getTrends(params),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** UC-64: runs only when the user selects "Show report". */
export function useReport(type: ReportType, params: ScopeParams, enabled: boolean) {
  return useQuery({
    queryKey: ["reports", "run", type, params],
    queryFn: () => runReport(type, params),
    enabled,
  });
}

export function useExportReport() {
  return useMutation({
    mutationFn: ({ type, format, params }: { type: ReportType; format: ReportFormat; params: ScopeParams }) =>
      exportReport(type, format, params),
  });
}

export function useActivityLogs(params: ActivityLogParams) {
  return useQuery({
    queryKey: ["activity-logs", params],
    queryFn: () => listActivityLogs(params),
    placeholderData: keepPreviousData,
  });
}

export function useActivityLogFilters() {
  return useQuery({
    queryKey: ["activity-logs", "filters"],
    queryFn: getActivityLogFilters,
    staleTime: 60_000,
  });
}
