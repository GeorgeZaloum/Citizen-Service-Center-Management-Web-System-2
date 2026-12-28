import AssignmentRounded from "@mui/icons-material/AssignmentOutlined";
import ReportProblemRounded from "@mui/icons-material/ReportProblemOutlined";
import ScheduleRounded from "@mui/icons-material/ScheduleOutlined";
import StarRounded from "@mui/icons-material/StarOutlined";
import TaskAltRounded from "@mui/icons-material/TaskAltOutlined";
import WarningAmberRounded from "@mui/icons-material/WarningAmberOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import { useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import type { Dashboard, RequestStatus, Revenue } from "@/api/contracts";
import { DonutChart } from "@/components/charts/DonutChart";
import { useSeriesColors } from "@/components/charts/chart-palette";
import { LineChart } from "@/components/charts/LineChart";
import { ErrorState } from "@/components/common/ErrorState";
import { PageHeader } from "@/components/common/PageHeader";
import { RequestStatusChip } from "@/components/services/StatusChips";
import { useDashboard, useRevenue } from "@/features/reports/hooks";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { tx } from "@/lib/data-text";

import { BarList, KpiCard, Panel, ScopeFilters, SimpleTable } from "./parts";
import { AREA_BASE, avg, useScopeParams, type ReportScopeName } from "./scope";
import { TrendPanel } from "./TrendPanel";

/** UC-60 (a department), UC-62 (the center, with the comparison of departments) and UC-63 (revenue). */
export default function DashboardPage({ scope }: { scope: ReportScopeName }) {
  const { t } = useTranslation("feedback");
  const state = useScopeParams();
  const dashboard = useDashboard(state.scope);
  const revenue = useRevenue({ ...state.scope, employee: undefined });
  const data = dashboard.data;
  const completed = data?.requests.by_status.find((row) => row.status === "COMPLETED")?.count ?? 0;
  const hours = (value: number | null | undefined) =>
    value === null || value === undefined
      ? t("dashboard.noData")
      : t("dashboard.hours", { value: formatNumber(value) });

  return (
    <>
      <PageHeader
        title={t(scope === "admin" ? "dashboard.adminTitle" : "dashboard.managerTitle")}
        description={t("dashboard.subtitle")}
        actions={
          <Button component={RouterLink} to={`${AREA_BASE[scope]}/reports`} variant="outlined">
            {t("nav.reports")}
          </Button>
        }
      />
      <Box sx={{ mb: 2.5 }}>
        <ScopeFilters scope={scope} state={state} />
      </Box>
      {dashboard.isError && !data ? (
        <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />
      ) : (
        <>
          {dashboard.isError && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {t("period.invalid")}
            </Alert>
          )}
          <Box
            sx={{
              display: "grid",
              gap: 2,
              gridTemplateColumns: {
                xs: "repeat(2, 1fr)",
                lg: "repeat(3, 1fr)",
                xl: "repeat(6, 1fr)",
              },
              mb: 3,
            }}
          >
            <KpiCard
              label={t("dashboard.requests")}
              value={formatNumber(data?.requests.total ?? 0)}
              icon={<AssignmentRounded />}
              loading={!data}
            />
            <KpiCard
              label={t("dashboard.completed")}
              value={formatNumber(completed)}
              icon={<TaskAltRounded />}
              loading={!data}
            />
            <KpiCard
              label={t("dashboard.avgTime")}
              value={hours(data?.processing_time.avg_hours)}
              hint={
                data ? `${t("dashboard.col.timed")}: ${formatNumber(data.processing_time.count)}` : undefined
              }
              icon={<ScheduleRounded />}
              tone="gold"
              loading={!data}
            />
            <KpiCard
              label={t("dashboard.stalled")}
              value={formatNumber(data?.stalled.count ?? 0)}
              icon={<WarningAmberRounded />}
              tone={data?.stalled.count ? "error" : "primary"}
              loading={!data}
            />
            <KpiCard
              label={t("dashboard.avgRating")}
              value={
                data?.satisfaction.avg_service_score == null
                  ? t("dashboard.noData")
                  : t("rating.outOf", { score: formatNumber(data.satisfaction.avg_service_score) })
              }
              hint={
                data ? `${t("dashboard.col.ratings")}: ${formatNumber(data.satisfaction.ratings)}` : undefined
              }
              icon={<StarRounded />}
              tone="gold"
              loading={!data}
            />
            <KpiCard
              label={t("dashboard.complaints")}
              value={formatNumber(data?.satisfaction.complaints ?? 0)}
              hint={
                data
                  ? `${t("dashboard.open")}: ${formatNumber(data.satisfaction.open_complaints)}` +
                    (data.satisfaction.complaints_against_managers !== null
                      ? ` · ${t("dashboard.against_managers", { count: data.satisfaction.complaints_against_managers })}`
                      : "")
                  : undefined
              }
              icon={<ReportProblemRounded />}
              tone="error"
              loading={!data}
            />
          </Box>
          <TrendPanel state={state} />
          {data && <Details data={data} scope={scope} />}
          <RevenuePanel revenue={revenue.data} scope={scope} />
        </>
      )}
    </>
  );
}

function Details({ data, scope }: { data: Dashboard; scope: ReportScopeName }) {
  const { t } = useTranslation("feedback");
  const { t: ts } = useTranslation("services");
  const base = AREA_BASE[scope];
  const grid = {
    display: "grid",
    gap: 2,
    gridTemplateColumns: { xs: "1fr", lg: "repeat(2, minmax(0, 1fr))" },
    mb: 2,
  };
  const noData = t("dashboard.noData");
  const { palette } = useTheme();
  const hues = useSeriesColors();
  // One hue family per status, far apart (tokens.ts `series`): never two greens side by side.
  const statusColor: Partial<Record<RequestStatus, string>> = {
    NEW: hues.teal,
    IN_PROGRESS: hues.gold,
    AWAITING_DOCUMENTS: hues.plum,
    COMPLETED: hues.green,
    REJECTED: hues.red,
    CANCELLED: hues.slate,
  };
  return (
    <>
      {data.departments && (
        <Box sx={{ mb: 2 }}>
          <Panel title={t("dashboard.departments")} hint={t("dashboard.departmentsHint")}>
            <SimpleTable
              caption={t("dashboard.departments")}
              rows={data.departments}
              getRowId={(row) => row.department_id}
              emptyText={noData}
              columns={[
                {
                  key: "name",
                  header: t("dashboard.col.department"),
                  render: (row) => tx(row, "department_name"),
                },
                {
                  key: "requests",
                  header: t("dashboard.col.requests"),
                  numeric: true,
                  render: (row) => row.requests,
                },
                {
                  key: "completed",
                  header: t("dashboard.col.completed"),
                  numeric: true,
                  render: (row) => row.completed,
                },
                {
                  key: "hours",
                  header: t("dashboard.col.avgHours"),
                  numeric: true,
                  render: (row) => `${avg(row.avg_hours)} (${row.timed_requests})`,
                },
                {
                  key: "stalled",
                  header: t("dashboard.col.stalled"),
                  numeric: true,
                  render: (row) => row.stalled,
                },
                {
                  key: "rating",
                  header: t("dashboard.col.avgScore"),
                  numeric: true,
                  render: (row) => `${avg(row.avg_service_score)} (${row.ratings})`,
                },
                {
                  key: "complaints",
                  header: t("dashboard.col.complaints"),
                  numeric: true,
                  render: (row) => row.complaints,
                },
              ]}
            />
          </Panel>
        </Box>
      )}
      <Box sx={grid}>
        <Panel title={t("dashboard.byStatus")}>
          <DonutChart
            title={t("dashboard.byStatus")}
            emptyText={noData}
            totalLabel={t("dashboard.requests")}
            items={data.requests.by_status.map((row) => ({
              key: row.status,
              label: ts(`requestStatus.${row.status}`),
              value: row.count,
              color: statusColor[row.status] ?? palette.text.secondary,
            }))}
          />
        </Panel>
        <Panel title={t("dashboard.byService")}>
          <SimpleTable
            caption={t("dashboard.byService")}
            rows={data.requests.by_service}
            getRowId={(row) => row.service_id}
            emptyText={noData}
            columns={[
              {
                key: "service",
                header: t("dashboard.col.service"),
                render: (row) => tx(row, "service_name"),
              },
              { key: "total", header: t("dashboard.col.total"), numeric: true, render: (row) => row.total },
              {
                key: "completed",
                header: t("dashboard.col.completed"),
                numeric: true,
                render: (row) => row.completed,
              },
              {
                key: "rejected",
                header: t("dashboard.col.rejected"),
                numeric: true,
                render: (row) => row.rejected,
              },
              { key: "open", header: t("dashboard.col.open"), numeric: true, render: (row) => row.open },
            ]}
          />
        </Panel>
        <Panel title={t("dashboard.timeByService")}>
          <BarList
            emptyText={noData}
            format={(value) => t("dashboard.hours", { value: formatNumber(value) })}
            items={data.processing_time.by_service.map((row) => ({
              key: row.service_id,
              label: tx(row, "service_name"),
              value: row.avg_hours ?? 0,
              note: `(${row.count})`,
            }))}
          />
        </Panel>
        <Panel title={t("dashboard.timeByEmployee")}>
          <BarList
            emptyText={noData}
            format={(value) => t("dashboard.hours", { value: formatNumber(value) })}
            items={data.processing_time.by_employee.map((row) => ({
              key: row.employee_id,
              label: row.employee_name,
              value: row.avg_hours ?? 0,
              note: `(${row.count})`,
            }))}
          />
        </Panel>
        <Panel title={t("dashboard.productivity")}>
          <SimpleTable
            caption={t("dashboard.productivity")}
            rows={data.productivity}
            getRowId={(row) => row.employee_id}
            emptyText={noData}
            columns={[
              { key: "employee", header: t("dashboard.col.employee"), render: (row) => row.employee_name },
              ...(scope === "admin"
                ? [
                    {
                      key: "department",
                      header: t("dashboard.col.department"),
                      render: (row: Dashboard["productivity"][number]) => tx(row, "department_name") || "—",
                    },
                  ]
                : []),
              {
                key: "completed",
                header: t("dashboard.col.completed"),
                numeric: true,
                render: (row) => row.completed,
              },
              {
                key: "rejected",
                header: t("dashboard.col.rejected"),
                numeric: true,
                render: (row) => row.rejected,
              },
              {
                key: "open",
                header: t("dashboard.col.openNow"),
                numeric: true,
                render: (row) => row.open_now,
              },
              {
                key: "hours",
                header: t("dashboard.col.avgHours"),
                numeric: true,
                render: (row) => avg(row.avg_hours),
              },
            ]}
          />
        </Panel>
        <Panel
          title={t("dashboard.stalledTop")}
          action={
            <Button size="small" component={RouterLink} to={`${base}/stalled`}>
              {t("dashboard.allStalled")}
            </Button>
          }
        >
          <SimpleTable
            caption={t("dashboard.stalledTop")}
            rows={data.stalled.top}
            getRowId={(row) => row.request_id}
            emptyText={t("stalled.emptyBody")}
            columns={[
              {
                key: "ref",
                header: t("stalled.reference"),
                render: (row) => (
                  <Link component={RouterLink} to={`${base}/requests/${row.request_id}`} dir="ltr">
                    {row.reference_number}
                  </Link>
                ),
              },
              {
                key: "status",
                header: t("stalled.status"),
                render: (row) => <RequestStatusChip status={row.status} size="small" />,
              },
              {
                key: "delay",
                header: t("stalled.overdue"),
                numeric: true,
                render: (row) => t("stalled.days", { count: Math.max(row.days_overdue, row.days_in_status) }),
              },
            ]}
          />
        </Panel>
        <Panel title={t("dashboard.satisfactionByEmployee")}>
          <SimpleTable
            caption={t("dashboard.satisfactionByEmployee")}
            rows={data.satisfaction.by_employee}
            getRowId={(row) => row.employee_id}
            emptyText={noData}
            columns={[
              { key: "employee", header: t("dashboard.col.employee"), render: (row) => row.employee_name },
              {
                key: "ratings",
                header: t("dashboard.col.ratings"),
                numeric: true,
                render: (row) => row.ratings,
              },
              {
                key: "score",
                header: t("dashboard.col.avgScore"),
                numeric: true,
                render: (row) => avg(row.avg_employee_score),
              },
              {
                key: "complaints",
                header: t("dashboard.col.complaints"),
                numeric: true,
                render: (row) => row.complaints,
              },
            ]}
          />
        </Panel>
        <Panel title={t("dashboard.satisfactionByService")}>
          <SimpleTable
            caption={t("dashboard.satisfactionByService")}
            rows={data.satisfaction.by_service}
            getRowId={(row) => row.service_id}
            emptyText={noData}
            columns={[
              {
                key: "service",
                header: t("dashboard.col.service"),
                render: (row) => tx(row, "service_name"),
              },
              {
                key: "ratings",
                header: t("dashboard.col.ratings"),
                numeric: true,
                render: (row) => row.ratings,
              },
              {
                key: "score",
                header: t("dashboard.col.avgScore"),
                numeric: true,
                render: (row) => avg(row.avg_service_score),
              },
              {
                key: "complaints",
                header: t("dashboard.col.complaints"),
                numeric: true,
                render: (row) => row.complaints,
              },
            ]}
          />
        </Panel>
      </Box>
    </>
  );
}

/** UC-63: test amounts, stated as such on the screen. */
function RevenuePanel({ revenue, scope }: { revenue: Revenue | undefined; scope: ReportScopeName }) {
  const { t } = useTranslation("feedback");
  const theme = useTheme();
  if (!revenue) return null;
  const money = (value: number) => formatMoney(value);
  return (
    <Panel title={t("dashboard.revenue")} hint={t("dashboard.testAmounts")}>
      <Box
        sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" }, mb: 2 }}
      >
        {(
          [
            ["gross", revenue.gross],
            ["refunded", revenue.refunded],
            ["net", revenue.net],
          ] as const
        ).map(([key, value]) => (
          <Box key={key}>
            <Typography variant="body2" color="text.secondary">
              {t(`dashboard.${key}`)}
            </Typography>
            <Typography variant="h6" component="p">
              {money(value)}
            </Typography>
          </Box>
        ))}
        <Box>
          <Typography variant="body2" color="text.secondary">
            {t("dashboard.payments")}
          </Typography>
          <Typography variant="h6" component="p">
            {formatNumber(revenue.payments)}
          </Typography>
        </Box>
      </Box>
      {revenue.payments === 0 ? (
        <Typography color="text.secondary" variant="body2">
          {t("dashboard.noPayments")}
        </Typography>
      ) : (
        <Box
          sx={{
            display: "grid",
            gap: 3,
            gridTemplateColumns: { xs: "1fr", lg: "repeat(3, minmax(0, 1fr))" },
          }}
        >
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              {t("dashboard.revenueByService")}
            </Typography>
            <BarList
              emptyText={t("dashboard.noPayments")}
              format={money}
              items={revenue.by_service.map((row) => ({
                key: row.service_id,
                label: tx(row, "service_name"),
                value: row.net,
              }))}
            />
          </Box>
          {scope === "admin" && (
            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                {t("dashboard.revenueByDepartment")}
              </Typography>
              <BarList
                emptyText={t("dashboard.noPayments")}
                format={money}
                items={revenue.by_department.map((row) => ({
                  key: row.department_id,
                  label: tx(row, "department_name"),
                  value: row.net,
                }))}
              />
            </Box>
          )}
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              {t("dashboard.revenueByDay")}
            </Typography>
            <LineChart
              height={210}
              ariaLabel={t("dashboard.revenueByDay")}
              emptyText={t("dashboard.noPayments")}
              format={money}
              axisFormat={(value) => formatNumber(value)}
              points={revenue.by_day.map((row) => ({
                key: row.day,
                label: formatDate(row.day).replace(/\s*\d{4}$/, ""),
                title: formatDate(row.day),
              }))}
              series={[
                {
                  key: "net",
                  name: t("dashboard.net"),
                  color: theme.palette.primary.main,
                  area: true,
                  values: revenue.by_day.map((row) => row.net),
                },
              ]}
            />
          </Box>
        </Box>
      )}
    </Panel>
  );
}
