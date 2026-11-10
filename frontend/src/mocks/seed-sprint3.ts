// Sprint 3 demo data of the mock server, mirroring seed_demo_requests: every IN_PROGRESS request has a
// successful demo payment (gateway "demo", no Stripe), so the employee's decisions stay available
// (FR-PAY-03); the NEW requests stay unpaid, for the citizen to pay or cancel.
import type { MockPayment, MockService, MockServiceRequest, MockVersion } from "./db";

/** amount_due: fee + stamps of the version, in new Syrian pounds. */
export const versionTotal = (version: MockVersion | undefined) =>
  version ? version.fee + version.stamps.reduce((sum, stamp) => sum + stamp.price * stamp.quantity, 0) : 0;

export const receiptNumber = (id: number, at: string) =>
  `RCPT-${new Date(at).getFullYear()}-${String(id).padStart(6, "0")}`;

export function createPaymentsSeed(requests: MockServiceRequest[], services: MockService[]): MockPayment[] {
  return requests
    .filter((request) => request.status === "IN_PROGRESS")
    .map((request, index) => {
      const id = index + 1;
      const paidAt = request.submitted_at ?? request.created_at;
      return {
        id,
        request_id: request.id,
        citizen_id: request.citizen_id,
        amount: versionTotal(
          services
            .find((service) => service.id === request.service_id)
            ?.versions.find((version) => version.number === request.version),
        ),
        currency: "SYP",
        status: "SUCCEEDED",
        gateway: "demo",
        receipt_number: receiptNumber(id, paidAt),
        failure_reason: "",
        created_at: paidAt,
        paid_at: paidAt,
        refunded_at: null,
        checkout_expires_at: null,
        confirm_at: null,
      };
    });
}
