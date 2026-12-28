import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineOutlined";
import FactCheckRounded from "@mui/icons-material/FactCheckOutlined";
import SaveRounded from "@mui/icons-material/SaveOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import type { CitizenFormAnswer, CitizenRequestDetail, DraftAnswers } from "@/api/contracts";
import { ApiError } from "@/api/errors";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { PageHeader } from "@/components/common/PageHeader";
import { RequestStatusChip } from "@/components/services/StatusChips";
import { fetchMyAttachment } from "@/features/my-requests/api";
import {
  useDeleteDraft,
  useRemoveAttachment,
  useSaveDraft,
  useUploadAttachment,
} from "@/features/my-requests/hooks";
import { errorMessage, fieldErrorMessages, translateServerMessage } from "@/lib/error-messages";
import { toast } from "@/lib/toast";
import { tx, txOption } from "@/lib/data-text";

import { FileSlot, Section } from "./RequestParts";

const MAX_TEXT = 1000;

type Inputs = Record<string, string>;

const inputsOf = (answers: CitizenFormAnswer[]): Inputs =>
  Object.fromEntries(
    answers.map((answer) => [String(answer.field_id), answer.value === null ? "" : String(answer.value)]),
  );

/** The answer to send: empty removes it, a number field sends a number when it is one. */
function toAnswer(field: CitizenFormAnswer, input: string): DraftAnswers[string] {
  const value = input.trim();
  if (!value) return null;
  if (field.field_type === "NUMBER" && Number.isFinite(Number(value))) return Number(value);
  return value;
}

/** FR-REQ-01 in the browser, by field type; the server checks again on every save. */
function fieldProblem(field: CitizenFormAnswer, input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  switch (field.field_type) {
    case "TEXT":
      return value.length > MAX_TEXT ? "form.textTooLong" : null;
    case "NUMBER":
      return Number.isFinite(Number(value)) ? null : "form.notNumber";
    case "DATE":
      return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? null : "form.notDate";
    case "LIST":
      return field.options.includes(value) ? null : "form.notOption";
    default:
      return null;
  }
}

/** One field of the service form, drawn by its type from the draft's version. */
function DynamicField({
  field,
  value,
  error,
  onChange,
}: {
  field: CitizenFormAnswer;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation("requests");
  const common = {
    label: tx(field, "label"),
    required: field.is_required,
    value,
    error: !!error,
    helperText: error || tx(field, "help_text") || " ",
    fullWidth: true,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange(event.target.value),
  };
  switch (field.field_type) {
    case "LIST":
      return (
        <TextField select {...common}>
          <MenuItem value="">
            <em>{t("form.choose")}</em>
          </MenuItem>
          {field.options.map((option) => (
            <MenuItem key={option} value={option}>
              {txOption(field, option)}
            </MenuItem>
          ))}
        </TextField>
      );
    case "DATE":
      return (
        <TextField
          {...common}
          type="date"
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { dir: "ltr" } }}
        />
      );
    case "NUMBER":
      return (
        <TextField
          {...common}
          slotProps={{
            htmlInput: {
              inputMode: "decimal",
              dir: "ltr",
              style: { textAlign: document.documentElement.dir === "ltr" ? "left" : "right" },
            },
          }}
        />
      );
    default:
      return (
        <TextField {...common} multiline maxRows={6} slotProps={{ htmlInput: { maxLength: MAX_TEXT } }} />
      );
  }
}

/** FR-REQ-01, FR-REQ-02, FR-REQ-06: the citizen fills the form and uploads the documents into a draft. */
export function DraftForm({ request }: { request: CitizenRequestDetail }) {
  const { t } = useTranslation("requests");
  const { t: ts } = useTranslation("services");
  const navigate = useNavigate();
  const save = useSaveDraft(request.id);
  const upload = useUploadAttachment(request.id);
  const remove = useRemoveAttachment(request.id);
  const deleteDraft = useDeleteDraft(request.id);
  const saved = useMemo(() => inputsOf(request.form_answers), [request.form_answers]);
  const [inputs, setInputs] = useState<Inputs>(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [fileErrors, setFileErrors] = useState<Record<number, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  // A save (or a newer version after `service_version_changed`) brings new saved answers.
  useEffect(() => setInputs(saved), [saved]);

  const dirty = request.form_answers.some(
    (answer) => (inputs[String(answer.field_id)] ?? "") !== (saved[String(answer.field_id)] ?? ""),
  );
  const attachmentDate = (attachmentId: number | null) =>
    request.attachments.find((item) => item.id === attachmentId)?.uploaded_at ?? null;

  const saveAnswers = (onSaved?: () => void) => {
    const problems: Record<string, string> = {};
    for (const field of request.form_answers) {
      const problem = fieldProblem(field, inputs[String(field.field_id)] ?? "");
      if (problem) problems[String(field.field_id)] = t(problem);
    }
    setErrors(problems);
    if (Object.keys(problems).length) {
      toast.error(t("form.fixErrors"));
      return;
    }
    const answers: DraftAnswers = Object.fromEntries(
      request.form_answers.map((field) => [
        String(field.field_id),
        toAnswer(field, inputs[String(field.field_id)] ?? ""),
      ]),
    );
    save.mutate(answers, {
      onSuccess: () => {
        if (onSaved) onSaved();
        else toast.success(t("form.saved"));
      },
      onError: (failure) => {
        const nested = failure instanceof ApiError ? failure.details.form_data : undefined;
        if (nested && typeof nested === "object") {
          setErrors(
            Object.fromEntries(
              Object.entries(nested as Record<string, string[]>).map(([id, messages]) => [
                id,
                messages.map(translateServerMessage).join(" "),
              ]),
            ),
          );
        }
        toast.error(errorMessage(failure));
      },
    });
  };

  const uploadFile = (requirementId: number, file: File) =>
    upload.mutateAsync({ requirementId, file }).then(
      () => {
        setFileErrors((current) => ({ ...current, [requirementId]: "" }));
        toast.success(t("files.uploaded"));
      },
      (failure: unknown) => {
        const fields = failure instanceof ApiError ? fieldErrorMessages(failure) : {};
        setFileErrors((current) => ({ ...current, [requirementId]: fields.file ?? errorMessage(failure) }));
      },
    );

  return (
    <>
      <PageHeader
        title={t("form.title", { service: tx(request, "service_name") })}
        description={
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5, flexWrap: "wrap" }}>
            <RequestStatusChip status="DRAFT" />
            <Typography variant="body2" color="text.secondary">
              {tx(request, "department_name")} ·{" "}
              {ts("requests.versionNote", { version: request.service_version })}
            </Typography>
          </Stack>
        }
        breadcrumbs={[{ label: t("nav.myRequests"), to: "/citizen/requests" }, { label: t("draft") }]}
      />
      <Stack spacing={3} sx={{ maxWidth: 880 }}>
        <Alert severity="info">{t("form.draftNote")}</Alert>
        <Section title={t("form.answers")}>
          {request.form_answers.length ? (
            <Box
              component="form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                saveAnswers();
              }}
              sx={{ display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}
            >
              {request.form_answers.map((field) => (
                <Box
                  key={field.field_id}
                  sx={{ gridColumn: field.field_type === "TEXT" ? { md: "1 / -1" } : undefined }}
                >
                  <DynamicField
                    field={field}
                    value={inputs[String(field.field_id)] ?? ""}
                    error={errors[String(field.field_id)]}
                    onChange={(value) => setInputs((current) => ({ ...current, [field.field_id]: value }))}
                  />
                </Box>
              ))}
            </Box>
          ) : (
            <Typography color="text.secondary">{t("form.noFields")}</Typography>
          )}
        </Section>

        <Section title={t("form.documents")} hint={t("form.documentsHint")}>
          {request.required_attachments.length ? (
            <Stack spacing={1.5}>
              {request.required_attachments.map((requirement) => (
                <FileSlot
                  key={requirement.id}
                  name={tx(requirement)}
                  description={tx(requirement, "description")}
                  required={requirement.is_required}
                  allowedTypes={requirement.allowed_types}
                  maxSizeMb={requirement.max_size_mb}
                  uploadedAt={attachmentDate(requirement.attachment_id)}
                  onOpen={
                    requirement.attachment_id
                      ? () => fetchMyAttachment(request.id, requirement.attachment_id!)
                      : undefined
                  }
                  onUpload={(file) => uploadFile(requirement.id, file)}
                  onRemove={
                    requirement.attachment_id
                      ? () =>
                          remove.mutateAsync(requirement.attachment_id!).then(
                            () => toast.success(t("files.removed")),
                            (failure: unknown) => toast.error(errorMessage(failure)),
                          )
                      : undefined
                  }
                  error={fileErrors[requirement.id]}
                />
              ))}
            </Stack>
          ) : (
            <Typography color="text.secondary">{t("form.noDocuments")}</Typography>
          )}
        </Section>

        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          alignItems={{ sm: "center" }}
          sx={(theme) => ({
            position: "sticky",
            // Above the citizen's bottom navigation on a phone (it is fixed over the page's foot).
            bottom: { xs: theme.layout.bottomNavHeight, md: 0 },
            py: 2,
            bgcolor: "background.default",
            zIndex: 1,
          })}
        >
          <Button
            variant="contained"
            size="large"
            startIcon={<FactCheckRounded />}
            disabled={save.isPending}
            onClick={() =>
              dirty
                ? saveAnswers(() => navigate(`/citizen/requests/${request.id}/review`))
                : navigate(`/citizen/requests/${request.id}/review`)
            }
          >
            {t("form.review")}
          </Button>
          <Button
            variant="outlined"
            size="large"
            startIcon={<SaveRounded />}
            disabled={save.isPending || !dirty}
            onClick={() => saveAnswers()}
          >
            {save.isPending ? t("form.saving") : t("form.save")}
          </Button>
          {dirty && (
            <Typography variant="body2" color="warning.dark">
              {t("form.unsaved")}
            </Typography>
          )}
          <Box sx={{ flexGrow: 1 }} />
          <Button color="error" startIcon={<DeleteOutlineRounded />} onClick={() => setConfirmDelete(true)}>
            {t("form.delete")}
          </Button>
        </Stack>
      </Stack>

      <ConfirmDialog
        open={confirmDelete}
        title={t("form.deleteTitle")}
        tone="danger"
        confirmLabel={t("form.delete")}
        loading={deleteDraft.isPending}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() =>
          deleteDraft.mutate(undefined, {
            onSuccess: () => {
              toast.success(t("form.deleted"));
              navigate("/citizen/requests", { replace: true });
            },
            onError: (failure) => toast.error(errorMessage(failure)),
          })
        }
      >
        {t("form.deleteBody")}
      </ConfirmDialog>
    </>
  );
}
