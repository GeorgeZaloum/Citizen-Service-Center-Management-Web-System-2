import { useTranslation } from "react-i18next";

import type { FormAnswer } from "@/api/contracts";
import { formatDate, formatNumber } from "@/lib/format";

/** "26 ل.س": amounts are always shown in new Syrian pounds (decision 1 of Sprint 3). */
export function useMoney() {
  const { t } = useTranslation("requests");
  return (amount: number) => t("money", { amount: formatNumber(amount) });
}

/** One answer as read text: a date in words, "—" when not answered. */
export function answerText(answer: Pick<FormAnswer, "field_type" | "value">): string {
  if (answer.value === null || answer.value === "") return "—";
  return answer.field_type === "DATE" ? formatDate(String(answer.value)) : String(answer.value);
}
