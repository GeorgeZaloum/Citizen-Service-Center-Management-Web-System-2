import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

import type { ActivityLogEntry } from "@/api/contracts";
import { DataTable, type Column } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { useActivityLogFilters, useActivityLogs } from "@/features/reports/hooks";
import { formatDateTime } from "@/lib/format";
import { useScopeParams, type ReportScopeName } from "@/pages/reports/scope";
import { tx } from "@/lib/data-text";
import { actionLabel, entityLabel } from "@/lib/action-labels";
import { useColumnFilters, useRememberFilters } from "@/hooks/use-column-filters";

function Values({ value }: { value: Record<string, unknown> | null }) {
  if (!value || !Object.keys(value).length) return <>—</>;
  return (
    <Box
      component="code"
      dir="ltr"
      sx={{ display: "block", fontSize: 12, whiteSpace: "pre-wrap", wordBreak: "break-word", maxWidth: 260 }}
    >
      {Object.entries(value)
        .map(
          ([key, item]) =>
            `${key}: ${item === null ? "—" : typeof item === "object" ? JSON.stringify(item) : String(item)}`,
        )
        .join("\n")}
    </Box>
  );
}

/** UC-66 (the department's staff) and UC-67 (everyone): read-only, nothing here changes an entry (FR-LOG-05). */
export default function ActivityLogPage({ scope }: { scope: ReportScopeName }) {
  const { t } = useTranslation("feedback");
  const { t: tc } = useTranslation();
  const isAdmin = scope === "admin";
  const state = useScopeParams([]);
  const filters = useActivityLogFilters();
  const user = Number(state.params.get("user")) || undefined;
  const department = Number(state.params.get("department")) || undefined;
  const action = state.params.get("action") ?? "";
  const columnFilters = useColumnFilters("activity-log");
  const logs = useActivityLogs({
    ...columnFilters.params,
    ...state.scope,
    user,
    department: isAdmin ? department : undefined,
    action: action || undefined,
    page: Number(state.params.get("page")) || 1,
    page_size: Number(state.params.get("page_size")) || 20,
  });
  useRememberFilters("activity-log", logs.data?.filters, columnFilters.remember);
  const columns: Column<ActivityLogEntry>[] = [
    {
      key: "time",
      filterKey: "created_at",
      header: t("log.time"),
      render: (row) => formatDateTime(row.created_at),
    },
    {
      key: "user",
      filterKey: "user_name",
      header: t("log.user"),
      render: (row) => (
        <Box>
          <Typography fontWeight={600}>{row.user_name ?? t("log.system")}</Typography>
          {row.user_role && (
            <Typography variant="caption" color="text.secondary">
              {t(`roles.${row.user_role}`)}
              {isAdmin && tx(row, "department_name") ? ` · ${tx(row, "department_name")}` : ""}
            </Typography>
          )}
        </Box>
      ),
    },
    {
      key: "action",
      filterKey: "action_text",
      header: t("log.action"),
      render: (row) => (
        <Box>
          <Typography fontWeight={600}>{actionLabel(row.action)}</Typography>
          <Typography
            dir="ltr"
            sx={{ textAlign: "start", fontFamily: "monospace", fontSize: 12, color: "text.secondary" }}
          >
            {row.action}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {entityLabel(row.entity_type)}
            {row.entity_id ? ` #${row.entity_id}` : ""}
          </Typography>
        </Box>
      ),
    },
    {
      key: "before",
      header: t("log.before"),
      hideOnMobile: true,
      render: (row) => <Values value={row.old_value} />,
    },
    {
      key: "after",
      header: t("log.after"),
      hideOnMobile: true,
      render: (row) => <Values value={row.new_value} />,
    },
    ...(isAdmin
      ? [
          {
            key: "ip",
            filterKey: "ip_address",
            header: t("log.ip"),
            hideOnMobile: true,
            render: (row: ActivityLogEntry) => <span dir="ltr">{row.ip_address ?? "—"}</span>,
          },
        ]
      : []),
  ];

  const filtered = !!(user || department || action || state.dateFrom || state.dateTo);

  return (
    <>
      <PageHeader
        title={t(isAdmin ? "log.adminTitle" : "log.managerTitle")}
        description={t(isAdmin ? "log.adminSubtitle" : "log.managerSubtitle")}
      />
      <DataTable
        caption={t(isAdmin ? "log.adminTitle" : "log.managerTitle")}
        columns={columns}
        rows={logs.data?.items}
        {...columnFilters.tableProps(logs.data?.filters)}
        getRowId={(row) => row.id}
        loading={logs.isPending}
        error={logs.isError && !state.invalid ? logs.error : undefined}
        onRetry={() => void logs.refetch()}
        empty={
          <EmptyState
            title={t("log.emptyTitle")}
            description={t("log.emptyBody")}
            action={
              filtered && (
                <Button variant="outlined" onClick={state.reset}>
                  {tc("actions.clearFilters")}
                </Button>
              )
            }
          />
        }
        pagination={logs.data?.pagination}
        onPageChange={(page) => state.update({ page }, false)}
        onPageSizeChange={(pageSize) => state.update({ page_size: pageSize })}
        toolbar={
          <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "flex-start" }}>
            <TextField
              select
              size="small"
              label={t("log.user")}
              value={user ? String(user) : ""}
              onChange={(event) => state.update({ user: event.target.value })}
              sx={{ minWidth: 180 }}
            >
              <MenuItem value="">{t("log.allUsers")}</MenuItem>
              {filters.data?.users.map((item) => (
                <MenuItem key={item.id} value={String(item.id)}>
                  {item.name}
                </MenuItem>
              ))}
            </TextField>
            {isAdmin && (
              <TextField
                select
                size="small"
                label={t("log.department")}
                value={department ? String(department) : ""}
                onChange={(event) => state.update({ department: event.target.value })}
                sx={{ minWidth: 160 }}
              >
                <MenuItem value="">{t("period.allDepartments")}</MenuItem>
                {filters.data?.departments?.map((item) => (
                  <MenuItem key={item.id} value={String(item.id)}>
                    {tx(item)}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField
              select
              size="small"
              label={t("log.action")}
              value={action}
              onChange={(event) => state.update({ action: event.target.value })}
              sx={{ minWidth: 220 }}
            >
              <MenuItem value="">{t("log.allActions")}</MenuItem>
              {filters.data?.actions.map((item) => (
                <MenuItem key={item} value={item}>
                  {actionLabel(item)}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              type="date"
              size="small"
              label={t("period.from")}
              value={state.dateFrom}
              onChange={(event) => state.update({ date_from: event.target.value })}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { dir: "ltr" } }}
            />
            <TextField
              type="date"
              size="small"
              label={t("period.to")}
              value={state.dateTo}
              onChange={(event) => state.update({ date_to: event.target.value })}
              error={state.invalid}
              helperText={state.invalid ? t("period.invalid") : undefined}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { dir: "ltr" } }}
            />
          </Box>
        }
      />
    </>
  );
}
