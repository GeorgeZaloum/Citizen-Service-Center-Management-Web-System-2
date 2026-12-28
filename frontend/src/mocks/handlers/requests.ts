import type {
  AssignableEmployee,
  RequestDecision,
  RequestStatus,
  ServiceRequest,
  ServiceRequestDetail,
} from "@/api/contracts";

import { db, type MockServiceRequest, type MockUser } from "../db";
import {
  errors,
  findDepartment,
  ok,
  paginate,
  requireRole,
  str,
  type MockRequest,
  type MockResponse,
} from "../core";
import type { Route } from "../router";
import { archiveRequest } from "./archive";
import { alertOverdue, notifyCitizen, notifyReassigned } from "./notifications";
import { placeholderCard } from "./auth";
import {
  amountDue,
  deliverNotifications,
  isPaymentSettled,
  paymentState,
  settleClosedRequest,
  versionOf,
} from "./payments";
import { en } from "../english";

// RequestDecisionService.ALLOWED_TRANSITIONS
export const ALLOWED: Record<RequestStatus, RequestStatus[]> = {
  DRAFT: ["NEW"],
  NEW: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["AWAITING_DOCUMENTS", "REJECTED", "COMPLETED"],
  AWAITING_DOCUMENTS: ["IN_PROGRESS", "REJECTED"],
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};
const TARGET: Record<RequestDecision, RequestStatus> = {
  REQUEST_DOCUMENTS: "AWAITING_DOCUMENTS",
  REJECT: "REJECTED",
  COMPLETE: "COMPLETED",
};

const userById = (id: number | null) => (id ? db.state.users.find((user) => user.id === id) : undefined);
const person = (id: number | null) => {
  const user = userById(id);
  return user ? { id: user.id, full_name: user.full_name } : null;
};

/** FR-PAY-03: until the payment of a paid service is confirmed, the employee may only reject. */
function decisionsFor(request: MockServiceRequest, actor: MockUser): RequestDecision[] {
  if (actor.role !== "EMPLOYEE" || request.assigned_to !== actor.id) return [];
  const settled = isPaymentSettled(request);
  return (Object.keys(TARGET) as RequestDecision[]).filter(
    (decision) => ALLOWED[request.status].includes(TARGET[decision]) && (settled || decision === "REJECT"),
  );
}

const OPEN: RequestStatus[] = ["NEW", "IN_PROGRESS", "AWAITING_DOCUMENTS"];

/** RequestAssignmentService.allowed_actions */
function actionsFor(request: MockServiceRequest, actor: MockUser): string[] {
  if (!OPEN.includes(request.status)) return [];
  const settled = isPaymentSettled(request);
  if (actor.role === "EMPLOYEE" && !request.assigned_to && settled) return ["TAKE"];
  if (actor.role === "DEPT_MANAGER" && (settled || request.status !== "NEW")) return ["REASSIGN"];
  return [];
}

function toRequest(request: MockServiceRequest, actor: MockUser): ServiceRequest {
  return {
    id: request.id,
    reference_number: request.reference_number,
    status: request.status,
    service_name: db.state.services.find((service) => service.id === request.service_id)?.name ?? "",
    service_name_en: en(db.state.services.find((service) => service.id === request.service_id)?.name ?? ""),
    department_name: findDepartment(request.department_id)?.name ?? "",
    department_name_en: en(findDepartment(request.department_id)?.name ?? ""),
    citizen_name: userById(request.citizen_id)?.full_name ?? "",
    assigned_to: person(request.assigned_to),
    amount_due: amountDue(request),
    payment_state: paymentState(request),
    submitted_at: request.submitted_at,
    due_at: request.due_at,
    is_overdue: OPEN.includes(request.status) && !!request.due_at && Date.parse(request.due_at) < Date.now(),
    closed_at: request.closed_at,
    actions: actionsFor(request, actor),
  };
}

function toDetail(request: MockServiceRequest, actor: MockUser): ServiceRequestDetail {
  const fields = versionOf(request)?.fields ?? [];
  const citizen = userById(request.citizen_id);
  return {
    ...toRequest(request, actor),
    service_id: request.service_id,
    service_version: request.version,
    form_answers: fields.map((field) => ({
      label: field.label,
      field_type: field.field_type,
      value: request.form_data[String(field.id)] ?? null,
    })),
    applicant: {
      id: citizen?.id ?? 0,
      full_name: citizen?.full_name ?? "",
      national_id: citizen?.national_id ?? "",
      phone: citizen?.phone ?? "",
      email: citizen?.email ?? "",
    },
    identity_document_sides: ["BACK", "FRONT"],
    attachments: request.attachments,
    status_history: request.history.map((change) => ({ ...change, changed_by: person(change.changed_by) })),
    document_requests: request.document_requests,
    rejection_reason: request.rejection_reason,
    appointment_at: request.appointment_at,
    appointment_notes: request.appointment_notes,
    has_result_document: request.has_result_document,
    internal_notes: request.notes.map((note) => ({
      id: note.id,
      author: person(note.author_id)!,
      text: note.text,
      created_at: note.created_at,
    })),
    decisions: decisionsFor(request, actor),
  };
}

// ---------------------------------------------------------------------- scope (FR-USR-08)
/** Drafts are the citizens' private copies: no member of staff sees them (FR-REQ-06). */
function visibleTo(actor: MockUser): MockServiceRequest[] {
  deliverNotifications();
  alertOverdue();
  const submitted = db.state.requests.filter((request) => request.status !== "DRAFT");
  if (actor.role === "SYSTEM_ADMIN") return submitted;
  return submitted.filter((request) => request.department_id === actor.department_id);
}

function visibleOr404(actor: MockUser, id: string): MockServiceRequest {
  const request = visibleTo(actor).find((candidate) => candidate.id === Number(id));
  if (!request) errors.notFound("Request not found.");
  return request;
}

const staff = () => requireRole("EMPLOYEE", "DEPT_MANAGER", "SYSTEM_ADMIN");
const respond = (request: MockServiceRequest, actor: MockUser, message: string, status = 200) =>
  ok({ request: toDetail(request, actor) }, message, status);

// ---------------------------------------------------------------------- UC-29
function list({ query }: MockRequest): MockResponse {
  const actor = staff();
  const status = query.get("status");
  const search = (query.get("search") ?? "").trim().toLowerCase();
  const mine = query.get("assigned_to_me") === "true";
  const unassigned = query.get("unassigned") === "true";
  const employee = Number(query.get("assigned_to")) || 0;
  const department = Number(query.get("department")) || 0;
  const filtered = visibleTo(actor)
    .filter((request) => !status || request.status === status)
    .filter(
      (request) =>
        !search ||
        [
          request.reference_number ?? "",
          userById(request.citizen_id)?.full_name ?? "",
          db.state.services.find((service) => service.id === request.service_id)?.name ?? "",
        ].some((text) => text.toLowerCase().includes(search)),
    )
    .filter((request) => !mine || request.assigned_to === actor.id)
    .filter((request) => !unassigned || !request.assigned_to)
    .filter((request) => !employee || request.assigned_to === employee)
    .filter((request) => !department || request.department_id === department)
    .sort((a, b) => (a.submitted_at ?? "").localeCompare(b.submitted_at ?? "") || a.id - b.id);
  const { page, pagination } = paginate(filtered, query);
  return ok({ requests: page.map((request) => toRequest(request, actor)) }, "Requests list", 200, {
    pagination,
  });
}

function retrieve(_request: MockRequest, params: string[]): MockResponse {
  const actor = staff();
  return respond(visibleOr404(actor, params[0]), actor, "Request detail");
}

export function placeholderPdf(title: string): Blob {
  return new Blob([`%PDF-1.4\n% ${title}\n%%EOF\n`], { type: "application/pdf" });
}

function attachmentFile(_request: MockRequest, params: string[]): MockResponse {
  const request = visibleOr404(staff(), params[0]);
  const attachment = request.attachments.find((candidate) => candidate.id === Number(params[1]));
  if (!attachment) errors.notFound("File not found.");
  const blob = placeholderPdf(attachment.name);
  return { status: 200, body: blob, contentType: blob.type };
}

function identityFile(_request: MockRequest, params: string[]): MockResponse {
  const request = visibleOr404(staff(), params[0]);
  const citizen = userById(request.citizen_id);
  if (!citizen || !["front", "back"].includes(params[1])) errors.notFound("File not found.");
  const blob = placeholderCard(citizen, params[1]);
  return { status: 200, body: blob, contentType: blob.type };
}

function resultFile(_request: MockRequest, params: string[]): MockResponse {
  const request = visibleOr404(staff(), params[0]);
  if (!request.has_result_document) errors.notFound("File not found.");
  const blob = placeholderPdf(request.reference_number ?? "");
  return { status: 200, body: blob, contentType: blob.type };
}

// ---------------------------------------------------------------------- UC-45, UC-47
/** A new request moves to In Progress and its citizen is told; an open one keeps its status. */
function hold(actor: MockUser, request: MockServiceRequest, employeeId: number): void {
  request.assigned_to = employeeId;
  if (request.status === "NEW") {
    move(actor, request, "IN_PROGRESS");
    notifyCitizen("REQUEST_TAKEN", request);
  }
}

function take(_request: MockRequest, params: string[]): MockResponse {
  const actor = requireRole("EMPLOYEE");
  const request = visibleOr404(actor, params[0]);
  if (!OPEN.includes(request.status)) {
    errors.conflict("request_not_open", "The request is no longer open.", { current_status: request.status });
  }
  if (request.assigned_to) {
    errors.conflict("request_already_assigned", "The request is already assigned to another employee.");
  }
  if (!isPaymentSettled(request)) {
    errors.conflict("payment_not_confirmed", "The fees of this request have not been paid yet.");
  }
  hold(actor, request, actor.id);
  return respond(request, actor, "Request taken");
}

function assignable(_request: MockRequest, params: string[]): MockResponse {
  const actor = requireRole("DEPT_MANAGER");
  const request = visibleOr404(actor, params[0]);
  const employees: AssignableEmployee[] = db.state.users
    .filter(
      (user) =>
        user.role === "EMPLOYEE" &&
        user.status === "ACTIVE" &&
        user.department_id === request.department_id &&
        user.id !== request.assigned_to,
    )
    .map((user) => ({
      id: user.id,
      full_name: user.full_name,
      open_requests: db.state.requests.filter(
        (item) => item.assigned_to === user.id && OPEN.includes(item.status),
      ).length,
    }));
  return ok({ employees }, "Employees");
}

function reassign({ body }: MockRequest, params: string[]): MockResponse {
  const actor = requireRole("DEPT_MANAGER");
  const request = visibleOr404(actor, params[0]);
  const problems: Record<string, string[]> = {};
  const reason = str(body, "reason");
  if (!body.employee_id) problems.employee_id = ["This field is required."];
  if (!reason) problems.reason = ["The reason for reassigning is required."];
  if (Object.keys(problems).length) errors.validation(problems);
  const employee = userById(Number(body.employee_id));
  if (
    !employee ||
    employee.role !== "EMPLOYEE" ||
    employee.status !== "ACTIVE" ||
    employee.department_id !== request.department_id
  ) {
    errors.notFound("Employee not found in the department.");
  }
  if (!OPEN.includes(request.status)) {
    errors.conflict("request_not_open", "The request is no longer open.", { current_status: request.status });
  }
  if (request.assigned_to === employee.id) {
    errors.validation({ employee_id: ["The request is already assigned to this employee."] });
  }
  if (request.status === "NEW" && !isPaymentSettled(request)) {
    errors.conflict("payment_not_confirmed", "The fees of this request have not been paid yet.");
  }
  const previous = userById(request.assigned_to);
  hold(actor, request, employee.id);
  notifyReassigned(previous ? [employee, previous] : [employee], request, employee.full_name, reason);
  return respond(request, actor, "Request reassigned");
}

// ---------------------------------------------------------------------- UC-30 – UC-32
function decide(actor: MockUser, request: MockServiceRequest, decision: RequestDecision): void {
  if (decisionsFor(request, actor).includes(decision)) return;
  if (request.assigned_to !== actor.id) {
    errors.conflict("request_not_assigned", "The request is not assigned to you.", {
      current_status: request.status,
    });
  }
  if (ALLOWED[request.status].includes(TARGET[decision]) && !isPaymentSettled(request)) {
    errors.conflict("payment_not_confirmed", "The fees of this request have not been paid yet.", {
      payment_state: paymentState(request),
    });
  }
  errors.invalidTransition(`A request in the ${request.status} status cannot move to ${TARGET[decision]}.`, {
    current_status: request.status,
  });
}

export function move(actor: MockUser, request: MockServiceRequest, to: RequestStatus, note = ""): void {
  const now = new Date().toISOString();
  request.history.push({
    from_status: request.status,
    to_status: to,
    changed_by: actor.id,
    note,
    created_at: now,
  });
  request.status = to;
  if (to === "COMPLETED" || to === "REJECTED") request.closed_at = now;
}

function requestDocuments({ body }: MockRequest, params: string[]): MockResponse {
  const actor = requireRole("EMPLOYEE");
  const request = visibleOr404(actor, params[0]);
  const items = Array.isArray(body.items) ? (body.items as { name?: string; description?: string }[]) : [];
  const problems: Record<string, string[]> = {};
  if (!items.length) problems.items = ["This list may not be empty."];
  if (!str(body, "reason")) problems.reason = ["This field may not be blank."];
  if (Object.keys(problems).length) errors.validation(problems);
  decide(actor, request, "REQUEST_DOCUMENTS");
  db.state.nextId += 1;
  request.document_requests.unshift({
    id: db.state.nextId,
    items: items.map((item) => ({
      name: String(item.name ?? "").trim(),
      description: String(item.description ?? "").trim(),
    })),
    reason: str(body, "reason"),
    created_at: new Date().toISOString(),
    fulfilled_at: null,
  });
  move(actor, request, "AWAITING_DOCUMENTS", str(body, "reason"));
  notifyCitizen("DOCUMENTS_REQUESTED", request, str(body, "reason"));
  return respond(request, actor, "Additional documents requested");
}

function reject({ body }: MockRequest, params: string[]): MockResponse {
  const actor = requireRole("EMPLOYEE");
  const request = visibleOr404(actor, params[0]);
  const reason = str(body, "reason");
  if (reason.length < 10) {
    errors.validation({ reason: ["A clear rejection reason of at least 10 characters is required."] });
  }
  decide(actor, request, "REJECT");
  // FR-PAY-06: a rejection refunds a paid fee; FR-ARC-01: the closed request is archived.
  settleClosedRequest(request);
  request.rejection_reason = reason;
  move(actor, request, "REJECTED", reason);
  archiveRequest(request);
  notifyCitizen("REQUEST_REJECTED", request, reason);
  return respond(request, actor, "Request rejected");
}

function complete({ body, files }: MockRequest, params: string[]): MockResponse {
  const actor = requireRole("EMPLOYEE");
  const request = visibleOr404(actor, params[0]);
  const file = files.result_document;
  const appointment = str(body, "appointment_at");
  if (!file === !appointment) {
    errors.validation(
      { result_document: ["Attach the resulting document or set a collection appointment."] },
      "Attach the resulting document or set a collection appointment.",
      "completion_option_required",
    );
  }
  if (file && file.type && file.type !== "application/pdf") {
    errors.validation({ result_document: ["Only PDF documents are accepted."] });
  }
  if (appointment) {
    const when = new Date(appointment);
    const { work_start, work_end } = db.state.centerSettings;
    const time = `${String(when.getHours()).padStart(2, "0")}:${String(when.getMinutes()).padStart(2, "0")}:00`;
    const problems: string[] = [];
    if (when.getTime() <= Date.now()) problems.push("The appointment must be in the future.");
    if (time < work_start || time > work_end) {
      problems.push(
        `The appointment must be within the working hours (${work_start.slice(0, 5)} – ${work_end.slice(0, 5)}).`,
      );
    }
    if (problems.length)
      errors.validation({ appointment_at: problems }, "Invalid appointment.", "invalid_appointment");
  }
  decide(actor, request, "COMPLETE");
  request.has_result_document = !!file;
  request.appointment_at = appointment ? new Date(appointment).toISOString() : null;
  request.appointment_notes = str(body, "appointment_notes");
  move(actor, request, "COMPLETED");
  archiveRequest(request);
  notifyCitizen("REQUEST_COMPLETED", request);
  return respond(request, actor, "Request completed");
}

// ---------------------------------------------------------------------- UC-33
function addNote({ body }: MockRequest, params: string[]): MockResponse {
  const actor = requireRole("EMPLOYEE");
  const request = visibleOr404(actor, params[0]);
  const text = str(body, "text");
  if (!text || text.length > 1000)
    errors.validation({ text: ["The note must contain 1 to 1000 characters."] });
  db.state.nextId += 1;
  request.notes.unshift({
    id: db.state.nextId,
    author_id: actor.id,
    text,
    created_at: new Date().toISOString(),
  });
  return respond(request, actor, "Note added", 201);
}

export const requestRoutes: Route[] = [
  ["GET", /^\/requests\/$/, list],
  ["GET", /^\/requests\/(\d+)\/$/, retrieve],
  ["GET", /^\/requests\/(\d+)\/attachments\/(\d+)\/$/, attachmentFile],
  ["GET", /^\/requests\/(\d+)\/identity-documents\/(\w+)\/$/, identityFile],
  ["GET", /^\/requests\/(\d+)\/result-document\/$/, resultFile],
  ["POST", /^\/requests\/(\d+)\/take\/$/, take],
  ["GET", /^\/requests\/(\d+)\/assignable-employees\/$/, assignable],
  ["POST", /^\/requests\/(\d+)\/reassign\/$/, reassign],
  ["POST", /^\/requests\/(\d+)\/request-documents\/$/, requestDocuments],
  ["POST", /^\/requests\/(\d+)\/reject\/$/, reject],
  ["POST", /^\/requests\/(\d+)\/complete\/$/, complete],
  ["POST", /^\/requests\/(\d+)\/notes\/$/, addNote],
];
