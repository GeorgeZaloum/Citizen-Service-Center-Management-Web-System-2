import type {
  CitizenRequest,
  CitizenRequestAction,
  CitizenRequestDetail,
  FileType,
  FormAnswer,
  ServiceField,
} from "@/api/contracts";

import { db, type MockAttachment, type MockServiceRequest, type MockUser } from "../db";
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
import { addWorkingDays, snapshot } from "../seed-sprint2";
import { notifyCitizen } from "./notifications";
import {
  amountDue,
  deliverNotifications,
  isPaymentSettled,
  paymentState,
  paymentsOf,
  settleClosedRequest,
  toCitizenPayment,
  versionOf,
} from "./payments";
import { ALLOWED, move, placeholderPdf } from "./requests";
import { en } from "../english";

type Answers = MockServiceRequest["form_data"];

const MAX_TEXT = 1000;
const OPEN = ["NEW", "IN_PROGRESS", "AWAITING_DOCUMENTS"];
// The documents an employee asks for (UC-30): the widest limits of the service builder.
const REQUESTED_TYPES: FileType[] = ["PDF", "JPG", "PNG"];
const REQUESTED_MAX_MB = 10;
const MIME: Record<FileType, string> = { PDF: "application/pdf", JPG: "image/jpeg", PNG: "image/png" };

const serviceOf = (request: MockServiceRequest) =>
  db.state.services.find((service) => service.id === request.service_id);

// ---------------------------------------------------------------------- RequestFormService (FR-REQ-01)
function check(field: ServiceField, value: unknown): [string | null, FormAnswer["value"]] {
  switch (field.field_type) {
    case "TEXT":
      if (typeof value !== "string") return ["Enter text.", null];
      return value.trim().length > MAX_TEXT
        ? [`Enter at most ${MAX_TEXT} characters.`, null]
        : [null, value.trim()];
    case "NUMBER": {
      const number = typeof value === "boolean" ? NaN : Number(String(value).trim());
      return Number.isFinite(number) ? [null, number] : ["Enter a number.", null];
    }
    case "DATE":
      return /^\d{4}-\d{2}-\d{2}$/.test(String(value)) && !Number.isNaN(Date.parse(String(value)))
        ? [null, String(value)]
        : ["Enter a date in the form YYYY-MM-DD.", null];
    case "LIST":
      return field.options.includes(String(value))
        ? [null, String(value)]
        : ["Choose one of the listed options.", null];
    default:
      return ["Unknown field type.", null];
  }
}

const empty = (value: unknown) =>
  value === null || value === undefined || (typeof value === "string" && !value.trim());

/** The answers to store, or `invalid_form_data` with {form_data: {field_id: [messages]}}. */
function clean(fields: ServiceField[], data: Record<string, unknown>, complete: boolean): Answers {
  const byId = new Map(fields.map((field) => [String(field.id), field]));
  const problems: Record<string, string[]> = {};
  for (const key of Object.keys(data)) {
    if (!byId.has(key)) problems[key] = ["This field is not part of the service form."];
  }
  const cleaned: Answers = {};
  for (const [key, field] of byId) {
    const value = data[key];
    if (empty(value)) {
      if (complete && field.is_required) problems[key] = ["This field is required."];
      continue;
    }
    const [problem, cleanValue] = check(field, value);
    if (problem) problems[key] = [problem];
    else cleaned[key] = cleanValue;
  }
  if (Object.keys(problems).length) {
    fail(400, "validation_error", "invalid_form_data", "Some answers are missing or invalid.", {
      form_data: problems,
    });
  }
  return cleaned;
}

/** What still stops the draft from being submitted (FR-REQ-03). */
function missingItems(request: MockServiceRequest) {
  const version = versionOf(request);
  const uploaded = new Set(request.attachments.map((attachment) => attachment.requirement_id));
  return {
    fields: (version?.fields ?? [])
      .filter((field) => field.is_required && empty(request.form_data[String(field.id)]))
      .map((field) => field.id),
    attachments: (version?.attachments ?? [])
      .filter((item) => item.is_required && !uploaded.has(item.id))
      .map((item) => item.id),
  };
}

/** shared/validators/attachment.py, by the browser type and the size (the backend reads the content). */
function fileProblem(file: File | Blob | undefined, allowed: FileType[], maxMb: number): string | null {
  if (!file || !file.size) return "Attach the document.";
  if (file.size > maxMb * 1024 * 1024) return `The document must not exceed ${maxMb} MB.`;
  if (!allowed.some((kind) => MIME[kind] === file.type))
    return `Only ${allowed.join(", ")} documents are accepted.`;
  return null;
}

// ---------------------------------------------------------------------- serializers
/** RequestSubmissionService.allowed_actions */
function actionsOf(request: MockServiceRequest): CitizenRequestAction[] {
  if (request.status === "DRAFT") return ["EDIT", "SUBMIT", "DELETE"];
  const actions: CitizenRequestAction[] = [];
  if (OPEN.includes(request.status) && !isPaymentSettled(request)) actions.push("PAY");
  if (ALLOWED[request.status].includes("CANCELLED")) actions.push("CANCEL");
  if (request.status === "AWAITING_DOCUMENTS") actions.push("PROVIDE_DOCUMENTS");
  // Sprint 5: one rating per completed request (FR-FBK-02); a complaint on any submitted request.
  if (request.status === "COMPLETED" && !db.state.ratings.some((rating) => rating.request_id === request.id))
    actions.push("RATE");
  actions.push("COMPLAIN");
  return actions;
}

function toCitizenRequest(request: MockServiceRequest): CitizenRequest {
  return {
    id: request.id,
    reference_number: request.reference_number,
    status: request.status,
    service_id: request.service_id,
    service_name: serviceOf(request)?.name ?? "",
    service_name_en: en(serviceOf(request)?.name ?? ""),
    department_name: findDepartment(request.department_id)?.name ?? "",
    department_name_en: en(findDepartment(request.department_id)?.name ?? ""),
    amount_due: amountDue(request),
    payment_state: paymentState(request),
    created_at: request.created_at,
    submitted_at: request.submitted_at,
    closed_at: request.closed_at,
  };
}

function toCitizenDetail(request: MockServiceRequest): CitizenRequestDetail {
  const version = versionOf(request);
  const stampValue = (version?.stamps ?? []).reduce((sum, stamp) => sum + stamp.price * stamp.quantity, 0);
  return {
    ...toCitizenRequest(request),
    service_version: request.version,
    form_answers: (version?.fields ?? []).map((field) => ({
      field_id: field.id,
      label: field.label,
      field_type: field.field_type,
      is_required: field.is_required ?? true,
      help_text: field.help_text ?? "",
      options: field.options,
      value: request.form_data[String(field.id)] ?? null,
    })),
    required_attachments: (version?.attachments ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      description: item.description ?? "",
      allowed_types: item.allowed_types,
      max_size_mb: item.max_size_mb,
      is_required: item.is_required ?? true,
      attachment_id:
        request.attachments.find((attachment) => attachment.requirement_id === item.id)?.id ?? null,
    })),
    attachments: request.attachments,
    cost: {
      fee: version?.fee ?? 0,
      stamp_value: stampValue,
      stamps: version?.stamps ?? [],
      total: amountDue(request),
    },
    missing: request.status === "DRAFT" ? missingItems(request) : null,
    payments: paymentsOf(request.id).map(toCitizenPayment),
    document_requests: request.document_requests.map((documentRequest) => ({
      ...documentRequest,
      files: request.attachments.filter(
        (attachment) => attachment.document_request_id === documentRequest.id,
      ),
    })),
    rejection_reason: request.rejection_reason,
    appointment_at: request.appointment_at,
    appointment_notes: request.appointment_notes,
    has_result_document: request.has_result_document,
    actions: actionsOf(request),
  };
}

const respond = (request: MockServiceRequest, message: string, status = 200) =>
  ok({ request: toCitizenDetail(request) }, message, status);

// ---------------------------------------------------------------------- scope
function citizen(): MockUser {
  const user = requireRole("CITIZEN");
  deliverNotifications();
  return user;
}

/** Another citizen's request looks like "not found". */
function ownOr404(user: MockUser, id: string): MockServiceRequest {
  const request = db.state.requests.find(
    (candidate) => candidate.id === Number(id) && candidate.citizen_id === user.id,
  );
  if (!request) errors.notFound("Request not found.");
  return request;
}

function ensureDraft(request: MockServiceRequest): void {
  if (request.status !== "DRAFT") {
    fail(409, "business_rule_violation", "request_not_draft", "A submitted request cannot be changed.", {
      current_status: request.status,
    });
  }
}

function newAttachment(name: string, extra: Partial<MockAttachment>): MockAttachment {
  db.state.nextId += 1;
  return {
    id: db.state.nextId,
    name,
    uploaded_at: new Date().toISOString(),
    requirement_id: null,
    document_request_id: null,
    item_index: null,
    ...extra,
  };
}

// ---------------------------------------------------------------------- FR-REQ-07
function list({ query }: MockRequest): MockResponse {
  const user = citizen();
  const status = query.get("status");
  const own = db.state.requests
    .filter((request) => request.citizen_id === user.id && (!status || request.status === status))
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
  const { page, pagination } = paginate(own, query);
  return ok({ requests: page.map(toCitizenRequest) }, "My requests", 200, { pagination });
}

// ---------------------------------------------------------------------- FR-REQ-06 drafts
function create({ body }: MockRequest): MockResponse {
  const user = citizen();
  const service = db.state.services.find(
    (candidate) =>
      candidate.id === Number(body.service_id) &&
      candidate.status === "ACTIVE" &&
      findDepartment(candidate.department_id)?.status === "ACTIVE",
  );
  if (!service) {
    fail(404, "not_found", "service_unavailable", "The service is not available for applications.");
  }
  const version = service.versions.find((candidate) => candidate.number === service.current_version);
  const answers = clean(version?.fields ?? [], (body.form_data as Record<string, unknown>) ?? {}, false);
  db.state.nextId += 1;
  const request: MockServiceRequest = {
    id: db.state.nextId,
    reference_number: null,
    citizen_id: user.id,
    service_id: service.id,
    version: service.current_version,
    department_id: service.department_id,
    status: "DRAFT",
    assigned_to: null,
    form_data: answers,
    rejection_reason: "",
    has_result_document: false,
    appointment_at: null,
    appointment_notes: "",
    created_at: new Date().toISOString(),
    submitted_at: null,
    due_at: null,
    overdue_alerted_at: null,
    closed_at: null,
    attachments: [],
    history: [],
    document_requests: [],
    notes: [],
  };
  db.state.requests.push(request);
  return respond(request, "Draft saved", 201);
}

function retrieve(_request: MockRequest, params: string[]): MockResponse {
  return respond(ownOr404(citizen(), params[0]), "Request detail");
}

function update({ body }: MockRequest, params: string[]): MockResponse {
  const request = ownOr404(citizen(), params[0]);
  if (!body.form_data || typeof body.form_data !== "object") {
    errors.validation({ form_data: ["This field is required."] });
  }
  ensureDraft(request);
  const merged = { ...request.form_data, ...(body.form_data as Record<string, unknown>) };
  request.form_data = clean(versionOf(request)?.fields ?? [], merged, false);
  return respond(request, "Draft saved");
}

function remove(_request: MockRequest, params: string[]): MockResponse {
  const request = ownOr404(citizen(), params[0]);
  ensureDraft(request);
  db.state.requests = db.state.requests.filter((candidate) => candidate.id !== request.id);
  return ok(null, "Draft deleted");
}

// ---------------------------------------------------------------------- FR-REQ-02 uploads
function upload({ body, files }: MockRequest, params: string[]): MockResponse {
  const request = ownOr404(citizen(), params[0]);
  ensureDraft(request);
  const requirement = versionOf(request)?.attachments.find((item) => item.id === Number(body.requirement_id));
  if (!requirement) {
    errors.validation(
      { requirement_id: ["The service does not ask for this document."] },
      "The service does not ask for this document.",
      "unknown_requirement",
    );
  }
  const problem = fileProblem(files.file, requirement.allowed_types, requirement.max_size_mb);
  if (problem) errors.validation({ file: [problem] }, problem, "invalid_attachment");
  request.attachments = request.attachments.filter((item) => item.requirement_id !== requirement.id);
  request.attachments.push(newAttachment(requirement.name, { requirement_id: requirement.id }));
  return respond(request, "Document uploaded", 201);
}

function removeAttachment(_request: MockRequest, params: string[]): MockResponse {
  const request = ownOr404(citizen(), params[0]);
  ensureDraft(request);
  if (!request.attachments.some((item) => item.id === Number(params[1]))) errors.notFound("File not found.");
  request.attachments = request.attachments.filter((item) => item.id !== Number(params[1]));
  return respond(request, "Document removed");
}

function attachmentFile(_request: MockRequest, params: string[]): MockResponse {
  const request = ownOr404(citizen(), params[0]);
  const attachment = request.attachments.find((item) => item.id === Number(params[1]));
  if (!attachment) errors.notFound("File not found.");
  const blob = placeholderPdf(attachment.name);
  return { status: 200, body: blob, contentType: blob.type };
}

// ---------------------------------------------------------------------- FR-REQ-04, FR-REQ-05
function submit(_request: MockRequest, params: string[]): MockResponse {
  const user = citizen();
  const request = ownOr404(user, params[0]);
  ensureDraft(request);
  const service = serviceOf(request);
  if (!service || service.status !== "ACTIVE" || findDepartment(service.department_id)?.status !== "ACTIVE") {
    errors.conflict("service_unavailable", "The service is not available for applications at the moment.");
  }
  if (service.current_version !== request.version) {
    // The draft moves to the newest version; answers and documents that no longer fit are dropped.
    const version =
      service.versions.find((candidate) => candidate.number === service.current_version) ??
      snapshot(service, service.current_version, db.state.stampTypes);
    const fields = new Map(version.fields.map((field) => [String(field.id), field]));
    request.form_data = Object.fromEntries(
      Object.entries(request.form_data).filter(([key, value]) => {
        const field = fields.get(key);
        return field && !check(field, value)[0];
      }),
    );
    request.attachments = request.attachments.filter((attachment) =>
      version.attachments.some((item) => item.id === attachment.requirement_id),
    );
    request.version = version.number;
    errors.conflict(
      "service_version_changed",
      "The service changed since the draft was saved. Review the request and submit it again.",
    );
  }
  const problems: Record<string, unknown> = {};
  try {
    clean(versionOf(request)?.fields ?? [], request.form_data, true);
  } catch (error) {
    Object.assign(problems, (error as { details: Record<string, unknown> }).details);
    delete problems.detail;
  }
  const missing = missingItems(request).attachments;
  if (missing.length) {
    problems.attachments = Object.fromEntries(
      missing.map((id) => [String(id), ["This document is required."]]),
    );
  }
  if (Object.keys(problems).length) {
    fail(400, "validation_error", "request_incomplete", "The request is not complete.", problems);
  }
  const now = new Date().toISOString();
  request.submitted_at = now;
  request.department_id = service.department_id;
  request.reference_number = `REQ-${new Date().getFullYear()}-${String(request.id).padStart(6, "0")}`;
  request.due_at = addWorkingDays(now, service.completion_days);
  move(user, request, "NEW");
  notifyCitizen("REQUEST_SUBMITTED", request);
  return respond(request, "Request submitted");
}

// ---------------------------------------------------------------------- FR-REQ-09
function cancel({ body }: MockRequest, params: string[]): MockResponse {
  const user = citizen();
  const request = ownOr404(user, params[0]);
  if (!ALLOWED[request.status].includes("CANCELLED")) {
    fail(
      409,
      "business_rule_violation",
      "request_not_cancellable",
      "Only a request whose processing has not started can be cancelled.",
      {
        current_status: request.status,
      },
    );
  }
  settleClosedRequest(request);
  request.closed_at = new Date().toISOString();
  move(user, request, "CANCELLED", typeof body.reason === "string" ? body.reason.trim() : "");
  notifyCitizen("REQUEST_CANCELLED", request);
  return respond(request, "Request cancelled");
}

// ---------------------------------------------------------------------- FR-REQ-08
function openDocumentRequest(request: MockServiceRequest, id: string) {
  if (request.status !== "AWAITING_DOCUMENTS") {
    fail(
      409,
      "business_rule_violation",
      "documents_not_requested",
      "No documents are being awaited for this request.",
      {
        current_status: request.status,
      },
    );
  }
  const documentRequest = request.document_requests.find((item) => item.id === Number(id));
  if (!documentRequest) errors.notFound("Document request not found.");
  if (documentRequest.fulfilled_at) {
    errors.conflict("documents_already_provided", "These documents were already provided.");
  }
  return documentRequest;
}

function uploadRequested({ body, files }: MockRequest, params: string[]): MockResponse {
  const request = ownOr404(citizen(), params[0]);
  const documentRequest = openDocumentRequest(request, params[1]);
  const index = Number(body.item_index);
  if (!Number.isInteger(index) || index < 0 || index >= documentRequest.items.length) {
    errors.validation({ item_index: ["The employee did not ask for this document."] });
  }
  const problem = fileProblem(files.file, REQUESTED_TYPES, REQUESTED_MAX_MB);
  if (problem) errors.validation({ file: [problem] }, problem, "invalid_attachment");
  request.attachments = request.attachments.filter(
    (item) => !(item.document_request_id === documentRequest.id && item.item_index === index),
  );
  request.attachments.push(
    newAttachment(documentRequest.items[index].name, {
      document_request_id: documentRequest.id,
      item_index: index,
    }),
  );
  return respond(request, "Document uploaded", 201);
}

function provide(_request: MockRequest, params: string[]): MockResponse {
  const user = citizen();
  const request = ownOr404(user, params[0]);
  const documentRequest = openDocumentRequest(request, params[1]);
  const uploaded = new Set(
    request.attachments
      .filter((item) => item.document_request_id === documentRequest.id)
      .map((item) => item.item_index),
  );
  const missing = documentRequest.items.map((_, index) => index).filter((index) => !uploaded.has(index));
  if (missing.length) {
    fail(400, "validation_error", "missing_documents", "Upload every document the employee asked for.", {
      items: Object.fromEntries(missing.map((index) => [String(index), ["Upload this document."]])),
    });
  }
  documentRequest.fulfilled_at = new Date().toISOString();
  move(user, request, "IN_PROGRESS");
  return respond(request, "Documents provided");
}

function resultFile(_request: MockRequest, params: string[]): MockResponse {
  const request = ownOr404(citizen(), params[0]);
  if (!request.has_result_document) errors.notFound("File not found.");
  const blob = placeholderPdf(request.reference_number ?? "");
  return { status: 200, body: blob, contentType: blob.type };
}

// ---------------------------------------------------------------------- UC-49, UC-50
function track({ query }: MockRequest): MockResponse {
  const user = citizen();
  const number = (query.get("reference_number") ?? "").trim();
  if (!/^REQ-\d{4}-\d{6,}$/.test(number)) {
    errors.validation({ reference_number: ["This value does not match the required pattern."] });
  }
  deliverNotifications();
  const request = db.state.requests.find(
    (item) => item.citizen_id === user.id && item.reference_number === number,
  );
  if (!request) errors.notFound("Request not found.");
  return ok(
    {
      request: {
        id: request.id,
        reference_number: request.reference_number,
        service_name: serviceOf(request)?.name ?? "",
        service_name_en: en(serviceOf(request)?.name ?? ""),
        status: request.status,
        submitted_at: request.submitted_at,
        due_at: request.due_at,
        amount_due: amountDue(request),
        payment_state: paymentState(request),
        actions: actionsOf(request),
      },
    },
    "Request status",
  );
}

function timeline(_request: MockRequest, params: string[]): MockResponse {
  const request = ownOr404(citizen(), params[0]);
  const asked = [...request.document_requests].reverse();
  return ok(
    {
      timeline: {
        reference_number: request.reference_number ?? "",
        current_status: request.status,
        has_result_document: request.has_result_document,
        appointment_at: request.appointment_at,
        appointment_notes: request.appointment_notes,
        stages: request.history.map((change) => ({
          status: change.to_status,
          at: change.created_at,
          note: change.note,
          items: change.to_status === "AWAITING_DOCUMENTS" ? (asked.shift()?.items ?? []) : [],
        })),
      },
    },
    "Request timeline",
  );
}

export const myRequestRoutes: Route[] = [
  ["GET", /^\/requests\/my\/track\/$/, track],
  ["GET", /^\/requests\/my\/(\d+)\/timeline\/$/, timeline],
  ["GET", /^\/requests\/my\/$/, list],
  ["POST", /^\/requests\/my\/$/, create],
  ["GET", /^\/requests\/my\/(\d+)\/$/, retrieve],
  ["PATCH", /^\/requests\/my\/(\d+)\/$/, update],
  ["DELETE", /^\/requests\/my\/(\d+)\/$/, remove],
  ["POST", /^\/requests\/my\/(\d+)\/attachments\/$/, upload],
  ["GET", /^\/requests\/my\/(\d+)\/attachments\/(\d+)\/$/, attachmentFile],
  ["DELETE", /^\/requests\/my\/(\d+)\/attachments\/(\d+)\/$/, removeAttachment],
  ["POST", /^\/requests\/my\/(\d+)\/submit\/$/, submit],
  ["POST", /^\/requests\/my\/(\d+)\/cancel\/$/, cancel],
  ["POST", /^\/requests\/my\/(\d+)\/document-requests\/(\d+)\/files\/$/, uploadRequested],
  ["POST", /^\/requests\/my\/(\d+)\/document-requests\/(\d+)\/provide\/$/, provide],
  ["GET", /^\/requests\/my\/(\d+)\/result-document\/$/, resultFile],
];
