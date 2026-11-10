import type { TFunction } from "i18next";

import { formatNumber } from "@/lib/format";

interface Cost {
  fee?: number;
  stamp_value?: number;
  is_free: boolean;
}

/** "مجانية", "15 ل.س" or "26 ل.س (رسم 15 + طوابع 11)" in new Syrian pounds (FR-SRV-04). */
export function costLabel(t: TFunction, service: Cost): string {
  if (service.is_free) return t("money.free", { ns: "services" });
  const fee = service.fee ?? 0;
  const stamps = service.stamp_value ?? 0;
  if (!stamps) return t("money.amount", { ns: "services", amount: formatNumber(fee) });
  return t("money.feeAndStamps", {
    ns: "services",
    total: formatNumber(fee + stamps),
    fee: formatNumber(fee),
    stamps: formatNumber(stamps),
  });
}

/** "يوم عمل واحد", "3 أيام عمل" (Arabic plural forms). */
export function daysLabel(t: TFunction, days: number): string {
  return t("money.days", { ns: "services", count: days });
}
