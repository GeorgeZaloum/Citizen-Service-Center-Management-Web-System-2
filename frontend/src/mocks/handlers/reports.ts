// Indicators, reports and the activity log of the mock server (apps/reports, apps/audit). The same
// definitions as kpi_selectors.py, on the in-memory data; the log is derived from the request history.
import type {
  ActivityLogEntry,
  Dashboard,
  DepartmentComparison,
  EmployeeProductivity,
  Report,
  ReportColumn,
  ReportType,
  Revenue,
  ScopeFilters,
  StalledRequest,
  TrendInterval,
  TrendPoint,
  Trends,
} from "@/api/contracts";

import { db, type MockServiceRequest, type MockUser } from "../db";
import {
  errors,
  fail,
  findDepartment,
  ok,
  paginate,
  requireRole,
  type MockRequest,
  type MockResponse,
} from "../core";
import type { Route } from "../router";

const OPEN = ["NEW", "IN_PROGRESS", "AWAITING_DOCUMENTS"];
const STALLED_DAYS = 7;
const DAY = 86_400_000;
const userById = (id: number | null) => (id ? db.state.users.find((user) => user.id === id) : undefined);
const serviceName = (id: number) => db.state.services.find((service) => service.id === id)?.name ?? "";
const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
const mean = (values: number[], digits = 1) =>
  values.length ? round(values.reduce((a, b) => a + b, 0) / values.length, digits) : null;

interface Scope extends ScopeFilters {
  actor: MockUser;
  start: number;
  end: number;
}

function localDay(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** ReportScopeService.resolve: the period and the filters within the caller's scope. */
function resolve(actor: MockUser, query: URLSearchParams): Scope {
  const today = localDay(new Date());
  const dateTo = query.get("date_to") || today;
  const dateFrom = query.get("date_from") || localDay(new Date(new Date(dateTo).getTime() - 29 * DAY));
  const problems: string[] = [];
  if (dateFrom > dateTo) problems.push("The end of the period precedes its start.");
  if (dateTo > today || dateFrom > today) problems.push("The period cannot include a date in the future.");
  if (problems.length) errors.validation({ period: problems }, "The period is invalid.", "invalid_period");
  const number = (key: string) => Number(query.get(key)) || null;
  let department = number("department");
  const service = number("service");
  const employee = number("employee");
  if (actor.role !== "SYSTEM_ADMIN") {
    const own = actor.department_id;
    const outside =
      (department && department !== own) ||
      (service && db.state.services.find((s) => s.id === service)?.department_id !== own) ||
      (employee && userById(employee)?.department_id !== own);
    if (outside) errors.forbidden("The filter is outside your department.", "outside_scope");
    department = own;
  }
  return {
    actor,
    date_from: dateFrom,
    date_to: dateTo,
    department,
    service,
    employee,
    start: new Date(`${dateFrom}T00:00:00`).getTime(),
    end: new Date(`${dateTo}T00:00:00`).getTime() + DAY,
  };
}

const filters = (scope: Scope): ScopeFilters => ({
  date_from: scope.date_from,
  date_to: scope.date_to,
  department: scope.department,
  service: scope.service,
  employee: scope.employee,
});
const inPeriod = (scope: Scope, iso: string | null) =>
  !!iso && +new Date(iso) >= scope.start && +new Date(iso) < scope.end;

function scoped(scope: Scope): MockServiceRequest[] {
  return db.state.requests.filter(
    (r) =>
      r.status !== "DRAFT" &&
      (!scope.department || r.department_id === scope.department) &&
      (!scope.service || r.service_id === scope.service) &&
      (!scope.employee || r.assigned_to === scope.employee),
  );
}

function completedRows(scope: Scope) {
  return scoped(scope)
    .filter((r) => r.status === "COMPLETED" && inPeriod(scope, r.closed_at))
    .map((r) => {
      const taken = r.history.find((step) => step.to_status === "IN_PROGRESS");
      const hours =
        taken && r.closed_at
          ? round((+new Date(r.closed_at) - +new Date(taken.created_at)) / 3_600_000)
          : null;
      return {
        reference_number: r.reference_number,
        service_id: r.service_id,
        service_name: serviceName(r.service_id),
        employee_id: r.assigned_to,
        employee_name: userById(r.assigned_to)?.full_name ?? null,
        started_at: taken?.created_at ?? null,
        closed_at: r.closed_at,
        hours,
      };
    });
}

function stalled(scope: Scope): StalledRequest[] {
  const now = Date.now();
  return scoped({ ...scope, service: scope.service })
    .filter((r) => OPEN.includes(r.status))
    .map((r) => {
      const since = r.history.at(-1)?.created_at ?? r.submitted_at ?? r.created_at;
      const overdue = !!r.due_at && +new Date(r.due_at) < now;
      return {
        request_id: r.id,
        reference_number: r.reference_number ?? "",
        service_name: serviceName(r.service_id),
        department_id: r.department_id,
        department_name: findDepartment(r.department_id)?.name ?? "",
        status: r.status,
        status_since: since,
        days_in_status: Math.floor((now - +new Date(since)) / DAY),
        due_at: r.due_at,
        days_overdue: overdue ? Math.floor((now - +new Date(r.due_at!)) / DAY) : 0,
        is_overdue: overdue,
        employee_id: r.assigned_to,
        employee_name: userById(r.assigned_to)?.full_name ?? null,
      };
    })
    .filter((row) => row.is_overdue || row.days_in_status > STALLED_DAYS)
    .sort((a, b) => Math.max(b.days_overdue, b.days_in_status) - Math.max(a.days_overdue, a.days_in_status));
}

function satisfaction(scope: Scope): Dashboard["satisfaction"] {
  const requestIds = new Set(scoped({ ...scope, employee: null }).map((r) => r.id));
  const ratings = db.state.ratings.filter(
    (r) =>
      requestIds.has(r.request_id) &&
      inPeriod(scope, r.created_at) &&
      (!scope.employee || r.employee_id === scope.employee),
  );
  const complaints = db.state.complaints.filter(
    (c) =>
      requestIds.has(c.request_id) &&
      inPeriod(scope, c.created_at) &&
      (!scope.employee || c.subject_user_id === scope.employee) &&
      (scope.actor.role === "SYSTEM_ADMIN" ||
        (c.subject_type === "EMPLOYEE" && c.subject_user_id !== scope.actor.id)),
  );
  const byService = new Map<number, Dashboard["satisfaction"]["by_service"][number]>();
  const byEmployee = new Map<number, Dashboard["satisfaction"]["by_employee"][number]>();
  for (const rating of ratings) {
    const s = byService.get(rating.service_id) ?? {
      service_id: rating.service_id,
      service_name: serviceName(rating.service_id),
      ratings: 0,
      avg_service_score: null,
      complaints: 0,
    };
    s.avg_service_score = round(
      ((s.avg_service_score ?? 0) * s.ratings + rating.service_score) / (s.ratings + 1),
      2,
    );
    s.ratings += 1;
    byService.set(rating.service_id, s);
    const e = byEmployee.get(rating.employee_id) ?? {
      employee_id: rating.employee_id,
      employee_name: userById(rating.employee_id)?.full_name ?? "",
      ratings: 0,
      avg_employee_score: null,
      complaints: 0,
    };
    e.avg_employee_score = round(
      ((e.avg_employee_score ?? 0) * e.ratings + rating.employee_score) / (e.ratings + 1),
      2,
    );
    e.ratings += 1;
    byEmployee.set(rating.employee_id, e);
  }
  for (const complaint of complaints) {
    const request = db.state.requests.find((r) => r.id === complaint.request_id)!;
    const s = byService.get(request.service_id) ?? {
      service_id: request.service_id,
      service_name: serviceName(request.service_id),
      ratings: 0,
      avg_service_score: null,
      complaints: 0,
    };
    s.complaints += 1;
    byService.set(request.service_id, s);
    if (complaint.subject_type === "EMPLOYEE" && complaint.subject_user_id) {
      const e = byEmployee.get(complaint.subject_user_id) ?? {
        employee_id: complaint.subject_user_id,
        employee_name: userById(complaint.subject_user_id)?.full_name ?? "",
        ratings: 0,
        avg_employee_score: null,
        complaints: 0,
      };
      e.complaints += 1;
      byEmployee.set(complaint.subject_user_id, e);
    }
  }
  return {
    ratings: ratings.length,
    avg_service_score: mean(
      ratings.map((r) => r.service_score),
      2,
    ),
    avg_employee_score: mean(
      ratings.map((r) => r.employee_score),
      2,
    ),
    complaints: complaints.length,
    open_complaints: complaints.filter((c) => c.status !== "CLOSED").length,
    complaints_against_managers:
      scope.actor.role === "SYSTEM_ADMIN"
        ? complaints.filter((c) => c.subject_type === "DEPT_MANAGER").length
        : null,
    by_service: [...byService.values()],
    by_employee: [...byEmployee.values()],
  };
}

function dashboardOf(scope: Scope): Dashboard {
  const submitted = scoped(scope).filter((r) => inPeriod(scope, r.submitted_at));
  const statuses = [
    "NEW",
    "IN_PROGRESS",
    "AWAITING_DOCUMENTS",
    "COMPLETED",
    "REJECTED",
    "CANCELLED",
  ] as const;
  const rows = completedRows(scope);
  const timed = rows.filter((row) => row.hours !== null);
  const group = <K extends "service_id" | "employee_id">(key: K, name: "service_name" | "employee_name") => {
    const map = new Map<number, number[]>();
    for (const row of timed)
      if (row[key]) map.set(row[key] as number, [...(map.get(row[key] as number) ?? []), row.hours!]);
    return [...map].map(([id, hours]) => ({
      [key]: id,
      [name]: timed.find((row) => row[key] === id)?.[name] ?? "",
      count: hours.length,
      avg_hours: mean(hours),
    }));
  };
  const byEmployee = group(
    "employee_id",
    "employee_name",
  ) as unknown as Dashboard["processing_time"]["by_employee"];
  const employees = db.state.users.filter(
    (u) =>
      u.role === "EMPLOYEE" &&
      (!scope.department || u.department_id === scope.department) &&
      (!scope.employee || u.id === scope.employee),
  );
  const productivity: EmployeeProductivity[] = employees.map((user) => {
    const closed = scoped(scope).filter((r) => r.assigned_to === user.id && inPeriod(scope, r.closed_at));
    const completed = closed.filter((r) => r.status === "COMPLETED").length;
    const rejected = closed.filter((r) => r.status === "REJECTED").length;
    return {
      employee_id: user.id,
      employee_name: user.full_name,
      department_name: findDepartment(user.department_id ?? 0)?.name ?? null,
      completed,
      rejected,
      processed: completed + rejected,
      open_now: db.state.requests.filter((r) => r.assigned_to === user.id && OPEN.includes(r.status)).length,
      avg_hours: byEmployee.find((row) => row.employee_id === user.id)?.avg_hours ?? null,
    };
  });
  const stalledRows = stalled(scope);
  const services = new Map<number, Dashboard["requests"]["by_service"][number]>();
  for (const r of submitted) {
    const row = services.get(r.service_id) ?? {
      service_id: r.service_id,
      service_name: serviceName(r.service_id),
      total: 0,
      completed: 0,
      rejected: 0,
      open: 0,
    };
    row.total += 1;
    if (r.status === "COMPLETED") row.completed += 1;
    if (r.status === "REJECTED") row.rejected += 1;
    if (OPEN.includes(r.status)) row.open += 1;
    services.set(r.service_id, row);
  }
  return {
    filters: filters(scope),
    requests: {
      total: submitted.length,
      by_status: statuses.map((status) => ({
        status,
        count: submitted.filter((r) => r.status === status).length,
      })),
      by_service: [...services.values()].sort((a, b) => b.total - a.total),
    },
    processing_time: {
      count: timed.length,
      avg_hours: mean(timed.map((row) => row.hours!)),
      by_service: group(
        "service_id",
        "service_name",
      ) as unknown as Dashboard["processing_time"]["by_service"],
      by_employee: byEmployee,
    },
    productivity: productivity.sort((a, b) => b.processed - a.processed),
    satisfaction: satisfaction(scope),
    stalled: { count: stalledRows.length, top: stalledRows.slice(0, 5) },
    departments: scope.actor.role === "SYSTEM_ADMIN" && !scope.department ? compare(scope) : null,
  };
}

function compare(scope: Scope): DepartmentComparison[] {
  return db.state.departments
    .filter((d) => d.status !== "ARCHIVED")
    .map((department) => {
      const sub = { ...scope, department: department.id, service: null, employee: null };
      const data = { ...dashboardOf(sub), departments: null };
      return {
        department_id: department.id,
        department_name: department.name,
        department_status: department.status,
        requests: data.requests.total,
        completed: data.requests.by_status.find((row) => row.status === "COMPLETED")?.count ?? 0,
        timed_requests: data.processing_time.count,
        avg_hours: data.processing_time.avg_hours,
        stalled: data.stalled.count,
        ratings: data.satisfaction.ratings,
        avg_service_score: data.satisfaction.avg_service_score,
        avg_employee_score: data.satisfaction.avg_employee_score,
        complaints: data.satisfaction.complaints,
      };
    });
}

function revenueOf(scope: Scope): Revenue {
  const requests = new Map(scoped({ ...scope, employee: null }).map((r) => [r.id, r]));
  const payments = db.state.payments.filter(
    (p) =>
      requests.has(p.request_id) &&
      ["SUCCEEDED", "REFUNDED"].includes(p.status) &&
      inPeriod(scope, p.paid_at),
  );
  const totals = (items: typeof payments) => {
    const gross = items.reduce((sum, p) => sum + p.amount, 0);
    const refunded = items.filter((p) => p.status === "REFUNDED").reduce((sum, p) => sum + p.amount, 0);
    return { payments: items.length, gross, refunded, net: gross - refunded };
  };
  const groupBy = <T extends string | number>(key: (p: (typeof payments)[number]) => T) => {
    const map = new Map<T, typeof payments>();
    for (const p of payments) map.set(key(p), [...(map.get(key(p)) ?? []), p]);
    return [...map];
  };
  return {
    filters: filters(scope),
    ...totals(payments),
    currency: "SYP",
    is_test_mode: true,
    by_service: groupBy((p) => requests.get(p.request_id)!.service_id).map(([id, items]) => ({
      service_id: id,
      service_name: serviceName(id),
      ...totals(items),
    })),
    by_department: groupBy((p) => requests.get(p.request_id)!.department_id).map(([id, items]) => ({
      department_id: id,
      department_name: findDepartment(id)?.name ?? "",
      ...totals(items),
    })),
    by_day: groupBy((p) => localDay(new Date(p.paid_at!))).map(([day, items]) => ({ day, ...totals(items) })),
  };
}

// ---------------------------------------------------------------------- line charts
/** trend_selectors.trends: the indicators per day, week (from Saturday) or month of the period. */
function trendsOf(scope: Scope, requested: string | null): Trends {
  const days = Math.round((scope.end - scope.start) / DAY);
  const interval: TrendInterval = (["day", "week", "month"] as const).includes(requested as TrendInterval)
    ? (requested as TrendInterval)
    : days <= 45
      ? "day"
      : days <= 270
        ? "week"
        : "month";
  const bucket = (time: number) => {
    const date = new Date(time);
    date.setHours(0, 0, 0, 0);
    if (interval === "week") date.setDate(date.getDate() - ((date.getDay() - 6 + 7) % 7));
    if (interval === "month") date.setDate(1);
    return localDay(date);
  };
  const keys: string[] = [];
  const cursor = new Date(`${bucket(scope.start)}T00:00:00`);
  while (localDay(cursor) <= scope.date_to) {
    keys.push(localDay(cursor));
    if (interval === "day") cursor.setDate(cursor.getDate() + 1);
    else if (interval === "week") cursor.setDate(cursor.getDate() + 7);
    else cursor.setMonth(cursor.getMonth() + 1);
  }
  const empty = () => ({
    submitted: 0,
    completed: 0,
    rejected: 0,
    gross: 0,
    refunded: 0,
    net: 0,
    payments: 0,
    ratings: 0,
    complaints: 0,
    scores: [] as number[],
    hours: [] as number[],
  });
  const points = new Map(keys.map((key) => [key, empty()]));
  const at = (iso: string | null) =>
    iso && inPeriod(scope, iso) ? points.get(bucket(+new Date(iso))) : undefined;
  for (const r of scoped(scope)) {
    const submitted = at(r.submitted_at);
    if (submitted) submitted.submitted += 1;
    if (r.status === "REJECTED") {
      const point = at(r.closed_at);
      if (point) point.rejected += 1;
    }
  }
  for (const row of completedRows(scope)) {
    const point = at(row.closed_at);
    if (!point) continue;
    point.completed += 1;
    if (row.hours !== null) point.hours.push(row.hours);
  }
  if (!scope.employee) {
    const requests = new Set(scoped(scope).map((r) => r.id));
    for (const p of db.state.payments) {
      if (!requests.has(p.request_id) || !["SUCCEEDED", "REFUNDED"].includes(p.status)) continue;
      const point = at(p.paid_at);
      if (!point) continue;
      point.payments += 1;
      point.gross += p.amount;
      if (p.status === "REFUNDED") point.refunded += p.amount;
      point.net = point.gross - point.refunded;
    }
  }
  const requestIds = new Set(scoped({ ...scope, employee: null }).map((r) => r.id));
  for (const rating of db.state.ratings) {
    if (!requestIds.has(rating.request_id) || (scope.employee && rating.employee_id !== scope.employee))
      continue;
    const point = at(rating.created_at);
    if (!point) continue;
    point.ratings += 1;
    point.scores.push(rating.service_score);
  }
  for (const complaint of db.state.complaints) {
    const visible =
      requestIds.has(complaint.request_id) &&
      (!scope.employee || complaint.subject_user_id === scope.employee) &&
      (scope.actor.role === "SYSTEM_ADMIN" ||
        (complaint.subject_type === "EMPLOYEE" && complaint.subject_user_id !== scope.actor.id));
    const point = visible ? at(complaint.created_at) : undefined;
    if (point) point.complaints += 1;
  }
  const allScores: number[] = [];
  const allHours: number[] = [];
  const series: TrendPoint[] = keys.map((key) => {
    const { scores, hours, ...counts } = points.get(key)!;
    allScores.push(...scores);
    allHours.push(...hours);
    return { start: key, ...counts, avg_service_score: mean(scores, 2), avg_hours: mean(hours) };
  });
  const sum = (name: keyof Omit<TrendPoint, "start" | "avg_service_score" | "avg_hours">) =>
    series.reduce((total, point) => total + point[name], 0);
  return {
    filters: filters(scope),
    interval,
    points: series,
    totals: {
      submitted: sum("submitted"),
      completed: sum("completed"),
      rejected: sum("rejected"),
      gross: sum("gross"),
      refunded: sum("refunded"),
      net: sum("net"),
      payments: sum("payments"),
      ratings: sum("ratings"),
      complaints: sum("complaints"),
      avg_service_score: mean(allScores, 2),
      avg_hours: mean(allHours),
    },
  };
}

// ---------------------------------------------------------------------- reports (UC-64, UC-65)
const column = (key: string, label: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({
  key,
  label,
  kind,
});

function runReport(type: ReportType, scope: Scope): Report {
  const base = { type, filters: filters(scope) };
  if (type === "REQUESTS") {
    const rows = scoped(scope).filter((r) => inPeriod(scope, r.submitted_at));
    return {
      ...base,
      title: "تقرير الطلبات",
      columns: [
        column("reference_number", "الرقم المرجعي"),
        column("service_name", "الخدمة"),
        column("status", "الحالة", "status"),
        column("employee_name", "الموظف"),
        column("submitted_at", "تاريخ التقديم", "datetime"),
      ],
      rows: rows.map((r) => ({
        reference_number: r.reference_number,
        service_name: serviceName(r.service_id),
        status: r.status,
        employee_name: userById(r.assigned_to)?.full_name ?? null,
        submitted_at: r.submitted_at,
      })),
      totals: [{ label: "عدد الطلبات", value: rows.length }],
    };
  }
  if (type === "PROCESSING_TIME") {
    const rows = completedRows(scope);
    return {
      ...base,
      title: "تقرير زمن المعالجة",
      columns: [
        column("reference_number", "الرقم المرجعي"),
        column("service_name", "الخدمة"),
        column("employee_name", "الموظف"),
        column("closed_at", "الإنجاز", "datetime"),
        column("hours", "المدة (ساعة)", "number"),
      ],
      rows,
      totals: [
        {
          label: "متوسط المدة (ساعة)",
          value: mean(rows.flatMap((r) => (r.hours === null ? [] : [r.hours]))),
        },
      ],
    };
  }
  if (type === "PRODUCTIVITY") {
    const rows = dashboardOf(scope).productivity;
    return {
      ...base,
      title: "تقرير إنتاجية الموظفين",
      columns: [
        column("employee_name", "الموظف"),
        column("completed", "منجزة", "number"),
        column("rejected", "مرفوضة", "number"),
        column("open_now", "مفتوحة لديه الآن", "number"),
        column("avg_hours", "متوسط المدة (ساعة)", "number"),
      ],
      rows: rows as unknown as Report["rows"],
      totals: [{ label: "المجموع", value: rows.reduce((sum, r) => sum + r.processed, 0) }],
    };
  }
  if (type === "SATISFACTION") {
    const ids = new Set(scoped({ ...scope, employee: null }).map((r) => r.id));
    const rows = db.state.ratings.filter((r) => ids.has(r.request_id) && inPeriod(scope, r.created_at));
    return {
      ...base,
      title: "تقرير الرضا والتقييمات",
      columns: [
        column("reference_number", "الرقم المرجعي"),
        column("service_name", "الخدمة"),
        column("service_score", "تقييم الخدمة", "number"),
        column("employee_score", "تقييم الموظف", "number"),
        column("comment", "التعليق"),
      ],
      rows: rows.map((r) => ({
        reference_number: db.state.requests.find((q) => q.id === r.request_id)?.reference_number ?? "",
        service_name: serviceName(r.service_id),
        service_score: r.service_score,
        employee_score: r.employee_score,
        comment: r.comment,
      })),
      totals: [{ label: "عدد التقييمات", value: rows.length }],
    };
  }
  if (type === "REVENUE") {
    const revenue = revenueOf(scope);
    const requests = new Map(db.state.requests.map((r) => [r.id, r]));
    const rows = db.state.payments.filter(
      (p) =>
        ["SUCCEEDED", "REFUNDED"].includes(p.status) &&
        inPeriod(scope, p.paid_at) &&
        scoped(scope).some((r) => r.id === p.request_id),
    );
    return {
      ...base,
      title: "تقرير الإيرادات (مبالغ اختبارية)",
      columns: [
        column("receipt_number", "رقم الإيصال"),
        column("reference_number", "الرقم المرجعي"),
        column("amount", "المبلغ (ل.س)", "number"),
        column("status", "الحالة", "status"),
        column("paid_at", "تاريخ الدفع", "datetime"),
      ],
      rows: rows.map((p) => ({
        receipt_number: p.receipt_number,
        reference_number: requests.get(p.request_id)?.reference_number ?? "",
        amount: p.amount,
        status: p.status,
        paid_at: p.paid_at,
      })),
      totals: [{ label: "الصافي (ل.س)", value: revenue.net }],
    };
  }
  return errors.validation({ type: ["Unknown report type."] }, "Invalid input.", "invalid_report_type");
}

const manager = () => requireRole("DEPT_MANAGER", "SYSTEM_ADMIN");

function filterOptions(): MockResponse {
  const actor = manager();
  const isAdmin = actor.role === "SYSTEM_ADMIN";
  return ok(
    {
      options: {
        report_types: ["REQUESTS", "PROCESSING_TIME", "PRODUCTIVITY", "SATISFACTION", "REVENUE"],
        formats: ["pdf", "xlsx"],
        default_period_days: 30,
        stalled_after_days: STALLED_DAYS,
        departments: isAdmin ? db.state.departments.map((d) => ({ id: d.id, name: d.name })) : null,
        services: db.state.services
          .filter((s) => isAdmin || s.department_id === actor.department_id)
          .map((s) => ({ id: s.id, name: s.name, department_id: s.department_id })),
        employees: db.state.users
          .filter((u) => u.role === "EMPLOYEE" && (isAdmin || u.department_id === actor.department_id))
          .map((u) => ({ id: u.id, name: u.full_name, department_id: u.department_id })),
      },
    },
    "Report filters",
  );
}

function exportFile({ query }: MockRequest): MockResponse {
  const scope = resolve(manager(), query);
  const format = query.get("file_format");
  if (format !== "pdf" && format !== "xlsx")
    errors.validation({ file_format: ["Choose pdf or xlsx."] }, "Invalid input.", "invalid_export_format");
  const report = runReport(query.get("type") as ReportType, scope);
  if (!report.rows.length)
    fail(409, "business_rule_violation", "report_empty", "There is nothing to export.");
  // The mock has no PDF or Excel writer: a CSV of the same rows stands in for the file.
  const lines = [
    report.columns.map((c) => c.label),
    ...report.rows.map((row) => report.columns.map((c) => String(row[c.key] ?? ""))),
  ];
  return {
    status: 200,
    body: new Blob(["﻿" + lines.map((line) => line.join(",")).join("\n")], { type: "text/csv" }),
    contentType: "text/csv",
  };
}

// ---------------------------------------------------------------------- activity log (UC-66, UC-67)
function activityLog({ query }: MockRequest): MockResponse {
  const actor = manager();
  const isAdmin = actor.role === "SYSTEM_ADMIN";
  const user = Number(query.get("user")) || null;
  if (!isAdmin && user && userById(user)?.department_id !== actor.department_id)
    errors.forbidden("The filter is outside your department.", "outside_scope");
  const from = query.get("date_from");
  const to = query.get("date_to");
  if (from && to && from > to)
    errors.validation(
      { period: ["The end of the period precedes its start."] },
      "The period is invalid.",
      "invalid_period",
    );
  let id = 0;
  const entries: ActivityLogEntry[] = db.state.requests.flatMap((request) =>
    request.history.map((step) => {
      id += 1;
      const by = userById(step.changed_by);
      return {
        id,
        created_at: step.created_at,
        user_id: by?.id ?? null,
        user_name: by?.full_name ?? null,
        user_role: by?.role ?? null,
        department_id: request.department_id,
        department_name: findDepartment(request.department_id)?.name ?? null,
        action: step.from_status ? "REQUEST_STATUS_CHANGED" : "REQUEST_CREATED",
        entity_type: "request",
        entity_id: request.id,
        old_value: step.from_status ? { status: step.from_status } : null,
        new_value: { status: step.to_status },
        ip_address: isAdmin ? "127.0.0.1" : null,
      };
    }),
  );
  const rows = entries
    .filter(
      (e) =>
        isAdmin ||
        (e.department_id === actor.department_id && ["EMPLOYEE", "DEPT_MANAGER"].includes(e.user_role ?? "")),
    )
    .filter((e) => !user || e.user_id === user)
    .filter(
      (e) => !isAdmin || !query.get("department") || e.department_id === Number(query.get("department")),
    )
    .filter((e) => !query.get("action") || e.action === query.get("action"))
    .filter((e) => (!from || e.created_at.slice(0, 10) >= from) && (!to || e.created_at.slice(0, 10) <= to))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const { page, pagination } = paginate(rows, query);
  return ok({ entries: page }, "Activity log", 200, { pagination });
}

function logFilters(): MockResponse {
  const actor = manager();
  const isAdmin = actor.role === "SYSTEM_ADMIN";
  return ok(
    {
      filters: {
        actions: ["REQUEST_CREATED", "REQUEST_STATUS_CHANGED"],
        users: db.state.users
          .filter((u) => isAdmin || (u.department_id === actor.department_id && u.role !== "CITIZEN"))
          .map((u) => ({ id: u.id, name: u.full_name, role: u.role })),
        departments: isAdmin ? db.state.departments.map((d) => ({ id: d.id, name: d.name })) : null,
      },
    },
    "Filters",
  );
}

export const reportRoutes: Route[] = [
  ["GET", /^\/reports\/filters\/$/, filterOptions],
  [
    "GET",
    /^\/reports\/dashboard\/$/,
    ({ query }) => ok({ dashboard: dashboardOf(resolve(manager(), query)) }, "Dashboard"),
  ],
  [
    "GET",
    /^\/reports\/stalled\/$/,
    ({ query }) =>
      ok({ stalled: stalled(resolve(manager(), query)), limit_days: STALLED_DAYS }, "Stalled requests"),
  ],
  [
    "GET",
    /^\/reports\/revenue\/$/,
    ({ query }) => ok({ revenue: revenueOf(resolve(manager(), query)) }, "Revenue"),
  ],
  [
    "GET",
    /^\/reports\/trends\/$/,
    ({ query }) => ok({ trends: trendsOf(resolve(manager(), query), query.get("interval")) }, "Trends"),
  ],
  [
    "GET",
    /^\/reports\/run\/$/,
    ({ query }) =>
      ok({ report: runReport(query.get("type") as ReportType, resolve(manager(), query)) }, "Report"),
  ],
  ["GET", /^\/reports\/export\/$/, exportFile],
  ["GET", /^\/activity-logs\/$/, activityLog],
  ["GET", /^\/activity-logs\/filters\/$/, logFilters],
];
