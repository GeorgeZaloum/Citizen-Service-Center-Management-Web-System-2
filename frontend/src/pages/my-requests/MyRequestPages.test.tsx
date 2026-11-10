import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RouteObject } from "react-router-dom";

import { http } from "@/api/http-client";
import { fetchCsrfToken, login } from "@/features/auth/api";
import { createDraft, submitRequest } from "@/features/my-requests/api";
import { mockAdapter, setMockLatency } from "@/mocks/adapter";
import { DEMO_PASSWORD, db, resetMockDb } from "@/mocks/db";
import { renderRoutes, signIn } from "@/test/render";

import MyRequestPage from "./MyRequestPage";
import MyRequestReviewPage from "./MyRequestReviewPage";

const routes: RouteObject[] = [
  { path: "/citizen/requests/:requestId", element: <MyRequestPage /> },
  { path: "/citizen/requests/:requestId/review", element: <MyRequestReviewPage /> },
];

// Service 1 "تسجيل عقد إيجار": text, list, number and date fields, and a required PDF.
const LEASE = 1;

beforeEach(async () => {
  document.cookie = "csrftoken=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  resetMockDb();
  setMockLatency(0);
  http.defaults.adapter = mockAdapter;
  await fetchCsrfToken();
  await login({ email: "citizen1@demo.csc", password: DEMO_PASSWORD });
  signIn("CITIZEN");
});

describe("the draft form (FR-REQ-01, FR-REQ-02, FR-REQ-06)", () => {
  it("draws each field by its type and checks a number before saving", async () => {
    const draft = await createDraft(LEASE);
    renderRoutes(routes, `/citizen/requests/${draft.id}`);

    expect(await screen.findByRole("heading", { name: /تسجيل عقد إيجار/ })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /نوع الإيجار/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/تاريخ بدء العقد/)).toHaveAttribute("type", "date");
    expect(screen.getByText("عقد الإيجار موقّعاً من الطرفين")).toBeInTheDocument();

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/مدة العقد بالأشهر/), "abc");
    await user.click(screen.getByRole("button", { name: "حفظ المسودة" }));
    expect(await screen.findByText("أدخل رقماً.")).toBeInTheDocument();
  });

  it("shows what is missing on the review page and keeps the submit button disabled", async () => {
    const draft = await createDraft(LEASE);
    renderRoutes(routes, `/citizen/requests/${draft.id}/review`);

    const alert = await screen.findByText("لا يمكن إرسال الطلب بعد");
    const list = within(alert.closest("[role=alert]") as HTMLElement);
    expect(list.getByText("البيان «عنوان العقار»")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "إرسال الطلب" })).toBeDisabled();
    expect(screen.getByText("التكلفة الكلية")).toBeInTheDocument();
  });
});

describe("returning from the payment page (FR-PAY-02)", () => {
  async function submitted() {
    const draft = await createDraft(LEASE);
    const request = db.state.requests.find((item) => item.id === draft.id)!;
    request.form_data = Object.fromEntries(
      db.state.services[0].versions[0].fields.map((field) => [
        String(field.id),
        field.field_type === "LIST"
          ? field.options[0]
          : field.field_type === "NUMBER"
            ? 1
            : field.field_type === "DATE"
              ? "2026-12-01"
              : "x",
      ]),
    );
    request.attachments = db.state.services[0].versions[0].attachments
      .filter((item) => item.is_required)
      .map((item, index) => ({
        id: 9000 + index,
        name: item.name,
        uploaded_at: new Date().toISOString(),
        requirement_id: item.id,
        document_request_id: null,
        item_index: null,
      }));
    return submitRequest(draft.id);
  }

  it("says the payment did not complete when the citizen cancelled on the gateway's page", async () => {
    const request = await submitted();
    renderRoutes(routes, `/citizen/requests/${request.id}?payment=cancelled`);
    expect(await screen.findByText("لم يكتمل الدفع")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ادفع الرسوم" })).toBeInTheDocument();
  });

  it("waits for the gateway's confirmation instead of trusting the return", async () => {
    const request = await submitted();
    db.state.payments.push({
      id: 7000,
      request_id: request.id,
      citizen_id: db.state.requests.find((item) => item.id === request.id)!.citizen_id,
      amount: request.amount_due,
      currency: "usd",
      status: "PENDING",
      gateway: "stripe",
      receipt_number: null,
      failure_reason: "",
      created_at: new Date().toISOString(),
      paid_at: null,
      refunded_at: null,
      checkout_expires_at: new Date(Date.now() + 1_800_000).toISOString(),
      // The notification has not arrived yet.
      confirm_at: new Date(Date.now() + 60_000).toISOString(),
    });
    renderRoutes(routes, `/citizen/requests/${request.id}?payment=success`);
    expect(await screen.findByText("بانتظار تأكيد الدفع")).toBeInTheDocument();
    expect(screen.queryByText("تأكّد الدفع")).not.toBeInTheDocument();

    // The notification arrives: the next poll shows the confirmed payment and its receipt.
    db.state.payments.find((payment) => payment.id === 7000)!.confirm_at = new Date().toISOString();
    await waitFor(() => expect(screen.getByText("تأكّد الدفع")).toBeInTheDocument(), { timeout: 4_000 });
    expect(screen.getByRole("link", { name: "عرض الإيصال" })).toHaveAttribute(
      "href",
      "/citizen/payments/7000/receipt",
    );
  });
});
