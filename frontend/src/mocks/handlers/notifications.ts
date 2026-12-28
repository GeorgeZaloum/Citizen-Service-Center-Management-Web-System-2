import type { NotificationItem, NotificationTemplate, RelatedRequest } from "@/api/contracts";

import { db, type MockNotification, type MockServiceRequest, type MockUser } from "../db";
import {
  EMAIL_PATTERN,
  FieldErrors,
  errors,
  fail,
  ok,
  paginate,
  requireAuth,
  requireRole,
  str,
  type MockRequest,
  type MockResponse,
} from "../core";
import type { Route } from "../router";
import { en } from "../english";

type Event = MockNotification["event"];
const REQUEST_PLACEHOLDERS = ["citizen_name", "reference_number", "service_name", "status", "reason"];
const OVERDUE_PLACEHOLDERS = ["recipient_name", "reference_number", "service_name", "status", "due_date"];

// apps/notifications/services/default_templates.py
const DEFAULTS: Record<string, [string, string]> = {
  REQUEST_SUBMITTED: [
    "تم استلام طلبك {reference_number}",
    "مرحباً {citizen_name}،\n\nاستلمنا طلبك لخدمة {service_name}.\nالرقم المرجعي: {reference_number}\nيمكنك متابعة الطلب من حسابك بهذا الرقم.",
  ],
  REQUEST_TAKEN: [
    "بدأت معالجة طلبك {reference_number}",
    "مرحباً {citizen_name}،\n\nبدأ موظف القسم معالجة طلبك لخدمة {service_name}.\nالحالة الآن: {status}.",
  ],
  DOCUMENTS_REQUESTED: [
    "مطلوب مستندات إضافية للطلب {reference_number}",
    "مرحباً {citizen_name}،\n\nيحتاج طلبك لخدمة {service_name} إلى مستندات إضافية.\nالسبب: {reason}\nارفع المستندات المطلوبة من حسابك على الطلب نفسه.",
  ],
  REQUEST_COMPLETED: [
    "تم إنجاز طلبك {reference_number}",
    "مرحباً {citizen_name}،\n\nتم إنجاز طلبك لخدمة {service_name}.\nتجد النتيجة أو موعد الاستلام في حسابك.",
  ],
  REQUEST_REJECTED: [
    "تم رفض طلبك {reference_number}",
    "مرحباً {citizen_name}،\n\nتم رفض طلبك لخدمة {service_name}.\nالسبب: {reason}\nإن كنت قد دفعت الرسوم فسيتم استردادها.",
  ],
  REQUEST_CANCELLED: [
    "تم إلغاء طلبك {reference_number}",
    "مرحباً {citizen_name}،\n\nتم إلغاء طلبك لخدمة {service_name} بناءً على طلبك.\nإن كنت قد دفعت الرسوم فسيتم استردادها.",
  ],
  REQUEST_OVERDUE: [
    "الطلب {reference_number} تجاوز موعد إنجازه",
    "مرحباً {recipient_name}،\n\nتجاوز الطلب {reference_number} لخدمة {service_name} موعد إنجازه ({due_date}).\nحالته الآن: {status}.",
  ],
};
const STATUS_NAMES: Record<string, string> = {
  NEW: "جديد",
  IN_PROGRESS: "قيد المعالجة",
  AWAITING_DOCUMENTS: "بانتظار مستندات",
  COMPLETED: "منجز",
  REJECTED: "مرفوض",
  CANCELLED: "ملغى",
};
const SAMPLE: Record<string, string> = {
  citizen_name: "رنا خوري",
  recipient_name: "سامر حداد",
  reference_number: "REQ-2026-000123",
  service_name: "سند إقامة",
  service_name_en: en("سند إقامة"),
  status: STATUS_NAMES.IN_PROGRESS,
  reason: "صورة العقد غير واضحة",
  due_date: "2026-11-20",
};
const PLACEHOLDER = /\{(\w*)\}/g;

const fill = (text: string, context: Record<string, string>) =>
  text.replace(PLACEHOLDER, (whole, name: string) => context[name] ?? whole);

function textsOf(event: string): [string, string] {
  const row = db.state.notificationTemplates[event];
  return row ? [row.subject, row.body] : DEFAULTS[event];
}

function toTemplate(event: string): NotificationTemplate {
  const row = db.state.notificationTemplates[event];
  const [subject, body] = textsOf(event);
  return {
    event: event as NotificationTemplate["event"],
    subject,
    body,
    allowed_placeholders: event === "REQUEST_OVERDUE" ? OVERDUE_PLACEHOLDERS : REQUEST_PLACEHOLDERS,
    is_default: !row,
    updated_at: row?.updated_at ?? null,
    preview: { subject: fill(subject, SAMPLE), body: fill(body, SAMPLE) },
    sample_values: Object.fromEntries(
      (event === "REQUEST_OVERDUE" ? OVERDUE_PLACEHOLDERS : REQUEST_PLACEHOLDERS).map((name) => [
        name,
        SAMPLE[name] ?? "",
      ]),
    ),
  };
}

export function push(
  user_id: number,
  request_id: number | null,
  event: Event,
  title: string,
  body: string,
): void {
  db.state.nextId += 1;
  db.state.notifications.unshift({
    id: db.state.nextId,
    user_id,
    request_id,
    event,
    title,
    body,
    read_at: null,
    created_at: new Date().toISOString(),
  });
}

const serviceName = (request: MockServiceRequest) =>
  db.state.services.find((service) => service.id === request.service_id)?.name ?? "";

/** NotificationService.notify_citizen: the mock has no mail server, so only the in-system copy exists. */
export function notifyCitizen(event: Event, request: MockServiceRequest, reason = ""): void {
  const citizen = db.state.users.find((user) => user.id === request.citizen_id);
  const context = {
    citizen_name: citizen?.full_name ?? "",
    reference_number: request.reference_number ?? "",
    service_name: serviceName(request),
    service_name_en: en(serviceName(request)),
    status: STATUS_NAMES[request.status] ?? request.status,
    reason,
  };
  const [subject, body] = textsOf(event);
  push(request.citizen_id, request.id, event, fill(subject, context), fill(body, context));
}

export function notifyReassigned(
  people: MockUser[],
  request: MockServiceRequest,
  name: string,
  reason: string,
): void {
  for (const person of people) {
    push(
      person.id,
      request.id,
      "REQUEST_REASSIGNED",
      `إعادة إسناد الطلب ${request.reference_number}`,
      `أُعيد إسناد الطلب ${request.reference_number} إلى ${name}.\nالسبب: ${reason}`,
    );
  }
}

/** OverdueAlertService: the seed's overdue request alerts its department once, as the scheduled check would. */
export function alertOverdue(): void {
  const now = new Date().toISOString();
  for (const request of db.state.requests) {
    const open = ["NEW", "IN_PROGRESS", "AWAITING_DOCUMENTS"].includes(request.status);
    if (!open || !request.due_at || request.due_at >= now || request.overdue_alerted_at) continue;
    request.overdue_alerted_at = now;
    const people = db.state.users.filter(
      (user) =>
        user.status === "ACTIVE" &&
        ((user.role === "DEPT_MANAGER" && user.department_id === request.department_id) ||
          user.id === request.assigned_to),
    );
    for (const person of people) {
      const context = {
        recipient_name: person.full_name,
        reference_number: request.reference_number ?? "",
        service_name: serviceName(request),
        service_name_en: en(serviceName(request)),
        status: STATUS_NAMES[request.status] ?? request.status,
        due_date: request.due_at.slice(0, 10),
      };
      const [subject, body] = textsOf("REQUEST_OVERDUE");
      push(person.id, request.id, "REQUEST_OVERDUE", fill(subject, context), fill(body, context));
    }
  }
}

function signedIn(): MockUser {
  const user = requireAuth();
  alertOverdue();
  return user;
}

const mine = (user: MockUser) => db.state.notifications.filter((item) => item.user_id === user.id);
const unreadOf = (user: MockUser) => mine(user).filter((item) => !item.read_at).length;

function toItem(item: MockNotification): NotificationItem {
  return {
    id: item.id,
    event: item.event,
    title: item.title,
    body: item.body,
    is_read: !!item.read_at,
    read_at: item.read_at,
    created_at: item.created_at,
    request_id: item.request_id,
  };
}

function list({ query }: MockRequest): MockResponse {
  const user = signedIn();
  const { page, pagination } = paginate(mine(user), query);
  return ok({ notifications: page.map(toItem), unread_count: unreadOf(user) }, "Notifications", 200, {
    pagination,
  });
}

function unreadCount(): MockResponse {
  return ok({ unread_count: unreadOf(signedIn()) }, "Unread count");
}

function readAll(): MockResponse {
  const user = signedIn();
  const now = new Date().toISOString();
  for (const item of mine(user)) item.read_at ??= now;
  return ok({ unread_count: 0 }, "All marked as read");
}

function related(user: MockUser, item: MockNotification): RelatedRequest | null {
  const request = db.state.requests.find((candidate) => candidate.id === item.request_id);
  if (!request) return null;
  const inScope =
    user.role === "SYSTEM_ADMIN" ||
    (user.role === "CITIZEN" ? request.citizen_id === user.id : request.department_id === user.department_id);
  if (!inScope) return null;
  const isOpen = ["NEW", "IN_PROGRESS", "AWAITING_DOCUMENTS"].includes(request.status);
  const late = request.due_at ? Date.now() - Date.parse(request.due_at) : 0;
  const employee = db.state.users.find((candidate) => candidate.id === request.assigned_to);
  return {
    id: request.id,
    reference_number: request.reference_number,
    service_name: serviceName(request),
    service_name_en: en(serviceName(request)),
    status: request.status,
    is_open: isOpen,
    due_at: request.due_at,
    days_overdue: isOpen && late > 0 ? Math.floor(late / 86_400_000) : 0,
    assigned_to_name: user.role === "CITIZEN" ? null : (employee?.full_name ?? null),
  };
}

function open(_request: MockRequest, params: string[]): MockResponse {
  const user = signedIn();
  const item = mine(user).find((candidate) => candidate.id === Number(params[0]));
  if (!item) errors.notFound("Notification not found.");
  item.read_at ??= new Date().toISOString();
  return ok(
    { opened: { notification: toItem(item), request: related(user, item), unread_count: unreadOf(user) } },
    "Notification",
  );
}

// ---------------------------------------------------------------------- UC-54
function templates(): MockResponse {
  requireRole("SYSTEM_ADMIN");
  return ok({ templates: Object.keys(DEFAULTS).map(toTemplate) }, "Templates");
}

function knownEvent(event: string): string {
  if (!DEFAULTS[event]) errors.notFound("Notification template not found.");
  return event;
}

function updateTemplate({ body }: MockRequest, params: string[]): MockResponse {
  requireRole("SYSTEM_ADMIN");
  const event = knownEvent(params[0]);
  const subject = str(body, "subject");
  const text = str(body, "body");
  const allowed = event === "REQUEST_OVERDUE" ? OVERDUE_PLACEHOLDERS : REQUEST_PLACEHOLDERS;
  const problems: Record<string, string[]> = {};
  if (!subject || subject.length > 200 || /[\r\n]/.test(subject)) {
    problems.subject = ["The subject must be one line of 1 to 200 characters."];
  }
  if (!text || text.length > 5000) problems.body = ["The body must contain 1 to 5000 characters."];
  for (const [field, value] of [
    ["subject", subject],
    ["body", text],
  ] as const) {
    const unknown = [...value.matchAll(PLACEHOLDER)]
      .map((match) => match[1])
      .filter((name) => !allowed.includes(name));
    if (unknown.length) {
      (problems[field] ??= []).push(`Placeholders not allowed for this event: ${unknown.join(", ")}.`);
    }
  }
  if (Object.keys(problems).length) {
    errors.validation(problems, "Invalid template.", "invalid_notification_template");
  }
  db.state.notificationTemplates[event] = { subject, body: text, updated_at: new Date().toISOString() };
  return ok({ template: toTemplate(event) }, "Template saved");
}

function restoreTemplate(_request: MockRequest, params: string[]): MockResponse {
  requireRole("SYSTEM_ADMIN");
  const event = knownEvent(params[0]);
  delete db.state.notificationTemplates[event];
  return ok({ template: toTemplate(event) }, "Default restored");
}

/** FR-SET-03: the mock has no mail server, so a saved one counts as a delivered test. */
function testEmail({ body }: MockRequest): MockResponse {
  requireRole("SYSTEM_ADMIN");
  new FieldErrors()
    .required(body, "to")
    .pattern(body, "to", EMAIL_PATTERN, "Enter a valid email address.")
    .throwIfAny();
  const row = db.state.integrationSettings;
  if (!row.smtp_host || !row.smtp_from_email) {
    fail(502, "external_service_error", "test_email_failed", "The test email could not be sent.", {
      reason: "The mail server is not configured.",
    });
  }
  return ok({ to: str(body, "to") }, "Test email sent");
}

export const notificationRoutes: Route[] = [
  ["GET", /^\/notifications\/$/, list],
  ["GET", /^\/notifications\/unread-count\/$/, unreadCount],
  ["POST", /^\/notifications\/read-all\/$/, readAll],
  ["POST", /^\/notifications\/(\d+)\/open\/$/, open],
  ["POST", /^\/notifications\/test-email\/$/, testEmail],
  ["GET", /^\/notifications\/templates\/$/, templates],
  ["PUT", /^\/notifications\/templates\/(\w+)\/$/, updateTemplate],
  ["POST", /^\/notifications\/templates\/(\w+)\/restore\/$/, restoreTemplate],
];
