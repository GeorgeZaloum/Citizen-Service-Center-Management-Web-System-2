// Ratings and complaints of the mock server (apps/feedback): the same rules and error codes.
import type {
  ComplaintDetail,
  ComplaintOptions,
  ComplaintRow,
  MyComplaint,
  OpenByDepartment,
  Rating,
  RatingState,
} from "@/api/contracts";

import { db, type MockComplaint, type MockServiceRequest, type MockUser } from "../db";
import {
  activeManagers,
  errors,
  fail,
  findDepartment,
  ok,
  paginate,
  requireRole,
  str,
  type MockRequest,
  type MockResponse,
} from "../core";
import type { Route } from "../router";
import { push } from "./notifications";
import { en } from "../english";

const SUBJECTS = ["EMPLOYEE", "DEPT_MANAGER"] as const;
const ACTIVE = ["OPEN", "IN_REVIEW"];
const userById = (id: number | null) => (id ? db.state.users.find((user) => user.id === id) : undefined);
const serviceName = (request: MockServiceRequest) =>
  db.state.services.find((service) => service.id === request.service_id)?.name ?? "";
const requestOf = (complaint: MockComplaint) => db.state.requests.find((r) => r.id === complaint.request_id)!;

function ownRequest(citizen: MockUser, id: number, submittedOnly = false): MockServiceRequest {
  const request = db.state.requests.find((r) => r.id === id && r.citizen_id === citizen.id);
  if (!request || (submittedOnly && request.status === "DRAFT")) errors.notFound("Request not found.");
  return request;
}

/** request_handler: the employee holding the request, or the last employee who moved it. */
function handlerOf(request: MockServiceRequest): number | null {
  if (request.assigned_to) return request.assigned_to;
  const step = [...request.history]
    .reverse()
    .find((change) => userById(change.changed_by)?.role === "EMPLOYEE");
  return step?.changed_by ?? null;
}

/** complaint_subjects (FR-CMP-02). */
function subjectsOf(request: MockServiceRequest) {
  const hasManager = activeManagers(request.department_id).length > 0;
  const subjects: Partial<
    Record<(typeof SUBJECTS)[number], { user: number | null; level: MockComplaint["routed_to"] }>
  > = {};
  const handler = handlerOf(request);
  if (handler) subjects.EMPLOYEE = { user: handler, level: hasManager ? "DEPT_MANAGER" : "SYSTEM_ADMIN" };
  if (hasManager) subjects.DEPT_MANAGER = { user: null, level: "SYSTEM_ADMIN" };
  return subjects;
}

const activeComplaint = (requestId: number, subject: string) =>
  db.state.complaints.find(
    (c) => c.request_id === requestId && c.subject_type === subject && ACTIVE.includes(c.status),
  );

// ---------------------------------------------------------------------- UC-55
function toRating(requestId: number): Rating | null {
  const rating = db.state.ratings.find((item) => item.request_id === requestId);
  return rating
    ? {
        id: rating.id,
        request_id: rating.request_id,
        service_score: rating.service_score,
        employee_score: rating.employee_score,
        comment: rating.comment,
        created_at: rating.created_at,
      }
    : null;
}

function ratingState(request: MockServiceRequest): RatingState {
  const rating = toRating(request.id);
  return { available: !rating && request.status === "COMPLETED" && !!handlerOf(request), rating };
}

function getRating(_request: MockRequest, params: string[]): MockResponse {
  const citizen = requireRole("CITIZEN");
  return ok({ rating_state: ratingState(ownRequest(citizen, Number(params[0]))) }, "Rating");
}

function rate({ body }: MockRequest, params: string[]): MockResponse {
  const citizen = requireRole("CITIZEN");
  const request = ownRequest(citizen, Number(params[0]));
  if (toRating(request.id))
    return ok({ rating_state: ratingState(request) }, "The request has already been rated");
  if (request.status !== "COMPLETED" || !handlerOf(request))
    fail(
      409,
      "business_rule_violation",
      "rating_not_available",
      "The rating is not available for this request.",
    );
  const problems: Record<string, string[]> = {};
  for (const field of ["service_score", "employee_score"]) {
    const value = body[field];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5)
      problems[field] = ["A whole number from 1 to 5 is required."];
  }
  const comment = str(body, "comment");
  if (comment.length > 500) problems.comment = ["The comment must not exceed 500 characters."];
  if (Object.keys(problems).length) errors.validation(problems, "Some fields are invalid.", "invalid_rating");
  db.state.nextId += 1;
  db.state.ratings.push({
    id: db.state.nextId,
    request_id: request.id,
    citizen_id: citizen.id,
    employee_id: handlerOf(request) ?? 0,
    service_id: request.service_id,
    service_score: body.service_score as number,
    employee_score: body.employee_score as number,
    comment,
    created_at: new Date().toISOString(),
  });
  return ok({ rating_state: ratingState(request) }, "Thank you for your rating", 201);
}

// ---------------------------------------------------------------------- UC-56, UC-57
function toMine(complaint: MockComplaint): MyComplaint {
  const request = requestOf(complaint);
  return {
    id: complaint.id,
    number: complaint.number,
    request_id: request.id,
    reference_number: request.reference_number ?? "",
    service_name: serviceName(request),
    service_name_en: en(serviceName(request)),
    subject_type: complaint.subject_type,
    status: complaint.status,
    text: complaint.text,
    action_taken: complaint.action_taken,
    created_at: complaint.created_at,
    closed_at: complaint.closed_at,
  };
}

function options(_request: MockRequest, params: string[]): MockResponse {
  const citizen = requireRole("CITIZEN");
  const request = ownRequest(citizen, Number(params[0]), true);
  const available = subjectsOf(request);
  const result: ComplaintOptions = {
    request_id: request.id,
    reference_number: request.reference_number ?? "",
    subjects: SUBJECTS.map((subject) => {
      const active = activeComplaint(request.id, subject);
      return {
        subject_type: subject,
        available: !!available[subject] && !active,
        active_complaint: active
          ? { id: active.id, number: active.number, status: active.status, created_at: active.created_at }
          : null,
      };
    }),
  };
  return ok({ options: result }, "Options");
}

function submit({ body }: MockRequest): MockResponse {
  const citizen = requireRole("CITIZEN");
  const request = ownRequest(citizen, Number(body.request_id), true);
  const subject = str(body, "subject_type") as MockComplaint["subject_type"];
  const text = str(body, "text");
  const subjects = subjectsOf(request);
  const problems: Record<string, string[]> = {};
  if (!subject) problems.subject_type = ["This field is required."];
  else if (!subjects[subject]) problems.subject_type = ["This subject is not available for this request."];
  if (text.length < 20 || text.length > 2000)
    problems.text = ["The complaint must contain 20 to 2000 characters."];
  if (Object.keys(problems).length)
    errors.validation(problems, "Some fields are invalid.", "invalid_complaint");
  const active = activeComplaint(request.id, subject);
  if (active)
    errors.conflict(
      "complaint_already_open",
      "A complaint on this request for the same subject is still being handled.",
      {
        complaint_id: active.id,
        number: active.number,
        status: active.status,
      },
    );
  db.state.nextId += 1;
  const route = subjects[subject]!;
  const complaint: MockComplaint = {
    id: db.state.nextId,
    number: `CMP-${new Date().getFullYear()}-${String(db.state.nextId).padStart(6, "0")}`,
    request_id: request.id,
    citizen_id: citizen.id,
    department_id: request.department_id,
    subject_type: subject,
    subject_user_id: route.user,
    routed_to: route.level,
    text,
    status: "OPEN",
    action_taken: "",
    handled_by: null,
    created_at: new Date().toISOString(),
    closed_at: null,
  };
  db.state.complaints.unshift(complaint);
  const handlers =
    route.level === "DEPT_MANAGER"
      ? activeManagers(request.department_id).filter((user) => user.id !== route.user)
      : db.state.users.filter((user) => user.role === "SYSTEM_ADMIN" && user.status === "ACTIVE");
  for (const user of handlers) {
    push(
      user.id,
      request.id,
      "COMPLAINT_RECEIVED",
      `شكوى جديدة ${complaint.number}`,
      `وصلت شكوى جديدة على الطلب ${request.reference_number} بانتظار المراجعة.`,
    );
  }
  return ok({ complaint: toMine(complaint) }, "Complaint submitted", 201);
}

function listMine({ query }: MockRequest): MockResponse {
  const citizen = requireRole("CITIZEN");
  const mine = db.state.complaints
    .filter((c) => c.citizen_id === citizen.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const { page, pagination } = paginate(mine, query);
  return ok({ complaints: page.map(toMine) }, "My complaints", 200, { pagination });
}

function getMine(_request: MockRequest, params: string[]): MockResponse {
  const citizen = requireRole("CITIZEN");
  const complaint = db.state.complaints.find(
    (c) => c.id === Number(params[0]) && c.citizen_id === citizen.id,
  );
  if (!complaint) errors.notFound("Complaint not found.");
  return ok({ complaint: toMine(complaint) }, "Complaint");
}

// ---------------------------------------------------------------------- UC-58, UC-59
/** complaints_visible_to: never the subject, and a complaint against a manager never reaches the department. */
function visibleTo(actor: MockUser): MockComplaint[] {
  if (actor.role === "SYSTEM_ADMIN") return db.state.complaints;
  return db.state.complaints.filter(
    (c) =>
      c.department_id === actor.department_id &&
      c.routed_to === "DEPT_MANAGER" &&
      c.subject_user_id !== actor.id,
  );
}

function canHandle(actor: MockUser, complaint: MockComplaint): boolean {
  if (complaint.subject_user_id === actor.id) return false;
  if (actor.role === "SYSTEM_ADMIN") return complaint.routed_to === "SYSTEM_ADMIN";
  return complaint.routed_to === "DEPT_MANAGER" && complaint.department_id === actor.department_id;
}

function toRow(complaint: MockComplaint): ComplaintRow {
  const request = requestOf(complaint);
  return {
    id: complaint.id,
    number: complaint.number,
    request_id: request.id,
    reference_number: request.reference_number ?? "",
    service_name: serviceName(request),
    service_name_en: en(serviceName(request)),
    department_id: complaint.department_id,
    department_name: findDepartment(complaint.department_id)?.name ?? "",
    department_name_en: en(findDepartment(complaint.department_id)?.name ?? ""),
    citizen_name: userById(complaint.citizen_id)?.full_name ?? "",
    subject_type: complaint.subject_type,
    subject_name: userById(complaint.subject_user_id)?.full_name ?? null,
    routed_to: complaint.routed_to,
    status: complaint.status,
    created_at: complaint.created_at,
    closed_at: complaint.closed_at,
  };
}

function toDetail(actor: MockUser, complaint: MockComplaint): ComplaintDetail {
  const request = requestOf(complaint);
  return {
    ...toRow(complaint),
    text: complaint.text,
    action_taken: complaint.action_taken,
    citizen_phone: userById(complaint.citizen_id)?.phone ?? "",
    handled_by_name: userById(complaint.handled_by)?.full_name ?? null,
    can_handle: canHandle(actor, complaint),
    request: {
      id: request.id,
      reference_number: request.reference_number ?? "",
      service_name: serviceName(request),
      status: request.status,
      submitted_at: request.submitted_at,
      closed_at: request.closed_at,
      assigned_to_name: userById(request.assigned_to)?.full_name ?? null,
      timeline: request.history.map((step) => ({
        from_status: step.from_status,
        to_status: step.to_status,
        changed_by_name: userById(step.changed_by)?.full_name ?? null,
        note: step.note,
        created_at: step.created_at,
      })),
      rating: toRating(request.id),
    },
  };
}

function list({ query }: MockRequest): MockResponse {
  const actor = requireRole("DEPT_MANAGER", "SYSTEM_ADMIN");
  const isAdmin = actor.role === "SYSTEM_ADMIN";
  const search = (query.get("search") ?? "").trim();
  const rows = visibleTo(actor)
    .filter((c) => !query.get("status") || c.status === query.get("status"))
    .filter((c) => !query.get("subject_type") || c.subject_type === query.get("subject_type"))
    .filter((c) => !isAdmin || !query.get("routed_to") || c.routed_to === query.get("routed_to"))
    .filter(
      (c) => !isAdmin || !query.get("department") || c.department_id === Number(query.get("department")),
    )
    .map(toRow)
    .filter(
      (row) =>
        !search || [row.number, row.reference_number, row.citizen_name].some((v) => v?.includes(search)),
    )
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const { page, pagination } = paginate(rows, query);
  let openByDepartment: OpenByDepartment[] | null = null;
  if (isAdmin) {
    const counts = new Map<number, number>();
    for (const c of db.state.complaints.filter((c) => ACTIVE.includes(c.status)))
      counts.set(c.department_id, (counts.get(c.department_id) ?? 0) + 1);
    openByDepartment = [...counts].map(([department_id, open]) => ({
      department_id,
      department_name: findDepartment(department_id)?.name ?? "",
      department_name_en: en(findDepartment(department_id)?.name ?? ""),
      open,
    }));
  }
  return ok({ complaints: page, open_by_department: openByDepartment }, "Complaints", 200, { pagination });
}

function visibleOr404(actor: MockUser, id: string): MockComplaint {
  const complaint = visibleTo(actor).find((c) => c.id === Number(id));
  if (!complaint) errors.notFound("Complaint not found.");
  return complaint;
}

function detail(_request: MockRequest, params: string[]): MockResponse {
  const actor = requireRole("DEPT_MANAGER", "SYSTEM_ADMIN");
  return ok({ complaint: toDetail(actor, visibleOr404(actor, params[0])) }, "Complaint");
}

function open(_request: MockRequest, params: string[]): MockResponse {
  const actor = requireRole("DEPT_MANAGER", "SYSTEM_ADMIN");
  const complaint = visibleOr404(actor, params[0]);
  if (complaint.status === "OPEN" && canHandle(actor, complaint)) complaint.status = "IN_REVIEW";
  return ok({ complaint: toDetail(actor, complaint) }, "Complaint");
}

function close({ body }: MockRequest, params: string[]): MockResponse {
  const actor = requireRole("DEPT_MANAGER", "SYSTEM_ADMIN");
  const complaint = visibleOr404(actor, params[0]);
  if (!canHandle(actor, complaint))
    errors.forbidden("Only the level the complaint is routed to records the action.", "complaint_view_only");
  const action = str(body, "action");
  if (action.length < 10 || action.length > 2000)
    errors.validation(
      { action: ["The action taken must contain 10 to 2000 characters."] },
      "Some fields are invalid.",
      "invalid_complaint_action",
    );
  if (complaint.status === "CLOSED")
    errors.conflict("complaint_already_closed", "The complaint is already closed.", {
      action_taken: complaint.action_taken,
      closed_at: complaint.closed_at,
    });
  Object.assign(complaint, {
    status: "CLOSED",
    action_taken: action,
    handled_by: actor.id,
    closed_at: new Date().toISOString(),
  });
  const request = requestOf(complaint);
  push(
    complaint.citizen_id,
    request.id,
    "COMPLAINT_CLOSED",
    `تمت معالجة شكواك ${complaint.number}`,
    `تمت معالجة شكواك ${complaint.number} على الطلب ${request.reference_number}.\nالإجراء المتخذ: ${action}`,
  );
  return ok({ complaint: toDetail(actor, complaint) }, "Complaint closed");
}

export const feedbackRoutes: Route[] = [
  ["GET", /^\/feedback\/ratings\/my\/(\d+)\/$/, getRating],
  ["POST", /^\/feedback\/ratings\/my\/(\d+)\/$/, rate],
  ["GET", /^\/feedback\/complaints\/my\/$/, listMine],
  ["POST", /^\/feedback\/complaints\/my\/$/, submit],
  ["GET", /^\/feedback\/complaints\/my\/options\/(\d+)\/$/, options],
  ["GET", /^\/feedback\/complaints\/my\/(\d+)\/$/, getMine],
  ["GET", /^\/feedback\/complaints\/$/, list],
  ["GET", /^\/feedback\/complaints\/(\d+)\/$/, detail],
  ["POST", /^\/feedback\/complaints\/(\d+)\/open\/$/, open],
  ["POST", /^\/feedback\/complaints\/(\d+)\/close\/$/, close],
];
