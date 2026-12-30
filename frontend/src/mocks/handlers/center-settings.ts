import type { IntegrationSettings } from "@/api/contracts";

import { db, type MockIntegrationSettings } from "../db";
import {
  EMAIL_PATTERN,
  FieldErrors,
  errors,
  ok,
  requireRole,
  str,
  type MockRequest,
  type MockResponse,
} from "../core";
import type { Route } from "../router";

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const TIME_MESSAGE = "Time has wrong format. Use one of these formats instead: hh:mm[:ss[.uuuuuu]].";

function withSeconds(time: string): string {
  return time.length === 5 ? `${time}:00` : time;
}

function get(): MockResponse {
  return ok({ center_settings: db.state.centerSettings }, "Center settings");
}

/** UC-19 */
function update({ body }: MockRequest): MockResponse {
  requireRole("SYSTEM_ADMIN");
  new FieldErrors()
    .required(body, "name", "address", "contact_phones", "work_start", "work_end")
    .maxLength(body, "name", 150)
    .maxLength(body, "address", 255)
    .maxLength(body, "contact_phones", 100)
    .pattern(body, "work_start", TIME_PATTERN, TIME_MESSAGE)
    .pattern(body, "work_end", TIME_PATTERN, TIME_MESSAGE)
    .throwIfAny();
  const workStart = withSeconds(str(body, "work_start"));
  const workEnd = withSeconds(str(body, "work_end"));
  if (workEnd <= workStart) {
    errors.validation(
      { work_end: ["The working hours must end after they start."] },
      "The working hours must end after they start.",
      "invalid_working_hours",
    );
  }
  // A text left out keeps its value (the real server translates the English again).
  const old = db.state.centerSettings;
  const text = (key: "name_en" | "address_en" | "about" | "about_en") =>
    key in body ? str(body, key) : old[key];
  db.state.centerSettings = {
    name_en: text("name_en"),
    address_en: text("address_en"),
    about: text("about"),
    about_en: text("about_en"),
    name: str(body, "name"),
    address: str(body, "address"),
    contact_phones: str(body, "contact_phones"),
    weekend_days: Array.isArray(body.weekend_days) ? (body.weekend_days as number[]) : [4, 5],
    work_start: workStart,
    work_end: workEnd,
  };
  return ok({ center_settings: db.state.centerSettings }, "Center settings updated");
}

// ---------------------------------------------------------------------- FR-SET-03
const SECRETS = ["stripe_secret_key", "stripe_webhook_secret", "smtp_password"] as const;
const KEY_PREFIXES: Record<string, string[]> = {
  stripe_publishable_key: ["pk_test_"],
  stripe_secret_key: ["sk_test_", "rk_test_"],
  stripe_webhook_secret: ["whsec_"],
};

/** Secrets never leave the server: only whether each one is set and its last four characters. */
function toIntegrations(row: MockIntegrationSettings): IntegrationSettings {
  const hint = (secret: string) => (secret ? `…${secret.slice(-4)}` : "");
  return {
    stripe_publishable_key: row.stripe_publishable_key,
    stripe_secret_key_set: !!row.stripe_secret_key,
    stripe_secret_key_hint: hint(row.stripe_secret_key),
    stripe_webhook_secret_set: !!row.stripe_webhook_secret,
    stripe_webhook_secret_hint: hint(row.stripe_webhook_secret),
    smtp_host: row.smtp_host,
    smtp_port: row.smtp_port,
    smtp_username: row.smtp_username,
    smtp_password_set: !!row.smtp_password,
    smtp_use_tls: row.smtp_use_tls,
    smtp_from_email: row.smtp_from_email,
    smtp_from_name: row.smtp_from_name ?? "",
    smtp_configured: !!(row.smtp_host && row.smtp_from_email && row.smtp_password),
  };
}

function getIntegrations(): MockResponse {
  requireRole("SYSTEM_ADMIN");
  return ok({ integration_settings: toIntegrations(db.state.integrationSettings) }, "Integration settings");
}

/** A secret left out keeps its stored value; an empty string clears it. */
function updateIntegrations({ body }: MockRequest): MockResponse {
  requireRole("SYSTEM_ADMIN");
  const fieldErrors = new FieldErrors();
  for (const field of [
    "stripe_publishable_key",
    "smtp_host",
    "smtp_port",
    "smtp_username",
    "smtp_use_tls",
    "smtp_from_email",
  ]) {
    if (!(field in body)) fieldErrors.add(field, "This field is required.");
  }
  const port = Number(body.smtp_port);
  if ("smtp_port" in body && (!Number.isInteger(port) || port < 1)) {
    fieldErrors.add("smtp_port", "Ensure this value is greater than or equal to 1.");
  } else if (port > 65535) fieldErrors.add("smtp_port", "Ensure this value is less than or equal to 65535.");
  fieldErrors.pattern(body, "smtp_from_email", EMAIL_PATTERN, "Enter a valid email address.").throwIfAny();

  const keyProblems: Record<string, string[]> = {};
  for (const [field, prefixes] of Object.entries(KEY_PREFIXES)) {
    const value = str(body, field);
    if (value && !prefixes.some((prefix) => value.startsWith(prefix))) {
      keyProblems[field] = [
        `Only Stripe Test Mode keys are accepted (starting with ${prefixes.join(" or ")}).`,
      ];
    }
  }
  if (Object.keys(keyProblems).length) {
    errors.validation(keyProblems, "Only Stripe Test Mode keys are accepted.", "invalid_gateway_key");
  }

  const row = db.state.integrationSettings;
  Object.assign(row, {
    stripe_publishable_key: str(body, "stripe_publishable_key"),
    smtp_host: str(body, "smtp_host"),
    smtp_port: port,
    smtp_username: str(body, "smtp_username"),
    smtp_use_tls: body.smtp_use_tls === true || body.smtp_use_tls === "true",
    smtp_from_email: str(body, "smtp_from_email"),
    smtp_from_name: str(body, "smtp_from_name"),
  });
  for (const secret of SECRETS) {
    if (secret in body) row[secret] = str(body, secret);
  }
  return ok({ integration_settings: toIntegrations(row) }, "Integration settings updated");
}

// ---------------------------------------------------------------------- working calendar
// Friday and Saturday off, and a few demo holidays (the server's seed_calendar has the full list).
const MOCK_HOLIDAYS: [string, string, string][] = [
  ["2026-12-25", "2026-12-25", "عيد الميلاد المجيد"],
  ["2027-01-01", "2027-01-01", "رأس السنة الميلادية"],
  ["2027-03-09", "2027-03-12", "عيد الفطر"],
  ["2027-04-17", "2027-04-17", "عيد الجلاء"],
  ["2027-05-01", "2027-05-01", "عيد العمال"],
];

/** The server counts holidays and working hours too; the mock skips the weekly days off only. */
function expectedDate({ query }: MockRequest): MockResponse {
  const days = Number(query.get("days")) || 1;
  const start = new Date();
  const due = new Date(start);
  for (let left = days; left > 0;) {
    due.setDate(due.getDate() + 1);
    if (![5, 6].includes(due.getDay())) left -= 1;
  }
  return ok(
    {
      expected: {
        start: start.toISOString(),
        working_days: days,
        due_at: due.toISOString(),
        calendar_days: Math.round((due.getTime() - start.getTime()) / 86_400_000),
        daily_working_minutes: 420,
      },
    },
    "Expected completion",
  );
}

function calendarMonth({ query }: MockRequest): MockResponse {
  const year = Number(query.get("year"));
  const month = Number(query.get("month"));
  if (!year || !month || month < 1 || month > 12)
    errors.validation({ year: ["A valid year and month are required."] });
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days = Array.from({ length: last }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1, index + 1));
    const iso = date.toISOString().slice(0, 10);
    const weekday = (date.getUTCDay() + 6) % 7; // Monday 0 … Sunday 6, as on the server
    const holidays = MOCK_HOLIDAYS.filter(([from, to]) => from <= iso && iso <= to);
    const kind = holidays.length ? "HOLIDAY" : weekday === 4 || weekday === 5 ? "WEEKEND" : "WORKING";
    return {
      date: iso,
      weekday,
      kind,
      entries: holidays.map(([, , name], i) => ({ id: i + 1, name, entry_type: "HOLIDAY" })),
    };
  });
  const settings = db.state.centerSettings;
  return ok(
    {
      calendar: {
        year,
        month,
        work_start: settings.work_start.slice(0, 5),
        work_end: settings.work_end.slice(0, 5),
        weekend_days: [4, 5],
        working_days: days.filter((day) => day.kind === "WORKING").length,
        days,
      },
    },
    "Working calendar",
  );
}

export const centerSettingsRoutes: Route[] = [
  ["GET", /^\/center-settings\/calendar\/$/, calendarMonth],
  ["GET", /^\/center-settings\/calendar\/expected-date\/$/, expectedDate],
  ["GET", /^\/center-settings\/$/, get],
  ["PUT", /^\/center-settings\/$/, update],
  ["GET", /^\/center-settings\/integrations\/$/, getIntegrations],
  ["PUT", /^\/center-settings\/integrations\/$/, updateIntegrations],
];
