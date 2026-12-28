import DownloadRounded from "@mui/icons-material/DownloadOutlined";
import PlayArrowRounded from "@mui/icons-material/PlayArrowOutlined";
import VerifiedRounded from "@mui/icons-material/VerifiedOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { api } from "@/api/http-client";
import type { FilterValues } from "@/components/common/ColumnFilter";
import { DataTable, type Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import { PageHeader } from "@/components/common/PageHeader";
import {
  getArchiveSchedule,
  getDelayPolicy,
  listMonthlyArchives,
  monthlyArchiveDownloadPath,
  runMonthlyArchive,
  updateArchiveSchedule,
  updateDelayPolicy,
  verifyMonthlyArchive,
  type ArchivePolicyInput,
  type DelayPolicyInput,
  type MonthlyArchive,
} from "@/features/automation/api";
import { errorMessage } from "@/lib/error-messages";
import { formatDateTime, formatNumber } from "@/lib/format";
import { openProtected } from "@/lib/open-file";
import { toast } from "@/lib/toast";

const STATUS_COLOR = { RUNNING: "info", COMPLETED: "success", FAILED: "error" } as const;

function lastMonth(): string {
  const date = new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * The System Administrator's automatic jobs (professor's notes 2 and 4): the escalating delay alerts,
 * and the monthly archive that runs in a quiet window and can be downloaded and verified.
 */
export default function AutomationPage() {
  const { t } = useTranslation("admin");
  return (
    <>
      <PageHeader title={t("nav.automation")} />
      <Stack spacing={3}>
        <DelayPolicyCard />
        <ArchiveScheduleCard />
        <ArchivesTable />
      </Stack>
    </>
  );
}

function DelayPolicyCard() {
  const { t } = useTranslation("admin");
  const client = useQueryClient();
  const policy = useQuery({ queryKey: ["delay-policy"], queryFn: getDelayPolicy });
  const [values, setValues] = useState<Record<keyof DelayPolicyInput, string>>({
    due_soon_hours: "",
    escalate_after_hours: "",
    repeat_every_hours: "",
  });
  useEffect(() => {
    if (policy.data)
      setValues({
        due_soon_hours: String(policy.data.due_soon_hours),
        escalate_after_hours: String(policy.data.escalate_after_hours),
        repeat_every_hours: String(policy.data.repeat_every_hours),
      });
  }, [policy.data]);
  const save = useMutation({
    mutationFn: (input: DelayPolicyInput) => updateDelayPolicy(input),
    onSuccess: (data) => {
      client.setQueryData(["delay-policy"], data);
      toast.success(t("delay.saved"));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({
      due_soon_hours: Number(values.due_soon_hours),
      escalate_after_hours: Number(values.escalate_after_hours),
      repeat_every_hours: Number(values.repeat_every_hours),
    });
  };
  const field = (key: keyof DelayPolicyInput, label: string) => (
    <TextField
      label={label}
      value={values[key]}
      onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))}
      slotProps={{ htmlInput: { inputMode: "numeric", dir: "ltr" } }}
      fullWidth
    />
  );
  return (
    <Card>
      <CardContent component="form" onSubmit={submit}>
        <Typography variant="h6" component="h2">
          {t("delay.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t("delay.subtitle")}
        </Typography>
        {policy.isError ? (
          <ErrorState onRetry={() => void policy.refetch()} />
        ) : !policy.data ? (
          <Skeleton variant="rounded" height={64} />
        ) : (
          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" } }}>
            {field("due_soon_hours", t("delay.dueSoon"))}
            {field("escalate_after_hours", t("delay.escalate"))}
            {field("repeat_every_hours", t("delay.repeat"))}
          </Box>
        )}
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 2 }}>
          <Typography variant="caption" color="text.secondary">
            {policy.data?.updated_at && t("delay.updated", { date: formatDateTime(policy.data.updated_at) })}
          </Typography>
          <Button type="submit" variant="contained" disabled={save.isPending || !policy.data}>
            {t("delay.save")}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}

function ArchiveScheduleCard() {
  const { t } = useTranslation("admin");
  const client = useQueryClient();
  const schedule = useQuery({ queryKey: ["archive-schedule"], queryFn: getArchiveSchedule });
  const [values, setValues] = useState<ArchivePolicyInput | null>(null);
  const [period, setPeriod] = useState(lastMonth());
  useEffect(() => {
    if (schedule.data) {
      const { enabled, quiet_start, quiet_end, idle_minutes, max_recent_actions } = schedule.data.policy;
      setValues({
        enabled,
        quiet_start: quiet_start.slice(0, 5),
        quiet_end: quiet_end.slice(0, 5),
        idle_minutes,
        max_recent_actions,
      });
    }
  }, [schedule.data]);
  const save = useMutation({
    mutationFn: (input: ArchivePolicyInput) => updateArchiveSchedule(input),
    onSuccess: (data) => {
      client.setQueryData(["archive-schedule"], data);
      toast.success(t("monthly.saved"));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const run = useMutation({
    mutationFn: (value: string) => runMonthlyArchive(value),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["monthly-archives"] });
      void client.invalidateQueries({ queryKey: ["archive-schedule"] });
      toast.success(t("monthly.started"));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const data = schedule.data;
  return (
    <Card>
      <CardContent>
        <Typography variant="h6" component="h2">
          {t("monthly.title")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t("monthly.subtitle")}
        </Typography>
        {schedule.isError ? (
          <ErrorState onRetry={() => void schedule.refetch()} />
        ) : !data || !values ? (
          <Skeleton variant="rounded" height={120} />
        ) : (
          <Stack spacing={2}>
            <Alert severity={data.may_run_now ? "success" : "info"}>
              {data.may_run_now
                ? t("monthly.mayRun")
                : t("monthly.mayNotRun", {
                    reason: t(`monthly.reasons.${data.reason}`, { defaultValue: data.reason }),
                  })}
              {data.next_window &&
                ` · ${t("monthly.nextWindow", { date: formatDateTime(data.next_window) })}`}
              {data.pending_periods.length > 0 &&
                ` · ${t("monthly.pending", { months: data.pending_periods.join("، ") })}`}
            </Alert>
            <Box
              component="form"
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                save.mutate(values);
              }}
              sx={{
                display: "grid",
                gap: 2,
                gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(4, 1fr)" },
              }}
            >
              <TextField
                type="time"
                label={t("monthly.quietStart")}
                value={values.quiet_start}
                onChange={(event) => setValues({ ...values, quiet_start: event.target.value })}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                type="time"
                label={t("monthly.quietEnd")}
                value={values.quiet_end}
                onChange={(event) => setValues({ ...values, quiet_end: event.target.value })}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                label={t("monthly.idle")}
                value={values.idle_minutes}
                onChange={(event) => setValues({ ...values, idle_minutes: Number(event.target.value) || 0 })}
                slotProps={{ htmlInput: { inputMode: "numeric", dir: "ltr" } }}
              />
              <TextField
                label={t("monthly.maxActions")}
                value={values.max_recent_actions}
                onChange={(event) =>
                  setValues({ ...values, max_recent_actions: Number(event.target.value) || 0 })
                }
                slotProps={{ htmlInput: { inputMode: "numeric", dir: "ltr" } }}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={values.enabled}
                    onChange={(event) => setValues({ ...values, enabled: event.target.checked })}
                  />
                }
                label={t("monthly.enabled")}
              />
              <Box sx={{ gridColumn: { lg: "4" }, display: "flex", justifyContent: "flex-end" }}>
                <Button type="submit" variant="contained" disabled={save.isPending}>
                  {t("monthly.save")}
                </Button>
              </Box>
            </Box>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ sm: "center" }}>
              <TextField
                type="month"
                size="small"
                label={t("monthly.period")}
                value={period}
                onChange={(event) => setPeriod(event.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <Button
                variant="outlined"
                startIcon={<PlayArrowRounded />}
                disabled={run.isPending || !period}
                onClick={() => run.mutate(period)}
              >
                {t("monthly.runNow")}
              </Button>
            </Stack>
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}

function ArchivesTable() {
  const { t } = useTranslation("admin");
  const [filters, setFilters] = useState<FilterValues>({});
  const archives = useQuery({
    queryKey: ["monthly-archives", filters],
    queryFn: () => listMonthlyArchives(filters),
    placeholderData: keepPreviousData,
  });
  const verify = useMutation({
    mutationFn: (id: number) => verifyMonthlyArchive(id),
    onSuccess: (result) =>
      result.valid ? toast.success(t("monthly.verified")) : toast.error(t("monthly.notVerified")),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const columns: Column<MonthlyArchive>[] = [
    {
      key: "period",
      header: t("monthly.period"),
      render: (row) => (
        <Typography fontWeight={600} dir="ltr" sx={{ textAlign: "start" }}>
          {row.period}
        </Typography>
      ),
    },
    {
      key: "status",
      header: t("monthly.status"),
      choiceLabel: (value) => t(`monthly.statuses.${value}`),
      render: (row) => (
        <Tooltip title={row.error || ""}>
          <Chip
            size="small"
            color={STATUS_COLOR[row.status ?? "RUNNING"]}
            label={t(`monthly.statuses.${row.status ?? "RUNNING"}`)}
          />
        </Tooltip>
      ),
    },
    {
      key: "trigger",
      header: t("monthly.trigger"),
      choiceLabel: (value) => t(`monthly.triggers.${value}`),
      render: (row) => t(`monthly.triggers.${row.trigger ?? "SCHEDULED"}`),
      hideOnMobile: true,
    },
    {
      key: "total_records",
      header: t("monthly.records"),
      render: (row) => formatNumber(row.total_records ?? 0),
    },
    {
      key: "package_size",
      header: t("monthly.size"),
      render: (row) => `${formatNumber(Math.round((row.package_size ?? 0) / 1024))} KB`,
      hideOnMobile: true,
    },
    {
      key: "started_at",
      header: t("monthly.startedAt"),
      render: (row) => formatDateTime(row.started_at),
      hideOnMobile: true,
    },
    {
      key: "actions",
      header: "",
      render: (row) =>
        row.status === "COMPLETED" && (
          <Stack direction="row">
            <Tooltip title={t("monthly.download")}>
              <IconButton
                size="small"
                aria-label={t("monthly.download")}
                onClick={() =>
                  void openProtected(
                    () => api.blob(monthlyArchiveDownloadPath(row.id)),
                    t("monthly.notVerified"),
                  )
                }
              >
                <DownloadRounded fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={t("monthly.verify")}>
              <IconButton
                size="small"
                aria-label={t("monthly.verify")}
                disabled={verify.isPending}
                onClick={() => verify.mutate(row.id)}
              >
                <VerifiedRounded fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        ),
    },
  ];
  return (
    <DataTable
      caption={t("monthly.title")}
      columns={columns}
      rows={archives.data?.items}
      getRowId={(row) => row.id}
      loading={archives.isPending}
      error={archives.error}
      onRetry={() => void archives.refetch()}
      empty={<Typography color="text.secondary">{t("monthly.empty")}</Typography>}
      pagination={archives.data?.pagination}
      onPageChange={(page) => setFilters({ ...filters, page: String(page) })}
      onPageSizeChange={(size) => setFilters({ ...filters, page_size: String(size), page: "" })}
      filterMeta={archives.data?.filters}
      filterValues={filters}
      onFilterChange={setFilters}
    />
  );
}
