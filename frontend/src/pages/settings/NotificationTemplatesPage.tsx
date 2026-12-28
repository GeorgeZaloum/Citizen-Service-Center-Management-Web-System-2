import AddRounded from "@mui/icons-material/AddOutlined";
import EditNoteRounded from "@mui/icons-material/EditNoteOutlined";
import MailOutlineRounded from "@mui/icons-material/MailOutlineOutlined";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { NotificationTemplate } from "@/api/contracts";
import { toApiError } from "@/api/errors";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ErrorState } from "@/components/common/ErrorState";
import { PageHeader } from "@/components/common/PageHeader";
import { useRestoreTemplate, useTemplates, useUpdateTemplate } from "@/features/notifications/hooks";
import { errorMessage, fieldErrorMessages } from "@/lib/error-messages";
import { toast } from "@/lib/toast";
import { joinList } from "@/lib/format";
import { EagleLoader } from "@/components/eagle/EagleLoader";

const PLACEHOLDER = /\{(\w*)\}/g;

/** Like TemplateService.fill: only exact placeholders are replaced, unknown ones stay as written. */
const fill = (text: string, values: Record<string, string>) =>
  text.replace(PLACEHOLDER, (whole, name: string) => values[name] ?? whole);

const unknownIn = (text: string, allowed: string[]) =>
  [...text.matchAll(PLACEHOLDER)].map((match) => match[1]).filter((name) => !allowed.includes(name));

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
        <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
          <EagleLoader size={88} />
        </Box>
      ) : (
        <Stack spacing={3}>
          <Alert severity="info" icon={<EditNoteRounded />}>
            <AlertTitle>{t("templates.howTitle")}</AlertTitle>
            <Box component="ol" sx={{ m: 0, ps: 2.5, "& li": { mb: 0.25 } }}>
              <li>{t("templates.how1")}</li>
              <li>{t("templates.how2")}</li>
              <li>{t("templates.how3")}</li>
            </Box>
          </Alert>
          <Box
            sx={{
              display: "grid",
              gap: 3,
              alignItems: "start",
              gridTemplateColumns: { xs: "1fr", lg: "260px minmax(0, 1fr)" },
            }}
          >
            <Card component="nav" aria-label={t("templates.event")}>
              <List dense disablePadding>
                {templates.data.map((row) => (
                  <ListItemButton
                    key={row.event}
                    selected={row.event === selected.event}
                    onClick={() => setEvent(row.event)}
                    sx={{ py: 1.25 }}
                  >
                    <ListItemText primary={t(`events.${row.event}`)} />
                    {!row.is_default && (
                      <Chip size="small" color="primary" variant="outlined" label={t("templates.edited")} />
                    )}
                  </ListItemButton>
                ))}
              </List>
            </Card>
            <TemplateEditor key={selected.event} template={selected} />
          </Box>
        </Stack>
      )}
    </>
  );
}

type Field = "subject" | "body";

function TemplateEditor({ template }: { template: NotificationTemplate }) {
  const { t } = useTranslation("notifications");
  const update = useUpdateTemplate(template.event);
  const restore = useRestoreTemplate(template.event);
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmRestore, setConfirmRestore] = useState(false);
  const inputs = useRef<Record<Field, HTMLInputElement | HTMLTextAreaElement | null>>({
    subject: null,
    body: null,
  });
  const lastField = useRef<Field>("body");

  useEffect(() => {
    setSubject(template.subject);
    setBody(template.body);
  }, [template.subject, template.body]);

  const allowed = template.allowed_placeholders;
  const samples = template.sample_values ?? {};
  const dirty = subject !== template.subject || body !== template.body;
  const unknown = [...new Set([...unknownIn(subject, allowed), ...unknownIn(body, allowed)])];
  const info = { when: t(`eventInfo.${template.event}.when`), to: t(`eventInfo.${template.event}.to`) };

  /** Puts `{name}` where the cursor stands in the field used last (the body by default). */
  const insert = (name: string) => {
    const field = lastField.current;
    const element = inputs.current[field];
    const current = field === "subject" ? subject : body;
    const start = element?.selectionStart ?? current.length;
    const end = element?.selectionEnd ?? current.length;
    const code = `{${name}}`;
    const next = current.slice(0, start) + code + current.slice(end);
    (field === "subject" ? setSubject : setBody)(next);
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + code.length, start + code.length);
    });
  };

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
    <Stack spacing={3}>
      <Card>
        <CardContent component="form" noValidate onSubmit={save} sx={{ p: { xs: 2.5, md: 3 } }}>
          <Stack spacing={2.5}>
            <Box>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap", mb: 1 }}>
                <Typography variant="h6" component="h2">
                  {t(`events.${template.event}`)}
                </Typography>
                <Chip
                  size="small"
                  variant="outlined"
                  color={template.is_default ? "default" : "primary"}
                  label={template.is_default ? t("templates.default") : t("templates.edited")}
                />
                {dirty && <Chip size="small" color="warning" label={t("templates.unsaved")} />}
              </Stack>
              <Typography variant="body2" color="text.secondary">
                <b>{t("templates.whenLabel")}</b> {info.when}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                <b>{t("templates.toLabel")}</b> {info.to}
              </Typography>
            </Box>
            <Box>
              <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>
                {t("templates.insertTitle")}
              </Typography>
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                {allowed.map((name) => (
                  <Tooltip key={name} describeChild title={t("templates.insertHint", { code: `{${name}}` })}>
                    <Chip
                      icon={<AddRounded />}
                      label={t(`placeholders.${name}`)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => insert(name)}
                      color="primary"
                      variant="outlined"
                      clickable
                    />
                  </Tooltip>
                ))}
              </Box>
            </Box>
            <TextField
              label={t("templates.subject")}
              value={subject}
              onChange={(change) => setSubject(change.target.value)}
              onFocus={() => (lastField.current = "subject")}
              inputRef={(element: HTMLInputElement | null) => (inputs.current.subject = element)}
              error={!!errors.subject}
              helperText={errors.subject}
              required
              fullWidth
            />
            <TextField
              label={t("templates.body")}
              value={body}
              onChange={(change) => setBody(change.target.value)}
              onFocus={() => (lastField.current = "body")}
              inputRef={(element: HTMLTextAreaElement | null) => (inputs.current.body = element)}
              error={!!errors.body}
              helperText={errors.body}
              required
              multiline
              minRows={7}
              fullWidth
            />
            {unknown.length > 0 && (
              <Alert severity="warning">{t("templates.unknown", { names: joinList(unknown) })}</Alert>
            )}
            <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end", flexWrap: "wrap" }}>
              {dirty && (
                <Button
                  color="inherit"
                  onClick={() => {
                    setSubject(template.subject);
                    setBody(template.body);
                    setErrors({});
                  }}
                >
                  {t("templates.discard")}
                </Button>
              )}
              <Button
                variant="text"
                disabled={template.is_default || restore.isPending}
                onClick={() => setConfirmRestore(true)}
              >
                {t("templates.restore")}
              </Button>
              <Button
                type="submit"
                variant="contained"
                disabled={update.isPending || !dirty || unknown.length > 0}
              >
                {t("templates.save")}
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
      <Card component="section" aria-label={t("templates.preview")}>
        <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <MailOutlineRounded color="primary" />
            <Typography variant="h6" component="h2">
              {t("templates.preview")}
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
            {t("templates.previewNote")}
          </Typography>
          <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1, overflow: "hidden" }}>
            <Box sx={{ px: 2, py: 1.25, bgcolor: "action.hover", display: "grid", gap: 0.25 }}>
              <Typography variant="body2">
                <Box component="span" sx={{ color: "text.secondary" }}>
                  {t("templates.from")}:
                </Box>{" "}
                {t("templates.fromValue")}
              </Typography>
              <Typography variant="body2">
                <Box component="span" sx={{ color: "text.secondary" }}>
                  {t("templates.to")}:
                </Box>{" "}
                {info.to}
              </Typography>
              <Typography variant="body2">
                <Box component="span" sx={{ color: "text.secondary" }}>
                  {t("templates.subjectLine")}:
                </Box>{" "}
                <b>{fill(subject, samples)}</b>
              </Typography>
            </Box>
            <Divider />
            <Typography sx={{ whiteSpace: "pre-line", p: 2, minHeight: 120 }}>
              {fill(body, samples)}
            </Typography>
          </Box>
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
    </Stack>
  );
}
