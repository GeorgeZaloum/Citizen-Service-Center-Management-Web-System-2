// Sprint 2 on the mock server: the same rules as the backend's services and requests modules,
// called through the real API functions of the screens.
import { ApiError } from "@/api/errors";
import { http } from "@/api/http-client";
import { fetchCsrfToken, login, logout } from "@/features/auth/api";
import {
  completeRequest,
  getRequest,
  listRequests,
  rejectRequest,
  requestDocuments,
} from "@/features/requests/api";
import {
  addField,
  createService,
  getCatalogService,
  listCatalog,
  listCatalogDepartments,
  listServices,
  publishService,
  setServiceStatus,
  updateService,
} from "@/features/services/api";

import { savePhoto } from "@/features/photos/api";
import { getUser } from "@/features/users/api";

import { mockAdapter, setMockLatency } from "./adapter";
import { DEMO_PASSWORD, resetMockDb } from "./db";

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

async function signInAs(email: string) {
  await fetchCsrfToken();
  return login({ email, password: DEMO_PASSWORD });
}

const SERVICE = {
  name: "رخصة بناء",
  description: "رخصة بناء أو ترميم.",
  completion_days: 10,
  fee: 50000,
  stamps: [],
  is_free: false,
};

beforeEach(() => {
  document.cookie = "csrftoken=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  resetMockDb();
  setMockLatency(0);
  http.defaults.adapter = mockAdapter;
});

describe("mock server: service builder (UC-20 – UC-26)", () => {
  it("builds a draft, refuses publishing it empty, then publishes version 1 into the catalog", async () => {
    await signInAs("manager.municipality@demo.csc");
    const draft = await createService(SERVICE);
    expect([draft.status, draft.current_version, draft.actions]).toEqual([
      "DRAFT",
      0,
      ["EDIT", "ADD_FIELD", "ADD_ATTACHMENT", "PREVIEW", "PUBLISH"],
    ]);
    expect((await failure(publishService(draft.id))).code).toBe("service_empty");

    const withField = await addField(draft.id, {
      label: "نوع البناء",
      field_type: "LIST",
      is_required: true,
      help_text: "",
      options: ["سكني", "تجاري"],
    });
    expect(withField.form_fields.map((field) => field.options)).toEqual([["سكني", "تجاري"]]);
    // The English must be reviewed before publishing (apps/translation).
    expect((await failure(publishService(draft.id))).code).toBe("translation_not_reviewed");
    await updateService(draft.id, { translation_reviewed: true });
    expect((await publishService(draft.id)).current_version).toBe(1);
    expect((await updateService(draft.id, { fee: 60000 })).current_version).toBe(2);
    expect((await listCatalog()).items.map((service) => service.name)).toContain("رخصة بناء");
  });

  it("rejects a repeated name in the department and a list with one option", async () => {
    await signInAs("manager.municipality@demo.csc");
    expect((await failure(createService({ ...SERVICE, name: "تسجيل عقد إيجار" }))).code).toBe(
      "service_name_taken",
    );
    const draft = await createService(SERVICE);
    const error = await failure(
      addField(draft.id, {
        label: "النوع",
        field_type: "LIST",
        is_required: true,
        help_text: "",
        options: ["أ", "أ"],
      }),
    );
    expect(error.fieldErrors.options).toBeDefined();
  });

  it("keeps each manager in their department and lets only the administrator undo their suspension", async () => {
    await signInAs("manager.traffic@demo.csc");
    expect((await listServices()).items.map((service) => service.department_name)).toEqual([
      "المرور",
      "المرور",
    ]);
    await logout();

    await signInAs("admin@csc.local");
    expect(
      (await failure(setServiceStatus(4, { status: "SUSPENDED", reason: "" }))).fieldErrors.reason,
    ).toBeDefined();
    const suspended = await setServiceStatus(4, { status: "SUSPENDED", reason: "مراجعة الرسوم" });
    expect([suspended.suspended_by_admin, suspended.actions]).toEqual([true, ["ACTIVATE"]]);
    await logout();

    await signInAs("manager.traffic@demo.csc");
    expect((await failure(setServiceStatus(4, { status: "ACTIVE", reason: "" }))).code).toBe(
      "service_suspended_by_admin",
    );
    expect((await failure(getCatalogService(4))).status).toBe(404);
  });
});

describe("mock server: request decisions (UC-29 – UC-33)", () => {
  it("shows only the department's requests and the decisions of the assigned employee", async () => {
    await signInAs("employee2.municipality@demo.csc");
    const requests = await listRequests();
    expect(new Set(requests.items.map((request) => request.department_name))).toEqual(new Set(["البلدية"]));
    expect((await getRequest(1)).decisions).toEqual([]);
    expect((await failure(rejectRequest(1, "سبب واضح للرفض"))).code).toBe("request_not_assigned");
    expect((await failure(getRequest(10))).status).toBe(404);
  });

  it("follows the state machine: documents, then reject; completion only from in progress", async () => {
    await signInAs("employee1.municipality@demo.csc");
    expect((await getRequest(1)).decisions).toEqual(["REQUEST_DOCUMENTS", "REJECT", "COMPLETE"]);
    const awaiting = await requestDocuments(1, {
      items: [{ name: "سند ملكية", description: "" }],
      reason: "السند قديم.",
    });
    expect([awaiting.status, awaiting.decisions]).toEqual(["AWAITING_DOCUMENTS", ["REJECT"]]);
    expect(
      (await failure(completeRequest(1, { appointment_at: new Date(2027, 0, 15, 10, 30).toISOString() })))
        .code,
    ).toBe("invalid_state_transition");
    expect((await failure(rejectRequest(1, "قصير"))).fieldErrors.reason).toBeDefined();
    const rejected = await rejectRequest(1, "عقد الإيجار غير موقّع من المالك");
    expect([rejected.status, rejected.rejection_reason, rejected.decisions]).toEqual([
      "REJECTED",
      "عقد الإيجار غير موقّع من المالك",
      [],
    ]);
  });
});

describe("mock server: stamps, photos and search", () => {
  it("computes the stamp value from the chosen stamps", async () => {
    await signInAs("manager.municipality@demo.csc");
    const service = await createService({
      ...SERVICE,
      fee: 10,
      stamps: [
        { stamp_type_id: 1, quantity: 2 },
        { stamp_type_id: 3, quantity: 1 },
      ],
    });
    expect([service.stamp_value, service.total_cost]).toEqual([8, 18]);
    expect(service.stamps.map((stamp) => [stamp.code, stamp.quantity, stamp.total])).toEqual([
      ["FISCAL", 2, 6],
      ["RED_CRESCENT", 1, 2],
    ]);
    const error = await failure(
      createService({ ...SERVICE, name: "أخرى", stamps: [{ stamp_type_id: 99, quantity: 1 }] }),
    );
    expect(error.fieldErrors.stamps).toBeDefined();
  });

  it("lets a manager set the photo of an employee, and refuses citizens", async () => {
    await signInAs("manager.municipality@demo.csc");
    await savePhoto(5, new File(["x"], "me.png", { type: "image/png" }));
    expect((await getUser(5)).has_photo).toBe(true);
    await logout();
    await signInAs("citizen1@demo.csc");
    const error = await failure(savePhoto(null, new File(["x"], "me.png", { type: "image/png" })));
    expect(error.code).toBe("photo_not_allowed");
  });

  it("lists every active department for visitors, with its active services", async () => {
    const departments = await listCatalogDepartments();
    const byName = Object.fromEntries(
      departments.map((department) => [department.name, department.service_count]),
    );
    expect(byName["البلدية"]).toBe(3);
    expect(byName["المرور"]).toBe(2);
  });

  it("finds the administrator's services by department name", async () => {
    await signInAs("admin@csc.local");
    const found = await listServices({ search: "المرور" });
    expect(found.items.length).toBeGreaterThan(0);
    expect(found.items.every((service) => service.department_name === "المرور")).toBe(true);
  });

  it("finds requests by applicant name or service", async () => {
    await signInAs("employee1.municipality@demo.csc");
    const byName = await listRequests({ search: "سلمى" });
    expect(byName.items.every((request) => request.citizen_name === "سلمى يوسف")).toBe(true);
    expect(byName.items.length).toBeGreaterThan(0);
    expect((await listRequests({ search: "سند إقامة" })).items).toHaveLength(3);
  });
});
