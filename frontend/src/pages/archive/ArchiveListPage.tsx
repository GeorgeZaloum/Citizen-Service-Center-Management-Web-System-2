import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";

import type { ArchivedRequest, FinalStatus } from "@/api/contracts";
import { DataTable, type Column } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { SearchField } from "@/components/common/SearchField";
import { RequestStatusChip } from "@/components/services/StatusChips";
import { useArchive } from "@/features/archive/hooks";
import { useDepartments } from "@/features/departments/hooks";
import { useDebounce } from "@/hooks/use-debounce";
import { formatDate } from "@/lib/format";
import { tx } from "@/lib/data-text";
import { useColumnFilters, useRememberFilters } from "@/hooks/use-column-filters";

import { ARCHIVE_BASE, type ArchiveScope } from "./scope";

const STATUSES: FinalStatus[] = ["COMPLETED", "REJECTED"];

/** FR-ARC-02: search the completed and rejected requests within the caller's scope. */
export default function ArchiveListPage({ scope }: { scope: ArchiveScope }) {
  const { t } = useTranslation("requests");
  const { t: ts } = useTranslation("services");
  const { t: tc } = useTranslation();
  const navigate = useNavigate();
  const isAdmin = scope === "admin";
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const debouncedSearch = useDebounce(search.trim());
  const status = (params.get("status") as FinalStatus) || undefined;
  const closedFrom = params.get("closed_from") ?? "";
  const closedTo = params.get("closed_to") ?? "";
  const departmentId = Number(params.get("department")) || undefined;
  const datesInvalid = !!closedFrom && !!closedTo && closedFrom > closedTo;
  const departments = useDepartments({ page_size: 100 }, isAdmin);
  const columnFilters = useColumnFilters("archive");
  const archive = useArchive({
    ...columnFilters.params,
    search: debouncedSearch || undefined,
    status,
    // The server refuses an end date before the start date; the field shows why instead.
    closed_from: datesInvalid ? undefined : closedFrom || undefined,
    closed_to: datesInvalid ? undefined : closedTo || undefined,
    department_id: isAdmin ? departmentId : undefined,
    page: Number(params.get("page")) || 1,
    page_size: Number(params.get("page_size")) || 20,
  });
  useRememberFilters("archive", archive.data?.filters, columnFilters.remember);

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

  const columns: Column<ArchivedRequest>[] = [
    {
      key: "reference",
      filterKey: "reference_number",
      header: t("archive.reference"),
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
          </Typography>
        </Box>
      ),
    },
    {
      key: "status",
      header: t("archive.status"),
      render: (row) => <RequestStatusChip status={row.final_status} />,
    },
    {
      key: "citizen",
      filterKey: "citizen_name",
      header: t("archive.citizen"),
      hideOnMobile: true,
      render: (row) => row.citizen_name,
    },
    ...(isAdmin
      ? [
          {
            key: "department",
            header: t("archive.department"),
            hideOnMobile: true,
            render: (row: ArchivedRequest) => tx(row, "department_name"),
          },
        ]
      : []),
    {
      key: "closed",
      filterKey: "closed_at",
      header: t("archive.closedAt"),
      hideOnMobile: true,
      render: (row) => formatDate(row.closed_at),
    },
  ];

  const filtered = !!(search || status || closedFrom || closedTo || departmentId);

  return (
    <>
      <PageHeader
        title={t("archive.title")}
        description={t(isAdmin ? "archive.adminSubtitle" : "archive.subtitle")}
      />
      <DataTable
        caption={t("archive.title")}
        columns={columns}
        rows={archive.data?.items}
        {...columnFilters.tableProps(archive.data?.filters)}
        getRowId={(row) => row.id}
        loading={archive.isPending}
        error={archive.isError ? archive.error : undefined}
        onRetry={() => void archive.refetch()}
        empty={
          <EmptyState
            title={t("archive.emptyTitle")}
            description={t("archive.emptyBody")}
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
        pagination={archive.data?.pagination}
        onPageChange={(page) => update({ page }, false)}
        onPageSizeChange={(pageSize) => update({ page_size: pageSize })}
        onRowClick={(row) => navigate(`${ARCHIVE_BASE[scope]}/${row.id}`)}
        toolbar={
          <Box
            sx={{
              display: "flex",
              gap: 1.5,
              flexDirection: { xs: "column", md: "row" },
              alignItems: { md: "flex-start" },
              flexWrap: "wrap",
            }}
          >
            <SearchField
              value={search}
              onChange={setSearch}
              label={t("archive.searchLabel")}
              placeholder={t("archive.searchPlaceholder")}
            />
            <TextField
              select
              size="small"
              label={t("archive.status")}
              value={status ?? ""}
              onChange={(event) => update({ status: event.target.value })}
              sx={{ minWidth: 170 }}
            >
              <MenuItem value="">{t("archive.allStatuses")}</MenuItem>
              {STATUSES.map((value) => (
                <MenuItem key={value} value={value}>
                  {ts(`requestStatus.${value}`)}
                </MenuItem>
              ))}
            </TextField>
            {isAdmin && (
              <TextField
                select
                size="small"
                label={t("archive.department")}
                value={departmentId ?? ""}
                onChange={(event) => update({ department: event.target.value })}
                sx={{ minWidth: 180 }}
              >
                <MenuItem value="">{t("archive.allDepartments")}</MenuItem>
                {departments.data?.items.map((department) => (
                  <MenuItem key={department.id} value={department.id}>
                    {tx(department)}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField
              type="date"
              size="small"
              label={t("archive.closedFrom")}
              value={closedFrom}
              onChange={(event) => update({ closed_from: event.target.value })}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { dir: "ltr" } }}
            />
            <TextField
              type="date"
              size="small"
              label={t("archive.closedTo")}
              value={closedTo}
              onChange={(event) => update({ closed_to: event.target.value })}
              error={datesInvalid}
              helperText={datesInvalid ? t("archive.datesInvalid") : undefined}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { dir: "ltr" } }}
            />
          </Box>
        }
      />
    </>
  );
}
