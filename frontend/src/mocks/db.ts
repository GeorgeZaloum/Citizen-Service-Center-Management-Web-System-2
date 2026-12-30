// In-memory data of the mock server, kept in sessionStorage so a page reload keeps the
// session and the changes. It mirrors the backend seeds (seed_data, seed_local_data).
import type {
  AccountStatus,
  ArchiveRecord,
  CenterSettings,
  CostLine,
  DepartmentStatus,
  DocumentRequest,
  FinalStatus,
  FormAnswer,
  PaymentStatus,
  RequestStatus,
  RequiredAttachment,
  Role,
  ServiceField,
  ServiceStatus,
  StampChoice,
  StampTypeAdmin,
  TranslationStatus,
} from "@/api/contracts";

import { createRequestsSeed, createServicesSeed, createStampTypesSeed } from "./seed-sprint2";
import { createPaymentsSeed } from "./seed-sprint3";
import { applySprint5Seed } from "./seed-sprint5";

export const DEMO_PASSWORD = "Demo-Pass1";

/** A stamp kind as the mock stores it: every field present and editable. */
export type MockStampType = Omit<
  { -readonly [K in keyof StampTypeAdmin]-?: NonNullable<StampTypeAdmin[K]> },
  "image_url"
> & {
  image_url: string | null;
};

export interface MockUser {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  role: Role;
  status: AccountStatus;
  job_title: string | null;
  department_id: number | null;
  national_id: string | null;
  password: string;
  failed_attempts: number;
  locked_until: string | null;
  created_at: string;
  /** Employees and department managers may have a photo (kept in `uploadedImages`). */
  has_photo?: boolean;
}

export interface MockDepartment {
  id: number;
  name: string;
  authority: string;
  description: string;
  /** The sign on the public pages (the server's fixed set). */
  icon: string;
  status: DepartmentStatus;
  created_at: string;
  /** Requests arrive in Sprint 3; one demo department has some, to show the archive path. */
  request_count: number;
}

/** A service with its definition and its frozen versions (FR-SRV-05). */
export interface MockService {
  id: number;
  department_id: number;
  name: string;
  description: string;
  /** English, machine-translated when written; missing in the seed (read from the translation memory). */
  name_en?: string;
  description_en?: string;
  translation_status?: TranslationStatus;
  completion_days: number;
  fee: number;
  /** The chosen stamps; the stamp value is computed from the unit prices. */
  stamps: StampChoice[];
  status: ServiceStatus;
  suspended_by_admin: boolean;
  suspension_reason: string;
  current_version: number;
  created_at: string;
  updated_at: string;
  fields: ServiceField[];
  attachments: RequiredAttachment[];
  versions: MockVersion[];
}

/** ServiceVersionService.definition: what a request is read against (FR-SRV-05). */
export interface MockVersion {
  number: number;
  fields: ServiceField[];
  attachments: RequiredAttachment[];
  fee: number;
  stamps: CostLine[];
}

export interface MockStatusChange {
  from_status: RequestStatus | null;
  to_status: RequestStatus;
  changed_by: number | null;
  note: string;
  created_at: string;
}

export interface MockAttachment {
  id: number;
  name: string;
  uploaded_at: string;
  /** The required attachment it answers (FR-REQ-02), or the document asked for by the employee (FR-REQ-08). */
  requirement_id: number | null;
  document_request_id: number | null;
  item_index: number | null;
}

/** A DRAFT has no reference number and no submission date (FR-REQ-06). */
export interface MockServiceRequest {
  id: number;
  reference_number: string | null;
  citizen_id: number;
  service_id: number;
  version: number;
  department_id: number;
  status: RequestStatus;
  assigned_to: number | null;
  form_data: Record<string, FormAnswer["value"]>;
  rejection_reason: string;
  has_result_document: boolean;
  appointment_at: string | null;
  appointment_notes: string;
  created_at: string;
  submitted_at: string | null;
  closed_at: string | null;
  due_at: string | null;
  overdue_alerted_at: string | null;
  attachments: MockAttachment[];
  history: MockStatusChange[];
  document_requests: DocumentRequest[];
  notes: { id: number; author_id: number; text: string; created_at: string }[];
}

/** One payment page and what the gateway said about it (FR-PAY-01 – 06). */
export interface MockPayment {
  id: number;
  request_id: number;
  citizen_id: number;
  amount: number;
  currency: string;
  status: PaymentStatus;
  gateway: string;
  receipt_number: string | null;
  failure_reason: string;
  created_at: string;
  paid_at: string | null;
  refunded_at: string | null;
  checkout_expires_at: string | null;
  /** The mock server's stand-in for Stripe's signed notification: the payment succeeds at this time. */
  confirm_at: string | null;
}

/** ArchivedRequest: frozen when the request closes (FR-ARC-01). */
export interface MockArchiveEntry {
  id: number;
  request_id: number;
  department_id: number;
  reference_number: string;
  citizen_name: string;
  citizen_national_id: string;
  service_name: string;
  final_status: FinalStatus;
  record: ArchiveRecord;
  submitted_at: string;
  closed_at: string;
  archived_at: string;
}

/** IntegrationSettings; the mock keeps the secrets in clear, the backend encrypts them. */
export interface MockIntegrationSettings {
  stripe_publishable_key: string;
  stripe_secret_key: string;
  stripe_webhook_secret: string;
  smtp_host: string;
  smtp_port: number;
  smtp_username: string;
  smtp_password: string;
  smtp_use_tls: boolean;
  smtp_from_email: string;
  smtp_from_name?: string;
}

/** A notification inside the account (FR-NTF-03); the mock has no mail server. */
export interface MockNotification {
  id: number;
  user_id: number;
  request_id: number | null;
  event:
    | "REQUEST_SUBMITTED"
    | "REQUEST_TAKEN"
    | "DOCUMENTS_REQUESTED"
    | "REQUEST_COMPLETED"
    | "REQUEST_REJECTED"
    | "REQUEST_CANCELLED"
    | "REQUEST_REASSIGNED"
    | "REQUEST_OVERDUE"
    | "COMPLAINT_RECEIVED"
    | "COMPLAINT_CLOSED";
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

/** Ratings and complaints (Sprint 5, FR-FBK-01, FR-CMP-01 – 06). */
export interface MockRating {
  id: number;
  request_id: number;
  citizen_id: number;
  employee_id: number;
  service_id: number;
  service_score: number;
  employee_score: number;
  comment: string;
  created_at: string;
}

export interface MockComplaint {
  id: number;
  number: string;
  request_id: number;
  citizen_id: number;
  department_id: number;
  subject_type: "EMPLOYEE" | "DEPT_MANAGER";
  subject_user_id: number | null;
  routed_to: "DEPT_MANAGER" | "SYSTEM_ADMIN";
  text: string;
  status: "OPEN" | "IN_REVIEW" | "CLOSED";
  action_taken: string;
  handled_by: number | null;
  created_at: string;
  closed_at: string | null;
}

export interface MockState {
  users: MockUser[];
  departments: MockDepartment[];
  centerSettings: CenterSettings;
  sessionUserId: number | null;
  csrfToken: string | null;
  nextUserId: number;
  nextDepartmentId: number;
  stampTypes: MockStampType[];
  services: MockService[];
  requests: MockServiceRequest[];
  nextId: number;
  payments: MockPayment[];
  archive: MockArchiveEntry[];
  integrationSettings: MockIntegrationSettings;
  notifications: MockNotification[];
  notificationTemplates: Record<string, { subject: string; body: string; updated_at: string }>;
  ratings: MockRating[];
  complaints: MockComplaint[];
}

const STORAGE_KEY = "csc.mock-db.v8";

export function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

export function createSeedState(): MockState {
  const departments: MockDepartment[] = [
    {
      id: 1,
      name: "البلدية",
      icon: "municipality",
      authority: "مديرية البلدية",
      description: "عقود الإيجار ورخص البناء والخدمات المحلية.",
      status: "ACTIVE",
      created_at: daysAgo(60),
      request_count: 0,
    },
    {
      id: 2,
      name: "المرور",
      icon: "traffic",
      authority: "مديرية النقل والمرور",
      description: "تسجيل المركبات ورخص القيادة.",
      status: "ACTIVE",
      created_at: daysAgo(60),
      request_count: 0,
    },
    {
      id: 3,
      name: "السجل المدني",
      icon: "civil_registry",
      authority: "مديرية الشؤون المدنية",
      description: "قيود الأحوال المدنية والبيانات العائلية.",
      status: "ACTIVE",
      created_at: daysAgo(60),
      request_count: 0,
    },
    {
      id: 4,
      name: "الشؤون الاجتماعية",
      icon: "social_affairs",
      authority: "مديرية الشؤون الاجتماعية",
      description: "قسم تجريبي موقوف بلا حسابات، يمكن حذفه.",
      status: "SUSPENDED",
      created_at: daysAgo(20),
      request_count: 0,
    },
    {
      id: 5,
      name: "الأملاك العامة",
      icon: "real_estate",
      authority: "مديرية الأملاك",
      description: "قسم تجريبي موقوف مرتبط بطلبات، يُؤرشف بدل حذفه.",
      status: "SUSPENDED",
      created_at: daysAgo(30),
      request_count: 3,
    },
    {
      id: 6,
      name: "الخدمات الفنية",
      icon: "technical_services",
      authority: "مديرية الخدمات الفنية",
      description: "قسم جديد لم يُعيَّن له مدير بعد.",
      status: "ACTIVE",
      created_at: daysAgo(2),
      request_count: 0,
    },
  ];

  let id = 0;
  const user = (
    data: Partial<MockUser> & Pick<MockUser, "full_name" | "email" | "phone" | "role">,
  ): MockUser => ({
    id: ++id,
    status: "ACTIVE",
    job_title: null,
    department_id: null,
    national_id: null,
    password: DEMO_PASSWORD,
    failed_attempts: 0,
    locked_until: null,
    created_at: daysAgo(50 - id),
    ...data,
  });

  const users: MockUser[] = [
    user({ full_name: "مدير النظام", email: "admin@csc.local", phone: "0900000000", role: "SYSTEM_ADMIN" }),
    user({
      full_name: "سامر الحلبي",
      email: "manager.municipality@demo.csc",
      phone: "0911000001",
      role: "DEPT_MANAGER",
      department_id: 1,
      job_title: "مدير قسم البلدية",
    }),
    user({
      full_name: "ريم العلي",
      email: "manager.traffic@demo.csc",
      phone: "0911000002",
      role: "DEPT_MANAGER",
      department_id: 2,
      job_title: "مديرة قسم المرور",
    }),
    user({
      full_name: "خالد الشامي",
      email: "manager.civil-registry@demo.csc",
      phone: "0911000003",
      role: "DEPT_MANAGER",
      department_id: 3,
    }),
    user({
      full_name: "لينا حداد",
      email: "employee1.municipality@demo.csc",
      phone: "0933000001",
      role: "EMPLOYEE",
      department_id: 1,
      job_title: "موظفة عقود",
    }),
    user({
      full_name: "عمر الخطيب",
      email: "employee2.municipality@demo.csc",
      phone: "0933000002",
      role: "EMPLOYEE",
      department_id: 1,
      job_title: "موظف رخص",
    }),
    user({
      full_name: "نور الدين قاسم",
      email: "employee3.municipality@demo.csc",
      phone: "0933000003",
      role: "EMPLOYEE",
      department_id: 1,
      status: "DISABLED",
    }),
    user({
      full_name: "هبة الأحمد",
      email: "employee1.traffic@demo.csc",
      phone: "0933000004",
      role: "EMPLOYEE",
      department_id: 2,
      job_title: "موظفة تسجيل",
    }),
    user({
      full_name: "يوسف درويش",
      email: "employee2.traffic@demo.csc",
      phone: "0933000005",
      role: "EMPLOYEE",
      department_id: 2,
    }),
    user({
      full_name: "مايا السيد",
      email: "employee1.civil-registry@demo.csc",
      phone: "0933000006",
      role: "EMPLOYEE",
      department_id: 3,
    }),
    user({
      full_name: "أحمد المصري",
      email: "citizen1@demo.csc",
      phone: "0944000001",
      role: "CITIZEN",
      national_id: "01234567891",
    }),
    user({
      full_name: "سلمى يوسف",
      email: "citizen2@demo.csc",
      phone: "0944000002",
      role: "CITIZEN",
      national_id: "01234567892",
    }),
  ];

  const sprint2 = seedSprint2();
  const state: MockState = {
    users,
    departments,
    centerSettings: {
      name: "مركز خدمات المواطنين",
      name_en: "Citizen Service Center",
      address: "دمشق، ساحة المحافظة، بناء الخدمات العامة",
      address_en: "Damascus, Governorate Square, Public Services Building",
      about: "معاملات الدولة إلكترونياً: تقديم الطلبات ودفع رسومها ومتابعتها حتى الإنجاز.",
      about_en:
        "Government transactions online: submit requests, pay their fees and follow them to completion.",
      contact_phones: "011 2222222 - 011 3333333",
      work_start: "08:00:00",
      work_end: "15:00:00",
      weekend_days: [4, 5],
    },
    sessionUserId: null,
    csrfToken: null,
    nextUserId: id + 1,
    nextDepartmentId: departments.length + 1,
    ...sprint2,
    ...seedSprint3(sprint2.requests, sprint2.services),
    ratings: [],
    complaints: [],
  };
  applySprint5Seed(state);
  return state;
}

/** Sprint 2 demo data (seed_demo_services, seed_demo_requests): services of the basic departments and sample requests. */
function seedSprint2(): Pick<MockState, "stampTypes" | "services" | "requests" | "nextId"> {
  const services = createServicesSeed();
  const requests = createRequestsSeed(services);
  return { stampTypes: createStampTypesSeed(), services, requests, nextId: 1000 };
}

/**
 * Sprint 3 demo data: the demo payment of every IN_PROGRESS request (seed_demo_requests), and
 * Stripe configured with test keys, so the payment page opens on the mock server too.
 */
function seedSprint3(
  requests: MockServiceRequest[],
  services: MockService[],
): Pick<
  MockState,
  "payments" | "archive" | "integrationSettings" | "notifications" | "notificationTemplates"
> {
  return {
    payments: createPaymentsSeed(requests, services),
    archive: [],
    integrationSettings: {
      stripe_publishable_key: "pk_test_mock",
      stripe_secret_key: "sk_test_mock0000",
      stripe_webhook_secret: "whsec_mock1234",
      smtp_host: "",
      smtp_port: 587,
      smtp_username: "",
      smtp_password: "",
      smtp_use_tls: true,
      smtp_from_email: "",
      smtp_from_name: "",
    },
    notifications: [],
    notificationTemplates: {},
  };
}

function load(): MockState {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as MockState;
  } catch {
    // Unreadable or unavailable storage: start from the seed.
  }
  return createSeedState();
}

export const db: { state: MockState } = { state: load() };

export function persist(): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(db.state));
  } catch {
    // Storage unavailable: the data lives for this page only.
  }
}

/** Back to the seed (tests, and a fresh demo). */
export function resetMockDb(): void {
  db.state = createSeedState();
  uploadedImages.clear();
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** ID card images uploaded at registration in this page (never persisted). */
export const uploadedImages = new Map<string, Blob>();
