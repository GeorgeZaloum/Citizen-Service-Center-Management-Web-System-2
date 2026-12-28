import type {
  CalendarEntry,
  CalendarEntryWrite,
  CalendarMonth,
  CenterSettings,
  ExpectedDate,
  CenterSettingsRequest,
  IntegrationSettings,
  IntegrationSettingsRequest,
  TestEmailRequest,
} from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { api } from "@/api/http-client";

/** Public: the landing page and UC-02 3a ("Forgot password") show it. */
export async function getCenterSettings(): Promise<CenterSettings> {
  const envelope = await api.get<{ center_settings: CenterSettings }>(ENDPOINTS.centerSettings, undefined, {
    skipSessionExpiry: true,
  });
  return envelope.data.center_settings;
}

/** UC-19 */
export async function updateCenterSettings(input: CenterSettingsRequest): Promise<CenterSettings> {
  const envelope = await api.put<{ center_settings: CenterSettings }>(ENDPOINTS.centerSettings, input);
  return envelope.data.center_settings;
}

type IntegrationsEnvelope = { integration_settings: IntegrationSettings };

/** FR-SET-03: the secrets never come back, only whether each is set and its last four characters. */
export async function getIntegrationSettings(): Promise<IntegrationSettings> {
  return (await api.get<IntegrationsEnvelope>(ENDPOINTS.integrationSettings)).data.integration_settings;
}

export async function updateIntegrationSettings(
  input: IntegrationSettingsRequest,
): Promise<IntegrationSettings> {
  return (await api.put<IntegrationsEnvelope>(ENDPOINTS.integrationSettings, input)).data
    .integration_settings;
}

/** FR-SET-03: sends one test email through the saved mail server; fails with `test_email_failed`. */
export async function sendTestEmail(input: TestEmailRequest): Promise<void> {
  await api.post(ENDPOINTS.notificationsTestEmail, input);
}

/** The working calendar of a month (public): working days, weekends, holidays and their names. */
export async function getCalendarMonth(year: number, month: number): Promise<CalendarMonth> {
  const envelope = await api.get<{ calendar: CalendarMonth }>(
    ENDPOINTS.calendarMonth,
    { year, month },
    {
      skipSessionExpiry: true,
    },
  );
  return envelope.data.calendar;
}

/** When N working days end, counting holidays, weekends and working hours (public). */
export async function getExpectedDate(days: number): Promise<ExpectedDate> {
  const envelope = await api.get<{ expected: ExpectedDate }>(
    ENDPOINTS.expectedDate,
    { days },
    { skipSessionExpiry: true },
  );
  return envelope.data.expected;
}

type EntryEnvelope = { entry: CalendarEntry; requests_rescheduled: number };

/** The administrator's holidays and exceptional working days (all of them, newest first). */
export async function listCalendarEntries(): Promise<CalendarEntry[]> {
  return (await api.get<{ entries: CalendarEntry[] }>(ENDPOINTS.calendarEntries, { page_size: 200 })).data
    .entries;
}

/** Every change returns how many open requests got a new due date. */
export async function saveCalendarEntry(
  id: number | null,
  input: CalendarEntryWrite,
): Promise<EntryEnvelope> {
  return id
    ? (await api.patch<EntryEnvelope>(ENDPOINTS.calendarEntry(id), input)).data
    : (await api.post<EntryEnvelope>(ENDPOINTS.calendarEntries, input)).data;
}

export async function deleteCalendarEntry(id: number): Promise<number> {
  return (await api.delete<{ requests_rescheduled: number }>(ENDPOINTS.calendarEntry(id))).data
    .requests_rescheduled;
}
