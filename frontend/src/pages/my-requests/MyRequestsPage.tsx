import StorefrontRounded from "@mui/icons-material/StorefrontOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate, useSearchParams } from "react-router-dom";

import type { CitizenRequest, RequestStatus } from "@/api/contracts";
import { DataTable, type Column } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { PaymentStateChip, RequestStatusChip } from "@/components/services/StatusChips";
import { useMoney } from "@/features/my-requests/format";
import { useMyRequests } from "@/features/my-requests/hooks";
import { formatDate } from "@/lib/format";
import { tx } from "@/lib/data-text";
import { useColumnFilters, useRememberFilters } from "@/hooks/use-column-filters";

const STATUSES: RequestStatus[] = [
  "DRAFT",
  "NEW",
  "IN_PROGRESS",
  "AWAITING_DOCUMENTS",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
];

/** FR-REQ-07: the citizen's requests and drafts, newest first. */
export default function MyRequestsPage() {
  const { t } = useTranslation("requests");
  const { t: ts } = useTranslation("services");
  const money = useMoney();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = (params.get("status") as RequestStatus) || undefined;
  const columnFilters = useColumnFilters("my-requests");
  const requests = useMyRequests({
    ...columnFilters.params,
    status,
    page: Number(params.get("page")) || 1,
    page_size: Number(params.get("page_size")) || 20,
  });
  useRememberFilters("my-requests", requests.data?.filters, columnFilters.remember);

  const update = (changes: Record<string, string | number | undefined>, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "") next.delete(key);
      else next.set(key, String(value));
    }
    if (resetPage) next.delete("page");
    setParams(next, { replace: true });
  };

  const columns: Column<CitizenRequest>[] = [
    {
      key: "reference",
      filterKey: "reference_number",
      header: t("list.reference"),
      render: (row) => (
        <Box>
          <Typography
            fontWeight={600}
            dir={row.reference_number ? "ltr" : undefined}
            sx={{ textAlign: "start" }}
          >
            {row.reference_number ?? t("draft")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {tx(row, "service_name")}
          </Typography>
        </Box>
      ),
    },
    {
      key: "status",
      filterKey: "status",
      choiceLabel: (value: string) => t(`requestStatus.${value}`),
      header: t("list.status"),
      render: (row) => <RequestStatusChip status={row.status ?? "DRAFT"} />,
    },
    {
      key: "payment",
      header: t("list.payment"),
      hideOnMobile: true,
      render: (row) => (row.status === "DRAFT" ? "—" : <PaymentStateChip state={row.payment_state} />),
    },
    { key: "amount", header: t("list.amount"), hideOnMobile: true, render: (row) => money(row.amount_due) },
    {
      key: "date",
      filterKey: "created_at",
      header: t("list.date"),
      hideOnMobile: true,
      render: (row) => formatDate(row.submitted_at ?? row.created_at),
    },
  ];

  return (
    <>
      <PageHeader
        title={t("list.title")}
        description={t("list.subtitle")}
        actions={
          <Button variant="outlined" startIcon={<StorefrontRounded />} component={RouterLink} to="/services">
            {t("list.toCatalog")}
          </Button>
        }
      />
      <DataTable
        caption={t("list.title")}
        columns={columns}
        rows={requests.data?.items}
        {...columnFilters.tableProps(requests.data?.filters)}
        getRowId={(row) => row.id}
        loading={requests.isPending}
        error={requests.isError ? requests.error : undefined}
        onRetry={() => void requests.refetch()}
        empty={
          <EmptyState
            title={t("list.emptyTitle")}
            description={t(status ? "list.emptyFilteredBody" : "list.emptyBody")}
            action={
              <Button variant="contained" component={RouterLink} to="/services">
                {t("list.toCatalog")}
              </Button>
            }
          />
        }
        pagination={requests.data?.pagination}
        onPageChange={(page) => update({ page }, false)}
        onPageSizeChange={(pageSize) => update({ page_size: pageSize })}
        onRowClick={(row) => navigate(`/citizen/requests/${row.id}`)}
        toolbar={
          <TextField
            select
            size="small"
            label={t("list.status")}
            value={status ?? ""}
            onChange={(event) => update({ status: event.target.value })}
            sx={{ minWidth: 220 }}
          >
            <MenuItem value="">{t("list.allStatuses")}</MenuItem>
            {STATUSES.map((value) => (
              <MenuItem key={value} value={value}>
                {ts(`requestStatus.${value}`)}
              </MenuItem>
            ))}
          </TextField>
        }
      />
    </>
  );
}
