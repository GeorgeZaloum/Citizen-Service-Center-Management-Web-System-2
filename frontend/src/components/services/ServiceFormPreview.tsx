import UploadFileRounded from "@mui/icons-material/UploadFileRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { CatalogServiceDetail } from "@/api/contracts";

/**
 * The application form as the citizen will fill it (UC-23 step 2). It can be tried, but nothing is
 * kept: the real form with uploads arrives with request submission in Sprint 3.
 */
export function ServiceFormPreview({ service }: { service: CatalogServiceDetail }) {
  const { t } = useTranslation("services");
  const [values, setValues] = useState<Record<number, string>>({});
  const set = (id: number, value: string) => setValues((current) => ({ ...current, [id]: value }));

  return (
    <Stack spacing={2.25}>
      {service.form_fields.map((field) => {
        const common = {
          label: field.label,
          required: field.is_required,
          helperText: field.help_text || undefined,
          value: values[field.id] ?? "",
          onChange: (event: React.ChangeEvent<HTMLInputElement>) => set(field.id, event.target.value),
          fullWidth: true,
        };
        if (field.field_type === "LIST") {
          return (
            <TextField key={field.id} select {...common}>
              {field.options.map((option) => (
                <MenuItem key={option} value={option}>
                  {option}
                </MenuItem>
              ))}
            </TextField>
          );
        }
        return (
          <TextField
            key={field.id}
            type={field.field_type === "NUMBER" ? "number" : field.field_type === "DATE" ? "date" : "text"}
            slotProps={field.field_type === "DATE" ? { inputLabel: { shrink: true } } : undefined}
            {...common}
          />
        );
      })}
      {service.required_attachments.map((attachment) => (
        <Box
          key={attachment.id}
          sx={{ border: 1, borderStyle: "dashed", borderColor: "divider", borderRadius: 1.5, p: 2 }}
        >
          <Typography fontWeight={600}>
            {attachment.name}
            {attachment.is_required && " *"}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            {[
              attachment.description,
              attachment.allowed_types.join(", "),
              t("builder.upToSize", { size: attachment.max_size_mb }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </Typography>
          <Button size="small" variant="outlined" startIcon={<UploadFileRounded />} disabled>
            {t("builder.chooseFile")}
          </Button>
        </Box>
      ))}
    </Stack>
  );
}
