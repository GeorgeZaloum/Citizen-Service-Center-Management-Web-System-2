import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  CalendarEntryWrite,
  CenterSettingsRequest,
  IntegrationSettingsRequest,
  TestEmailRequest,
} from "@/api/contracts";

import {
  deleteCalendarEntry,
  getCalendarMonth,
  listCalendarEntries,
  saveCalendarEntry,
  getCenterSettings,
  getExpectedDate,
  getIntegrationSettings,
  sendTestEmail,
  updateCenterSettings,
  updateIntegrationSettings,
} from "./api";

const KEY = ["center-settings"] as const;

/** Public data: the landing page and "Forgot password" (UC-02 3a). */
export function useCenterSettings() {
  return useQuery({ queryKey: KEY, queryFn: getCenterSettings, staleTime: 5 * 60_000 });
}

/** UC-19 */
export function useUpdateCenterSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CenterSettingsRequest) => updateCenterSettings(input),
    onSuccess: (settings) => {
      client.setQueryData(KEY, settings);
      // The calendar carries the working hours and the weekly days off.
      void client.invalidateQueries({ queryKey: ["calendar"] });
    },
  });
}

const INTEGRATIONS_KEY = ["center-settings", "integrations"] as const;

/** FR-SET-03 */
export function useIntegrationSettings() {
  return useQuery({ queryKey: INTEGRATIONS_KEY, queryFn: getIntegrationSettings });
}

export function useUpdateIntegrationSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: IntegrationSettingsRequest) => updateIntegrationSettings(input),
    onSuccess: (settings) => client.setQueryData(INTEGRATIONS_KEY, settings),
  });
}

/** FR-SET-03 */
export function useSendTestEmail() {
  return useMutation({ mutationFn: (input: TestEmailRequest) => sendTestEmail(input) });
}

export function useCalendarMonth(year: number, month: number) {
  return useQuery({
    queryKey: ["calendar", year, month],
    queryFn: () => getCalendarMonth(year, month),
    staleTime: 10 * 60_000,
  });
}

export function useExpectedDate(days: number | undefined) {
  return useQuery({
    queryKey: ["calendar", "expected", days],
    queryFn: () => getExpectedDate(days!),
    enabled: Boolean(days),
    staleTime: 5 * 60_000,
  });
}

export function useCalendarEntries() {
  return useQuery({ queryKey: ["calendar", "entries"], queryFn: listCalendarEntries });
}

/** A holiday changes the month view and the due dates of open requests: both are refreshed. */
function useCalendarChange<T, R>(fn: (input: T) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["calendar"] });
      void client.invalidateQueries({ queryKey: ["requests"] });
    },
  });
}

export const useSaveCalendarEntry = () =>
  useCalendarChange(({ id, input }: { id: number | null; input: CalendarEntryWrite }) =>
    saveCalendarEntry(id, input),
  );
export const useDeleteCalendarEntry = () => useCalendarChange((id: number) => deleteCalendarEntry(id));
