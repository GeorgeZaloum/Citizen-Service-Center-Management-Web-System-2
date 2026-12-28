import AddRounded from "@mui/icons-material/AddOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useNavigate, useSearchParams } from "react-router-dom";

import type { Service, ServiceStatus } from "@/api/contracts";
import { DataTable, type Column } from "@/components/common/DataTable";
import { SearchField } from "@/components/common/SearchField";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { ServiceStatusChip } from "@/components/services/StatusChips";
import { useDepartments } from "@/features/departments/hooks";
import { costLabel, daysLabel } from "@/features/services/format";
import { useServices } from "@/features/services/hooks";
import { useDebounce } from "@/hooks/use-debounce";
import { formatNumber } from "@/lib/format";
import { tx } from "@/lib/data-text";
import { useColumnFilters, useRememberFilters } from "@/hooks/use-column-filters";

const STATUSES: ServiceStatus[] = ["DRAFT", "ACTIVE", "SUSPENDED"];

/**
 * Manager: the department's services (UC-20 entry point). Administrator: the services of every
 * department with a department filter (UC-26 step 2). The server limits each to its scope.
 */
export default function ServicesListPage({ scope }: { scope: "manager" | "admin" }) {
  const { t } = useTranslation("services");
  const { t: tc } = useTranslation();
  const navigate = useNavigate();
  const isAdmin = scope === "admin";
  const base = isAdmin ? "/admin/services" : "/manager/services";
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const debouncedSearch = useDebounce(search.trim());
  const status = (params.get("status") as ServiceStatus) || undefined;
  const departmentId = Number(params.get("department")) || undefined;
  const departments = useDepartments({ page_size: 100 }, isAdmin);
  const columnFilters = useColumnFilters("services");
  const services = useServices({
    ...columnFilters.params,
    status,
    search: debouncedSearch || undefined,
    department_id: isAdmin ? departmentId : undefined,
    page: Number(params.get("page")) || 1,
    page_size: Number(params.get("page_size")) || 20,
  });
  useRememberFilters("services", services.data?.filters, columnFilters.remember);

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

  const columns: Column<Service>[] = [
    {
      key: "name",
      filterKey: "name",
      header: t("fields.name"),
      render: (row) => (
        <Box>
          <Typography fontWeight={600}>{tx(row)}</Typography>
          <Typography variant="body2" color="text.secondary">
            {isAdmin ? row.department_name : daysLabel(t, row.completion_days)}
          </Typography>
        </Box>
      ),
    },
    {
      key: "status",
      filterKey: "status",
      choiceLabel: (value: string) => t(`serviceStatus.${value}`),
      header: t("fields.status"),
      render: (row) => (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5, alignItems: "flex-start" }}>
          <ServiceStatusChip status={row.status ?? "DRAFT"} />
          {row.suspended_by_admin && (
            <Typography variant="caption" color="warning.dark">
              {t("builder.suspendedByAdmin")}
            </Typography>
          )}
        </Box>
      ),
    },
    { key: "cost", header: t("catalog.cost"), hideOnMobile: true, render: (row) => costLabel(t, row) },
    {
      key: "version",
      filterKey: "current_version",
      header: t("fields.version"),
      hideOnMobile: true,
      render: (row) => (row.current_version ? formatNumber(row.current_version) : t("builder.noVersion")),
    },
    {
      key: "requests",
      header: t("fields.requests"),
      hideOnMobile: true,
      render: (row) => formatNumber(row.request_count),
    },
  ];

  return (
    <>
      <PageHeader
        title={t(isAdmin ? "builder.adminListTitle" : "builder.listTitle")}
        description={t(isAdmin ? "builder.adminListSubtitle" : "builder.listSubtitle")}
        actions={
          !isAdmin && (
            <Button variant="contained" startIcon={<AddRounded />} component={RouterLink} to={`${base}/new`}>
              {t("builder.add")}
            </Button>
          )
        }
      />
      <DataTable
        caption={t(isAdmin ? "builder.adminListTitle" : "builder.listTitle")}
        columns={columns}
        rows={services.data?.items}
        {...columnFilters.tableProps(services.data?.filters)}
        getRowId={(row) => row.id}
        loading={services.isPending}
        error={services.isError ? services.error : undefined}
        onRetry={() => void services.refetch()}
        empty={
          <EmptyState
            title={t("builder.emptyTitle")}
            description={t("builder.emptyBody")}
            action={
              (status || search || departmentId) && (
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
        pagination={services.data?.pagination}
        onPageChange={(page) => update({ page }, false)}
        onPageSizeChange={(pageSize) => update({ page_size: pageSize })}
        onRowClick={(row) => navigate(`${base}/${row.id}`)}
        toolbar={
          <Box
            sx={{
              display: "flex",
              gap: 1.5,
              flexDirection: { xs: "column", md: "row" },
              alignItems: { md: "center" },
              flexWrap: "wrap",
            }}
          >
            <SearchField
              value={search}
              onChange={setSearch}
              label={t("builder.searchLabel")}
              placeholder={t("builder.searchPlaceholder")}
            />
            {isAdmin && (
              <TextField
                select
                size="small"
                label={t("fields.department")}
                value={departmentId ?? ""}
                onChange={(event) => update({ department: event.target.value })}
                sx={{ minWidth: 200 }}
              >
                <MenuItem value="">{t("builder.allDepartments")}</MenuItem>
                {departments.data?.items.map((department) => (
                  <MenuItem key={department.id} value={department.id}>
                    {tx(department)}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <ToggleButtonGroup
              size="small"
              exclusive
              value={status ?? ""}
              onChange={(_event, value: string | null) => update({ status: value ?? "" })}
              aria-label={t("fields.status")}
              sx={{ flexWrap: "wrap" }}
            >
              <ToggleButton value="">{t("builder.allStatuses")}</ToggleButton>
              {STATUSES.map((value) => (
                <ToggleButton key={value} value={value}>
                  {t(`serviceStatus.${value}`)}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Box>
        }
      />
    </>
  );
}
