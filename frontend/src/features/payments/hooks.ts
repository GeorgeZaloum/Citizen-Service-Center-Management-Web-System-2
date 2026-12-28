import { useMutation, useQuery } from "@tanstack/react-query";

import { getReceipt, startCheckout } from "./api";
import { openExternal } from "@/app/native/native-shell";

/** FR-PAY-01: the browser leaves for the gateway's page; it comes back to the request page. */
export function useStartCheckout() {
  return useMutation({
    mutationFn: startCheckout,
    onSuccess: (payment) => {
      if (payment.checkout_url) void openExternal(payment.checkout_url);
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
