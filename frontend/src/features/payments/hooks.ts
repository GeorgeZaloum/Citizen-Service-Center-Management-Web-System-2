import { useMutation, useQuery } from "@tanstack/react-query";

import { getReceipt, startCheckout } from "./api";

/** FR-PAY-01: the browser leaves for the gateway's page; it comes back to the request page. */
export function useStartCheckout() {
  return useMutation({
    mutationFn: startCheckout,
    onSuccess: (payment) => {
      if (payment.checkout_url) window.location.assign(payment.checkout_url);
    },
  });
}

export function useReceipt(paymentId: number) {
  return useQuery({
    queryKey: ["payments", "receipt", paymentId],
    queryFn: () => getReceipt(paymentId),
    enabled: Number.isFinite(paymentId),
  });
}
