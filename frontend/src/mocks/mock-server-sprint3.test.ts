// Sprint 3 on the mock server: the same rules as the backend's requests (citizen side), payments,
// archive and integration settings, called through the real API functions of the screens.
import { ApiError } from "@/api/errors";
import { http } from "@/api/http-client";
import { getArchiveEntry, listArchive } from "@/features/archive/api";
import { fetchCsrfToken, login, logout } from "@/features/auth/api";
import { getIntegrationSettings, updateIntegrationSettings } from "@/features/center-settings/api";
import {
  cancelRequest,
  createDraft,
  getMyRequest,
  listMyRequests,
  provideDocuments,
  saveDraft,
  submitRequest,
  uploadAttachment,
  uploadRequestedDocument,
} from "@/features/my-requests/api";
import { getReceipt, startCheckout } from "@/features/payments/api";
import {
  completeRequest,
  getRequest,
  listRequests,
  rejectRequest,
  requestDocuments,
} from "@/features/requests/api";

import { mockAdapter, setMockLatency } from "./adapter";
import { DEMO_PASSWORD, resetMockDb } from "./db";
import { MOCK_NOTIFICATION_DELAY_MS } from "./handlers/payments";

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

async function signInAs(email: string) {
  await fetchCsrfToken();
  return login({ email, password: DEMO_PASSWORD });
}

async function switchTo(email: string) {
  await logout();
  return signInAs(email);
}

const pdf = (name = "lease.pdf") => new File(["%PDF-1.4"], name, { type: "application/pdf" });

// Service 1 "تسجيل عقد إيجار" (البلدية): required text, list and number fields and a required PDF.
const LEASE = 1;

/** A complete draft of the lease service, ready to submit. */
async function completeDraft() {
  let draft = await createDraft(LEASE);
  const answers = Object.fromEntries(
    draft.form_answers.map((answer) => [
      String(answer.field_id),
      answer.field_type === "LIST"
        ? answer.options[0]
        : answer.field_type === "NUMBER"
          ? 12
          : answer.field_type === "DATE"
            ? "2026-12-01"
            : "قيمة",
    ]),
  );
  draft = await saveDraft(draft.id, answers);
  for (const requirement of draft.required_attachments.filter((item) => item.is_required)) {
    draft = await uploadAttachment(draft.id, requirement.id, pdf());
  }
  return draft;
}

beforeEach(() => {
  document.cookie = "csrftoken=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  resetMockDb();
  setMockLatency(0);
  http.defaults.adapter = mockAdapter;
  vi.useRealTimers();
});

describe("mock server: the citizen's request (FR-REQ-01 – 09)", () => {
  it("starts a private draft, checks answers by type, and lists what is missing", async () => {
    await signInAs("citizen1@demo.csc");
    const draft = await createDraft(LEASE);
    expect(draft).toMatchObject({
      status: "DRAFT",
      reference_number: null,
      actions: ["EDIT", "SUBMIT", "DELETE"],
    });
    expect(draft.form_answers.length).toBeGreaterThan(0);
    expect(draft.missing?.attachments.length).toBeGreaterThan(0);

    const number = draft.form_answers.find((answer) => answer.field_type === "NUMBER")!;
    const invalid = await failure(saveDraft(draft.id, { [number.field_id]: "abc" }));
    expect(invalid.code).toBe("invalid_form_data");
    expect(invalid.details.form_data).toEqual({ [number.field_id]: ["Enter a number."] });

    // Drafts are invisible to staff.
    await switchTo("employee1.municipality@demo.csc");
    const all = await listRequests({ page_size: 100 });
    expect(all.items.some((item) => item.id === draft.id)).toBe(false);
  });

  it("refuses an incomplete submission, then gives a reference number and reaches the department", async () => {
    await signInAs("citizen1@demo.csc");
    const empty = await createDraft(LEASE);
    expect((await failure(submitRequest(empty.id))).code).toBe("request_incomplete");

    const wrongType = await failure(
      uploadAttachment(
        empty.id,
        empty.required_attachments[0].id,
        new File(["x"], "a.txt", { type: "text/plain" }),
      ),
    );
    expect(wrongType.code).toBe("invalid_attachment");

    const draft = await completeDraft();
    expect(draft.missing).toEqual({ fields: [], attachments: [] });
    const submitted = await submitRequest(draft.id);
    expect(submitted.status).toBe("NEW");
    expect(submitted.reference_number).toMatch(/^REQ-\d{4}-\d{6}$/);
    expect(submitted.actions).toEqual(["PAY", "CANCEL", "COMPLAIN"]);
    expect(submitted.cost.total).toBe(submitted.amount_due);
    expect((await failure(saveDraft(draft.id, {}))).code).toBe("request_not_draft");

    const mine = await listMyRequests();
    expect(mine.items[0].id).toBe(draft.id);

    await switchTo("employee1.municipality@demo.csc");
    const seen = await getRequest(draft.id);
    expect(seen).toMatchObject({ status: "NEW", payment_state: "UNPAID" });
  });

  it("cancels a NEW request only", async () => {
    await signInAs("citizen1@demo.csc");
    const draft = await completeDraft();
    await submitRequest(draft.id);
    const cancelled = await cancelRequest(draft.id, "");
    expect(cancelled).toMatchObject({ status: "CANCELLED", actions: ["COMPLAIN"] });
    expect((await failure(cancelRequest(draft.id, ""))).code).toBe("request_not_cancellable");
  });
});

describe("mock server: payments (FR-PAY-01 – 06)", () => {
  it("opens one payment page, confirms it only after the gateway's notification, and issues a receipt", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await signInAs("citizen1@demo.csc");
    const draft = await completeDraft();
    await submitRequest(draft.id);

    const page = await startCheckout(draft.id);
    expect(page.checkout_url).toContain(`/citizen/requests/${draft.id}?payment=success`);
    expect((await startCheckout(draft.id)).id).toBe(page.id); // reused while open
    expect((await getMyRequest(draft.id)).payment_state).toBe("PENDING");

    vi.setSystemTime(Date.now() + MOCK_NOTIFICATION_DELAY_MS + 1);
    const paid = await getMyRequest(draft.id);
    expect(paid.payment_state).toBe("PAID");
    expect(paid.actions).toEqual(["CANCEL", "COMPLAIN"]);
    const receipt = await getReceipt(paid.payments[0].id);
    expect(receipt).toMatchObject({ reference_number: paid.reference_number, amount: paid.amount_due });
    expect(receipt.receipt_number).toMatch(/^RCPT-\d{4}-\d{6}$/);
    expect((await failure(startCheckout(draft.id))).code).toBe("already_paid");

    // A cancellation refunds the paid fee (FR-PAY-06).
    const cancelled = await cancelRequest(draft.id, "");
    expect(cancelled.payment_state).toBe("REFUNDED");
  });

  it("offers the employee only the rejection until the payment is confirmed (FR-PAY-03)", async () => {
    await signInAs("employee1.municipality@demo.csc");
    // A seeded IN_PROGRESS request paid with the demo gateway.
    const paid = (await listRequests({ status: "IN_PROGRESS", assigned_to_me: true })).items[0];
    const detail = await getRequest(paid.id);
    expect(detail.payment_state).toBe("PAID");
    expect(detail.decisions).toEqual(["REQUEST_DOCUMENTS", "REJECT", "COMPLETE"]);
  });

  it("refuses a payment page while Stripe is not configured", async () => {
    await signInAs("admin@csc.local");
    await updateIntegrationSettings({
      stripe_publishable_key: "",
      stripe_secret_key: "",
      smtp_host: "",
      smtp_port: 587,
      smtp_username: "",
      smtp_use_tls: true,
      smtp_from_email: "",
    });
    await switchTo("citizen1@demo.csc");
    const draft = await completeDraft();
    await submitRequest(draft.id);
    const error = await failure(startCheckout(draft.id));
    expect([error.status, error.code]).toEqual([502, "payment_gateway_not_configured"]);
  });
});

describe("mock server: missing documents and the archive (FR-REQ-08, FR-ARC-01 – 03)", () => {
  it("lets the citizen upload what the employee asked for, then archives the closed request", async () => {
    await signInAs("employee1.municipality@demo.csc");
    const request = (await listRequests({ status: "IN_PROGRESS", assigned_to_me: true })).items[0];
    await requestDocuments(request.id, {
      items: [{ name: "صورة السند", description: "" }],
      reason: "السند غير واضح",
    });

    await switchTo(request.citizen_name === "سلمى يوسف" ? "citizen2@demo.csc" : "citizen1@demo.csc");
    let mine = await getMyRequest(request.id);
    expect(mine.actions).toContain("PROVIDE_DOCUMENTS");
    const documentRequest = mine.document_requests[0];
    expect((await failure(provideDocuments(request.id, documentRequest.id))).code).toBe("missing_documents");
    await uploadRequestedDocument(request.id, documentRequest.id, 0, pdf("deed.pdf"));
    mine = await provideDocuments(request.id, documentRequest.id);
    expect(mine.status).toBe("IN_PROGRESS");

    await switchTo("employee1.municipality@demo.csc");
    await completeRequest(request.id, { result_document: pdf("result.pdf") });
    const archive = await listArchive({ search: request.reference_number ?? "" });
    expect(archive.items).toHaveLength(1);
    const entry = await getArchiveEntry(archive.items[0].id);
    expect(entry).toMatchObject({ request_id: request.id, final_status: "COMPLETED" });
    expect(entry.record.decision.has_result_document).toBe(true);
    expect(entry.record.payment.state).toBe("PAID");

    // Another department's employee does not see it.
    await switchTo("employee1.traffic@demo.csc");
    expect((await listArchive({})).items).toHaveLength(0);
    expect((await failure(getArchiveEntry(entry.id))).status).toBe(404);
  });

  it("refunds a paid request on rejection and archives it as REJECTED", async () => {
    await signInAs("employee1.municipality@demo.csc");
    const request = (await listRequests({ status: "IN_PROGRESS", assigned_to_me: true })).items[0];
    const rejected = await rejectRequest(request.id, "المستندات المرفقة غير مطابقة للشروط");
    expect(rejected.payment_state).toBe("REFUNDED");
    const archive = await listArchive({ status: "REJECTED" });
    expect(archive.items.map((item) => item.request_id)).toContain(request.id);
  });
});

describe("mock server: integration settings (FR-SET-03)", () => {
  it("never returns a secret, keeps one left out, and refuses live keys", async () => {
    await signInAs("admin@csc.local");
    const settings = await getIntegrationSettings();
    expect(settings).toMatchObject({ stripe_secret_key_set: true, stripe_secret_key_hint: "…0000" });
    expect(JSON.stringify(settings)).not.toContain("sk_test_mock0000");

    const base = {
      stripe_publishable_key: "pk_test_new",
      smtp_host: "smtp.test.local",
      smtp_port: 587,
      smtp_username: "",
      smtp_use_tls: true,
      smtp_from_email: "",
    };
    const kept = await updateIntegrationSettings(base);
    expect(kept.stripe_secret_key_hint).toBe("…0000");

    const live = await failure(updateIntegrationSettings({ ...base, stripe_secret_key: "sk_live_x" }));
    expect(live.code).toBe("invalid_gateway_key");

    await switchTo("employee1.municipality@demo.csc");
    expect((await failure(getIntegrationSettings())).status).toBe(403);
  });
});
