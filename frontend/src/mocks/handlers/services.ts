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
  StampEmblem,
} from "@/api/contracts";

import { db, type MockService, type MockStampType, type MockUser } from "../db";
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
import { en } from "../english";
import { snapshot } from "../seed-sprint2";

/** The mock's "engine": the reviewed memory, else the Arabic marked as untranslated. */
export function mockTranslate(text: string): string {
  const trimmed = text.trim();
  return trimmed ? en(trimmed) || `[EN] ${trimmed}` : "";
}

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
            name_en: stamp.name_en,
            unit_price: stamp.price,
            quantity: choice.quantity,
            total: stamp.price * choice.quantity,
            image_url: stamp.image_url,
            color: stamp.color,
            emblem: stamp.emblem,
            is_active: stamp.is_active,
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
    name_en: service.name_en ?? en(service.name),
    description_en: service.description_en ?? en(service.description),
    department_id: service.department_id,
    department_name: findDepartment(service.department_id)?.name ?? "",
    department_name_en: en(findDepartment(service.department_id)?.name),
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
    translation_status: service.translation_status ?? "REVIEWED",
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
    form_fields: englishFields(service),
    required_attachments: englishAttachments(service),
    actions: allowedActions(service, actor),
  };
}

/** Fields and attachments with their English (the seed's from the translation memory). */
function englishFields(service: MockService) {
  return service.fields.map((field) => ({
    ...field,
    label_en: field.label_en ?? en(field.label),
    help_text_en: field.help_text_en ?? en(field.help_text),
    options_en: field.options_en ?? field.options.map((option) => en(option)),
  }));
}

function englishAttachments(service: MockService) {
  return service.attachments.map((attachment) => ({
    ...attachment,
    name_en: attachment.name_en ?? en(attachment.name),
    description_en: attachment.description_en ?? en(attachment.description),
  }));
}

const toCatalog = (service: MockService): CatalogService => ({
  ...base(service),
  available: true,
  department_notice: null,
});

function toCatalogDetail(service: MockService): CatalogServiceDetail {
  return {
    ...base(service),
    available: true,
    department_notice: null,
    version: service.current_version,
    stamps: stampsOf(service),
    form_fields: englishFields(service),
    required_attachments: englishAttachments(service),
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
  const name = "name" in body ? str(body, "name") : (current?.name ?? "");
  const description = "description" in body ? str(body, "description") : (current?.description ?? "");
  // Like TranslationService.fill: English the manager wrote is kept; a new or changed Arabic is translated.
  const english = (key: "name" | "description", arabic: string) => {
    const given = `${key}_en`;
    if (given in body) return str(body, given);
    if (!current || current[key] !== arabic) return mockTranslate(arabic);
    return current[`${key}_en`] ?? en(arabic);
  };
  const retranslated =
    !!current &&
    (("name" in body && !("name_en" in body) && current.name !== name) ||
      ("description" in body && !("description_en" in body) && current.description !== description));
  let translation_status: MockService["translation_status"] = current?.translation_status ?? "REVIEWED";
  if (!current || retranslated) translation_status = "MACHINE";
  if (body.translation_reviewed === true) translation_status = "REVIEWED";
  if (body.translation_reviewed === false) translation_status = "MACHINE";
  return {
    name,
    description,
    name_en: english("name", name),
    description_en: english("description", description),
    translation_status,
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
  const helpText = str(merged, "help_text");
  const finalOptions = type === "LIST" ? options : [];
  // English: what the manager wrote, else a translation of a new or changed Arabic text.
  const englishOf = (key: "label" | "help_text", arabic: string) =>
    `${key}_en` in body
      ? str(body, `${key}_en`)
      : current && current[key] === arabic
        ? (current[`${key}_en`] ?? en(arabic))
        : mockTranslate(arabic);
  const optionsEn =
    "options_en" in body && Array.isArray(body.options_en)
      ? (body.options_en as unknown[]).map(String)
      : finalOptions.map((option, index) =>
          (current?.options as string[] | undefined)?.[index] === option
            ? ((current?.options_en as string[] | undefined)?.[index] ?? en(option))
            : mockTranslate(option),
        );
  const retranslated =
    !current ||
    (["label", "help_text", "options"] as const).some((key) => key in body && !(`${key}_en` in body));
  if (retranslated) service.translation_status = "MACHINE";
  return {
    label,
    field_type: type as MockService["fields"][number]["field_type"],
    is_required: merged.is_required !== false,
    help_text: helpText,
    options: finalOptions,
    label_en: englishOf("label", label),
    help_text_en: englishOf("help_text", helpText),
    options_en: optionsEn,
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
  const description = str(merged, "description");
  const englishOf = (key: "name" | "description", arabic: string) =>
    `${key}_en` in body
      ? str(body, `${key}_en`)
      : current && current[key] === arabic
        ? (current[`${key}_en`] ?? en(arabic))
        : mockTranslate(arabic);
  if (!current || (["name", "description"] as const).some((key) => key in body && !(`${key}_en` in body)))
    service.translation_status = "MACHINE";
  return {
    name,
    description,
    allowed_types: [...new Set(types)].sort() as FileType[],
    max_size_mb: size,
    is_required: merged.is_required !== false,
    name_en: englishOf("name", name),
    description_en: englishOf("description", description),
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
  if ((service.translation_status ?? "REVIEWED") !== "REVIEWED") {
    errors.conflict("translation_not_reviewed", "Review the English translation before publishing.", {
      translation_status: service.translation_status,
    });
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
    .map(({ id, name, description, authority, icon }) => ({
      id,
      name,
      description,
      authority,
      icon,
      service_count: services.filter((service) => service.department_id === id).length,
      available: true,
      notice: null,
    }));
  return ok({ departments }, "Departments");
}

/** The landing page's departments: the mock has no admin choice yet, so the three with most services. */
function featuredDepartments(): MockResponse {
  const { departments } = (
    catalogDepartments().body as { data: { departments: { service_count: number }[] } }
  ).data;
  const featured = [...departments]
    .sort((a, b) => b.service_count - a.service_count)
    .slice(0, 3)
    .map((department, index) => ({ ...department, featured_order: index + 1 }));
  return ok({ departments: featured }, "Featured departments");
}

function catalogDetail(_request: MockRequest, params: string[]): MockResponse {
  const service = inCatalog().find((candidate) => candidate.id === Number(params[0]));
  if (!service) errors.notFound("The service is currently unavailable.");
  const user = sessionUser();
  const apply = !user ? "LOGIN_REQUIRED" : user.role !== "CITIZEN" ? "CITIZENS_ONLY" : "AVAILABLE";
  return ok({ service: toCatalogDetail(service), apply }, "Service details");
}

// ---------------------------------------------------------------------- stamp kinds (System Administrator)
function withUsage(stamp: MockStampType): MockStampType {
  const using = db.state.services.filter((service) =>
    service.stamps.some((choice) => choice.stamp_type_id === stamp.id),
  );
  return {
    ...stamp,
    service_count: using.length,
    active_service_count: using.filter((service) => service.status === "ACTIVE").length,
  };
}

function stampOr404(id: string): MockStampType {
  const stamp = db.state.stampTypes.find((candidate) => candidate.id === Number(id));
  if (!stamp) errors.notFound("Stamp kind not found.");
  return stamp;
}

function stampTypes(): MockResponse {
  const actor = requireRole("DEPT_MANAGER", "SYSTEM_ADMIN");
  const kinds =
    actor.role === "SYSTEM_ADMIN"
      ? db.state.stampTypes.map(withUsage)
      : db.state.stampTypes.filter((stamp) => stamp.is_active);
  return ok({ stamp_types: kinds }, "Stamp types");
}

function stampValues(body: Record<string, unknown>, current?: MockStampType) {
  const fieldErrors = new FieldErrors();
  const name = "name" in body ? str(body, "name") : (current?.name ?? "");
  if (name.length < 2) fieldErrors.add("name", "Enter the stamp's name.");
  if (db.state.stampTypes.some((stamp) => stamp.id !== current?.id && stamp.name === name))
    fieldErrors.add("name", "Another stamp kind has the same name.");
  const price = intValue(body, "price", 1, 10_000_000, fieldErrors, current?.price);
  const color = "color" in body ? str(body, "color") : (current?.color ?? "#0B5D3B");
  if (!/^#[0-9A-Fa-f]{6}$/.test(color)) fieldErrors.add("color", "A colour like #0B5D3B.");
  fieldErrors.throwIfAny();
  const description = "description" in body ? str(body, "description") : (current?.description ?? "");
  const translated = (key: "name" | "description", arabic: string) =>
    `${key}_en` in body
      ? str(body, `${key}_en`)
      : !current || current[key] !== arabic
        ? mockTranslate(arabic)
        : current[`${key}_en`];
  return {
    name,
    name_en: translated("name", name),
    price,
    description,
    description_en: translated("description", description),
    color,
    emblem: ("emblem" in body ? str(body, "emblem") : (current?.emblem ?? "eagle")) as StampEmblem,
  };
}

function createStamp({ body }: MockRequest): MockResponse {
  requireRole("SYSTEM_ADMIN");
  const values = stampValues(body);
  const base = (values.name_en || "STAMP")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  let code = base.replace(/_STAMP$/, "") || "STAMP";
  for (let n = 2; db.state.stampTypes.some((stamp) => stamp.code === code); n += 1) code = `${base}_${n}`;
  const stamp: MockStampType = {
    id: nextId(),
    code,
    ...values,
    image_url: null,
    is_active: true,
    order: db.state.stampTypes.length + 1,
    service_count: 0,
    active_service_count: 0,
    updated_at: new Date().toISOString(),
  };
  db.state.stampTypes.push(stamp);
  return ok({ stamp_type: withUsage(stamp) }, "Stamp kind created", 201);
}

function updateStamp({ body }: MockRequest, params: string[]): MockResponse {
  requireRole("SYSTEM_ADMIN");
  const stamp = stampOr404(params[0]);
  const oldPrice = stamp.price;
  Object.assign(stamp, stampValues(body, stamp), { updated_at: new Date().toISOString() });
  let repriced = 0;
  if (stamp.price !== oldPrice) {
    for (const service of db.state.services) {
      if (service.stamps.some((choice) => choice.stamp_type_id === stamp.id)) {
        repriced += 1;
        changed(service);
      }
    }
  }
  return ok({ stamp_type: withUsage(stamp), services_repriced: repriced }, "Stamp kind updated");
}

function setStampStatus({ body }: MockRequest, params: string[]): MockResponse {
  requireRole("SYSTEM_ADMIN");
  const stamp = stampOr404(params[0]);
  stamp.is_active = body.is_active === true;
  return ok({ stamp_type: withUsage(stamp) }, "Stamp kind updated");
}

function deleteStamp(_request: MockRequest, params: string[]): MockResponse {
  requireRole("SYSTEM_ADMIN");
  const stamp = stampOr404(params[0]);
  if (withUsage(stamp).service_count)
    errors.conflict("stamp_in_use", "Services use this stamp kind: deactivate it instead.");
  db.state.stampTypes = db.state.stampTypes.filter((candidate) => candidate.id !== stamp.id);
  return ok({}, "Stamp kind deleted");
}

function stampUsage(_request: MockRequest, params: string[]): MockResponse {
  requireRole("SYSTEM_ADMIN");
  const stamp = stampOr404(params[0]);
  const services = db.state.services
    .filter((service) => service.stamps.some((choice) => choice.stamp_type_id === stamp.id))
    .map((service) => ({
      id: service.id,
      name: service.name,
      name_en: service.name_en ?? en(service.name),
      department_name: findDepartment(service.department_id)?.name ?? "",
      status: service.status,
      quantity: service.stamps.find((choice) => choice.stamp_type_id === stamp.id)?.quantity ?? 0,
    }));
  return ok({ services }, "Stamp usage");
}

/** The mock keeps an uploaded photo as a data URL (in this tab's storage). */
function setStampImage({ files }: MockRequest, params: string[]): MockResponse {
  requireRole("SYSTEM_ADMIN");
  const stamp = stampOr404(params[0]);
  const file = files.image;
  if (!file || !file.type.startsWith("image/"))
    errors.validation({ image: ["Only JPG, PNG and WebP photos are accepted."] }, undefined, "invalid_image");
  stamp.image_url = URL.createObjectURL(file);
  return ok({ stamp_type: withUsage(stamp) }, "Photo saved");
}

function removeStampImage(_request: MockRequest, params: string[]): MockResponse {
  requireRole("SYSTEM_ADMIN");
  const stamp = stampOr404(params[0]);
  stamp.image_url = null;
  return ok({ stamp_type: withUsage(stamp) }, "Photo removed");
}

/** POST /translation/preview/: the mock's engine is the reviewed translation memory. */
function translationPreview({ body }: MockRequest): MockResponse {
  requireRole("DEPT_MANAGER", "SYSTEM_ADMIN");
  const texts = Array.isArray(body.texts) ? (body.texts as unknown[]).map(String) : [];
  return ok({ result: { translations: texts.map(mockTranslate), status: "MACHINE" } }, "Translation");
}

export const serviceRoutes: Route[] = [
  ["GET", /^\/services\/stamp-types\/$/, stampTypes],
  ["POST", /^\/services\/stamp-types\/$/, createStamp],
  ["PATCH", /^\/services\/stamp-types\/(\d+)\/$/, updateStamp],
  ["DELETE", /^\/services\/stamp-types\/(\d+)\/$/, deleteStamp],
  ["POST", /^\/services\/stamp-types\/(\d+)\/status\/$/, setStampStatus],
  ["GET", /^\/services\/stamp-types\/(\d+)\/usage\/$/, stampUsage],
  ["PUT", /^\/services\/stamp-types\/(\d+)\/image\/$/, setStampImage],
  ["DELETE", /^\/services\/stamp-types\/(\d+)\/image\/$/, removeStampImage],
  ["POST", /^\/translation\/preview\/$/, translationPreview],
  ["GET", /^\/services\/catalog\/$/, catalog],
  ["GET", /^\/services\/catalog\/departments\/$/, catalogDepartments],
  ["GET", /^\/services\/catalog\/featured-departments\/$/, featuredDepartments],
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
