import type { ArchivedRequest, ArchivedRequestDetail, FinalStatus } from "@/api/contracts";

import { db, type MockArchiveEntry, type MockServiceRequest, type MockUser } from "../db";
import {
  errors,
  findDepartment,
  ok,
  paginate,
  requireRole,
  type MockRequest,
  type MockResponse,
} from "../core";
import type { Route } from "../router";
import { amountDue, paymentState, versionOf } from "./payments";
import { en } from "../english";

const userById = (id: number | null) => (id ? db.state.users.find((user) => user.id === id) : undefined);

/** ArchiveService.archive_request: called when a request is completed or rejected (FR-ARC-01). */
export function archiveRequest(request: MockServiceRequest): void {
  const citizen = userById(request.citizen_id);
  const decidedBy = userById(request.assigned_to);
  const fields = versionOf(request)?.fields ?? [];
  db.state.nextId += 1;
  db.state.archive.push({
    id: db.state.nextId,
    request_id: request.id,
    department_id: request.department_id,
    reference_number: request.reference_number ?? "",
    citizen_name: citizen?.full_name ?? "",
    citizen_national_id: citizen?.national_id ?? "",
    service_name: db.state.services.find((service) => service.id === request.service_id)?.name ?? "",
    final_status: request.status as FinalStatus,
    record: structuredClone({
      service_version: request.version,
      form_answers: fields.map((field) => ({
        label: field.label,
        field_type: field.field_type,
        value: request.form_data[String(field.id)] ?? null,
      })),
      attachments: request.attachments.map(({ id, name, uploaded_at }) => ({ id, name, uploaded_at })),
      document_requests: request.document_requests.map(({ items, reason, created_at, fulfilled_at }) => ({
        items,
        reason,
        created_at,
        fulfilled_at: fulfilled_at ?? null,
      })),
      decision: {
        rejection_reason: request.rejection_reason,
        has_result_document: request.has_result_document,
        appointment_at: request.appointment_at,
        appointment_notes: request.appointment_notes,
        decided_by: decidedBy ? { id: decidedBy.id, full_name: decidedBy.full_name } : null,
      },
      payment: { amount: amountDue(request), state: paymentState(request) },
    }),
    submitted_at: request.submitted_at ?? request.created_at,
    closed_at: request.closed_at ?? new Date().toISOString(),
    archived_at: new Date().toISOString(),
  });
}

function toEntry(entry: MockArchiveEntry): ArchivedRequest {
  return {
    id: entry.id,
    request_id: entry.request_id,
    reference_number: entry.reference_number,
    citizen_name: entry.citizen_name,
    service_name: entry.service_name,
    service_name_en: en(entry.service_name),
    department_name: findDepartment(entry.department_id)?.name ?? "",
    department_name_en: en(findDepartment(entry.department_id)?.name ?? ""),
    final_status: entry.final_status,
    submitted_at: entry.submitted_at,
    closed_at: entry.closed_at,
  };
}

/** archive_visible_to: own department for the employee and the manager, everything for the administrator. */
function visibleTo(actor: MockUser): MockArchiveEntry[] {
  if (actor.role === "SYSTEM_ADMIN") return db.state.archive;
  return db.state.archive.filter((entry) => entry.department_id === actor.department_id);
}

const staff = () => requireRole("EMPLOYEE", "DEPT_MANAGER", "SYSTEM_ADMIN");

// ---------------------------------------------------------------------- FR-ARC-02
function list({ query }: MockRequest): MockResponse {
  const actor = staff();
  const search = (query.get("search") ?? "").trim().toLowerCase();
  const status = query.get("status");
  const from = query.get("closed_from");
  const to = query.get("closed_to");
  const departmentId = Number(query.get("department_id")) || null;
  if (from && to && from > to) {
    errors.validation({ closed_to: ["The end date must not be before the start date."] });
  }
  const filtered = visibleTo(actor)
    .filter(
      (entry) =>
        !search ||
        entry.citizen_national_id === search ||
        [entry.reference_number, entry.citizen_name, entry.service_name].some((text) =>
          text.toLowerCase().includes(search),
        ),
    )
    .filter((entry) => !status || entry.final_status === status)
    .filter((entry) => !from || entry.closed_at.slice(0, 10) >= from)
    .filter((entry) => !to || entry.closed_at.slice(0, 10) <= to)
    .filter((entry) => !departmentId || entry.department_id === departmentId)
    .sort((a, b) => b.closed_at.localeCompare(a.closed_at) || b.id - a.id);
  const { page, pagination } = paginate(filtered, query);
  return ok({ requests: page.map(toEntry) }, "Archive", 200, { pagination });
}

// ---------------------------------------------------------------------- FR-ARC-01
function retrieve(_request: MockRequest, params: string[]): MockResponse {
  const entry = visibleTo(staff()).find((candidate) => candidate.id === Number(params[0]));
  if (!entry) errors.notFound("Archived request not found.");
  const detail: ArchivedRequestDetail = {
    ...toEntry(entry),
    citizen_national_id: entry.citizen_national_id,
    record: entry.record,
    archived_at: entry.archived_at,
  };
  return ok({ request: detail }, "Archived request");
}

export const archiveRoutes: Route[] = [
  ["GET", /^\/archive\/$/, list],
  ["GET", /^\/archive\/(\d+)\/$/, retrieve],
];
