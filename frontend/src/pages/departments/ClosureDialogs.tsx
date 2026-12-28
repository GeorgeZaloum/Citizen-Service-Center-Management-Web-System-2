import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { DepartmentDetail, NoticeInput, NoticeKind } from "@/api/contracts";
import { ApiError } from "@/api/errors";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { FormDialog } from "@/components/common/FormDialog";
import {
  cancelClosure,
  completeClosure,
  getClosurePreview,
  removeNotice,
  saveNotice,
  scheduleClosure,
  updateClosure,
} from "@/features/departments/api";
import { useActiveDepartments } from "@/features/departments/hooks";
import { tx } from "@/lib/data-text";
import { errorMessage, fieldErrorMessages } from "@/lib/error-messages";
import { formatDateTime } from "@/lib/format";
import { toast } from "@/lib/toast";

const KINDS: NoticeKind[] = ["MERGED", "MOVED", "MANUAL_ONLY", "MAINTENANCE", "CLOSED", "OTHER"];

/** The local date-time "2026-12-20T15:00" for an input of type datetime-local. */
const localInput = (iso: string | null | undefined) => {
  if (!iso) return "";
  const date = new Date(iso);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

function useRefresh(id: number) {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ["departments"] });
    void client.invalidateQueries({ queryKey: ["catalog"] });
    void client.invalidateQueries({ queryKey: ["departments", "detail", id] });
  };
}

/** The fields of the notice citizens read (shared by the closure and the notice dialogs). */
function NoticeFields({
  department,
  value,
  onChange,
  errors,
}: {
  department: DepartmentDetail;
  value: NoticeInput;
  onChange: (value: NoticeInput) => void;
  errors: Record<string, string>;
}) {
  const { t } = useTranslation("admin");
  const departments = useActiveDepartments();
  const set = (key: keyof NoticeInput) => (event: { target: { value: string } }) =>
    onChange({ ...value, [key]: event.target.value });
  return (
    <Stack spacing={2}>
      <TextField select label={t("closure.noticeKind")} value={value.kind} onChange={set("kind")}>
        {KINDS.map((kind) => (
          <MenuItem key={kind} value={kind}>
            {t(`closure.kinds.${kind}`)}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        label={t("closure.noticeTitle")}
        value={value.title}
        onChange={set("title")}
        required
        error={!!errors["notice.title"] || !!errors.title}
        helperText={errors["notice.title"] || errors.title}
      />
      <TextField
        label={t("closure.noticeMessage")}
        value={value.message}
        onChange={set("message")}
        required
        multiline
        minRows={3}
        error={!!errors["notice.message"] || !!errors.message}
        helperText={errors["notice.message"] || errors.message}
      />
      <TextField
        select
        label={t("closure.redirect")}
        value={value.redirect_department_id ?? ""}
        onChange={(event) =>
          onChange({
            ...value,
            redirect_department_id: event.target.value ? Number(event.target.value) : null,
          })
        }
      >
        <MenuItem value="">{t("closure.none")}</MenuItem>
        {(departments.data?.items ?? [])
          .filter((item) => item.id !== department.id)
          .map((item) => (
            <MenuItem key={item.id} value={item.id}>
              {tx(item)}
            </MenuItem>
          ))}
      </TextField>
      <TextField
        select
        label={t("closure.catalogMode")}
        value={value.catalog_mode}
        onChange={set("catalog_mode")}
      >
        <MenuItem value="GUIDE">{t("closure.modes.GUIDE")}</MenuItem>
        <MenuItem value="HIDDEN">{t("closure.modes.HIDDEN")}</MenuItem>
      </TextField>
    </Stack>
  );
}

const emptyNotice = (department: DepartmentDetail): NoticeInput => {
  const notice = department.notice as
    (NoticeInput & { redirect_department?: { id: number } | null }) | null | undefined;
  return {
    kind: notice?.kind ?? "CLOSED",
    title: notice?.title ?? "",
    message: notice?.message ?? "",
    redirect_department_id: notice?.redirect_department?.id ?? null,
    catalog_mode: notice?.catalog_mode ?? "GUIDE",
  };
};

/** SCHEDULE_CLOSURE: what will be touched, the deadline for the active requests, and the notice. */
export function ScheduleClosureDialog({
  department,
  onClose,
}: {
  department: DepartmentDetail;
  onClose: () => void;
}) {
  const { t } = useTranslation("admin");
  const refresh = useRefresh(department.id);
  const preview = useQuery({
    queryKey: ["departments", "closure-preview", department.id],
    queryFn: () => getClosurePreview(department.id),
  });
  const [deadline, setDeadline] = useState("");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<NoticeInput>(emptyNotice(department));
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    if (preview.data && !deadline) setDeadline(localInput(preview.data.suggested_deadline));
  }, [preview.data, deadline]);
  const save = useMutation({
    mutationFn: () =>
      scheduleClosure(department.id, {
        deadline: new Date(deadline).toISOString(),
        reason: reason.trim(),
        notice,
      }),
    onSuccess: () => {
      toast.success(t("closure.saved"));
      refresh();
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError) setErrors(fieldErrorMessages(error));
      toast.error(errorMessage(error));
    },
  });
  const p = preview.data;
  return (
    <FormDialog
      open
      title={t("closure.schedule")}
      loading={save.isPending}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        save.mutate();
      }}
      onClose={onClose}
      maxWidth="md"
    >
      <Stack spacing={2}>
        {p && (
          <Alert severity="warning">
            {t("closure.preview", {
              open: p.open_requests,
              staff: p.staff,
              citizens: p.citizens_affected,
              drafts: p.drafts,
            })}
            {p.latest_due_at && ` ${t("closure.latestDue", { date: formatDateTime(p.latest_due_at) })}`}
          </Alert>
        )}
        <TextField
          type="datetime-local"
          label={t("closure.deadline")}
          value={deadline}
          onChange={(event) => setDeadline(event.target.value)}
          required
          error={!!errors.deadline}
          helperText={errors.deadline || t("closure.deadlineHint")}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <TextField
          label={t("closure.reason")}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          required
          multiline
          minRows={2}
          error={!!errors.reason}
          helperText={errors.reason}
        />
        <Typography fontWeight={600}>{t("closure.notice")}</Typography>
        <NoticeFields department={department} value={notice} onChange={setNotice} errors={errors} />
      </Stack>
    </FormDialog>
  );
}

/** The closure in progress: its deadline and reason, with edit, cancel and "complete now". */
export function ClosureCard({ department }: { department: DepartmentDetail }) {
  const { t } = useTranslation("admin");
  const refresh = useRefresh(department.id);
  const closure = department.closure as {
    deadline: string;
    reason: string;
    scheduled_by_name: string;
  } | null;
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<"cancel" | "complete" | null>(null);
  const [deadline, setDeadline] = useState(localInput(closure?.deadline));
  const [reason, setReason] = useState(closure?.reason ?? "");
  const action = useMutation({
    mutationFn: async (kind: "edit" | "cancel" | "complete") => {
      if (kind === "edit")
        return updateClosure(department.id, { deadline: new Date(deadline).toISOString(), reason });
      if (kind === "cancel") return cancelClosure(department.id);
      return completeClosure(department.id);
    },
    onSuccess: (_result, kind) => {
      toast.success(
        kind === "edit"
          ? t("closure.updated")
          : kind === "cancel"
            ? t("closure.cancelled")
            : t("closure.completed"),
      );
      setEditing(false);
      setConfirm(null);
      refresh();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  if (!closure) return null;
  return (
    <Card sx={{ mb: 3, borderInlineStart: 4, borderColor: "warning.main" }}>
      <CardContent>
        <Typography variant="h6" component="h2">
          {t("closure.title")}
        </Typography>
        <Typography sx={{ mt: 0.5 }}>
          {t("closure.scheduled", { date: formatDateTime(closure.deadline) })}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {closure.reason} · {closure.scheduled_by_name}
        </Typography>
        <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: "wrap", rowGap: 1 }}>
          <Button variant="outlined" onClick={() => setEditing(true)}>
            {t("closure.edit")}
          </Button>
          <Button variant="outlined" color="inherit" onClick={() => setConfirm("cancel")}>
            {t("closure.cancel")}
          </Button>
          <Button variant="contained" color="error" onClick={() => setConfirm("complete")}>
            {t("closure.complete")}
          </Button>
        </Stack>
      </CardContent>
      {editing && (
        <FormDialog
          open
          title={t("closure.edit")}
          loading={action.isPending}
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            action.mutate("edit");
          }}
          onClose={() => setEditing(false)}
        >
          <Stack spacing={2}>
            <TextField
              type="datetime-local"
              label={t("closure.deadline")}
              value={deadline}
              onChange={(event) => setDeadline(event.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              label={t("closure.reason")}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              multiline
              minRows={2}
            />
          </Stack>
        </FormDialog>
      )}
      <ConfirmDialog
        open={!!confirm}
        title={confirm === "complete" ? t("closure.complete") : t("closure.cancel")}
        tone={confirm === "complete" ? "danger" : "primary"}
        loading={action.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={() => confirm && action.mutate(confirm)}
      >
        <Typography>
          {confirm === "complete" ? t("closure.completeConfirm") : t("closure.cancelConfirm")}
        </Typography>
      </ConfirmDialog>
    </Card>
  );
}

/** NOTICE: the guidance message citizens read while the department is not active. */
export function NoticeDialog({ department, onClose }: { department: DepartmentDetail; onClose: () => void }) {
  const { t } = useTranslation("admin");
  const refresh = useRefresh(department.id);
  const [notice, setNotice] = useState<NoticeInput>(emptyNotice(department));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (kind: "save" | "remove") =>
      kind === "save" ? saveNotice(department.id, notice) : removeNotice(department.id),
    onSuccess: (_result, kind) => {
      toast.success(kind === "save" ? t("closure.noticeSaved") : t("closure.noticeRemoved"));
      refresh();
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError) setErrors(fieldErrorMessages(error));
      toast.error(errorMessage(error));
    },
  });
  return (
    <FormDialog
      open
      title={t("closure.notice")}
      loading={save.isPending}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        save.mutate("save");
      }}
      onClose={onClose}
      actions={
        <Box sx={{ display: "flex", gap: 1, width: "100%", justifyContent: "space-between" }}>
          <Box>
            {department.notice && (
              <Button color="error" onClick={() => save.mutate("remove")} disabled={save.isPending}>
                {t("closure.removeNotice")}
              </Button>
            )}
          </Box>
          <Box sx={{ display: "flex", gap: 1 }}>
            <Button color="inherit" onClick={onClose} disabled={save.isPending}>
              {t("closure.close")}
            </Button>
            <Button type="submit" variant="contained" disabled={save.isPending}>
              {t("landing.save")}
            </Button>
          </Box>
        </Box>
      }
    >
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t("closure.noticeHint")}
      </Typography>
      <NoticeFields department={department} value={notice} onChange={setNotice} errors={errors} />
    </FormDialog>
  );
}
