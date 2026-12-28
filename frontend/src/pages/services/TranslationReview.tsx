import FactCheckRounded from "@mui/icons-material/FactCheckOutlined";
import TranslateRounded from "@mui/icons-material/TranslateOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { ServiceDetail, TranslationStatus } from "@/api/contracts";
import { FormDialog } from "@/components/common/FormDialog";
import { previewTranslation } from "@/features/services/api";
import { useUpdateAttachment, useUpdateField, useUpdateService } from "@/features/services/hooks";
import { errorMessage } from "@/lib/error-messages";
import { toast } from "@/lib/toast";

const STATUS_COLOR: Record<TranslationStatus, "warning" | "success" | "error"> = {
  MACHINE: "warning",
  REVIEWED: "success",
  FAILED: "error",
};

/** One Arabic text and its English, side by side. */
interface Row {
  key: string;
  label: string;
  arabic: string;
  english: string;
  multiline?: boolean;
}

function rowsOf(service: ServiceDetail, t: (key: string) => string): Row[] {
  const rows: Row[] = [
    { key: "name_en", label: t("translation.nameEn"), arabic: service.name, english: service.name_en ?? "" },
    {
      key: "description_en",
      label: t("translation.descriptionEn"),
      arabic: service.description,
      english: service.description_en ?? "",
      multiline: true,
    },
  ];
  for (const field of service.form_fields) {
    rows.push({
      key: `field.${field.id}.label_en`,
      label: t("translation.labelEn"),
      arabic: field.label,
      english: field.label_en ?? "",
    });
    if (field.help_text)
      rows.push({
        key: `field.${field.id}.help_text_en`,
        label: t("translation.helpEn"),
        arabic: field.help_text,
        english: field.help_text_en ?? "",
      });
    const options = (field.options as string[] | undefined) ?? [];
    if (options.length)
      rows.push({
        key: `field.${field.id}.options_en`,
        label: t("translation.optionsEn"),
        arabic: options.join("\n"),
        english: ((field.options_en as string[] | undefined) ?? []).join("\n"),
        multiline: true,
      });
  }
  for (const attachment of service.required_attachments) {
    rows.push({
      key: `attachment.${attachment.id}.name_en`,
      label: t("translation.attachmentNameEn"),
      arabic: attachment.name,
      english: attachment.name_en ?? "",
    });
    if (attachment.description)
      rows.push({
        key: `attachment.${attachment.id}.description_en`,
        label: t("translation.attachmentDescriptionEn"),
        arabic: attachment.description,
        english: attachment.description_en ?? "",
      });
  }
  return rows;
}

/**
 * The service's English (machine-translated when the Arabic was written): its state, and for the
 * manager the review that publishing needs (apps/translation, 2026-12-10).
 */
export function TranslationSection({ service, editable }: { service: ServiceDetail; editable: boolean }) {
  const { t } = useTranslation("services");
  const [open, setOpen] = useState(false);
  const status = (service.translation_status ?? "MACHINE") as TranslationStatus;
  return (
    <Card>
      <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} justifyContent="space-between">
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
              <Typography variant="h6" component="h2">
                {t("translation.title")}
              </Typography>
              <Chip size="small" color={STATUS_COLOR[status]} label={t(`translation.status.${status}`)} />
            </Stack>
            <Typography variant="body2" color="text.secondary">
              {t("translation.hint")}
            </Typography>
            <Typography dir="ltr" sx={{ mt: 1.5, fontWeight: 600, textAlign: "start" }}>
              {service.name_en || "—"}
            </Typography>
            <Typography
              dir="ltr"
              variant="body2"
              color="text.secondary"
              sx={{ textAlign: "start", whiteSpace: "pre-line" }}
            >
              {service.description_en}
            </Typography>
          </Box>
          {editable && (
            <Box sx={{ flexShrink: 0 }}>
              <Button
                variant={status === "REVIEWED" ? "outlined" : "contained"}
                startIcon={<FactCheckRounded />}
                onClick={() => setOpen(true)}
              >
                {t("translation.open")}
              </Button>
            </Box>
          )}
        </Stack>
      </CardContent>
      {open && <TranslationReviewDialog service={service} onClose={() => setOpen(false)} />}
    </Card>
  );
}

function TranslationReviewDialog({ service, onClose }: { service: ServiceDetail; onClose: () => void }) {
  const { t } = useTranslation("services");
  const initial = rowsOf(service, t);
  const [english, setEnglish] = useState<Record<string, string>>(
    Object.fromEntries(initial.map((row) => [row.key, row.english])),
  );
  const [reviewed, setReviewed] = useState(true);
  const [suggesting, setSuggesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const updateService = useUpdateService(service.id);
  const updateField = useUpdateField(service.id);
  const updateAttachment = useUpdateAttachment(service.id);
  const missing = initial.filter((row) => !english[row.key]?.trim());

  /** The engine fills the empty ones only: what the manager already wrote is kept. */
  const suggest = async () => {
    setSuggesting(true);
    try {
      const empty = initial.filter((row) => !english[row.key]?.trim());
      const texts = empty.flatMap((row) =>
        row.key.endsWith("options_en") ? row.arabic.split("\n") : [row.arabic],
      );
      const { translations } = await previewTranslation(texts);
      let index = 0;
      const next = { ...english };
      for (const row of empty) {
        const count = row.key.endsWith("options_en") ? row.arabic.split("\n").length : 1;
        next[row.key] = translations.slice(index, index + count).join("\n");
        index += count;
      }
      setEnglish(next);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSuggesting(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (reviewed && missing.length) {
      toast.error(t("translation.missing"));
      return;
    }
    setSaving(true);
    try {
      // Fields and attachments first: only their English changes, so the service stays as reviewed below.
      for (const row of initial) {
        const value = (english[row.key] ?? "").trim();
        if (value === row.english.trim()) continue;
        const [kind, id, key] = row.key.split(".");
        if (kind === "field") {
          const input =
            key === "options_en"
              ? { options_en: value.split("\n").map((option) => option.trim()) }
              : { [key]: value };
          await updateField.mutateAsync({ fieldId: Number(id), input });
        } else if (kind === "attachment") {
          await updateAttachment.mutateAsync({ attachmentId: Number(id), input: { [key]: value } });
        }
      }
      await updateService.mutateAsync({
        name_en: (english.name_en ?? "").trim(),
        description_en: (english.description_en ?? "").trim(),
        ...(reviewed ? { translation_reviewed: true } : {}),
      });
      toast.success(reviewed ? t("translation.reviewed") : t("stampAdmin.updated"));
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog
      open
      title={t("translation.dialogTitle")}
      submitLabel={reviewed ? t("translation.save") : t("translation.saveOnly")}
      loading={saving}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
      maxWidth="md"
    >
      <Stack spacing={2}>
        <Alert severity="info">{t("translation.hint")}</Alert>
        <Box>
          <Button
            startIcon={suggesting ? <CircularProgress size={16} /> : <TranslateRounded />}
            disabled={suggesting || !missing.length}
            onClick={() => void suggest()}
          >
            {suggesting ? t("translation.suggesting") : t("translation.suggest")}
          </Button>
        </Box>
        {initial.map((row, index) => (
          <Box key={row.key}>
            {index > 0 && /^(field\.\d+\.label_en|attachment\.\d+\.name_en)$/.test(row.key) && (
              <Divider sx={{ mb: 2 }} />
            )}
            <Box
              sx={{
                display: "grid",
                gap: 1.5,
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                alignItems: "start",
              }}
            >
              <Box sx={{ p: 1.25, borderRadius: 0.8, bgcolor: "action.hover" }}>
                <Typography dir="rtl" sx={{ whiteSpace: "pre-line", textAlign: "right" }}>
                  {row.arabic}
                </Typography>
              </Box>
              <TextField
                size="small"
                label={row.label}
                value={english[row.key] ?? ""}
                onChange={(event) => setEnglish((current) => ({ ...current, [row.key]: event.target.value }))}
                multiline={row.multiline}
                minRows={row.multiline ? 2 : undefined}
                error={reviewed && !english[row.key]?.trim()}
                slotProps={{ htmlInput: { dir: "ltr" } }}
              />
            </Box>
          </Box>
        ))}
        <Box>
          <FormControlLabel
            control={<Checkbox checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} />}
            label={t("translation.review")}
          />
          <Typography variant="body2" color="text.secondary">
            {t("translation.reviewHint")}
          </Typography>
        </Box>
      </Stack>
    </FormDialog>
  );
}
