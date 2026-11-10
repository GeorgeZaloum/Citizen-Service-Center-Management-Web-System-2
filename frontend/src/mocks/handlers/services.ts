import type {
  CatalogService,
  CatalogServiceDetail,
  FileType,
  Service,
  ServiceAction,
  ServiceDetail,
  ServiceStamp,
  ServiceStatus,
  StampChoice,
} from "@/api/contracts";

import { db, type MockService, type MockUser } from "../db";
import {
  FieldErrors,
  errors,
  findDepartment,
  ok,
  paginate,
  requireRole,
  sessionUser,
  str,
  type MockRequest,
  type MockResponse,
} from "../core";
import type { Route } from "../router";
import { snapshot } from "../seed-sprint2";

const FILE_TYPES: FileType[] = ["PDF", "JPG", "PNG"];
const OPEN_STATUSES = ["NEW", "IN_PROGRESS", "AWAITING_DOCUMENTS"];

// ---------------------------------------------------------------------- serializers
function requestCounts(service: MockService) {
  // A draft is the citizen's private copy: it is in no counter (FR-REQ-06).
  const requests = db.state.requests.filter(
    (request) => request.service_id === service.id && request.status !== "DRAFT",
  );
  return {
    request_count: requests.length,
    open_request_count: requests.filter((request) => OPEN_STATUSES.includes(request.status)).length,
  };
}

/** ServiceStampSerializer: each chosen kind with its unit price and total. */
function stampsOf(service: MockService): ServiceStamp[] {
  return service.stamps.flatMap((choice) => {
    const stamp = db.state.stampTypes.find((candidate) => candidate.id === choice.stamp_type_id);
    return stamp
      ? [
          {
            stamp_type_id: stamp.id,
            code: stamp.code,
            name: stamp.name,
            unit_price: stamp.price,
            quantity: choice.quantity,
            total: stamp.price * choice.quantity,
          },
        ]
      : [];
  });
}

function base(service: MockService) {
  const stampValue = stampsOf(service).reduce((sum, stamp) => sum + stamp.total, 0);
  return {
    id: service.id,
    name: service.name,
    description: service.description,
    department_id: service.department_id,
    department_name: findDepartment(service.department_id)?.name ?? "",
    completion_days: service.completion_days,
    fee: service.fee,
    stamp_value: stampValue,
    total_cost: service.fee + stampValue,
    is_free: service.fee === 0 && stampValue === 0,
  };
}

function toService(service: MockService): Service {
  return {
    ...base(service),
    status: service.status,
    suspended_by_admin: service.suspended_by_admin,
    suspension_reason: service.suspension_reason,
    current_version: service.current_version,
    ...requestCounts(service),
    created_at: service.created_at,
    updated_at: service.updated_at,
  };
}

/** ServiceService.allowed_actions */
function allowedActions(service: MockService, actor: MockUser): ServiceAction[] {
  if (actor.role === "SYSTEM_ADMIN") {
    if (service.status === "ACTIVE") return ["SUSPEND"];
    return service.status === "SUSPENDED" && service.suspended_by_admin ? ["ACTIVATE"] : [];
  }
  const actions: ServiceAction[] = ["EDIT", "ADD_FIELD", "ADD_ATTACHMENT", "PREVIEW"];
  if (service.status === "DRAFT") actions.push("PUBLISH");
  else if (service.status === "ACTIVE") actions.push("SUSPEND");
  else if (!service.suspended_by_admin) actions.push("ACTIVATE");
  return actions;
}

function toDetail(service: MockService, actor: MockUser): ServiceDetail {
  return {
    ...toService(service),
    stamps: stampsOf(service),
    form_fields: service.fields,
    required_attachments: service.attachments,
    actions: allowedActions(service, actor),
  };
}

const toCatalog = (service: MockService): CatalogService => base(service);

function toCatalogDetail(service: MockService): CatalogServiceDetail {
  return {
    ...base(service),
    version: service.current_version,
    stamps: stampsOf(service),
    form_fields: service.fields,
    required_attachments: service.attachments,
  };
}

const detail = (service: MockService, actor: MockUser, message: string, status = 200) =>
  ok({ service: toDetail(service, actor) }, message, status);

// ---------------------------------------------------------------------- scope
function visibleTo(actor: MockUser): MockService[] {
  if (actor.role === "SYSTEM_ADMIN") return db.state.services;
  if (actor.role === "DEPT_MANAGER")
    return db.state.services.filter((service) => service.department_id === actor.department_id);
  return [];
}

function visibleOr404(actor: MockUser, id: string): MockService {
  const service = visibleTo(actor).find((candidate) => candidate.id === Number(id));
  if (!service) errors.notFound("Service not found.");
  return service;
}

/** Only the Department Manager of the owning department builds the service. */
function manageable(id: string): [MockService, MockUser] {
  const actor = requireRole("DEPT_MANAGER");
  return [visibleOr404(actor, id), actor];
}

/** A published service saves a new version on every change (FR-SRV-05). */
function changed(service: MockService): void {
  service.updated_at = new Date().toISOString();
  if (service.status === "DRAFT") return;
  service.current_version += 1;
  service.versions.push(snapshot(service, service.current_version, db.state.stampTypes));
}

function nextId(): number {
  db.state.nextId += 1;
  return db.state.nextId;
}

// ---------------------------------------------------------------------- input checks
function intValue(
  body: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  errorsOut: FieldErrors,
  fallback?: number,
) {
  if (!(key in body) || body[key] === "" || body[key] === null) {
    if (fallback !== undefined) return fallback;
    errorsOut.add(key, "This field is required.");
    return 0;
  }
  const value = Number(body[key]);
  if (!Number.isInteger(value)) errorsOut.add(key, "A valid integer is required.");
  else if (value < min) errorsOut.add(key, `Ensure this value is greater than or equal to ${min}.`);
  else if (value > max) errorsOut.add(key, `Ensure this value is less than or equal to ${max}.`);
  return value;
}

function ensureNameAvailable(departmentId: number, name: string, excludeId?: number): void {
  const taken = db.state.services.some(
    (service) =>
      service.department_id === departmentId &&
      service.id !== excludeId &&
      service.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) {
    errors.conflict("service_name_taken", "A service with the same name already exists in the department.", {
      name: ["A service with the same name already exists in the department."],
    });
  }
}

/** ServiceService._stamp_items: known kinds, each kind once, 1 – 99 of each. */
function stampChoices(raw: unknown, fieldErrors: FieldErrors): StampChoice[] {
  const items = Array.isArray(raw) ? (raw as { stamp_type_id?: unknown; quantity?: unknown }[]) : [];
  const ids = items.map((item) => Number(item.stamp_type_id));
  if (new Set(ids).size !== ids.length) fieldErrors.add("stamps", "Each stamp kind can be chosen once.");
  for (const item of items) {
    const quantity = Number(item.quantity);
    if (!db.state.stampTypes.some((stamp) => stamp.id === Number(item.stamp_type_id))) {
      fieldErrors.add("stamps", `Unknown stamp kind: ${String(item.stamp_type_id)}.`);
    } else if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      fieldErrors.add("stamps", "Ensure this value is less than or equal to 99.");
    }
  }
  return items.map((item) => ({
    stamp_type_id: Number(item.stamp_type_id),
    quantity: Number(item.quantity),
  }));
}

function serviceValues(body: Record<string, unknown>, partial: boolean, current?: MockService) {
  const fieldErrors = new FieldErrors();
  if (!partial) fieldErrors.required(body, "name", "description");
  else
    for (const key of ["name", "description"])
      if (key in body && !str(body, key)) fieldErrors.add(key, "This field may not be blank.");
  fieldErrors.maxLength(body, "name", 150);
  const days = intValue(
    body,
    "completion_days",
    1,
    365,
    fieldErrors,
    partial ? current?.completion_days : undefined,
  );
  let fee = intValue(body, "fee", 0, 10_000_000, fieldErrors, partial ? current?.fee : 0);
  let stamps = "stamps" in body ? stampChoices(body.stamps, fieldErrors) : (current?.stamps ?? []);
  fieldErrors.throwIfAny();
  if (body.is_free === true) {
    fee = 0;
    stamps = [];
  }
  return {
    name: "name" in body ? str(body, "name") : (current?.name ?? ""),
    description: "description" in body ? str(body, "description") : (current?.description ?? ""),
    completion_days: days,
    fee,
    stamps,
  };
}

// ---------------------------------------------------------------------- UC-20, UC-24, UC-26 list
/** What the services list search matches: name, description or department (like filter_services). */
function searchText(service: MockService): string {
  return `${service.name} ${service.description} ${findDepartment(service.department_id)?.name ?? ""}`.toLowerCase();
}

function list({ query }: MockRequest): MockResponse {
  const actor = requireRole("DEPT_MANAGER", "SYSTEM_ADMIN");
  const search = (query.get("search") ?? "").trim().toLowerCase();
  const status = query.get("status");
  const departmentId = actor.role === "SYSTEM_ADMIN" ? Number(query.get("department_id")) || null : null;
  const filtered = visibleTo(actor)
    .filter((service) => !search || searchText(service).includes(search))
    .filter((service) => !status || service.status === status)
    .filter((service) => !departmentId || service.department_id === departmentId)
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
  const { page, pagination } = paginate(filtered, query);
  return ok({ services: page.map(toService) }, "Services list", 200, { pagination });
}

function create({ body }: MockRequest): MockResponse {
  const actor = requireRole("DEPT_MANAGER");
  if (!actor.department_id)
    errors.conflict("manager_without_department", "You are not linked to a department.");
  const values = serviceValues(body, false);
  ensureNameAvailable(actor.department_id, values.name);
  const now = new Date().toISOString();
  const service: MockService = {
    id: nextId(),
    department_id: actor.department_id,
    ...values,
    status: "DRAFT",
    suspended_by_admin: false,
    suspension_reason: "",
    current_version: 0,
    created_at: now,
    updated_at: now,
    fields: [],
    attachments: [],
    versions: [],
  };
  db.state.services.push(service);
  return detail(service, actor, "Service created", 201);
}

function retrieve(_request: MockRequest, params: string[]): MockResponse {
  const actor = requireRole("DEPT_MANAGER", "SYSTEM_ADMIN");
  return detail(visibleOr404(actor, params[0]), actor, "Service detail");
}

function update({ body }: MockRequest, params: string[]): MockResponse {
  const [service, actor] = manageable(params[0]);
  const values = serviceValues(body, true, service);
  if ("name" in body) ensureNameAvailable(service.department_id, values.name, service.id);
  Object.assign(service, values);
  changed(service);
  return detail(service, actor, "Service updated");
}

// ---------------------------------------------------------------------- UC-21 fields
function fieldValues(
  body: Record<string, unknown>,
  service: MockService,
  current?: MockService["fields"][number],
) {
  const merged = { ...current, ...body } as Record<string, unknown>;
  const fieldErrors = new FieldErrors().required(merged, "label", "field_type");
  const type = str(merged, "field_type");
  if (type && !["TEXT", "NUMBER", "DATE", "LIST"].includes(type))
    fieldErrors.add("field_type", `"${type}" is not a valid choice.`);
  fieldErrors.throwIfAny();
  const label = str(merged, "label");
  const options = Array.isArray(merged.options)
    ? (merged.options as unknown[])
        .map(String)
        .map((option) => option.trim())
        .filter(Boolean)
    : [];
  const problems: Record<string, string[]> = {};
  if (
    service.fields.some(
      (field) => field.id !== current?.id && field.label.toLowerCase() === label.toLowerCase(),
    )
  ) {
    problems.label = ["Another field of this service has the same label."];
  }
  if (type === "LIST" && new Set(options.map((option) => option.toLowerCase())).size < 2) {
    problems.options = ["A drop-down list needs at least two distinct options."];
  }
  if (Object.keys(problems).length) errors.validation(problems);
  return {
    label,
    field_type: type as MockService["fields"][number]["field_type"],
    is_required: merged.is_required !== false,
    help_text: str(merged, "help_text"),
    options: type === "LIST" ? options : [],
  };
}

function addField({ body }: MockRequest, params: string[]): MockResponse {
  const [service, actor] = manageable(params[0]);
  const values = fieldValues(body, service);
  service.fields.push({ id: nextId(), ...values, order: service.fields.length + 1 });
  changed(service);
  return detail(service, actor, "Field added", 201);
}

function fieldOr404(service: MockService, id: string) {
  const field = service.fields.find((candidate) => candidate.id === Number(id));
  if (!field) errors.notFound("Field not found.");
  return field;
}

function updateField({ body }: MockRequest, params: string[]): MockResponse {
  const [service, actor] = manageable(params[0]);
  const field = fieldOr404(service, params[1]);
  Object.assign(field, fieldValues(body, service, field));
  changed(service);
  return detail(service, actor, "Field updated");
}

function deleteField(_request: MockRequest, params: string[]): MockResponse {
  const [service, actor] = manageable(params[0]);
  const field = fieldOr404(service, params[1]);
  service.fields = service.fields.filter((candidate) => candidate.id !== field.id);
  changed(service);
  return detail(service, actor, "Field deleted");
}

function reorderFields({ body }: MockRequest, params: string[]): MockResponse {
  const [service, actor] = manageable(params[0]);
  const ids = Array.isArray(body.field_ids) ? (body.field_ids as unknown[]).map(Number) : [];
  const current = service.fields.map((field) => field.id);
  if (ids.length !== current.length || !current.every((id) => ids.includes(id))) {
    errors.validation({ field_ids: ["Send every field of the service exactly once."] });
  }
  service.fields = ids.map((id, index) => ({
    ...service.fields.find((field) => field.id === id)!,
    order: index + 1,
  }));
  changed(service);
  return detail(service, actor, "Fields reordered");
}

// ---------------------------------------------------------------------- UC-22 attachments
function attachmentValues(
  body: Record<string, unknown>,
  service: MockService,
  current?: MockService["attachments"][number],
) {
  const merged = { ...current, ...body } as Record<string, unknown>;
  const fieldErrors = new FieldErrors().required(merged, "name");
  const types = Array.isArray(merged.allowed_types) ? (merged.allowed_types as string[]) : [];
  if (!types.length) fieldErrors.add("allowed_types", "This list may not be empty.");
  else if (types.some((type) => !FILE_TYPES.includes(type as FileType)))
    fieldErrors.add("allowed_types", "Invalid file type.");
  const size = intValue(merged, "max_size_mb", 1, 10, fieldErrors);
  fieldErrors.throwIfAny();
  const name = str(merged, "name");
  if (
    service.attachments.some(
      (attachment) => attachment.id !== current?.id && attachment.name.toLowerCase() === name.toLowerCase(),
    )
  ) {
    errors.validation({ name: ["Another attachment of this service has the same name."] });
  }
  return {
    name,
    description: str(merged, "description"),
    allowed_types: [...new Set(types)].sort() as FileType[],
    max_size_mb: size,
    is_required: merged.is_required !== false,
  };
}

function addAttachment({ body }: MockRequest, params: string[]): MockResponse {
  const [service, actor] = manageable(params[0]);
  service.attachments.push({
    id: nextId(),
    ...attachmentValues(body, service),
    order: service.attachments.length + 1,
  });
  changed(service);
  return detail(service, actor, "Attachment added", 201);
}

function attachmentOr404(service: MockService, id: string) {
  const attachment = service.attachments.find((candidate) => candidate.id === Number(id));
  if (!attachment) errors.notFound("Attachment not found.");
  return attachment;
}

function updateAttachment({ body }: MockRequest, params: string[]): MockResponse {
  const [service, actor] = manageable(params[0]);
  const attachment = attachmentOr404(service, params[1]);
  Object.assign(attachment, attachmentValues(body, service, attachment));
  changed(service);
  return detail(service, actor, "Attachment updated");
}

function deleteAttachment(_request: MockRequest, params: string[]): MockResponse {
  const [service, actor] = manageable(params[0]);
  const attachment = attachmentOr404(service, params[1]);
  service.attachments = service.attachments.filter((candidate) => candidate.id !== attachment.id);
  changed(service);
  return detail(service, actor, "Attachment deleted");
}

// ---------------------------------------------------------------------- UC-23, UC-25, UC-26
function preview(_request: MockRequest, params: string[]): MockResponse {
  const [service] = manageable(params[0]);
  return ok({ service: toCatalogDetail(service) }, "Service preview");
}

function publish(_request: MockRequest, params: string[]): MockResponse {
  const [service, actor] = manageable(params[0]);
  if (service.status !== "DRAFT")
    errors.conflict("service_not_draft", "Only a draft service can be published.");
  if (!service.fields.length && !service.attachments.length) {
    errors.conflict(
      "service_empty",
      "Define at least one form field or required attachment before publishing.",
    );
  }
  if (findDepartment(service.department_id)?.status !== "ACTIVE") {
    errors.conflict(
      "department_not_active",
      "Services cannot be published while the department is suspended.",
    );
  }
  service.status = "ACTIVE";
  service.current_version = 1;
  service.versions.push(snapshot(service, 1, db.state.stampTypes));
  service.updated_at = new Date().toISOString();
  return detail(service, actor, "Service published");
}

function setStatus({ body }: MockRequest, params: string[]): MockResponse {
  const actor = requireRole("DEPT_MANAGER", "SYSTEM_ADMIN");
  const service = visibleOr404(actor, params[0]);
  const target = str(body, "status") as ServiceStatus;
  if (!["ACTIVE", "SUSPENDED"].includes(target))
    errors.validation({ status: [`"${target}" is not a valid choice.`] });
  if (service.status === "DRAFT") errors.invalidTransition("Publish the service first.");
  if (service.status === target) errors.invalidTransition(`The service is already ${target.toLowerCase()}.`);
  const byAdmin = actor.role === "SYSTEM_ADMIN";
  const reason = str(body, "reason");
  if (target === "SUSPENDED") {
    if (byAdmin && !reason) errors.validation({ reason: ["The suspension reason is required."] });
    Object.assign(service, { status: target, suspended_by_admin: byAdmin, suspension_reason: reason });
  } else {
    if (service.suspended_by_admin && !byAdmin) {
      errors.conflict(
        "service_suspended_by_admin",
        "The service was suspended by the System Administrator, who alone can reactivate it.",
        { suspension_reason: service.suspension_reason },
      );
    }
    if (findDepartment(service.department_id)?.status !== "ACTIVE")
      errors.conflict("department_not_active", "The department is suspended.");
    Object.assign(service, { status: target, suspended_by_admin: false, suspension_reason: "" });
  }
  service.updated_at = new Date().toISOString();
  return detail(service, actor, "Service status updated");
}

// ---------------------------------------------------------------------- UC-27, UC-28 public catalog
function inCatalog(): MockService[] {
  return db.state.services.filter(
    (service) => service.status === "ACTIVE" && findDepartment(service.department_id)?.status === "ACTIVE",
  );
}

function catalog({ query }: MockRequest): MockResponse {
  const search = (query.get("search") ?? "").trim().toLowerCase();
  const departmentId = Number(query.get("department_id")) || null;
  const filtered = inCatalog()
    .filter((service) => !search || `${service.name} ${service.description}`.toLowerCase().includes(search))
    .filter((service) => !departmentId || service.department_id === departmentId)
    .sort(
      (a, b) =>
        (findDepartment(a.department_id)?.name ?? "").localeCompare(
          findDepartment(b.department_id)?.name ?? "",
          "ar",
        ) || a.name.localeCompare(b.name, "ar"),
    );
  const { page, pagination } = paginate(filtered, query);
  return ok({ services: page.map(toCatalog) }, "Service catalog", 200, { pagination });
}

function catalogDepartments(): MockResponse {
  const services = inCatalog();
  const departments = db.state.departments
    .filter((department) => department.status === "ACTIVE")
    .sort((a, b) => a.name.localeCompare(b.name, "ar"))
    .map(({ id, name, description, authority }) => ({
      id,
      name,
      description,
      authority,
      service_count: services.filter((service) => service.department_id === id).length,
    }));
  return ok({ departments }, "Departments");
}

function catalogDetail(_request: MockRequest, params: string[]): MockResponse {
  const service = inCatalog().find((candidate) => candidate.id === Number(params[0]));
  if (!service) errors.notFound("The service is currently unavailable.");
  const user = sessionUser();
  const apply = !user ? "LOGIN_REQUIRED" : user.role !== "CITIZEN" ? "CITIZENS_ONLY" : "AVAILABLE";
  return ok({ service: toCatalogDetail(service), apply }, "Service details");
}

function stampTypes(): MockResponse {
  requireRole("DEPT_MANAGER", "SYSTEM_ADMIN");
  return ok({ stamp_types: db.state.stampTypes }, "Stamp types");
}

export const serviceRoutes: Route[] = [
  ["GET", /^\/services\/stamp-types\/$/, stampTypes],
  ["GET", /^\/services\/catalog\/$/, catalog],
  ["GET", /^\/services\/catalog\/departments\/$/, catalogDepartments],
  ["GET", /^\/services\/catalog\/(\d+)\/$/, catalogDetail],
  ["GET", /^\/services\/$/, list],
  ["POST", /^\/services\/$/, create],
  ["GET", /^\/services\/(\d+)\/$/, retrieve],
  ["PATCH", /^\/services\/(\d+)\/$/, update],
  ["POST", /^\/services\/(\d+)\/fields\/$/, addField],
  ["PUT", /^\/services\/(\d+)\/fields\/order\/$/, reorderFields],
  ["PATCH", /^\/services\/(\d+)\/fields\/(\d+)\/$/, updateField],
  ["DELETE", /^\/services\/(\d+)\/fields\/(\d+)\/$/, deleteField],
  ["POST", /^\/services\/(\d+)\/attachments\/$/, addAttachment],
  ["PATCH", /^\/services\/(\d+)\/attachments\/(\d+)\/$/, updateAttachment],
  ["DELETE", /^\/services\/(\d+)\/attachments\/(\d+)\/$/, deleteAttachment],
  ["GET", /^\/services\/(\d+)\/preview\/$/, preview],
  ["POST", /^\/services\/(\d+)\/publish\/$/, publish],
  ["PATCH", /^\/services\/(\d+)\/status\/$/, setStatus],
];
