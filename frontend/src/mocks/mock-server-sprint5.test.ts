// Sprint 5 on the mock server: ratings, complaints, indicators, reports and the activity log, called
// through the real API functions of the screens, with the backend's rules and error codes.
import { ApiError } from "@/api/errors";
import { http } from "@/api/http-client";
import { fetchCsrfToken, login, logout } from "@/features/auth/api";
import {
  closeComplaint,
  getComplaintOptions,
  getMyRating,
  listComplaints,
  listMyComplaints,
  openComplaint,
  rateRequest,
  submitComplaint,
} from "@/features/feedback/api";
import { getDashboard, getStalled, getTrends, listActivityLogs, runReport } from "@/features/reports/api";

import { mockAdapter, setMockLatency } from "./adapter";
import { db, DEMO_PASSWORD, resetMockDb } from "./db";

const MANAGER = "manager.municipality@demo.csc";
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

const emailOf = (id: number) => db.state.users.find((user) => user.id === id)!.email;

describe("mock server: ratings and complaints (UC-55 – UC-59)", () => {
  beforeEach(() => {
    http.defaults.adapter = mockAdapter;
    setMockLatency(0);
    resetMockDb();
  });

  it("rates a completed request once and keeps the first rating", async () => {
    const request = db.state.requests.find((item) => item.status === "COMPLETED")!;
    db.state.ratings = db.state.ratings.filter((rating) => rating.request_id !== request.id);
    await signInAs(emailOf(request.citizen_id));
    expect((await getMyRating(request.id)).available).toBe(true);
    const invalid = await failure(
      rateRequest(request.id, { service_score: 6, employee_score: 0, comment: "" }),
    );
    expect(invalid.code).toBe("invalid_rating");
    const saved = await rateRequest(request.id, { service_score: 4, employee_score: 5, comment: "جيد" });
    expect(saved).toMatchObject({ available: false, rating: { service_score: 4 } });
    const again = await rateRequest(request.id, { service_score: 1, employee_score: 1, comment: "" });
    expect(again.rating?.service_score).toBe(4);
  });

  it("routes a complaint by its subject and hides it from the person complained about", async () => {
    const request = db.state.requests.find(
      (item) => item.status === "IN_PROGRESS" && item.department_id === 1,
    )!;
    db.state.complaints = [];
    await signInAs(emailOf(request.citizen_id));
    const options = await getComplaintOptions(request.id);
    expect(options.subjects.every((subject) => subject.available)).toBe(true);
    expect(
      (await failure(submitComplaint({ request_id: request.id, subject_type: "EMPLOYEE", text: "قصير" })))
        .code,
    ).toBe("invalid_complaint");
    const text = "تأخر الموظف في الرد على طلبي أكثر من أسبوع كامل.";
    const complaint = await submitComplaint({ request_id: request.id, subject_type: "EMPLOYEE", text });
    expect(complaint.status).toBe("OPEN");
    expect(
      (await failure(submitComplaint({ request_id: request.id, subject_type: "EMPLOYEE", text }))).code,
    ).toBe("complaint_already_open");
    await submitComplaint({ request_id: request.id, subject_type: "DEPT_MANAGER", text });
    expect((await listMyComplaints()).items).toHaveLength(2);

    // The department's manager sees only the complaint against the employee.
    await signInAs(MANAGER);
    const rows = (await listComplaints()).items;
    expect(rows.map((row) => row.subject_type)).toEqual(["EMPLOYEE"]);
    const opened = await openComplaint(rows[0].id);
    expect([opened.status, opened.can_handle]).toEqual(["IN_REVIEW", true]);
    expect((await failure(closeComplaint(rows[0].id, "تم"))).code).toBe("invalid_complaint_action");
    const closed = await closeComplaint(rows[0].id, "راجعنا الطلب مع الموظف وتم تسريعه.");
    expect(closed.status).toBe("CLOSED");
    expect((await failure(closeComplaint(rows[0].id, "إجراء ثانٍ على الشكوى."))).code).toBe(
      "complaint_already_closed",
    );
    expect(db.state.notifications.some((item) => item.event === "COMPLAINT_CLOSED")).toBe(true);

    // The administrator handles the one against the manager and only views the other.
    await signInAs(ADMIN);
    const all = await listComplaints();
    expect(all.items).toHaveLength(2);
    expect(all.open_by_department?.[0].open).toBe(1);
    const againstEmployee = all.items.find((row) => row.subject_type === "EMPLOYEE")!;
    expect((await failure(closeComplaint(againstEmployee.id, "إغلاق من مدير النظام."))).code).toBe(
      "complaint_view_only",
    );
  });
});

describe("mock server: indicators, reports and the activity log (UC-60 – UC-67)", () => {
  beforeEach(() => {
    http.defaults.adapter = mockAdapter;
    setMockLatency(0);
    resetMockDb();
  });

  it("calculates the department's dashboard and refuses another department", async () => {
    await signInAs(MANAGER);
    const dashboard = await getDashboard({});
    expect(dashboard.requests.total).toBeGreaterThan(0);
    expect(dashboard.processing_time.count).toBe(1);
    expect(dashboard.departments).toBeNull();
    expect((await failure(getDashboard({ department: 2 }))).code).toBe("outside_scope");
    expect((await failure(getDashboard({ date_from: "2026-05-02", date_to: "2026-05-01" }))).code).toBe(
      "invalid_period",
    );
    expect(Array.isArray((await getStalled({})).stalled)).toBe(true);
  });

  it("draws the line charts with the same totals as the dashboard", async () => {
    await signInAs(MANAGER);
    const dashboard = await getDashboard({});
    const trends = await getTrends({});
    expect(trends.interval).toBe("day");
    expect(trends.points.length).toBe(30);
    expect(trends.totals.submitted).toBe(dashboard.requests.total);
    expect(trends.totals.avg_hours).toBe(dashboard.processing_time.avg_hours);
    const monthly = await getTrends({ date_from: "2026-01-01", date_to: "2026-06-30", interval: "month" });
    expect(monthly.points.map((point) => point.start.slice(5))).toEqual([
      "01-01",
      "02-01",
      "03-01",
      "04-01",
      "05-01",
      "06-01",
    ]);
    expect((await failure(getTrends({ department: 2 }))).code).toBe("outside_scope");
  });

  it("compares the departments for the administrator and runs every report", async () => {
    await signInAs(ADMIN);
    const dashboard = await getDashboard({});
    expect(dashboard.departments?.length).toBe(db.state.departments.length);
    for (const type of ["REQUESTS", "PROCESSING_TIME", "PRODUCTIVITY", "SATISFACTION", "REVENUE"] as const) {
      const report = await runReport(type, {});
      expect(report.columns.length).toBeGreaterThan(0);
    }
    const log = await listActivityLogs({ page_size: 5 });
    expect(log.items[0].ip_address).not.toBeNull();
  });
});
