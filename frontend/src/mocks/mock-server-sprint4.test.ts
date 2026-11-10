// Sprint 4 on the mock server: the same rules as the backend's assignment, tracking and notifications,
// called through the real API functions of the screens.
import { ApiError } from "@/api/errors";
import { http } from "@/api/http-client";
import { fetchCsrfToken, login, logout } from "@/features/auth/api";
import { getTimeline, listMyRequests, trackRequest } from "@/features/my-requests/api";
import {
  getUnreadCount,
  listNotifications,
  listTemplates,
  markAllRead,
  openNotification,
  restoreTemplate,
  updateTemplate,
} from "@/features/notifications/api";
import {
  getRequest,
  listAssignableEmployees,
  listRequests,
  reassignRequest,
  rejectRequest,
  takeRequest,
} from "@/features/requests/api";

import { mockAdapter, setMockLatency } from "./adapter";
import { db, DEMO_PASSWORD, resetMockDb } from "./db";

const EMPLOYEE = "employee1.municipality@demo.csc";
const MANAGER = "manager.municipality@demo.csc";
const CITIZEN = "citizen1@demo.csc";
const ADMIN = "admin@csc.local";

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

async function signInAs(email: string) {
  await logout().catch(() => undefined);
  await fetchCsrfToken();
  return login({ email, password: DEMO_PASSWORD });
}

/** A new request of the employee's department with nothing to pay, so it can be taken now. */
function freeNewRequest() {
  const request = db.state.requests.find(
    (item) => item.status === "NEW" && item.department_id === 1 && item.citizen_id === 11,
  )!;
  const service = db.state.services.find((item) => item.id === request.service_id)!;
  service.versions.forEach((version) => {
    version.fee = 0;
    version.stamps = [];
  });
  return request;
}

describe("assignment on the mock server (UC-44 – UC-48)", () => {
  beforeEach(() => {
    http.defaults.adapter = mockAdapter;
    setMockLatency(0);
    resetMockDb();
  });

  it("takes a settled request once, and a second employee is refused", async () => {
    const request = freeNewRequest();
    await signInAs(EMPLOYEE);
    const taken = await takeRequest(request.id);
    expect(taken.status).toBe("IN_PROGRESS");
    expect(taken.decisions).toContain("REJECT");
    expect((await failure(takeRequest(request.id))).code).toBe("request_already_assigned");
  });

  it("refuses an unpaid request (FR-PAY-03) and offers no take button", async () => {
    await signInAs(EMPLOYEE);
    const unpaid = (await listRequests({ status: "NEW", page_size: 100 })).items.find(
      (row) => row.payment_state === "UNPAID",
    )!;
    expect(unpaid.actions).toEqual([]);
    expect((await failure(takeRequest(unpaid.id))).code).toBe("payment_not_confirmed");
  });

  it("lets the manager follow by employee and reassign with both employees told", async () => {
    await signInAs(MANAGER);
    const held = (await listRequests({ status: "IN_PROGRESS" })).items[0];
    const employees = await listAssignableEmployees(held.id);
    expect(employees.map((row) => row.id)).not.toContain(held.assigned_to?.id);
    const moved = await reassignRequest(held.id, { employee_id: employees[0].id, reason: "On leave." });
    expect(moved.assigned_to?.id).toBe(employees[0].id);
    expect(moved.decisions).toEqual([]);
    expect(moved.actions).toEqual(["REASSIGN"]);
    const told = db.state.notifications.filter((item) => item.event === "REQUEST_REASSIGNED");
    expect(told).toHaveLength(2);
    expect((await listRequests({ assigned_to: employees[0].id })).items.map((row) => row.id)).toContain(
      held.id,
    );
  });

  it("shows the administrator every department and refuses processing", async () => {
    await signInAs(ADMIN);
    const all = await listRequests({ page_size: 100 });
    expect(new Set(all.items.map((row) => row.department_name)).size).toBeGreaterThan(1);
    const first = all.items[0];
    expect((await getRequest(first.id)).actions).toEqual([]);
    const error = await failure(rejectRequest(first.id, "Not acceptable here."));
    expect(error.status).toBe(403);
  });
});

describe("tracking on the mock server (UC-49, UC-50)", () => {
  beforeEach(() => {
    http.defaults.adapter = mockAdapter;
    setMockLatency(0);
    resetMockDb();
  });

  it("tracks my request, and hides another citizen's behind the same answer", async () => {
    await signInAs(CITIZEN);
    const mine = (await listMyRequests({})).items[0];
    const tracked = await trackRequest(mine.reference_number!);
    expect(tracked.id).toBe(mine.id);
    expect((await failure(trackRequest("REQ-26-1"))).status).toBe(400);
    const unknown = await failure(trackRequest("REQ-2026-999999"));
    const foreign = db.state.requests.find((item) => item.citizen_id !== 11 && item.status !== "DRAFT")!;
    const other = await failure(trackRequest(foreign.reference_number!));
    expect([unknown.status, other.status]).toEqual([404, 404]);
    expect(other.message).toBe(unknown.message);
  });

  it("gives the stages without staff names", async () => {
    await signInAs(CITIZEN);
    const mine = (await listMyRequests({ status: "IN_PROGRESS" })).items[0];
    const timeline = await getTimeline(mine.id);
    expect(timeline.stages.length).toBeGreaterThan(0);
    expect(timeline.stages.at(-1)?.status).toBe("IN_PROGRESS");
    expect(JSON.stringify(timeline)).not.toContain("changed_by");
  });
});

describe("notifications on the mock server (UC-51 – UC-54)", () => {
  beforeEach(() => {
    http.defaults.adapter = mockAdapter;
    setMockLatency(0);
    resetMockDb();
  });

  it("tells the citizen when an employee takes the request, and counts it as unread", async () => {
    const request = freeNewRequest();
    await signInAs(EMPLOYEE);
    await takeRequest(request.id);
    await signInAs(CITIZEN);
    const unread = await getUnreadCount();
    expect(unread).toBeGreaterThan(0);
    const page = await listNotifications();
    const notice = page.items.find((item) => item.event === "REQUEST_TAKEN")!;
    expect(notice.title).toContain(request.reference_number);
    const opened = await openNotification(notice.id);
    expect(opened.request?.id).toBe(request.id);
    expect(opened.request?.assigned_to_name).toBeNull();
    expect(opened.unread_count).toBe(unread - 1);
    expect(await markAllRead()).toBe(0);
  });

  it("alerts the managers once about an overdue request (UC-53)", async () => {
    await signInAs(MANAGER);
    const first = await listNotifications({ page_size: 100 });
    const alerts = first.items.filter((item) => item.event === "REQUEST_OVERDUE");
    expect(alerts.length).toBeGreaterThan(0);
    const opened = await openNotification(alerts[0].id);
    expect(opened.request?.days_overdue).toBeGreaterThan(0);
    const again = await listNotifications({ page_size: 100 });
    expect(again.items.filter((item) => item.event === "REQUEST_OVERDUE")).toHaveLength(alerts.length);
  });

  it("edits a template with its allowed placeholders only, and restores the default", async () => {
    await signInAs(ADMIN);
    const templates = await listTemplates();
    expect(templates).toHaveLength(7);
    const saved = await updateTemplate("REQUEST_TAKEN", {
      subject: "Update on {reference_number}",
      body: "Hello {citizen_name}",
    });
    expect(saved.is_default).toBe(false);
    expect(saved.preview.subject).not.toContain("{");
    const refused = await failure(updateTemplate("REQUEST_TAKEN", { subject: "x", body: "{password}" }));
    expect(refused.code).toBe("invalid_notification_template");
    expect((await restoreTemplate("REQUEST_TAKEN")).is_default).toBe(true);
    await signInAs(MANAGER);
    expect((await failure(listTemplates())).status).toBe(403);
  });
});
