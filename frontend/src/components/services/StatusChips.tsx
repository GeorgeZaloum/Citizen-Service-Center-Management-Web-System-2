import type { ChipProps } from "@mui/material/Chip";
import { useTranslation } from "react-i18next";

import type { PaymentState, RequestStatus, ServiceStatus } from "@/api/contracts";
import { StatusChip, type ChipTone } from "@/components/common/StatusChip";

const SERVICE_TONE: Record<ServiceStatus, ChipTone> = {
  DRAFT: "neutral",
  ACTIVE: "success",
  SUSPENDED: "warning",
};

const REQUEST_TONE: Record<RequestStatus, ChipTone> = {
  DRAFT: "neutral",
  NEW: "info",
  IN_PROGRESS: "info",
  AWAITING_DOCUMENTS: "warning",
  COMPLETED: "success",
  REJECTED: "danger",
  CANCELLED: "neutral",
};

const PAYMENT_TONE: Record<PaymentState, ChipTone> = {
  NOT_REQUIRED: "neutral",
  UNPAID: "warning",
  PENDING: "info",
  PAID: "success",
  REFUNDED: "neutral",
};

type ChipRest = Omit<ChipProps, "color" | "label">;

export function ServiceStatusChip({ status, ...rest }: { status: ServiceStatus } & ChipRest) {
  const { t } = useTranslation("services");
  return (
    <StatusChip kind="custom" tone={SERVICE_TONE[status]} label={t(`serviceStatus.${status}`)} {...rest} />
  );
}

export function RequestStatusChip({ status, ...rest }: { status: RequestStatus } & ChipRest) {
  const { t } = useTranslation("services");
  return (
    <StatusChip kind="custom" tone={REQUEST_TONE[status]} label={t(`requestStatus.${status}`)} {...rest} />
  );
}

/** FR-PAY-04: free, not paid, payment page open, paid, refunded. */
export function PaymentStateChip({ state, ...rest }: { state: PaymentState } & ChipRest) {
  const { t } = useTranslation("requests");
  return <StatusChip kind="custom" tone={PAYMENT_TONE[state]} label={t(`paymentState.${state}`)} {...rest} />;
}
