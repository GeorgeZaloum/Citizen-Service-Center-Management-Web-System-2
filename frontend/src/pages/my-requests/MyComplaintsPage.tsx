import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate, useParams, useSearchParams } from "react-router-dom";

import type { MyComplaint } from "@/api/contracts";
import { DataTable, type Column } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { InfoList } from "@/components/common/InfoList";
import { PageHeader } from "@/components/common/PageHeader";
import { useMyComplaint, useMyComplaints } from "@/features/feedback/hooks";
import { formatDate, formatDateTime } from "@/lib/format";
import { ComplaintStatusChip } from "@/pages/complaints/ComplaintStatusChip";
import { tx } from "@/lib/data-text";
import { useColumnFilters, useRememberFilters } from "@/hooks/use-column-filters";

import { PageLoader, Section } from "./RequestParts";

/** UC-57 Follow My Complaints: only the citizen's own, without the names of staff. */
export default function MyComplaintsPage() {
  const { t } = useTranslation("feedback");
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const columnFilters = useColumnFilters("my-complaints");
  const complaints = useMyComplaints({
    ...columnFilters.params,
    page: Number(params.get("page")) || 1,
    page_size: Number(params.get("page_size")) || 20,
  });
  useRememberFilters("my-complaints", complaints.data?.filters, columnFilters.remember);
  const columns: Column<MyComplaint>[] = [
    {
      key: "number",
      filterKey: "number",
      header: t("mine.number"),
      render: (row) => (
        <Typography fontWeight={600} dir="ltr" sx={{ textAlign: "start" }}>
          {row.number}
        </Typography>
      ),
    },
    {
      key: "request",
      filterKey: "reference_number",
      header: t("mine.request"),
      render: (row) => (
        <Box>
          <Typography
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
          </Typography>
        </Box>
      ),
    },
    {
      key: "subject",
      filterKey: "subject_type",
      choiceLabel: (value: string) => t(`subject.${value}`),
      header: t("mine.subject"),
      hideOnMobile: true,
      render: (row) => t(`subject.${row.subject_type}`),
    },
    {
      key: "status",
      filterKey: "status",
      choiceLabel: (value: string) => t(`status.${value}`),
      header: t("mine.status"),
      render: (row) => <ComplaintStatusChip status={row.status ?? "OPEN"} />,
    },
    {
      key: "date",
      filterKey: "created_at",
      header: t("mine.date"),
      hideOnMobile: true,
      render: (row) => formatDate(row.created_at),
    },
  ];
  return (
    <>
      <PageHeader title={t("mine.title")} description={t("mine.subtitle")} />
      <DataTable
        caption={t("mine.title")}
        columns={columns}
        rows={complaints.data?.items}
        {...columnFilters.tableProps(complaints.data?.filters)}
        getRowId={(row) => row.id}
        loading={complaints.isPending}
        error={complaints.isError ? complaints.error : undefined}
        onRetry={() => void complaints.refetch()}
        empty={<EmptyState title={t("mine.emptyTitle")} description={t("mine.emptyBody")} />}
        pagination={complaints.data?.pagination}
        onPageChange={(page) =>
          setParams({ ...Object.fromEntries(params), page: String(page) }, { replace: true })
        }
        onPageSizeChange={(size) => setParams({ page_size: String(size) }, { replace: true })}
        onRowClick={(row) => navigate(`/citizen/complaints/${row.id}`)}
      />
    </>
  );
}

export function MyComplaintPage() {
  const { t } = useTranslation("feedback");
  const id = Number(useParams().complaintId);
  const complaint = useMyComplaint(id);
  const crumbs = [{ label: t("mine.title"), to: "/citizen/complaints" }];
  if (complaint.isError) {
    return (
      <>
        <PageHeader title={t("mine.title")} breadcrumbs={crumbs} />
        <ErrorState error={complaint.error} onRetry={() => void complaint.refetch()} />
      </>
    );
  }
  if (!complaint.data) return <PageLoader />;
  const data = complaint.data;
  return (
    <>
      <PageHeader
        title={t("mine.detailTitle", { number: data.number })}
        description={<ComplaintStatusChip status={data.status ?? "OPEN"} />}
        breadcrumbs={[...crumbs, { label: data.number ?? "" }]}
        actions={
          <Button component={RouterLink} to={`/citizen/requests/${data.request_id}`} variant="outlined">
            {t("mine.openRequest")}
          </Button>
        }
      />
      <Box sx={{ display: "grid", gap: 3, maxWidth: 820 }}>
        <Section title={t("mine.text")}>
          <InfoList
            items={[
              { label: t("mine.request"), value: <span dir="ltr">{data.reference_number}</span> },
              { label: t("mine.subject"), value: t(`subject.${data.subject_type}`) },
              { label: t("mine.date"), value: formatDateTime(data.created_at) },
            ]}
          />
          <Typography sx={{ whiteSpace: "pre-wrap", mt: 2 }}>{data.text}</Typography>
        </Section>
        {data.status === "CLOSED" ? (
          <Section title={t("mine.action")} hint={`${t("mine.closedAt")}: ${formatDateTime(data.closed_at)}`}>
            <Typography sx={{ whiteSpace: "pre-wrap" }}>{data.action_taken}</Typography>
          </Section>
        ) : (
          <Alert severity="info">{t("mine.waiting")}</Alert>
        )}
      </Box>
    </>
  );
}
