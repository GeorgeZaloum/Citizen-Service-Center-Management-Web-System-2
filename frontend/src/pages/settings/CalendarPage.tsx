import AddRounded from "@mui/icons-material/AddOutlined";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineOutlined";
import EditRounded from "@mui/icons-material/EditOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { CalendarEntry, CalendarEntryWrite } from "@/api/contracts";
import { ApiError } from "@/api/errors";
import { MonthCalendar } from "@/components/calendar/MonthCalendar";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ErrorState } from "@/components/common/ErrorState";
import { FormDialog } from "@/components/common/FormDialog";
import { PageHeader } from "@/components/common/PageHeader";
import {
  useCalendarEntries,
  useDeleteCalendarEntry,
  useSaveCalendarEntry,
} from "@/features/center-settings/hooks";
import { tx } from "@/lib/data-text";
import { errorMessage, fieldErrorMessages } from "@/lib/error-messages";
import { formatDate } from "@/lib/format";
import { toast } from "@/lib/toast";

/**
 * The working calendar (professor's note 1, 2026-12-07): the System Administrator adds the official
 * holidays and exceptional working days; due dates are counted in working days of this calendar, and
 * every change moves the due dates of the open requests it touches.
 */
export default function CalendarPage() {
  const { t } = useTranslation("admin");
  const entries = useCalendarEntries();
  const [editing, setEditing] = useState<CalendarEntry | "new" | null>(null);
  const [deleting, setDeleting] = useState<CalendarEntry | null>(null);
  const remove = useDeleteCalendarEntry();

  return (
    <>
      <PageHeader
        title={t("calendar.title")}
        description={t("calendar.subtitle")}
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => setEditing("new")}>
            {t("calendar.add")}
          </Button>
        }
      />
      <Box
        sx={{
          display: "grid",
          gap: 3,
          gridTemplateColumns: { xs: "1fr", lg: "3fr 2fr" },
          alignItems: "start",
        }}
      >
        <Card>
          <CardContent>
            <MonthCalendar />
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <Typography variant="h6" component="h2" gutterBottom>
              {t("calendar.entries")}
            </Typography>
            {entries.isError ? (
              <ErrorState onRetry={() => void entries.refetch()} />
            ) : !entries.data ? (
              <Skeleton variant="rounded" height={200} />
            ) : !entries.data.length ? (
              <Typography color="text.secondary">{t("calendar.empty")}</Typography>
            ) : (
              <Stack spacing={1.25}>
                {[...entries.data]
                  .sort((a, b) => a.start_date.localeCompare(b.start_date))
                  .map((entry) => (
                    <Stack
                      key={entry.id}
                      direction="row"
                      spacing={1}
                      alignItems="center"
                      sx={{ p: 1.25, borderRadius: 0.8, border: 1, borderColor: "divider" }}
                    >
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography fontWeight={600}>{tx(entry)}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {formatDate(entry.start_date)}
                          {entry.end_date !== entry.start_date && ` – ${formatDate(entry.end_date)}`} ·{" "}
                          {t("calendar.days", { count: entry.days })}
                          {entry.repeats_yearly && ` · ${t("calendar.yearly")}`}
                        </Typography>
                      </Box>
                      <Chip
                        size="small"
                        color={entry.entry_type === "WORKDAY" ? "success" : "error"}
                        label={t(`calendar.types.${entry.entry_type ?? "HOLIDAY"}`)}
                      />
                      <IconButton
                        size="small"
                        aria-label={t("calendar.edit")}
                        onClick={() => setEditing(entry)}
                      >
                        <EditRounded fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        color="error"
                        aria-label={t("calendar.delete")}
                        onClick={() => setDeleting(entry)}
                      >
                        <DeleteOutlineRounded fontSize="small" />
                      </IconButton>
                    </Stack>
                  ))}
              </Stack>
            )}
          </CardContent>
        </Card>
      </Box>

      {editing && <EntryDialog entry={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        title={t("calendar.delete")}
        tone="danger"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: (count) => {
              toast.success(t("calendar.deleted", { count }));
              setDeleting(null);
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      >
        <Typography>{deleting && t("calendar.deleteConfirm", { name: tx(deleting) })}</Typography>
      </ConfirmDialog>
    </>
  );
}

function EntryDialog({ entry, onClose }: { entry: CalendarEntry | null; onClose: () => void }) {
  const { t } = useTranslation("admin");
  const save = useSaveCalendarEntry();
  const [values, setValues] = useState<CalendarEntryWrite>({
    name: entry?.name ?? "",
    name_en: entry?.name_en ?? "",
    entry_type: entry?.entry_type ?? "HOLIDAY",
    start_date: entry?.start_date ?? "",
    end_date: entry?.end_date ?? "",
    repeats_yearly: entry?.repeats_yearly ?? false,
    notes: entry?.notes ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof CalendarEntryWrite) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [key]: event.target.value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const input: CalendarEntryWrite = {
      ...values,
      name: values.name.trim(),
      end_date: values.end_date || values.start_date,
      ...(values.name_en?.trim() ? { name_en: values.name_en.trim() } : { name_en: undefined }),
    };
    if (!input.name_en) delete input.name_en;
    save.mutate(
      { id: entry?.id ?? null, input },
      {
        onSuccess: (result) => {
          toast.success(t("calendar.saved", { count: result.requests_rescheduled }));
          onClose();
        },
        onError: (error) => {
          if (error instanceof ApiError) setErrors(fieldErrorMessages(error));
          toast.error(errorMessage(error));
        },
      },
    );
  };

  return (
    <FormDialog
      open
      title={entry ? t("calendar.edit") : t("calendar.add")}
      loading={save.isPending}
      onSubmit={submit}
      onClose={onClose}
    >
      <Stack spacing={2}>
        <TextField
          label={t("calendar.name")}
          value={values.name}
          onChange={set("name")}
          required
          error={!!errors.name}
          helperText={errors.name}
        />
        <TextField
          label={t("calendar.nameEn")}
          value={values.name_en ?? ""}
          onChange={set("name_en")}
          slotProps={{ htmlInput: { dir: "ltr" } }}
        />
        <TextField select label={t("calendar.type")} value={values.entry_type} onChange={set("entry_type")}>
          {(["HOLIDAY", "WORKDAY"] as const).map((type) => (
            <MenuItem key={type} value={type}>
              {t(`calendar.types.${type}`)}
            </MenuItem>
          ))}
        </TextField>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <TextField
            type="date"
            label={t("calendar.start")}
            value={values.start_date}
            onChange={set("start_date")}
            required
            fullWidth
            error={!!errors.start_date}
            helperText={errors.start_date}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            type="date"
            label={t("calendar.end")}
            value={values.end_date ?? ""}
            onChange={set("end_date")}
            fullWidth
            error={!!errors.end_date}
            helperText={errors.end_date}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Stack>
        <FormControlLabel
          control={
            <Checkbox
              checked={values.repeats_yearly}
              onChange={(event) =>
                setValues((current) => ({ ...current, repeats_yearly: event.target.checked }))
              }
            />
          }
          label={t("calendar.yearly")}
        />
        {errors.repeats_yearly && <Typography color="error">{errors.repeats_yearly}</Typography>}
        <TextField
          label={t("calendar.notes")}
          value={values.notes}
          onChange={set("notes")}
          multiline
          minRows={2}
        />
      </Stack>
    </FormDialog>
  );
}
