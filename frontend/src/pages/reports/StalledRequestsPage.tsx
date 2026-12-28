import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import type { StalledRequest } from "@/api/contracts";
import { DataTable, type Column } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { RequestStatusChip } from "@/components/services/StatusChips";
import { useStalled } from "@/features/reports/hooks";
import { formatDate } from "@/lib/format";
import { tx } from "@/lib/data-text";

import { ScopeFilters } from "./parts";
import { AREA_BASE, useScopeParams, type ReportScopeName } from "./scope";

/** UC-61: the open requests past their due date or too long in one status; a row opens the request
 * with its "Reassign" action (UC-47). */
export default function StalledRequestsPage({ scope }: { scope: ReportScopeName }) {
  const { t } = useTranslation("feedback");
  const navigate = useNavigate();
  const state = useScopeParams();
  const stalled = useStalled({ ...state.scope, date_from: undefined, date_to: undefined });
  const base = AREA_BASE[scope];
  const days = (count: number) => (count > 0 ? t("stalled.days", { count }) : "—");

  const columns: Column<StalledRequest>[] = [
    {
      key: "reference",
      header: t("stalled.reference"),
      render: (row) => (
        <Box>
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
          <Typography variant="body2" color="text.secondary">
            {tx(row, "service_name")}
            {scope === "admin" ? ` · ${tx(row, "department_name")}` : ""}
          </Typography>
        </Box>
      ),
    },
    {
      key: "status",
      header: t("stalled.status"),
      render: (row) => <RequestStatusChip status={row.status} />,
    },
    { key: "in-status", header: t("stalled.inStatus"), render: (row) => days(row.days_in_status) },
    {
      key: "overdue",
      header: t("stalled.overdue"),
      render: (row) => (
        <Box>
          <Typography
            color={row.is_overdue ? "error.main" : undefined}
            fontWeight={row.is_overdue ? 600 : 400}
          >
            {days(row.days_overdue)}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {formatDate(row.due_at)}
          </Typography>
        </Box>
      ),
    },
    {
      key: "employee",
      header: t("stalled.employee"),
      hideOnMobile: true,
      render: (row) => row.employee_name ?? t("stalled.unassigned"),
    },
  ];

  return (
    <>
      <PageHeader
        title={t("stalled.title")}
        description={t("stalled.subtitle", { days: stalled.data?.limit_days ?? 7 })}
        breadcrumbs={[{ label: t("nav.dashboard"), to: `${base}/dashboard` }, { label: t("stalled.title") }]}
      />
      <DataTable
        caption={t("stalled.title")}
        columns={columns}
        rows={stalled.data?.stalled}
        getRowId={(row) => row.request_id}
        loading={stalled.isPending}
        error={stalled.isError ? stalled.error : undefined}
        onRetry={() => void stalled.refetch()}
        empty={<EmptyState title={t("stalled.emptyTitle")} description={t("stalled.emptyBody")} />}
        onRowClick={(row) => navigate(`${base}/requests/${row.request_id}`)}
        toolbar={
          scope === "admin" ? (
            <ScopeFilters scope={scope} state={state} showService={false} showEmployee={false} />
          ) : undefined
        }
      />
    </>
  );
}
