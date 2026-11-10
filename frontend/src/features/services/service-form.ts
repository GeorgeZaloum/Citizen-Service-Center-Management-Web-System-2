import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import type { ServiceDetail, ServiceWriteRequest, StampChoice } from "@/api/contracts";
import { useServerErrors } from "@/hooks/use-server-errors";
import i18n from "@/i18n";
import { requiredText } from "@/lib/schemas";

export const SERVICE_FIELDS = ["name", "description", "completion_days", "fee", "stamps"] as const;
export const MAX_STAMP_QUANTITY = 99;
const MAX_AMOUNT = 10_000_000;

export interface ServiceInfoValues {
  name: string;
  description: string;
  completion_days: string;
  fee: string;
  /** The chosen stamp kinds; their total is computed from the unit prices (FR-SRV-04). */
  stamps: StampChoice[];
  is_free: boolean;
}

const msg = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ns: "ui", ...options });
const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ns: "services", ...options });

/** A whole number between min and max, typed as text (Arabic-Indic digits are converted by FormField). */
const wholeNumber = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(1, msg("form.required"))
    .refine((value) => /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max, {
      message: tr("serviceForm.range", { min, max }),
    });

/**
 * UC-20 and UC-24: name, description, completion time (1 – 365 days), the fee in new Syrian pounds
 * and the stamps. A paid service has a fee of at least 1 SYP or at least one stamp.
 */
export function useServiceInfoForm(initial?: ServiceDetail) {
  const schema = useMemo(
    () =>
      z
        .object({
          name: requiredText(150),
          description: requiredText(2000),
          completion_days: wholeNumber(1, 365),
          fee: z.string(),
          stamps: z.array(
            z.object({
              stamp_type_id: z.number(),
              quantity: z.number().int().min(1).max(MAX_STAMP_QUANTITY),
            }),
          ),
          is_free: z.boolean(),
        })
        .superRefine((values, context) => {
          if (values.is_free) return;
          const fee = wholeNumber(0, MAX_AMOUNT).safeParse(values.fee);
          if (!fee.success) {
            context.addIssue({ code: "custom", path: ["fee"], message: fee.error.issues[0].message });
          } else if (Number(values.fee) === 0 && !values.stamps.length) {
            context.addIssue({ code: "custom", path: ["fee"], message: tr("stamps.paidNeedsAmount") });
          }
        }),
    [],
  );
  const form = useForm<ServiceInfoValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: initial?.name ?? "",
      description: initial?.description ?? "",
      completion_days: initial ? String(initial.completion_days) : "",
      fee: String(initial?.fee ?? 0),
      stamps: (initial?.stamps ?? []).map(({ stamp_type_id, quantity }) => ({ stamp_type_id, quantity })),
      is_free: initial?.is_free ?? false,
    },
  });
  const onServerError = useServerErrors(form.setError, SERVICE_FIELDS);
  return { form, onServerError };
}

export function toServiceRequest(values: ServiceInfoValues): ServiceWriteRequest {
  return {
    name: values.name.trim(),
    description: values.description.trim(),
    completion_days: Number(values.completion_days),
    fee: values.is_free ? 0 : Number(values.fee),
    stamps: values.is_free ? [] : values.stamps,
    is_free: values.is_free,
  };
}
