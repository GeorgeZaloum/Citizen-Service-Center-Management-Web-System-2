import type { Checkout, CitizenPayment, PaymentState, Receipt } from "@/api/contracts";

import { db, type MockPayment, type MockServiceRequest } from "../db";
import { errors, fail, findDepartment, ok, requireRole, type MockRequest, type MockResponse } from "../core";
import type { Route } from "../router";
import { receiptNumber, versionTotal } from "../seed-sprint3";

const OPEN = ["NEW", "IN_PROGRESS", "AWAITING_DOCUMENTS"];
const CHECKOUT_MINUTES = 30;
/** How long the mock "gateway" takes to send its signed notification after the page opens. */
export const MOCK_NOTIFICATION_DELAY_MS = 3_000;

// ---------------------------------------------------------------------- payment selectors
export function versionOf(request: MockServiceRequest) {
  return db.state.services
    .find((service) => service.id === request.service_id)
    ?.versions.find((version) => version.number === request.version);
}

/** Fee + stamps of the request's version (amount_due). */
export const amountDue = (request: MockServiceRequest) => versionTotal(versionOf(request));

export const paymentsOf = (requestId: number) =>
  db.state.payments.filter((payment) => payment.request_id === requestId);

const expired = (payment: MockPayment) =>
  payment.status === "PENDING" &&
  !!payment.checkout_expires_at &&
  new Date(payment.checkout_expires_at).getTime() <= Date.now();

/** payment_state: free, not paid, payment page open, paid, refunded. */
export function paymentState(request: MockServiceRequest): PaymentState {
  if (!amountDue(request)) return "NOT_REQUIRED";
  const statuses = new Set(
    paymentsOf(request.id)
      .filter((payment) => !expired(payment))
      .map((payment) => payment.status),
  );
  if (statuses.has("SUCCEEDED")) return "PAID";
  if (statuses.has("PENDING")) return "PENDING";
  if (statuses.has("REFUNDED")) return "REFUNDED";
  return "UNPAID";
}

/** FR-PAY-03: a free service, or a paid one whose payment the gateway confirmed. */
export const isPaymentSettled = (request: MockServiceRequest) =>
  ["NOT_REQUIRED", "PAID"].includes(paymentState(request));

export function toCitizenPayment(payment: MockPayment): CitizenPayment {
  const { id, amount, currency, status, receipt_number, failure_reason, created_at, paid_at, refunded_at } =
    payment;
  return { id, amount, currency, status, receipt_number, failure_reason, created_at, paid_at, refunded_at };
}

// ---------------------------------------------------------------------- the mock gateway
/**
 * Stands in for Stripe's signed notification (FR-PAY-02): a payment page succeeds a few seconds
 * after it opens. A payment for a request that is closed or already paid is refunded at once.
 * Called before every read, so the screens see it as they would after the webhook.
 */
export function deliverNotifications(): void {
  const now = Date.now();
  for (const payment of db.state.payments) {
    if (payment.status !== "PENDING" || !payment.confirm_at || new Date(payment.confirm_at).getTime() > now) {
      continue;
    }
    const request = db.state.requests.find((candidate) => candidate.id === payment.request_id);
    const alreadyPaid = paymentsOf(payment.request_id).some((other) => other.status === "SUCCEEDED");
    const paidAt = new Date(payment.confirm_at).toISOString();
    Object.assign(payment, {
      paid_at: paidAt,
      receipt_number: receiptNumber(payment.id, paidAt),
      confirm_at: null,
      status: "SUCCEEDED",
    });
    if (alreadyPaid || !request || !OPEN.includes(request.status)) {
      Object.assign(payment, {
        status: "REFUNDED",
        refunded_at: new Date().toISOString(),
        failure_reason: "The request was no longer awaiting this payment.",
      });
    }
  }
}

/** FR-PAY-06: a rejected or cancelled request closes its open page and refunds a paid fee. */
export function settleClosedRequest(request: MockServiceRequest): void {
  const now = new Date().toISOString();
  for (const payment of paymentsOf(request.id)) {
    if (payment.status === "PENDING") {
      Object.assign(payment, {
        status: "FAILED",
        failure_reason: "The request was closed before the payment.",
        confirm_at: null,
      });
    } else if (payment.status === "SUCCEEDED") {
      Object.assign(payment, { status: "REFUNDED", refunded_at: now });
    }
  }
}

function ownPaymentOr404(citizenId: number, id: string): MockPayment {
  const payment = db.state.payments.find(
    (candidate) => candidate.id === Number(id) && candidate.citizen_id === citizenId,
  );
  if (!payment) errors.notFound("Payment not found.");
  return payment;
}

// ---------------------------------------------------------------------- FR-PAY-01
function checkout({ body }: MockRequest): MockResponse {
  const citizen = requireRole("CITIZEN");
  deliverNotifications();
  const request = db.state.requests.find(
    (candidate) => candidate.id === Number(body.request_id) && candidate.citizen_id === citizen.id,
  );
  if (!request) errors.notFound("Request not found.");
  if (!OPEN.includes(request.status)) {
    fail(
      409,
      "business_rule_violation",
      "request_not_payable",
      "Only a submitted request that is still open can be paid.",
      {
        current_status: request.status,
      },
    );
  }
  const state = paymentState(request);
  if (state === "NOT_REQUIRED") errors.conflict("payment_not_required", "The service is free.");
  if (state === "PAID") errors.conflict("already_paid", "The fees of this request are already paid.");
  if (!db.state.integrationSettings.stripe_secret_key) {
    fail(
      502,
      "external_service_error",
      "payment_gateway_not_configured",
      "The payment gateway is not configured.",
    );
  }

  const pending = paymentsOf(request.id).find((payment) => payment.status === "PENDING");
  if (pending && !expired(pending))
    return ok({ payment: toCheckout(pending, request) }, "Payment page ready");
  if (pending) Object.assign(pending, { status: "FAILED", failure_reason: "The payment page expired." });

  db.state.nextId += 1;
  const now = Date.now();
  const payment: MockPayment = {
    id: db.state.nextId,
    request_id: request.id,
    citizen_id: citizen.id,
    amount: amountDue(request),
    currency: "SYP",
    status: "PENDING",
    gateway: "stripe",
    receipt_number: null,
    failure_reason: "",
    created_at: new Date(now).toISOString(),
    paid_at: null,
    refunded_at: null,
    checkout_expires_at: new Date(now + CHECKOUT_MINUTES * 60_000).toISOString(),
    confirm_at: new Date(now + MOCK_NOTIFICATION_DELAY_MS).toISOString(),
  };
  db.state.payments.push(payment);
  return ok({ payment: toCheckout(payment, request) }, "Payment page ready");
}

/** The mock has no payment page: it sends the citizen straight back, as Stripe does after paying. */
function toCheckout(payment: MockPayment, request: MockServiceRequest): Checkout {
  const origin = typeof window === "undefined" ? "http://localhost:5173" : window.location.origin;
  return {
    id: payment.id,
    status: payment.status,
    amount: payment.amount,
    currency: payment.currency,
    checkout_url: `${origin}/citizen/requests/${request.id}?payment=success`,
    checkout_expires_at: payment.checkout_expires_at,
  };
}

// ---------------------------------------------------------------------- FR-PAY-05
function receipt(_request: MockRequest, params: string[]): MockResponse {
  const citizen = requireRole("CITIZEN");
  deliverNotifications();
  const payment = ownPaymentOr404(citizen.id, params[0]);
  if (!payment.receipt_number) {
    errors.conflict("no_receipt", "There is no receipt for a payment that did not succeed.");
  }
  const request = db.state.requests.find((candidate) => candidate.id === payment.request_id)!;
  const version = versionOf(request);
  const data: Receipt = {
    receipt_number: payment.receipt_number,
    reference_number: request.reference_number ?? "",
    service_name: db.state.services.find((service) => service.id === request.service_id)?.name ?? "",
    department_name: findDepartment(request.department_id)?.name ?? "",
    fee: version?.fee ?? 0,
    stamps: version?.stamps ?? [],
    amount: payment.amount,
    currency: payment.currency,
    gateway: payment.gateway,
    paid_at: payment.paid_at ?? payment.created_at,
    status: payment.status,
    refunded_at: payment.refunded_at,
  };
  return ok({ receipt: data }, "Receipt");
}

export const paymentRoutes: Route[] = [
  ["POST", /^\/payments\/checkout\/$/, checkout],
  ["GET", /^\/payments\/(\d+)\/receipt\/$/, receipt],
];
