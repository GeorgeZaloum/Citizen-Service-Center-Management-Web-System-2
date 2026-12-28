import AddRounded from "@mui/icons-material/AddOutlined";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineOutlined";
import UploadFileRounded from "@mui/icons-material/UploadFileOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import MenuItem from "@mui/material/MenuItem";
import Skeleton from "@mui/material/Skeleton";
import Button from "@mui/material/Button";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import IconButton from "@mui/material/IconButton";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { RequiredDocument, ServiceRequestDetail } from "@/api/contracts";
import { toApiError } from "@/api/errors";
import { FormDialog } from "@/components/common/FormDialog";
import {
  useAssignableEmployees,
  useCompleteRequest,
  useReassignRequest,
  useRejectRequest,
  useRequestDocuments,
} from "@/features/requests/hooks";
import { errorMessage, fieldErrorMessages } from "@/lib/error-messages";
import { toast } from "@/lib/toast";

const MAX_RESULT_BYTES = 10 * 1024 * 1024;
const MIN_REJECTION_REASON = 10;

/** A refused decision (4b, 4c): the general message; field messages stay under their fields. */
function reportError(error: unknown, setErrors: (errors: Record<string, string>) => void) {
  const apiError = toApiError(error);
  const fields = fieldErrorMessages(apiError);
  setErrors(fields);
  if (!Object.keys(fields).length || apiError.code !== "validation_error")
    toast.error(errorMessage(apiError));
}

// ---------------------------------------------------------------------- UC-47
export function ReassignDialog({
  request,
  open,
  onClose,
}: {
  request: ServiceRequestDetail;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("notifications");
  const employees = useAssignableEmployees(request.id, open);
  const mutation = useReassignRequest(request.id);
  const [employeeId, setEmployeeId] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setEmployeeId("");
    setReason("");
    setErrors({});
  }, [open]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const problems: Record<string, string> = {};
    if (!employeeId) problems.employee_id = t("assign.employeeRequired");
    if (!reason.trim()) problems.reason = t("assign.reasonRequired");
    setErrors(problems);
    if (Object.keys(problems).length) return;
    mutation.mutate(
      { employee_id: Number(employeeId), reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(t("assign.reassigned"));
          onClose();
        },
        onError: (error) => {
          reportError(error, setErrors);
          void employees.refetch();
        },
      },
    );
  };

  const none = employees.data?.length === 0;
  return (
    <FormDialog
      open={open}
      title={t("assign.reassignTitle")}
      submitLabel={t("assign.confirm")}
      loading={mutation.isPending}
      onSubmit={submit}
      onClose={onClose}
      actions={none ? <Button onClick={onClose}>{t("close")}</Button> : undefined}
    >
      <Stack spacing={2.5}>
        <Typography color="text.secondary">
          {request.assigned_to
            ? t("assign.current", { name: request.assigned_to.full_name })
            : t("assign.currentNone")}
        </Typography>
        {employees.isPending ? (
          <Skeleton height={56} />
        ) : none ? (
          <Alert severity="info">{t("assign.noEmployees")}</Alert>
        ) : (
          <>
            <TextField
              select
              label={t("assign.chooseEmployee")}
              value={employeeId}
              onChange={(event) => setEmployeeId(event.target.value)}
              error={!!errors.employee_id}
              helperText={errors.employee_id}
              required
              fullWidth
            >
              {employees.data?.map((employee) => (
                <MenuItem key={employee.id} value={String(employee.id)}>
                  {t("assign.openCount", { name: employee.full_name, count: employee.open_requests })}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label={t("assign.reason")}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              error={!!errors.reason}
              helperText={errors.reason}
              required
              multiline
              minRows={2}
              fullWidth
            />
          </>
        )}
      </Stack>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------- UC-30
export function RequestDocumentsDialog({
  request,
  open,
  onClose,
}: {
  request: ServiceRequestDetail;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("services");
  const mutation = useRequestDocuments(request.id);
  const [items, setItems] = useState<RequiredDocument[]>([{ name: "", description: "" }]);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setItems([{ name: "", description: "" }]);
    setReason("");
    setErrors({});
  }, [open]);

  const setItem = (index: number, changes: Partial<RequiredDocument>) =>
    setItems((current) =>
      current.map((item, position) => (position === index ? { ...item, ...changes } : item)),
    );

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const filled = items
      .map((item) => ({ name: item.name.trim(), description: item.description.trim() }))
      .filter((item) => item.name);
    const local: Record<string, string> = {};
    if (!filled.length) local.items = t("requests.documentName");
    if (!reason.trim()) local.reason = t("requests.documentsReason");
    if (Object.keys(local).length) {
      setErrors(Object.fromEntries(Object.keys(local).map((key) => [key, t("serviceForm.required")])));
      return;
    }
    mutation.mutate(
      { items: filled, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(t("requests.documentsRequested"));
          onClose();
        },
        onError: (error) => reportError(error, setErrors),
      },
    );
  };

  return (
    <FormDialog
      open={open}
      title={t("requests.requestDocuments")}
      submitLabel={t("requests.requestDocuments")}
      loading={mutation.isPending}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <Alert severity="info" sx={{ mb: 2.5 }}>
        {t("requests.requestDocumentsHint")}
      </Alert>
      <Stack spacing={2}>
        {items.map((item, index) => (
          <Stack
            key={index}
            direction={{ xs: "column", sm: "row" }}
            spacing={1}
            alignItems={{ sm: "flex-start" }}
          >
            <TextField
              label={t("requests.documentName")}
              value={item.name}
              onChange={(event) => setItem(index, { name: event.target.value })}
              required={index === 0}
              error={index === 0 && !!errors.items}
              autoFocus={index === 0}
              sx={{ flex: 1 }}
            />
            <TextField
              label={t("requests.documentDescription")}
              value={item.description}
              onChange={(event) => setItem(index, { description: event.target.value })}
              sx={{ flex: 1 }}
            />
            {items.length > 1 && (
              <IconButton
                aria-label={t("requests.removeDocument")}
                onClick={() => setItems((current) => current.filter((_, position) => position !== index))}
                sx={{ mt: { sm: 1 } }}
              >
                <DeleteOutlineRounded />
              </IconButton>
            )}
          </Stack>
        ))}
        {errors.items && <FormHelperText error>{errors.items}</FormHelperText>}
        <Box>
          <Button
            startIcon={<AddRounded />}
            onClick={() => setItems((current) => [...current, { name: "", description: "" }])}
          >
            {t("requests.addDocument")}
          </Button>
        </Box>
        <TextField
          label={t("requests.documentsReason")}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          error={!!errors.reason}
          helperText={errors.reason}
          required
          multiline
          minRows={3}
        />
      </Stack>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------- UC-31
export function RejectDialog({
  request,
  open,
  onClose,
}: {
  request: ServiceRequestDetail;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("services");
  const mutation = useRejectRequest(request.id);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setReason("");
    setErrors({});
  }, [open]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (reason.trim().length < MIN_REJECTION_REASON) {
      setErrors({ reason: t("requests.rejectReasonShort") });
      return;
    }
    mutation.mutate(reason.trim(), {
      onSuccess: () => {
        toast.success(t("requests.rejected"));
        onClose();
      },
      onError: (error) => reportError(error, setErrors),
    });
  };

  return (
    <FormDialog
      open={open}
      title={t("requests.reject")}
      submitLabel={t("requests.reject")}
      submitColor="error"
      loading={mutation.isPending}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <Alert severity="warning" sx={{ mb: 2.5 }}>
        {t("requests.rejectHint")}
      </Alert>
      <TextField
        label={t("requests.rejectReason")}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        error={!!errors.reason}
        helperText={errors.reason ?? t("requests.rejectReasonHint")}
        required
        fullWidth
        multiline
        minRows={3}
        autoFocus
      />
    </FormDialog>
  );
}

// ---------------------------------------------------------------------- UC-32
export function CompleteDialog({
  request,
  open,
  onClose,
}: {
  request: ServiceRequestDetail;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("services");
  const mutation = useCompleteRequest(request.id);
  const [mode, setMode] = useState<"document" | "appointment">("document");
  const [file, setFile] = useState<File | null>(null);
  const [appointment, setAppointment] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setMode("document");
    setFile(null);
    setAppointment("");
    setNotes("");
    setErrors({});
  }, [open]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mode === "document") {
      if (!file) return setErrors({ result_document: t("requests.fileRequired") });
      if (file.type && file.type !== "application/pdf")
        return setErrors({ result_document: t("requests.fileNotPdf") });
      if (file.size > MAX_RESULT_BYTES) return setErrors({ result_document: t("requests.fileTooLarge") });
    } else if (!appointment) {
      return setErrors({ appointment_at: t("requests.appointmentRequired") });
    }
    const input =
      mode === "document" && file
        ? { result_document: file, appointment_notes: notes.trim() }
        : { appointment_at: new Date(appointment).toISOString(), appointment_notes: notes.trim() };
    mutation.mutate(input, {
      onSuccess: () => {
        toast.success(t("requests.completed"));
        onClose();
      },
      onError: (error) => reportError(error, setErrors),
    });
  };

  return (
    <FormDialog
      open={open}
      title={t("requests.complete")}
      submitLabel={t("requests.complete")}
      loading={mutation.isPending}
      onSubmit={onSubmit}
      onClose={onClose}
    >
      <Alert severity="info" sx={{ mb: 2 }}>
        {t("requests.completeHint")}
      </Alert>
      <RadioGroup
        value={mode}
        onChange={(event) => {
          setMode(event.target.value as "document" | "appointment");
          setErrors({});
        }}
        sx={{ mb: 2 }}
      >
        <FormControlLabel value="document" control={<Radio />} label={t("requests.completeWithDocument")} />
        <FormControlLabel
          value="appointment"
          control={<Radio />}
          label={t("requests.completeWithAppointment")}
        />
      </RadioGroup>
      <Stack spacing={2}>
        {mode === "document" ? (
          <Box>
            <Button component="label" variant="outlined" startIcon={<UploadFileRounded />}>
              {t("requests.chooseFile")}
              <input
                hidden
                type="file"
                accept="application/pdf,.pdf"
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null);
                  setErrors({});
                }}
              />
            </Button>
            <Typography
              variant="body2"
              sx={{ mt: 1 }}
              color={errors.result_document ? "error" : "text.secondary"}
            >
              {errors.result_document ?? (file ? file.name : t("requests.fileHint"))}
            </Typography>
          </Box>
        ) : (
          <TextField
            type="datetime-local"
            label={t("requests.appointmentAt")}
            value={appointment}
            onChange={(event) => setAppointment(event.target.value)}
            error={!!errors.appointment_at}
            helperText={errors.appointment_at ?? t("requests.appointmentHint")}
            required
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { dir: "ltr" } }}
          />
        )}
        <TextField
          label={t("requests.appointmentNotes")}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          error={!!errors.appointment_notes}
          helperText={errors.appointment_notes}
        />
      </Stack>
    </FormDialog>
  );
}
