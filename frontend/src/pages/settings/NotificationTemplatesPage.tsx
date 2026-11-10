import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { NotificationTemplate } from "@/api/contracts";
import { toApiError } from "@/api/errors";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ErrorState } from "@/components/common/ErrorState";
import { PageHeader } from "@/components/common/PageHeader";
import { useRestoreTemplate, useTemplates, useUpdateTemplate } from "@/features/notifications/hooks";
import { errorMessage, fieldErrorMessages } from "@/lib/error-messages";
import { toast } from "@/lib/toast";

/** UC-54 Edit Notification Templates: the emails sent from now on; those already sent do not change. */
export default function NotificationTemplatesPage() {
  const { t } = useTranslation("notifications");
  const templates = useTemplates();
  const [event, setEvent] = useState("");
  const selected = templates.data?.find((row) => row.event === event) ?? templates.data?.[0];

  return (
    <>
      <PageHeader title={t("templates.title")} description={t("templates.subtitle")} />
      {templates.isError ? (
        <ErrorState error={templates.error} onRetry={() => void templates.refetch()} />
      ) : !selected || !templates.data ? (
        <Box role="status" sx={{ py: 10, display: "grid", placeItems: "center" }}>
          <CircularProgress size={32} />
        </Box>
      ) : (
        <Stack spacing={3}>
          <TextField
            select
            label={t("templates.event")}
            value={selected.event}
            onChange={(change) => setEvent(change.target.value)}
            sx={{ maxWidth: 420 }}
          >
            {templates.data.map((row) => (
              <MenuItem key={row.event} value={row.event}>
                {t(`events.${row.event}`)}
              </MenuItem>
            ))}
          </TextField>
          <TemplateEditor key={selected.event} template={selected} />
        </Stack>
      )}
    </>
  );
}

function TemplateEditor({ template }: { template: NotificationTemplate }) {
  const { t } = useTranslation("notifications");
  const update = useUpdateTemplate(template.event);
  const restore = useRestoreTemplate(template.event);
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmRestore, setConfirmRestore] = useState(false);

  useEffect(() => {
    setSubject(template.subject);
    setBody(template.body);
  }, [template.subject, template.body]);

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors({});
    update.mutate(
      { subject, body },
      {
        onSuccess: () => toast.success(t("templates.saved")),
        onError: (failure) => {
          const fields = fieldErrorMessages(toApiError(failure));
          setErrors(fields);
          if (!Object.keys(fields).length) toast.error(errorMessage(failure));
        },
      },
    );
  };

  return (
    <Box
      sx={{
        display: "grid",
        gap: 3,
        gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 3fr) minmax(0, 2fr)" },
      }}
    >
      <Card>
        <CardContent component="form" noValidate onSubmit={save} sx={{ p: { xs: 2.5, md: 3 } }}>
          <Stack spacing={2.5}>
            <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
              <Typography variant="body2" color="text.secondary">
                {t("templates.placeholders")}
              </Typography>
              {template.allowed_placeholders.map((name) => (
                <Chip
                  key={name}
                  size="small"
                  dir="ltr"
                  label={`{${name}}`}
                  title={t(`placeholders.${name}`)}
                />
              ))}
            </Box>
            <TextField
              label={t("templates.subject")}
              value={subject}
              onChange={(change) => setSubject(change.target.value)}
              error={!!errors.subject}
              helperText={errors.subject}
              required
              fullWidth
            />
            <TextField
              label={t("templates.body")}
              value={body}
              onChange={(change) => setBody(change.target.value)}
              error={!!errors.body}
              helperText={errors.body}
              required
              multiline
              minRows={7}
              fullWidth
            />
            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button
                variant="text"
                disabled={template.is_default || restore.isPending}
                onClick={() => setConfirmRestore(true)}
              >
                {t("templates.restore")}
              </Button>
              <Button type="submit" variant="contained" disabled={update.isPending}>
                {t("templates.save")}
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
      <Card>
        <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
          <Typography variant="h6" component="h2">
            {t("templates.preview")}
          </Typography>
          <Alert severity="info" sx={{ my: 1.5 }}>
            {t("templates.previewNote")}
          </Alert>
          <Typography fontWeight={700}>{template.preview.subject}</Typography>
          <Typography sx={{ whiteSpace: "pre-line", mt: 1 }}>{template.preview.body}</Typography>
        </CardContent>
      </Card>
      <ConfirmDialog
        open={confirmRestore}
        title={t("templates.restoreTitle")}
        confirmLabel={t("templates.restore")}
        loading={restore.isPending}
        onClose={() => setConfirmRestore(false)}
        onConfirm={() =>
          restore.mutate(undefined, {
            onSuccess: () => {
              setConfirmRestore(false);
              toast.success(t("templates.restored"));
            },
            onError: (failure) => toast.error(errorMessage(failure)),
          })
        }
      >
        {t("templates.restoreBody")}
      </ConfirmDialog>
    </Box>
  );
}
