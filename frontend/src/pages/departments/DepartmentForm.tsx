import { zodResolver } from "@hookform/resolvers/zod";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useMemo } from "react";
import { Controller, useForm, type UseFormReturn } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import type { Department } from "@/api/contracts";
import { FormField } from "@/components/form/FormField";
import { DEPARTMENT_ICONS, type DepartmentIcon } from "@/features/departments/department-icons";
import { useServerErrors } from "@/hooks/use-server-errors";
import { optionalText, requiredText } from "@/lib/schemas";

export const DEPARTMENT_FIELDS = ["name", "authority", "description", "icon"] as const;
export type DepartmentValues = Record<"name" | "authority" | "description", string> & {
  icon: DepartmentIcon;
};

/** The department form of UC-09 and UC-10, with the name-taken message showing the existing status (4b). */
export function useDepartmentForm(initial?: Pick<Department, "name" | "authority" | "description" | "icon">) {
  const { t } = useTranslation("ui");
  const { t: tc } = useTranslation();
  const schema = useMemo(
    () =>
      z.object({
        name: requiredText(150),
        authority: requiredText(150),
        description: optionalText(2000),
        icon: z.enum(DEPARTMENT_ICONS.map((item) => item.key) as [DepartmentIcon, ...DepartmentIcon[]]),
      }),
    [],
  );
  const form = useForm<DepartmentValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: initial?.name ?? "",
      authority: initial?.authority ?? "",
      description: initial?.description ?? "",
      icon: initial?.icon ?? "general",
    },
  });
  const applyServerErrors = useServerErrors(form.setError, DEPARTMENT_FIELDS);

  const onServerError = (error: unknown) => {
    const apiError = applyServerErrors(error);
    const existingStatus = apiError.details.existing_status;
    if (apiError.code === "department_name_taken" && typeof existingStatus === "string") {
      form.setError("name", {
        type: "server",
        message: t("departments.nameTaken", { status: tc(`departmentStatus.${existingStatus}`) }),
      });
    }
  };

  return { form, onServerError };
}

export function DepartmentFields({
  form,
  autoFocus,
}: {
  form: UseFormReturn<DepartmentValues>;
  autoFocus?: boolean;
}) {
  const { t, i18n } = useTranslation("ui");
  return (
    <Stack spacing={2.25}>
      <FormField control={form.control} name="name" label={t("fields.name")} required autoFocus={autoFocus} />
      <FormField
        control={form.control}
        name="authority"
        label={t("fields.authority")}
        helperText={t("departments.authorityHint")}
        required
      />
      <FormField
        control={form.control}
        name="description"
        label={`${t("fields.description")} (${t("form.optional")})`}
        multiline
        minRows={3}
      />
      {/* The department's sign on the public pages (the landing page cards and the catalog). */}
      <Controller
        control={form.control}
        name="icon"
        render={({ field }) => (
          <Box component="fieldset" sx={{ border: 0, p: 0, m: 0 }}>
            <Typography component="legend" sx={{ fontWeight: 600, mb: 0.5 }}>
              {t("departments.icon")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.25 }}>
              {t("departments.iconHint")}
            </Typography>
            <Box
              role="radiogroup"
              aria-label={t("departments.icon")}
              sx={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(52px, 1fr))",
                gap: 0.75,
                maxHeight: 248,
                overflowY: "auto",
                p: 0.5,
              }}
            >
              {DEPARTMENT_ICONS.map(({ key, label: labelAr, labelEn, Icon }) => {
                const label = i18n.language === "en" ? labelEn : labelAr;
                const selected = field.value === key;
                return (
                  <Tooltip key={key} title={label}>
                    <ButtonBase
                      role="radio"
                      aria-checked={selected}
                      aria-label={label}
                      onClick={() => field.onChange(key)}
                      sx={{
                        height: 52,
                        borderRadius: 1,
                        border: "1.5px solid",
                        borderColor: selected ? "primary.main" : "divider",
                        bgcolor: selected ? "primary.main" : "transparent",
                        color: selected ? "primary.contrastText" : "text.secondary",
                        transition: "background-color 150ms, border-color 150ms, color 150ms",
                        "&:hover": {
                          borderColor: "primary.main",
                          color: selected ? "primary.contrastText" : "primary.main",
                        },
                        "&:focus-visible": {
                          outline: "3px solid",
                          outlineColor: "primary.light",
                          outlineOffset: 2,
                        },
                      }}
                    >
                      <Icon />
                    </ButtonBase>
                  </Tooltip>
                );
              })}
            </Box>
          </Box>
        )}
      />
    </Stack>
  );
}
