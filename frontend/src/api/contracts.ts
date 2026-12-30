// Types of the API contract. Every entity type comes from schema.d.ts, generated from
// backend/docs/openapi.yaml by `npm run gen:api`; only the envelope and the error codes
// (documented in README.md, not in the schema) are written by hand.
import type { components } from "./schema";

export type Schemas = components["schemas"];

// ---------------------------------------------------------------------- entities
export type Role = Schemas["RoleEnum"];
export type StaffRole = Schemas["StaffRoleEnum"];
export type AccountStatus = Schemas["AccountStatusEnum"];
export type DepartmentStatus = Schemas["DepartmentStatusEnum"];
export type DepartmentStatusChange = Schemas["DepartmentStatusChangeEnum"];
export type RemoveManagerMode = Schemas["ModeEnum"];

export type DepartmentRef = Schemas["DepartmentRef"];
export type Member = Schemas["Member"];
export type User = Schemas["User"];
export type UserDetail = Schemas["UserDetail"];
export type CurrentUser = Omit<Schemas["CurrentUser"], "identity_documents"> & {
  identity_documents: IdentityDocumentLink[];
};
export type Department = Schemas["Department"];
export type DepartmentDetail = Omit<Schemas["DepartmentDetail"], "actions" | "employees"> & {
  actions: DepartmentAction[];
  employees: Member[];
};
export type CenterSettings = Schemas["CenterSettings"];

// Sprint 2: services (UC-20 – UC-28) and request decisions (UC-29 – UC-33). JSON columns come out of
// the schema as `unknown`; their shapes are fixed here from the serializers.
export type ServiceStatus = Schemas["ServiceStatusEnum"];
export type FieldType = Schemas["FieldTypeEnum"];
export type FileType = Schemas["AllowedTypesEnum"];
export type RequestStatus = Schemas["RequestStatusEnum"];
export type ApplyState = Schemas["ApplyEnum"];
export type Person = Schemas["Person"];
/** A stamp kind on the administrator's page (with its use) and, without the counts, in the picker. */
export type StampTypeAdmin = Schemas["StampTypeAdmin"];
export type StampType = Omit<StampTypeAdmin, "service_count" | "active_service_count" | "updated_at">;
export type StampTypeWrite = Schemas["StampTypeWriteRequest"];
export type StampTypeUpdate = Schemas["PatchedStampTypeUpdateRequest"];
export type StampUsage = Schemas["StampUsage"];
export type StampEmblem = Schemas["EmblemEnum"];
export type TranslationStatus = NonNullable<Schemas["Service"]["translation_status"]>;
export type ServiceStamp = Schemas["ServiceStamp"];
/** One chosen stamp kind and how many (FR-SRV-04); the total is computed by the server. */
export type StampChoice = Schemas["StampChoiceRequest"];

export type ServiceField = Omit<Schemas["ServiceField"], "options"> & { options: string[] };
export type RequiredAttachment = Omit<Schemas["RequiredAttachment"], "allowed_types"> & {
  allowed_types: FileType[];
};
export type Service = Schemas["Service"];
export type ServiceDetail = Omit<
  Schemas["ServiceDetail"],
  "form_fields" | "required_attachments" | "actions"
> & {
  form_fields: ServiceField[];
  required_attachments: RequiredAttachment[];
  actions: ServiceAction[];
};
export type CatalogService = Schemas["CatalogService"];
export type CatalogDepartment = Schemas["CatalogDepartment"];
/** A department chosen by the System Administrator for the landing page (at most three, in order). */
export type FeaturedDepartment = CatalogDepartment & { featured_order: number };
// Working calendar (the professor's notes): every day of a month and the expected completion date.
export type CalendarMonth = Schemas["CalendarMonth"];
export type CalendarEntry = Schemas["CalendarEntry"];
export type CalendarEntryWrite = Schemas["CalendarEntryWriteRequest"];
export type CalendarDay = CalendarMonth["days"][number];
export type ExpectedDate = Schemas["ExpectedDate"];
export type CatalogServiceDetail = Omit<
  Schemas["CatalogServiceDetail"],
  "form_fields" | "required_attachments"
> & {
  form_fields: ServiceField[];
  required_attachments: RequiredAttachment[];
};

export interface RequiredDocument {
  name: string;
  description: string;
}
export interface FormAnswer {
  label: string;
  field_type: FieldType;
  value: string | number | null;
}
export type ServiceRequest = Schemas["Request"];
export type DocumentRequest = Omit<Schemas["DocumentRequest"], "items"> & { items: RequiredDocument[] };
export type ServiceRequestDetail = Omit<
  Schemas["RequestDetail"],
  "form_answers" | "document_requests" | "decisions" | "identity_document_sides"
> & {
  form_answers: FormAnswer[];
  document_requests: DocumentRequest[];
  decisions: RequestDecision[];
  identity_document_sides: IdentitySide[];
};

// Sprint 4: assignment (UC-45, UC-47), tracking (UC-49, UC-50), notifications (UC-52 – UC-54).
export type AssignableEmployee = Schemas["AssignableEmployee"];
export type NotificationItem = Schemas["Notification"];
export type RelatedRequest = Schemas["RelatedRequest"];
export type OpenedNotification = Omit<Schemas["OpenNotification"], "request"> & {
  request: RelatedRequest | null;
};
export type NotificationTemplate = Schemas["Template"];
export interface TimelineStage extends Omit<Schemas["TimelineStage"], "items"> {
  items: RequiredDocument[];
}
export type RequestTimeline = Omit<Schemas["Timeline"], "stages"> & { stages: TimelineStage[] };
export type TrackedRequest = Omit<Schemas["Tracking"], "actions"> & { actions: CitizenRequestAction[] };

// Sprint 3: the citizen's requests (FR-REQ-01 – 09), payments (FR-PAY-01 – 06), the archive
// (FR-ARC-01 – 03) and the integration settings (FR-SET-03).
export type PaymentState = Schemas["PaymentStateEnum"];
export type PaymentStatus = Schemas["PaymentStatusEnum"];
export type FinalStatus = Schemas["FinalStatusEnum"];
export type RequestAttachment = Schemas["RequestAttachment"];
export type CitizenPayment = Schemas["CitizenPayment"];
export type Checkout = Schemas["Checkout"];
export type Receipt = Schemas["Receipt"];
export type CitizenRequest = Schemas["CitizenRequest"];
/** An answer with its field of the draft's version: the form is drawn from it (FR-REQ-01). */
export interface CitizenFormAnswer extends FormAnswer {
  field_id: number;
  is_required: boolean;
  help_text: string;
  options: string[];
}
/** A document the service version asks for, and the uploaded file answering it (FR-REQ-02). */
export interface Requirement {
  id: number;
  name: string;
  description: string;
  allowed_types: FileType[];
  max_size_mb: number;
  is_required: boolean;
  attachment_id: number | null;
}
export interface CostLine {
  code: string;
  name: string;
  price: number;
  quantity: number;
}
/** FR-REQ-03: fee + stamps of the request's version, in new Syrian pounds. */
export interface RequestCost {
  fee: number;
  stamp_value: number;
  stamps: CostLine[];
  total: number;
}
export type CitizenDocumentRequest = Omit<Schemas["CitizenDocumentRequest"], "items"> & {
  items: RequiredDocument[];
};
export type CitizenRequestDetail = Omit<
  Schemas["CitizenRequestDetail"],
  "form_answers" | "required_attachments" | "cost" | "document_requests" | "actions"
> & {
  form_answers: CitizenFormAnswer[];
  required_attachments: Requirement[];
  cost: RequestCost;
  document_requests: CitizenDocumentRequest[];
  actions: CitizenRequestAction[];
};
/** RequestSubmissionService.allowed_actions: what the citizen's screen may offer now. */
export type CitizenRequestAction =
  "EDIT" | "SUBMIT" | "DELETE" | "PAY" | "CANCEL" | "PROVIDE_DOCUMENTS" | "RATE" | "COMPLAIN";
/** Answers by field id; null removes one (FR-REQ-06). */
export type DraftAnswers = Record<string, FormAnswer["value"]>;

export type ArchivedRequest = Schemas["ArchivedRequest"];
/** ArchiveService.record: the request as it was when it closed (FR-ARC-01). */
export interface ArchiveRecord {
  service_version: number;
  form_answers: FormAnswer[];
  attachments: { id: number; name: string; uploaded_at: string }[];
  document_requests: {
    items: RequiredDocument[];
    reason: string;
    created_at: string;
    fulfilled_at: string | null;
  }[];
  decision: {
    rejection_reason: string;
    has_result_document: boolean;
    appointment_at: string | null;
    appointment_notes: string;
    decided_by: { id: number; full_name: string } | null;
  };
  payment: { amount: number; state: PaymentState };
}
export type ArchivedRequestDetail = Omit<Schemas["ArchivedRequestDetail"], "record"> & {
  record: ArchiveRecord;
};
export type IntegrationSettings = Schemas["IntegrationSettings"];
/** A secret left out keeps its stored value; an empty string clears it. */
/** `smtp_from_name` is optional in the API (empty by default); the generator marks defaults as required. */
export type IntegrationSettingsRequest = Omit<
  Schemas["IntegrationSettingsWriteRequest"],
  "smtp_from_name"
> & {
  smtp_from_name?: string;
};
/** FR-SET-03: one test email through the saved mail server. */
export type TestEmailRequest = Schemas["TestEmailRequest"];

// Sprint 5: ratings and complaints (UC-55 – UC-59), indicators and reports (UC-60 – UC-65), the
// activity log (UC-66, UC-67). The indicator payloads are dictionaries in the schema; their shapes
// are fixed here from apps/reports/selectors/kpi_selectors.py.
export type Rating = Schemas["Rating"];
export type RatingState = Omit<Schemas["RatingState"], "rating"> & { rating: Rating | null };
export type ComplaintStatus = Schemas["ComplaintStatusEnum"];
export type ComplaintSubject = Schemas["ComplaintSubjectEnum"];
export type ComplaintLevel = Schemas["ComplaintLevelEnum"];
export type MyComplaint = Schemas["MyComplaint"];
export type SubjectOption = Omit<Schemas["SubjectOption"], "active_complaint"> & {
  active_complaint: Schemas["ActiveComplaint"] | null;
};
export type ComplaintOptions = Omit<Schemas["ComplaintOptions"], "subjects"> & { subjects: SubjectOption[] };
export type ComplaintRow = Schemas["ComplaintRow"];
export type ComplaintDetail = Omit<Schemas["ComplaintDetail"], "request"> & {
  request: Omit<Schemas["ComplaintRequest"], "rating"> & { rating: Rating | null };
};
export type OpenByDepartment = Schemas["OpenByDepartment"];
export interface ComplaintListParams {
  page?: number;
  page_size?: number;
  status?: ComplaintStatus;
  subject_type?: ComplaintSubject;
  routed_to?: ComplaintLevel;
  department?: number;
  search?: string;
}
export type ActivityLogEntry = Omit<Schemas["ActivityLog"], "old_value" | "new_value"> & {
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
};
export type ActivityLogFilters = Omit<Schemas["ActivityLogFilters"], "departments"> & {
  departments: Schemas["LogFilterOption"][] | null;
};
export interface ActivityLogParams {
  page?: number;
  page_size?: number;
  user?: number;
  department?: number;
  action?: string;
  date_from?: string;
  date_to?: string;
}

export type ReportType = "REQUESTS" | "PROCESSING_TIME" | "PRODUCTIVITY" | "SATISFACTION" | "REVENUE";
export type ReportFormat = "pdf" | "xlsx";
/** ReportScope: the period and the filters allowed for the role (FR-RPT-01). */
export interface ScopeParams {
  date_from?: string;
  date_to?: string;
  department?: number;
  service?: number;
  employee?: number;
}
export type ReportFilterOptions = Omit<
  Schemas["FilterOptions"],
  "report_types" | "formats" | "departments"
> & {
  report_types: ReportType[];
  formats: ReportFormat[];
  departments: Schemas["ReportOption"][] | null;
};
export interface ReportColumn {
  key: string;
  label: string;
  label_en?: string;
  kind: "text" | "number" | "datetime" | "status";
}
export interface Report {
  type: ReportType;
  title: string;
  title_en?: string;
  filters: ScopeFilters;
  columns: ReportColumn[];
  rows: Record<string, string | number | null>[];
  totals: { label: string; label_en?: string; value: string | number | null }[];
}
export interface ScopeFilters {
  date_from: string;
  date_to: string;
  department: number | null;
  service: number | null;
  employee: number | null;
}
export interface ServiceCount {
  service_id: number;
  service_name: string;
  total: number;
  completed: number;
  rejected: number;
  open: number;
}
export interface TimeGroup {
  count: number;
  avg_hours: number | null;
}
export interface ProcessingTime extends TimeGroup {
  by_service: (TimeGroup & { service_id: number; service_name: string })[];
  by_employee: (TimeGroup & { employee_id: number; employee_name: string })[];
}
export interface EmployeeProductivity {
  employee_id: number;
  employee_name: string;
  department_name: string | null;
  completed: number;
  rejected: number;
  processed: number;
  open_now: number;
  avg_hours: number | null;
}
export interface Satisfaction {
  ratings: number;
  avg_service_score: number | null;
  avg_employee_score: number | null;
  complaints: number;
  open_complaints: number;
  complaints_against_managers: number | null;
  by_service: {
    service_id: number;
    service_name: string;
    ratings: number;
    avg_service_score: number | null;
    complaints: number;
  }[];
  by_employee: {
    employee_id: number;
    employee_name: string;
    ratings: number;
    avg_employee_score: number | null;
    complaints: number;
  }[];
}
export interface StalledRequest {
  request_id: number;
  reference_number: string;
  service_name: string;
  department_id: number;
  department_name: string;
  status: RequestStatus;
  status_since: string;
  days_in_status: number;
  due_at: string | null;
  days_overdue: number;
  is_overdue: boolean;
  employee_id: number | null;
  employee_name: string | null;
}
export interface DepartmentComparison {
  department_id: number;
  department_name: string;
  department_status: DepartmentStatus;
  requests: number;
  completed: number;
  timed_requests: number;
  avg_hours: number | null;
  stalled: number;
  ratings: number;
  avg_service_score: number | null;
  avg_employee_score: number | null;
  complaints: number;
}
export interface Dashboard {
  filters: ScopeFilters;
  requests: {
    total: number;
    by_status: { status: RequestStatus; count: number }[];
    by_service: ServiceCount[];
  };
  processing_time: ProcessingTime;
  productivity: EmployeeProductivity[];
  satisfaction: Satisfaction;
  stalled: { count: number; top: StalledRequest[] };
  departments: DepartmentComparison[] | null;
}
export interface MoneyTotals {
  payments: number;
  gross: number;
  refunded: number;
  net: number;
}
export interface Revenue extends MoneyTotals {
  filters: ScopeFilters;
  currency: string;
  is_test_mode: boolean;
  by_service: (MoneyTotals & { service_id: number; service_name: string })[];
  by_department: (MoneyTotals & { department_id: number; department_name: string })[];
  by_day: (MoneyTotals & { day: string })[];
}

export type TrendInterval = "day" | "week" | "month";
export interface TrendCounts extends MoneyTotals {
  submitted: number;
  completed: number;
  rejected: number;
  ratings: number;
  complaints: number;
}
/** One day, week or month of the period: the same definitions as the dashboard cards. */
export interface TrendPoint extends TrendCounts {
  start: string;
  avg_service_score: number | null;
  avg_hours: number | null;
}
export interface Trends {
  filters: ScopeFilters;
  interval: TrendInterval;
  points: TrendPoint[];
  totals: TrendCounts & { avg_service_score: number | null; avg_hours: number | null };
}
export type TrendParams = ScopeParams & { interval?: TrendInterval };

/** ServiceService.allowed_actions */
export type ServiceAction =
  "EDIT" | "ADD_FIELD" | "ADD_ATTACHMENT" | "PREVIEW" | "PUBLISH" | "SUSPEND" | "ACTIVATE";
/** RequestDecisionService.allowed_decisions: only for the employee the request is assigned to. */
export type RequestDecision = "REQUEST_DOCUMENTS" | "REJECT" | "COMPLETE";

/** GET /auth/me/ `identity_documents` items (CurrentUserSerializer.get_identity_documents). */
export interface IdentityDocumentLink {
  side: IdentitySide;
  url: string;
}
export type IdentitySide = "FRONT" | "BACK";

/** DepartmentService.allowed_actions: the screen offers only these (UC-14). */
export type DepartmentAction =
  | "EDIT"
  | "SUSPEND"
  | "ACTIVATE"
  | "ADD_MANAGER"
  | "REMOVE_MANAGER"
  | "DELETE"
  | "ARCHIVE"
  // Professor's note 3: closure with a deadline, and the guidance message for citizens.
  | "SCHEDULE_CLOSURE"
  | "EDIT_CLOSURE"
  | "CANCEL_CLOSURE"
  | "NOTICE";
export type ClosurePreview = Schemas["ClosurePreview"];
export type ScheduleClosureInput = Schemas["ScheduleClosureRequest"];
export type NoticeInput = Schemas["NoticeWriteRequest"];
export type NoticeKind = Schemas["DepartmentNoticeKindEnum"];

/** Values of ROLE_CAPABILITIES (shared/constants/capabilities.py). */
export type Capability =
  | "profile.view"
  | "profile.update"
  | "password.change"
  | "identity_documents.view_own"
  | "employees.create"
  | "users.view"
  | "users.update"
  | "users.reset_password"
  | "users.set_status"
  | "users.transfer"
  | "departments.manage"
  | "department_managers.create"
  | "identity_documents.view"
  | "center_settings.manage";

// ---------------------------------------------------------------------- requests
export type LoginRequest = Schemas["LoginRequest"];
export type ChangePasswordRequest = Schemas["ChangePasswordRequest"];
export type ProfileUpdateRequest = Schemas["PatchedProfileUpdateRequest"];
export type StaffCreateRequest = Schemas["StaffCreateRequest"];
export type StaffUpdateRequest = Schemas["PatchedStaffUpdateRequest"];
export type ResetPasswordRequest = Schemas["ResetPasswordRequest"];
export type UserStatusRequest = Schemas["PatchedUserStatusRequest"];
export type TransferRequest = Schemas["TransferRequest"];
export type DepartmentCreateRequest = Schemas["DepartmentCreateRequest"];
export type DepartmentUpdateRequest = Schemas["PatchedDepartmentUpdateRequest"];
export type DepartmentStatusRequest = Schemas["PatchedDepartmentStatusRequest"];
export type RemoveManagerRequest = Schemas["RemoveManagerRequest"];
export type CenterSettingsRequest = Schemas["CenterSettingsRequest"];
export type ServiceWriteRequest = Schemas["ServiceWriteRequest"];
export type ServiceUpdateRequest = Schemas["PatchedServiceUpdateRequest"];
export type ServiceFieldWriteRequest = Schemas["ServiceFieldWriteRequest"];
export type RequiredAttachmentWriteRequest = Schemas["RequiredAttachmentWriteRequest"];
export type ServiceStatusRequest = Schemas["PatchedServiceStatusRequest"];
export type RequestDocumentsRequest = Schemas["RequestDocumentsRequest"];
/** UC-32: the resulting PDF (multipart) or a collection appointment. */
export type CompleteRequestInput =
  | { result_document: File; appointment_notes?: string }
  | { appointment_at: string; appointment_notes?: string };
/** RegisterRequest with the two images as browser files (sent as multipart/form-data). */
export type RegisterRequest = Omit<Schemas["RegisterRequest"], "id_card_front" | "id_card_back"> & {
  id_card_front: File;
  id_card_back: File;
};

export interface UserListParams {
  page?: number;
  page_size?: number;
  search?: string;
  role?: Role;
  status?: AccountStatus;
  department_id?: number;
}
export interface ServiceListParams {
  page?: number;
  page_size?: number;
  search?: string;
  status?: ServiceStatus;
  department_id?: number;
}
export interface CatalogParams {
  page?: number;
  page_size?: number;
  search?: string;
  department_id?: number;
}
export interface RequestListParams {
  page?: number;
  page_size?: number;
  search?: string;
  status?: RequestStatus;
  assigned_to_me?: boolean;
  assigned_to?: number;
  unassigned?: boolean;
  department?: number;
}
export interface NotificationListParams {
  page?: number;
  page_size?: number;
  unread?: boolean;
}
export interface CitizenRequestListParams {
  page?: number;
  page_size?: number;
  status?: RequestStatus;
}
export interface ArchiveListParams {
  page?: number;
  page_size?: number;
  search?: string;
  status?: FinalStatus;
  closed_from?: string;
  closed_to?: string;
  department_id?: number;
}
export interface DepartmentListParams {
  page?: number;
  page_size?: number;
  search?: string;
  status?: DepartmentStatus;
}

// ---------------------------------------------------------------------- envelope
export interface Pagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface ApiSuccess<T> {
  success: true;
  message: string;
  data: T;
  meta?: { pagination?: Pagination } & Record<string, unknown>;
}

export interface Paginated<T> {
  items: T[];
  pagination: Pagination;
  /** The table's columns, their filters and what was applied (shared/filters on the server). */
  filters?: import("@/components/common/ColumnFilter").FilterMeta;
}

export type ErrorType =
  | "validation_error"
  | "request_error"
  | "authentication_error"
  | "permission_error"
  | "not_found"
  | "business_rule_violation"
  | "external_service_error"
  | "server_error";

/** Every `error.code` listed in README.md ("API Contract for the Front End"). */
export const ERROR_CODES = [
  "validation_error",
  "weak_password",
  "incorrect_current_password",
  "password_same_as_current",
  "confirmation_mismatch",
  "invalid_working_hours",
  "malformed_request",
  "not_authenticated",
  "invalid_credentials",
  "account_locked",
  "permission_denied",
  "csrf_failed",
  "already_authenticated",
  "account_disabled",
  "immutable_field",
  "scope_violation",
  "self_action_forbidden",
  "audit_log_immutable",
  "not_found",
  "method_not_allowed",
  "unsupported_media_type",
  "account_exists",
  "email_taken",
  "phone_taken",
  "invalid_state_transition",
  "department_required",
  "no_active_department",
  "no_other_active_department",
  "department_not_active",
  "department_name_taken",
  "department_not_suspended",
  "department_archived",
  "department_has_active_accounts",
  "department_has_requests",
  "department_has_no_requests",
  "service_name_taken",
  "service_empty",
  "service_not_draft",
  "service_not_published",
  "service_suspended_by_admin",
  "service_unavailable",
  "manager_without_department",
  "request_not_assigned",
  "photo_not_allowed",
  "completion_option_required",
  "invalid_appointment",
  "internal_note_immutable",
  "invalid_form_data",
  "invalid_attachment",
  "unknown_requirement",
  "request_incomplete",
  "request_not_draft",
  "service_version_changed",
  "request_not_cancellable",
  "documents_not_requested",
  "documents_already_provided",
  "missing_documents",
  "request_not_payable",
  "payment_not_required",
  "already_paid",
  "payment_not_confirmed",
  "payment_gateway_not_configured",
  "payment_gateway_error",
  "test_email_failed",
  "no_receipt",
  "invalid_webhook_signature",
  "invalid_gateway_key",
  "invalid_rating",
  "rating_not_available",
  "invalid_complaint",
  "complaint_already_open",
  "invalid_complaint_action",
  "complaint_already_closed",
  "complaint_view_only",
  "invalid_period",
  "outside_scope",
  "invalid_report_filter",
  "invalid_report_type",
  "invalid_export_format",
  "report_empty",
  "report_export_failed",
  "external_service_error",
  "server_error",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** `error.details`: `detail` always, a list of messages per invalid field, and extra keys per code. */
export type ErrorDetails = { detail?: string } & Record<string, unknown>;

export interface ApiErrorBody {
  success: false;
  error: { type: ErrorType | string; code: ErrorCode | string; details: ErrorDetails };
}
