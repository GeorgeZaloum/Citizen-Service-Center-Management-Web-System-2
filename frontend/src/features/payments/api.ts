import type { Checkout, Receipt } from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { api } from "@/api/http-client";

/**
 * FR-PAY-01: the gateway's payment page for one of my requests (reused while it is open).
 * The card data never reaches the system; returning from the page proves nothing (FR-PAY-02).
 */
export async function startCheckout(requestId: number): Promise<Checkout> {
  return (await api.post<{ payment: Checkout }>(ENDPOINTS.paymentCheckout, { request_id: requestId })).data
    .payment;
}

/** FR-PAY-05 */
export async function getReceipt(paymentId: number): Promise<Receipt> {
  return (await api.get<{ receipt: Receipt }>(ENDPOINTS.paymentReceipt(paymentId))).data.receipt;
}
