import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import Stack from "@mui/material/Stack";
import { Controller, useWatch, type UseFormReturn } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { FormField } from "@/components/form/FormField";
import { StampPicker } from "@/components/services/StampPicker";
import { useStampTypes } from "@/features/services/hooks";
import type { ServiceInfoValues } from "@/features/services/service-form";

/** The service data of UC-20 and UC-24; the form logic is in features/services/service-form.ts. */
export function ServiceInfoFields({
  form,
  autoFocus,
}: {
  form: UseFormReturn<ServiceInfoValues>;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation("services");
  const isFree = useWatch({ control: form.control, name: "is_free" });
  const fee = useWatch({ control: form.control, name: "fee" });
  const stampTypes = useStampTypes();
  return (
    <Stack spacing={2.25}>
      <FormField control={form.control} name="name" label={t("fields.name")} required autoFocus={autoFocus} />
      <FormField
        control={form.control}
        name="description"
        label={t("fields.description")}
        required
        multiline
        minRows={3}
      />
      <FormField
        control={form.control}
        name="completion_days"
        label={t("fields.completion_days")}
        required
        ltr
        slotProps={{ htmlInput: { inputMode: "numeric" } }}
      />
      <Controller
        control={form.control}
        name="is_free"
        render={({ field }) => (
          <div>
            <FormControlLabel
              control={
                <Checkbox checked={field.value} onChange={(event) => field.onChange(event.target.checked)} />
              }
              label={t("fields.is_free")}
            />
            <FormHelperText sx={{ mt: -0.5 }}>{t("builder.freeHint")}</FormHelperText>
          </div>
        )}
      />
      {!isFree && (
        <>
          <FormField
            control={form.control}
            name="fee"
            label={t("fields.fee")}
            helperText={t("stamps.feeHint")}
            ltr
            fullWidth
            slotProps={{ htmlInput: { inputMode: "numeric" } }}
          />
          <Controller
            control={form.control}
            name="stamps"
            render={({ field, fieldState }) => (
              <StampPicker
                stampTypes={stampTypes.data}
                value={field.value}
                onChange={field.onChange}
                fee={/^\d+$/.test(fee ?? "") ? Number(fee) : 0}
                error={fieldState.error?.message}
              />
            )}
          />
        </>
      )}
    </Stack>
  );
}
