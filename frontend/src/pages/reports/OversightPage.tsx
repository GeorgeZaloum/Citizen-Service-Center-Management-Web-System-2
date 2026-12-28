import AlarmRounded from "@mui/icons-material/AlarmOutlined";
import AssignmentLateRounded from "@mui/icons-material/AssignmentLateOutlined";
import HourglassBottomRounded from "@mui/icons-material/HourglassBottomOutlined";
import PauseCircleRounded from "@mui/icons-material/PauseCircleOutlined";
import PersonOffRounded from "@mui/icons-material/PersonOffOutlined";
import TrendingUpRounded from "@mui/icons-material/TrendingUpOutlined";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import type { RequestStatus } from "@/api/contracts";
import type { FilterValues } from "@/components/common/ColumnFilter";
import { DataTable, type Column } from "@/components/common/DataTable";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/common/StatCard";
import { RequestStatusChip } from "@/components/services/StatusChips";
import {
  getOversightSummary,
  listStaff,
  listWork,
  type StaffWorkload,
  type WorkItem,
  type WorkMeasure,
} from "@/features/oversight/api";
import { actionLabel } from "@/lib/action-labels";
import { formatDateTime, formatNumber } from "@/lib/format";
import { tx } from "@/lib/data-text";

/** Delay levels 0 – 3 (none, employee, department manager, administrator): colour-blind safe (note 7). */
const LEVEL_COLORS = ["default", "warning", "error", "secondary"] as const;

/**
 * Professor's note 5 (2026-12-07): every finished or ongoing piece of work is visible to the System
 * Administrator (the whole center) and the Department Manager (their department): the summary, the
 * work register with its last action and working-time measures, and each staff member's workload.
 * Every column of both tables can be filtered and sorted (note 6).
 */
export default function OversightPage({ scope }: { scope: "admin" | "manager" }) {
  const { t } = useTranslation("admin");
  const { t: tr } = useTranslation("services");
  const navigate = useNavigate();
  const [tab, setTab] = useState<"work" | "staff">("work");
  const [workFilters, setWorkFilters] = useState<FilterValues>({});
  const [staffFilters, setStaffFilters] = useState<FilterValues>({});

  const summary = useQuery({ queryKey: ["oversight", "summary"], queryFn: getOversightSummary });
  const work = useQuery({
    queryKey: ["oversight", "work", workFilters],
    queryFn: () => listWork(workFilters),
    placeholderData: keepPreviousData,
    enabled: tab === "work",
  });
  const staff = useQuery({
    queryKey: ["oversight", "staff", staffFilters],
    queryFn: () => listStaff(staffFilters),
    placeholderData: keepPreviousData,
    enabled: tab === "staff",
  });

  const s = summary.data;
  const requestsPath = scope === "admin" ? "/admin/requests" : "/manager/requests";

  const workColumns: Column<WorkItem & { measure?: WorkMeasure }>[] = [
    {
      key: "reference_number",
      header: t("oversight.reference"),
      render: (row) => (
        <Typography
          fontWeight={600}
          dir="ltr"
          sx={{
            textAlign: "start",
            whiteSpace: "nowrap",
            fontFamily: "ui-monospace, Consolas, monospace",
            fontSize: "0.86rem",
          }}
        >
          {row.reference_number}
        </Typography>
      ),
    },
    { key: "service", header: t("oversight.service"), render: (row) => tx(row, "service_name") },
    ...(scope === "admin"
      ? [
          {
            key: "department",
            header: t("oversight.department"),
            render: (row: WorkItem) => tx(row, "department_name"),
            hideOnMobile: true,
          },
        ]
      : []),
    { key: "citizen", header: t("oversight.citizen"), render: (row) => row.citizen_name, hideOnMobile: true },
    {
      key: "assigned_to",
      header: t("oversight.employee"),
      render: (row) => row.assigned_to_name ?? <Chip size="small" label={t("oversight.unassigned")} />,
    },
    {
      key: "status",
      header: t("oversight.status"),
      choiceLabel: (value) => tr(`requestStatus.${value}`),
      render: (row) => (
        <Box sx={{ display: "flex", gap: 0.5, alignItems: "center" }}>
          <RequestStatusChip status={row.status as RequestStatus} size="small" />
          {row.paused && (
            <Tooltip title={t("oversight.paused")}>
              <PauseCircleRounded fontSize="small" color="action" />
            </Tooltip>
          )}
        </Box>
      ),
    },
    {
      key: "delay_level",
      header: t("oversight.delay"),
      choiceLabel: (value) => t(`oversight.levels.${value}`),
      render: (row) =>
        row.delay_level ? (
          <Chip
            size="small"
            color={LEVEL_COLORS[row.delay_level] ?? "error"}
            label={`${t(`oversight.levels.${row.delay_level}`)}${row.measure?.late ? ` · ${tx(row.measure, "late")}` : ""}`}
          />
        ) : (
          "—"
        ),
    },
    {
      key: "due_at",
      header: t("oversight.due"),
      render: (row) => formatDateTime(row.due_at),
      hideOnMobile: true,
    },
    {
      key: "last_action",
      header: t("oversight.lastAction"),
      hideOnMobile: true,
      render: (row) =>
        row.last_action ? (
          <Box>
            <Typography variant="body2">{actionLabel(row.last_action)}</Typography>
            <Typography variant="caption" color="text.secondary">
              {[row.last_actor_name, formatDateTime(row.last_action_at)].filter(Boolean).join(" · ")}
            </Typography>
          </Box>
        ) : (
          "—"
        ),
    },
    {
      key: "spent",
      header: t("oversight.spent"),
      hideOnMobile: true,
      render: (row) => tx(row.measure, "spent") || "—",
    },
  ];

  const staffColumns: Column<StaffWorkload>[] = [
    {
      key: "full_name",
      header: t("oversight.employee"),
      render: (row) => <Typography fontWeight={600}>{row.full_name}</Typography>,
    },
    {
      key: "role",
      header: t("oversight.role"),
      render: (row) => t(`oversight.roles.${row.role}`),
      choiceLabel: (value) => t(`oversight.roles.${value}`),
    },
    ...(scope === "admin"
      ? [
          {
            key: "department",
            header: t("oversight.department"),
            render: (row: StaffWorkload) => tx(row, "department_name") || "—",
          },
        ]
      : []),
    { key: "open_requests", header: t("oversight.open"), render: (row) => formatNumber(row.open_requests) },
    {
      key: "overdue_requests",
      header: t("oversight.overdue"),
      render: (row) =>
        row.overdue_requests ? (
          <Chip size="small" color="error" label={formatNumber(row.overdue_requests)} />
        ) : (
          "0"
        ),
    },
    {
      key: "paused_requests",
      header: t("oversight.pausedShort"),
      render: (row) => formatNumber(row.paused_requests),
      hideOnMobile: true,
    },
    { key: "completed", header: t("oversight.completed"), render: (row) => formatNumber(row.completed) },
    {
      key: "rejected",
      header: t("oversight.rejected"),
      render: (row) => formatNumber(row.rejected),
      hideOnMobile: true,
    },
    {
      key: "actions",
      header: t("oversight.actions"),
      render: (row) => formatNumber(row.actions),
      hideOnMobile: true,
    },
    {
      key: "last_activity_at",
      header: t("oversight.lastActivity"),
      render: (row) => formatDateTime(row.last_activity_at),
      hideOnMobile: true,
    },
  ];

  const page = (filters: FilterValues, set: (next: FilterValues) => void) => ({
    onPageChange: (value: number) => set({ ...filters, page: String(value) }),
    onPageSizeChange: (value: number) => set({ ...filters, page_size: String(value), page: "" }),
  });

  return (
    <>
      <PageHeader title={t("oversight.title")} description={t("oversight.subtitle")} />
      <Box
        sx={{
          display: "grid",
          gap: 2,
          mb: 3,
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, 1fr)",
            md: "repeat(3, 1fr)",
            xl: "repeat(6, 1fr)",
          },
        }}
      >
        <StatCard label={t("oversight.open")} value={s?.open} icon={<TrendingUpRounded />} />
        <StatCard
          label={t("oversight.unassigned")}
          value={s?.unassigned}
          icon={<PersonOffRounded />}
          tone="gold"
        />
        <StatCard
          label={t("oversight.dueSoon")}
          value={s?.due_soon}
          icon={<HourglassBottomRounded />}
          tone="gold"
        />
        <StatCard
          label={t("oversight.overdue")}
          value={s?.overdue}
          icon={<AssignmentLateRounded />}
          tone="error"
        />
        <StatCard
          label={t("oversight.escalated")}
          value={s?.escalated}
          icon={<AlarmRounded />}
          tone="error"
        />
        <StatCard label={t("oversight.pausedShort")} value={s?.paused} icon={<PauseCircleRounded />} />
      </Box>
      {s && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t("oversight.alerts", { today: s.delay_alerts_today, week: s.delay_alerts_week })}
          {s.waiting_for_payment
            ? ` · ${t("oversight.waitingPayment", { count: s.waiting_for_payment })}`
            : ""}
        </Typography>
      )}

      <Tabs value={tab} onChange={(_event, value) => setTab(value)} sx={{ mb: 2 }}>
        <Tab value="work" label={t("oversight.work")} />
        <Tab value="staff" label={t("oversight.staff")} />
      </Tabs>

      {tab === "work" ? (
        <DataTable
          caption={t("oversight.work")}
          columns={workColumns}
          rows={work.data?.items}
          getRowId={(row) => row.id}
          loading={work.isPending}
          error={work.error}
          onRetry={() => void work.refetch()}
          empty={<Typography color="text.secondary">{t("oversight.empty")}</Typography>}
          pagination={work.data?.pagination}
          filterMeta={work.data?.filters}
          filterValues={workFilters}
          onFilterChange={setWorkFilters}
          onRowClick={(row) => navigate(`${requestsPath}/${row.id}`)}
          {...page(workFilters, setWorkFilters)}
        />
      ) : (
        <DataTable
          caption={t("oversight.staff")}
          columns={staffColumns}
          rows={staff.data?.items}
          getRowId={(row) => row.id}
          loading={staff.isPending}
          error={staff.error}
          onRetry={() => void staff.refetch()}
          empty={<Typography color="text.secondary">{t("oversight.empty")}</Typography>}
          pagination={staff.data?.pagination}
          filterMeta={staff.data?.filters}
          filterValues={staffFilters}
          onFilterChange={setStaffFilters}
          {...page(staffFilters, setStaffFilters)}
        />
      )}
    </>
  );
}
