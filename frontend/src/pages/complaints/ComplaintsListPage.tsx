import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";

import type { ComplaintLevel, ComplaintRow, ComplaintStatus, ComplaintSubject } from "@/api/contracts";
import { DataTable, type Column } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { SearchField } from "@/components/common/SearchField";
import { useComplaints } from "@/features/feedback/hooks";
import { useReportFilters } from "@/features/reports/hooks";
import { useDebounce } from "@/hooks/use-debounce";
import { formatDate } from "@/lib/format";
import { AREA_BASE, type ReportScopeName } from "@/pages/reports/scope";
import { tx } from "@/lib/data-text";
import { useColumnFilters, useRememberFilters } from "@/hooks/use-column-filters";

import { ComplaintStatusChip } from "./ComplaintStatusChip";

const STATUSES: ComplaintStatus[] = ["OPEN", "IN_REVIEW", "CLOSED"];
const SUBJECTS: ComplaintSubject[] = ["EMPLOYEE", "DEPT_MANAGER"];
const LEVELS: ComplaintLevel[] = ["DEPT_MANAGER", "SYSTEM_ADMIN"];

/** UC-58 (the complaints routed to a Department Manager) and UC-59 (the oversight of every complaint). */
export default function ComplaintsListPage({ scope }: { scope: ReportScopeName }) {
  const { t } = useTranslation("feedback");
  const { t: tc } = useTranslation();
  const navigate = useNavigate();
  const isAdmin = scope === "admin";
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const debouncedSearch = useDebounce(search.trim());
  const status = (params.get("status") as ComplaintStatus) || undefined;
  const subject = (params.get("subject_type") as ComplaintSubject) || undefined;
  const level = (params.get("routed_to") as ComplaintLevel) || undefined;
  const department = Number(params.get("department")) || undefined;
  const options = useReportFilters();
  const columnFilters = useColumnFilters("complaints");
  const complaints = useComplaints({
    ...columnFilters.params,
    search: debouncedSearch || undefined,
    status,
    subject_type: subject,
    routed_to: isAdmin ? level : undefined,
    department: isAdmin ? department : undefined,
    page: Number(params.get("page")) || 1,
    page_size: Number(params.get("page_size")) || 20,
  });
  useRememberFilters("complaints", complaints.data?.filters, columnFilters.remember);

  const update = (changes: Record<string, string | number | undefined>, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "") next.delete(key);
      else next.set(key, String(value));
    }
    if (resetPage) next.delete("page");
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if ((params.get("search") ?? "") !== debouncedSearch) update({ search: debouncedSearch });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const columns: Column<ComplaintRow>[] = [
    {
      key: "number",
      filterKey: "number",
      header: t("mine.number"),
      render: (row) => (
        <Box>
          <Typography fontWeight={600} dir="ltr" sx={{ textAlign: "start" }}>
            {row.number}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            <span dir="ltr">{row.reference_number}</span> · {tx(row, "service_name")}
          </Typography>
        </Box>
      ),
    },
    {
      key: "status",
      filterKey: "status",
      choiceLabel: (value: string) => t(`status.${value}`),
      header: t("mine.status"),
      render: (row) => <ComplaintStatusChip status={row.status ?? "OPEN"} />,
    },
    {
      key: "subject",
      filterKey: "subject_type",
      choiceLabel: (value: string) => t(`staffSubject.${value}`),
      header: t("handle.subject"),
      render: (row) =>
        row.subject_type === "EMPLOYEE"
          ? (row.subject_name ?? t("staffSubject.EMPLOYEE"))
          : t("staffSubject.DEPT_MANAGER"),
    },
    ...(isAdmin
      ? [
          {
            key: "department",
            header: t("handle.department"),
            hideOnMobile: true,
            render: (row: ComplaintRow) => tx(row, "department_name"),
          },
          {
            key: "level",
            filterKey: "routed_to",
            choiceLabel: (value: string) => t(`level.${value}`),
            header: t("handle.level"),
            hideOnMobile: true,
            render: (row: ComplaintRow) => t(`level.${row.routed_to}`),
          },
        ]
      : []),
    {
      key: "citizen",
      filterKey: "citizen",
      header: t("handle.citizen"),
      hideOnMobile: true,
      render: (row) => row.citizen_name,
    },
    {
      key: "date",
      filterKey: "created_at",
      header: t("mine.date"),
      hideOnMobile: true,
      render: (row) => formatDate(row.created_at),
    },
  ];

  const filtered = !!(search || status || subject || level || department);

  return (
    <>
      <PageHeader
        title={t("handle.title")}
        description={t(isAdmin ? "handle.adminSubtitle" : "handle.managerSubtitle")}
      />
      {isAdmin && !!complaints.data?.open_by_department?.length && (
        <Box sx={{ mb: 2 }}>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            {t("handle.openByDepartment")}
          </Typography>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            {complaints.data.open_by_department.map((row) => (
              <Chip
                key={row.department_id}
                label={`${tx(row, "department_name")}: ${row.open}`}
                onClick={() => update({ department: row.department_id })}
                color={department === row.department_id ? "primary" : "default"}
              />
            ))}
          </Stack>
        </Box>
      )}
      <DataTable
        caption={t("handle.title")}
        columns={columns}
        rows={complaints.data?.items}
        {...columnFilters.tableProps(complaints.data?.filters)}
        getRowId={(row) => row.id}
        loading={complaints.isPending}
        error={complaints.isError ? complaints.error : undefined}
        onRetry={() => void complaints.refetch()}
        empty={
          <EmptyState
            title={t("handle.emptyTitle")}
            description={t("handle.emptyBody")}
            action={
              filtered && (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setSearch("");
                    setParams(new URLSearchParams(), { replace: true });
                  }}
                >
                  {tc("actions.clearFilters")}
                </Button>
              )
            }
          />
        }
        pagination={complaints.data?.pagination}
        onPageChange={(page) => update({ page }, false)}
        onPageSizeChange={(pageSize) => update({ page_size: pageSize })}
        onRowClick={(row) => navigate(`${AREA_BASE[scope]}/complaints/${row.id}`)}
        toolbar={
          <Box
            sx={{ display: "flex", gap: 1.5, flexDirection: { xs: "column", md: "row" }, flexWrap: "wrap" }}
          >
            <SearchField
              value={search}
              onChange={setSearch}
              label={t("handle.searchLabel")}
              placeholder={t("handle.searchPlaceholder")}
            />
            <TextField
              select
              size="small"
              label={t("mine.status")}
              value={status ?? ""}
              onChange={(event) => update({ status: event.target.value })}
              sx={{ minWidth: 150 }}
            >
              <MenuItem value="">{t("handle.allStatuses")}</MenuItem>
              {STATUSES.map((value) => (
                <MenuItem key={value} value={value}>
                  {t(`status.${value}`)}
                </MenuItem>
              ))}
            </TextField>
            {isAdmin && (
              <>
                <TextField
                  select
                  size="small"
                  label={t("handle.subject")}
                  value={subject ?? ""}
                  onChange={(event) => update({ subject_type: event.target.value })}
                  sx={{ minWidth: 150 }}
                >
                  <MenuItem value="">{t("handle.allSubjects")}</MenuItem>
                  {SUBJECTS.map((value) => (
                    <MenuItem key={value} value={value}>
                      {t(`staffSubject.${value}`)}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  select
                  size="small"
                  label={t("handle.level")}
                  value={level ?? ""}
                  onChange={(event) => update({ routed_to: event.target.value })}
                  sx={{ minWidth: 150 }}
                >
                  <MenuItem value="">{t("handle.allLevels")}</MenuItem>
                  {LEVELS.map((value) => (
                    <MenuItem key={value} value={value}>
                      {t(`level.${value}`)}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  select
                  size="small"
                  label={t("handle.department")}
                  value={department ? String(department) : ""}
                  onChange={(event) => update({ department: event.target.value })}
                  sx={{ minWidth: 160 }}
                >
                  <MenuItem value="">{t("handle.allDepartments")}</MenuItem>
                  {options.data?.departments?.map((item) => (
                    <MenuItem key={item.id} value={String(item.id)}>
                      {item.name}
                    </MenuItem>
                  ))}
                </TextField>
              </>
            )}
          </Box>
        }
      />
    </>
  );
}
