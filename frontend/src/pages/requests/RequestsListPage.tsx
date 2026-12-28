import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import MenuItem from "@mui/material/MenuItem";
import Switch from "@mui/material/Switch";
import FormControlLabel from "@mui/material/FormControlLabel";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";

import type { RequestStatus, ServiceRequest } from "@/api/contracts";
import { DataTable, type Column } from "@/components/common/DataTable";
import { SearchField } from "@/components/common/SearchField";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { PaymentStateChip, RequestStatusChip } from "@/components/services/StatusChips";
import { useDepartments } from "@/features/departments/hooks";
import { useRequests, useTakeRequest } from "@/features/requests/hooks";
import { useUsers } from "@/features/users/hooks";
import { useDebounce } from "@/hooks/use-debounce";
import { errorMessage } from "@/lib/error-messages";
import { formatDate } from "@/lib/format";
import { toast } from "@/lib/toast";
import { tx } from "@/lib/data-text";
import { useColumnFilters, useRememberFilters } from "@/hooks/use-column-filters";

const STATUSES: RequestStatus[] = [
  "NEW",
  "IN_PROGRESS",
  "AWAITING_DOCUMENTS",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
];

export type RequestsScope = "employee" | "manager" | "admin";

/** A row's button: the server said this employee may take the request now (UC-45). */
function TakeButton({ row, path }: { row: ServiceRequest; path: string }) {
  const { t } = useTranslation("notifications");
  const navigate = useNavigate();
  const take = useTakeRequest(row.id);
  return (
    <Button
      size="small"
      variant="contained"
      disabled={take.isPending}
      onClick={(event) => {
        event.stopPropagation();
        take.mutate(undefined, {
          onSuccess: () => {
            toast.success(t("assign.taken"));
            navigate(`${path}/${row.id}`);
          },
          onError: (error) => toast.error(errorMessage(error)),
        });
      }}
    >
      {t("assign.take")}
    </Button>
  );
}

/**
 * The requests of the caller's scope, oldest first: UC-44 for the employee, UC-46 for the
 * Department Manager and UC-48 for the System Administrator.
 */
export default function RequestsListPage({ scope }: { scope: RequestsScope }) {
  const { t } = useTranslation("services");
  const { t: tn } = useTranslation("notifications");
  const { t: tc } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const debouncedSearch = useDebounce(search.trim());
  const status = (params.get("status") as RequestStatus) || undefined;
  const assignedToMe = params.get("mine") === "1";
  const unassigned = params.get("unassigned") === "1";
  const employeeId = Number(params.get("employee")) || undefined;
  const departmentId = Number(params.get("department")) || undefined;
  const path = `/${scope}/requests`;
  const employees = useUsers({ role: "EMPLOYEE", page_size: 100 }, scope === "manager");
  const departments = useDepartments({ page_size: 100 }, scope === "admin");
  const columnFilters = useColumnFilters("requests");
  const requests = useRequests({
    ...columnFilters.params,
    status,
    search: debouncedSearch || undefined,
    assigned_to_me: assignedToMe || undefined,
    unassigned: unassigned || undefined,
    assigned_to: employeeId,
    department: departmentId,
    page: Number(params.get("page")) || 1,
    page_size: Number(params.get("page_size")) || 20,
  });
  useRememberFilters("requests", requests.data?.filters, columnFilters.remember);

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

  const columns: Column<ServiceRequest>[] = [
    {
      key: "reference",
      filterKey: "reference_number",
      header: t("requests.reference"),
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
      filterKey: "status",
      choiceLabel: (value: string) => t(`requestStatus.${value}`),
      header: t("fields.status"),
      render: (row) => <RequestStatusChip status={row.status ?? "NEW"} />,
    },
    ...(scope === "admin"
      ? [
          {
            key: "department",
            filterKey: "department",
            header: tn("assign.department_column"),
            hideOnMobile: true,
            render: (row: ServiceRequest) => tx(row, "department_name"),
          },
        ]
      : []),
    {
      key: "citizen",
      filterKey: "citizen",
      header: t("requests.citizen"),
      hideOnMobile: true,
      render: (row) => row.citizen_name,
    },
    {
      key: "payment",
      header: tn("assign.payment"),
      hideOnMobile: true,
      render: (row) => <PaymentStateChip state={row.payment_state} />,
    },
    {
      key: "assigned",
      filterKey: "assigned_to",
      header: t("requests.assignedTo"),
      hideOnMobile: true,
      render: (row) =>
        row.assigned_to?.full_name ?? (
          <Typography variant="body2" color="text.secondary">
            {t("requests.unassigned")}
          </Typography>
        ),
    },
    {
      key: "submitted",
      filterKey: "submitted_at",
      header: t("requests.submittedAt"),
      hideOnMobile: true,
      render: (row) => formatDate(row.submitted_at),
    },
    {
      key: "due",
      filterKey: "due_at",
      header: tn("assign.dueDate"),
      hideOnMobile: true,
      render: (row) => (
        <Box sx={{ display: "flex", gap: 0.75, alignItems: "center", flexWrap: "wrap" }}>
          {formatDate(row.due_at)}
          {row.is_overdue && <Chip size="small" color="error" label={tn("assign.overdue")} />}
        </Box>
      ),
    },
    ...(scope === "employee"
      ? [
          {
            key: "take",
            header: "",
            render: (row: ServiceRequest) =>
              row.actions.includes("TAKE") ? <TakeButton row={row} path={path} /> : null,
          },
        ]
      : []),
  ];

  const titles = {
    employee: [t("requests.listTitle"), t("requests.listSubtitle")],
    manager: [tn("assign.managerTitle"), tn("assign.managerSubtitle")],
    admin: [tn("assign.adminTitle"), tn("assign.adminSubtitle")],
  }[scope];

  return (
    <>
      <PageHeader title={titles[0]} description={titles[1]} />
      <DataTable
        caption={titles[0]}
        columns={columns}
        rows={requests.data?.items}
        {...columnFilters.tableProps(requests.data?.filters)}
        getRowId={(row) => row.id}
        loading={requests.isPending}
        error={requests.isError ? requests.error : undefined}
        onRetry={() => void requests.refetch()}
        empty={
          <EmptyState
            title={t("requests.emptyTitle")}
            description={t("requests.emptyBody")}
            action={
              (status || search || assignedToMe || unassigned || employeeId || departmentId) && (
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
        pagination={requests.data?.pagination}
        onPageChange={(page) => update({ page }, false)}
        onPageSizeChange={(pageSize) => update({ page_size: pageSize })}
        onRowClick={(row) => navigate(`${path}/${row.id}`)}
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
              label={t("requests.searchLabel")}
              placeholder={t("requests.searchPlaceholder")}
            />
            <TextField
              select
              size="small"
              label={t("fields.status")}
              value={status ?? ""}
              onChange={(event) => update({ status: event.target.value })}
              sx={{ minWidth: 200 }}
            >
              <MenuItem value="">{t("requests.allStatuses")}</MenuItem>
              {STATUSES.map((value) => (
                <MenuItem key={value} value={value}>
                  {t(`requestStatus.${value}`)}
                </MenuItem>
              ))}
            </TextField>
            {scope === "admin" && (
              <TextField
                select
                size="small"
                label={tn("assign.department")}
                value={departmentId ?? ""}
                onChange={(event) => update({ department: event.target.value })}
                sx={{ minWidth: 200 }}
              >
                <MenuItem value="">{tn("assign.allDepartments")}</MenuItem>
                {departments.data?.items.map((department) => (
                  <MenuItem key={department.id} value={department.id}>
                    {department.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            {scope === "manager" && (
              <TextField
                select
                size="small"
                label={tn("assign.employee")}
                value={employeeId ?? ""}
                onChange={(event) => update({ employee: event.target.value })}
                sx={{ minWidth: 200 }}
              >
                <MenuItem value="">{tn("assign.allEmployees")}</MenuItem>
                {employees.data?.items.map((employee) => (
                  <MenuItem key={employee.id} value={employee.id}>
                    {employee.full_name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            {scope === "employee" && (
              <FormControlLabel
                control={
                  <Switch
                    checked={assignedToMe}
                    onChange={(event) => update({ mine: event.target.checked ? "1" : "" })}
                  />
                }
                label={t("requests.assignedToMe")}
              />
            )}
            {scope !== "admin" && (
              <FormControlLabel
                control={
                  <Switch
                    checked={unassigned}
                    onChange={(event) => update({ unassigned: event.target.checked ? "1" : "" })}
                  />
                }
                label={tn("assign.unassignedOnly")}
              />
            )}
          </Box>
        }
      />
    </>
  );
}
