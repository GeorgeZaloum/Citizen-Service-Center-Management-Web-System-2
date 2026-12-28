import { zodResolver } from "@hookform/resolvers/zod";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormGroup from "@mui/material/FormGroup";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import type { FieldType, FileType, RequiredAttachment, ServiceDetail, ServiceField } from "@/api/contracts";
import { ErrorState } from "@/components/common/ErrorState";
import { FormDialog } from "@/components/common/FormDialog";
import { FormField } from "@/components/form/FormField";
import { ServiceFormPreview } from "@/components/services/ServiceFormPreview";
import { ServiceStamps } from "@/components/services/ServiceStamps";
import { costLabel, daysLabel } from "@/features/services/format";
import {
  useAddAttachment,
  useAddField,
  usePublishService,
  useServicePreview,
  useSetServiceStatus,
  useUpdateAttachment,
  useUpdateField,
  useUpdateService,
} from "@/features/services/hooks";
import { useServerErrors } from "@/hooks/use-server-errors";
import i18n from "@/i18n";
import { errorMessage } from "@/lib/error-messages";
import { optionalText, requiredText } from "@/lib/schemas";
import { toast } from "@/lib/toast";
import { toServiceRequest, useServiceInfoForm } from "@/features/services/service-form";
import { tx } from "@/lib/data-text";

import { ServiceInfoFields } from "./ServiceInfoForm";

const FIELD_TYPES: FieldType[] = ["TEXT", "NUMBER", "DATE", "LIST"];
const FILE_TYPES: FileType[] = ["PDF", "JPG", "PNG"];
const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ns: "services", ...options });

// ---------------------------------------------------------------------- UC-24 edit the service data
export function ServiceInfoDialog({
  service,
  open,
  onClose,
}: {
  service: ServiceDetail;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("services");
  const update = useUpdateService(service.id);
  const { form, onServerError } = useServiceInfoForm(service);

  useEffect(() => {
    if (open) form.reset();
  }, [open, form]);

  const onSubmit = form.handleSubmit((values) =>
    update.mutate(toServiceRequest(values), {
      onSuccess: () => {
        toast.success(t("builder.updated"));
        onClose();
      },
      onError: onServerError,
    }),
  );

  return (
    <FormDialog
      open={open}
      title={t("builder.editTitle")}
      loading={update.isPending}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      {service.status !== "DRAFT" && (
        <Alert severity="info" sx={{ mb: 2.5 }}>
          {t("builder.publishedEditNote")}
        </Alert>
      )}
      <ServiceInfoFields form={form} />
    </FormDialog>
  );
}

// ---------------------------------------------------------------------- UC-21 form fields
interface FieldValues {
  label: string;
  field_type: FieldType;
  is_required: boolean;
  help_text: string;
  options: string;
}
const FIELD_INPUTS = ["label", "field_type", "is_required", "help_text", "options"] as const;

const splitOptions = (text: string) =>
  text
    .split("\n")
    .map((option) => option.trim())
    .filter(Boolean);

export function FieldDialog({
  service,
  field,
  open,
  onClose,
}: {
  service: ServiceDetail;
  field: ServiceField | null;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("services");
  const add = useAddField(service.id);
  const update = useUpdateField(service.id);
  const pending = add.isPending || update.isPending;
  const schema = useMemo(
    () =>
      z
        .object({
          label: requiredText(150),
          field_type: z.enum(["TEXT", "NUMBER", "DATE", "LIST"]),
          is_required: z.boolean(),
          help_text: optionalText(300),
          options: z.string(),
        })
        .superRefine((values, context) => {
          const distinct = new Set(splitOptions(values.options).map((option) => option.toLowerCase()));
          if (values.field_type === "LIST" && distinct.size < 2) {
            context.addIssue({ code: "custom", path: ["options"], message: tr("builder.optionsHint") });
          }
        }),
    [],
  );
  const form = useForm<FieldValues>({ resolver: zodResolver(schema) });
  const onServerError = useServerErrors(form.setError, FIELD_INPUTS);
  const fieldType = useWatch({ control: form.control, name: "field_type" });

  useEffect(() => {
    if (!open) return;
    form.reset({
      label: field?.label ?? "",
      field_type: field?.field_type ?? "TEXT",
      is_required: field?.is_required ?? true,
      help_text: field?.help_text ?? "",
      options: (field?.options ?? []).join("\n"),
    });
  }, [open, field, form]);

  const onSubmit = form.handleSubmit((values) => {
    const input = {
      label: values.label.trim(),
      field_type: values.field_type,
      is_required: values.is_required,
      help_text: values.help_text.trim(),
      options: values.field_type === "LIST" ? splitOptions(values.options) : [],
    };
    const done = (message: string) => () => {
      toast.success(message);
      onClose();
    };
    if (field) {
      update.mutate(
        { fieldId: field.id, input },
        { onSuccess: done(t("builder.fieldUpdated")), onError: onServerError },
      );
    } else {
      add.mutate(input, { onSuccess: done(t("builder.fieldAdded")), onError: onServerError });
    }
  });

  return (
    <FormDialog
      open={open}
      title={t(field ? "builder.editField" : "builder.addField")}
      loading={pending}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <Stack spacing={2.25}>
        <FormField control={form.control} name="label" label={t("fields.label")} required autoFocus />
        <FormField control={form.control} name="field_type" label={t("fields.field_type")} select required>
          {FIELD_TYPES.map((type) => (
            <MenuItem key={type} value={type}>
              {t(`fieldType.${type}`)}
            </MenuItem>
          ))}
        </FormField>
        {fieldType === "LIST" && (
          <FormField
            control={form.control}
            name="options"
            label={t("fields.options")}
            helperText={t("builder.optionsHint")}
            multiline
            minRows={3}
            required
          />
        )}
        <FormField
          control={form.control}
          name="help_text"
          label={`${t("fields.help_text")} (${t("builder.optional")})`}
        />
        <Controller
          control={form.control}
          name="is_required"
          render={({ field: input }) => (
            <FormControlLabel
              control={
                <Checkbox
                  checked={!!input.value}
                  onChange={(event) => input.onChange(event.target.checked)}
                />
              }
              label={t("fields.is_required")}
            />
          )}
        />
      </Stack>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------- UC-22 required attachments
interface AttachmentValues {
  name: string;
  description: string;
  allowed_types: FileType[];
  max_size_mb: string;
  is_required: boolean;
}
const ATTACHMENT_INPUTS = ["name", "description", "allowed_types", "max_size_mb", "is_required"] as const;

export function AttachmentDialog({
  service,
  attachment,
  open,
  onClose,
}: {
  service: ServiceDetail;
  attachment: RequiredAttachment | null;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("services");
  const add = useAddAttachment(service.id);
  const update = useUpdateAttachment(service.id);
  const pending = add.isPending || update.isPending;
  const schema = useMemo(
    () =>
      z.object({
        name: requiredText(150),
        description: optionalText(300),
        allowed_types: z.array(z.enum(["PDF", "JPG", "PNG"])).min(1, tr("builder.typesRequired")),
        max_size_mb: z
          .string()
          .trim()
          .refine((value) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 10, {
            message: tr("serviceForm.range", { min: 1, max: 10 }),
          }),
        is_required: z.boolean(),
      }),
    [],
  );
  const form = useForm<AttachmentValues>({ resolver: zodResolver(schema) });
  const onServerError = useServerErrors(form.setError, ATTACHMENT_INPUTS);

  useEffect(() => {
    if (!open) return;
    form.reset({
      name: attachment?.name ?? "",
      description: attachment?.description ?? "",
      allowed_types: attachment?.allowed_types ?? ["PDF"],
      max_size_mb: String(attachment?.max_size_mb ?? 5),
      is_required: attachment?.is_required ?? true,
    });
  }, [open, attachment, form]);

  const onSubmit = form.handleSubmit((values) => {
    const input = {
      name: values.name.trim(),
      description: values.description.trim(),
      allowed_types: values.allowed_types,
      max_size_mb: Number(values.max_size_mb),
      is_required: values.is_required,
    };
    const done = (message: string) => () => {
      toast.success(message);
      onClose();
    };
    if (attachment) {
      update.mutate(
        { attachmentId: attachment.id, input },
        { onSuccess: done(t("builder.attachmentUpdated")), onError: onServerError },
      );
    } else {
      add.mutate(input, { onSuccess: done(t("builder.attachmentAdded")), onError: onServerError });
    }
  });

  return (
    <FormDialog
      open={open}
      title={t(attachment ? "builder.editAttachment" : "builder.addAttachment")}
      loading={pending}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <Stack spacing={2.25}>
        <FormField
          control={form.control}
          name="name"
          label={t("fields.attachment_name")}
          required
          autoFocus
        />
        <FormField
          control={form.control}
          name="description"
          label={`${t("fields.attachment_description")} (${t("builder.optional")})`}
        />
        <Controller
          control={form.control}
          name="allowed_types"
          render={({ field, fieldState }) => (
            <FormControl error={!!fieldState.error} component="fieldset">
              <FormLabel component="legend">{t("fields.allowed_types")}</FormLabel>
              <FormGroup row>
                {FILE_TYPES.map((type) => (
                  <FormControlLabel
                    key={type}
                    label={type}
                    control={
                      <Checkbox
                        checked={(field.value ?? []).includes(type)}
                        onChange={(event) =>
                          field.onChange(
                            event.target.checked
                              ? [...(field.value ?? []), type]
                              : (field.value ?? []).filter((value) => value !== type),
                          )
                        }
                      />
                    }
                  />
                ))}
              </FormGroup>
              {fieldState.error && <FormHelperText>{fieldState.error.message}</FormHelperText>}
            </FormControl>
          )}
        />
        <FormField
          control={form.control}
          name="max_size_mb"
          label={t("fields.max_size_mb")}
          helperText={t("builder.sizeHint")}
          required
          ltr
          slotProps={{ htmlInput: { inputMode: "numeric" } }}
        />
        <Controller
          control={form.control}
          name="is_required"
          render={({ field }) => (
            <FormControlLabel
              control={
                <Checkbox
                  checked={!!field.value}
                  onChange={(event) => field.onChange(event.target.checked)}
                />
              }
              label={t("fields.is_required")}
            />
          )}
        />
      </Stack>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------- UC-23 preview and publish
export function PreviewDialog({
  service,
  open,
  onClose,
}: {
  service: ServiceDetail;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("services");
  const preview = useServicePreview(service.id, open);
  const publish = usePublishService(service.id);
  const canPublish = service.actions.includes("PUBLISH");

  const onPublish = () =>
    publish.mutate(undefined, {
      onSuccess: () => {
        toast.success(t("builder.published"));
        onClose();
      },
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <Dialog
      open={open}
      onClose={publish.isPending ? undefined : onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="preview-title"
    >
      <DialogTitle id="preview-title">{t("builder.previewTitle")}</DialogTitle>
      <DialogContent dividers>
        {preview.isError ? (
          <ErrorState error={preview.error} onRetry={() => void preview.refetch()} />
        ) : !preview.data ? (
          <Box sx={{ py: 6, display: "grid", placeItems: "center" }}>
            <CircularProgress size={28} />
          </Box>
        ) : (
          <Stack spacing={2.5}>
            <Box>
              <Typography variant="h5" component="h2">
                {preview.data.name}
              </Typography>
              <Typography color="text.secondary" sx={{ mb: 1 }}>
                {tx(preview.data, "department_name")} · {daysLabel(t, preview.data.completion_days)} ·{" "}
                {costLabel(t, preview.data)}
              </Typography>
              <Typography>{preview.data.description}</Typography>
            </Box>
            <Alert severity="info">{t("builder.previewNote")}</Alert>
            {!preview.data.is_free && (
              <ServiceStamps stamps={preview.data.stamps} fee={preview.data.fee ?? 0} />
            )}
            <ServiceFormPreview service={preview.data} />
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
        <Button color="inherit" onClick={onClose} disabled={publish.isPending}>
          {t("builder.backToEditing")}
        </Button>
        {canPublish && (
          <Button variant="contained" onClick={onPublish} disabled={publish.isPending || !preview.data}>
            {t("builder.publish")}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

// ---------------------------------------------------------------------- UC-25 / UC-26 suspend and activate
export function ServiceStatusDialog({
  service,
  target,
  byAdmin,
  onClose,
}: {
  service: ServiceDetail;
  target: "SUSPENDED" | "ACTIVE" | null;
  byAdmin: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("services");
  const setStatus = useSetServiceStatus(service.id);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const suspending = target === "SUSPENDED";

  useEffect(() => {
    setReason("");
    setReasonError("");
  }, [target]);

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!target) return;
    if (suspending && byAdmin && !reason.trim()) {
      setReasonError(t("builder.reasonRequired"));
      return;
    }
    setStatus.mutate(
      { status: target, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(t(suspending ? "builder.suspended" : "builder.activated"));
          onClose();
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <FormDialog
      open={!!target}
      title={t(suspending ? "builder.suspendTitle" : "builder.activateTitle", { name: service.name })}
      submitLabel={t(suspending ? "builder.suspend" : "builder.activate")}
      submitColor={suspending ? "error" : "primary"}
      loading={setStatus.isPending}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <Typography sx={{ mb: suspending && byAdmin ? 2 : 0 }}>
        {suspending
          ? t("builder.suspendBody", { count: service.open_request_count })
          : t("builder.activateBody")}
      </Typography>
      {suspending && byAdmin && (
        <>
          <Alert severity="warning" sx={{ mb: 2 }}>
            {t("builder.adminSuspendBody")}
          </Alert>
          <TextField
            label={t("fields.reason")}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            error={!!reasonError}
            helperText={reasonError}
            required
            fullWidth
            multiline
            minRows={2}
            autoFocus
          />
        </>
      )}
    </FormDialog>
  );
}
