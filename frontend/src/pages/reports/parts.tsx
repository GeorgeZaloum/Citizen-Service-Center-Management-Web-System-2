import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import MenuItem from "@mui/material/MenuItem";
import Skeleton from "@mui/material/Skeleton";
import { alpha, useTheme } from "@mui/material/styles";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useReportFilters } from "@/features/reports/hooks";
import { numericSx } from "@/app/theme/theme";
import { tx } from "@/lib/data-text";
import { formatNumber } from "@/lib/format";

import { today, type ReportScopeName, type useScopeParams } from "./scope";

/** UC-60 step 3, UC-64 step 2: the period and the filters the role is allowed. */
export function ScopeFilters({
  scope,
  state,
  showService = true,
  showEmployee = true,
}: {
  scope: ReportScopeName;
  state: ReturnType<typeof useScopeParams>;
  showService?: boolean;
  showEmployee?: boolean;
}) {
  const { t } = useTranslation("feedback");
  const options = useReportFilters();
  const department = state.params.get("department") ?? "";
  const services = (options.data?.services ?? []).filter(
    (service) => !department || String(service.department_id) === department,
  );
  const employees = (options.data?.employees ?? []).filter(
    (employee) => !department || String(employee.department_id) === department,
  );
  return (
    <Box
      sx={{
        display: "flex",
        gap: 1.5,
        flexWrap: "wrap",
        alignItems: "flex-start",
        p: 1.5,
        mb: 0.5,
        borderRadius: 1,
        border: 1,
        borderColor: "divider",
        bgcolor: "background.paper",
        // One row of compact fields on wide screens, two per row on phones.
        "& > .MuiTextField-root": { width: "auto", flex: "1 1 150px", maxWidth: { sm: 220 } },
      }}
    >
      <TextField
        type="date"
        size="small"
        label={t("period.from")}
        value={state.dateFrom}
        onChange={(event) => state.update({ date_from: event.target.value })}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { dir: "ltr", max: today() } }}
      />
      <TextField
        type="date"
        size="small"
        label={t("period.to")}
        value={state.dateTo}
        onChange={(event) => state.update({ date_to: event.target.value })}
        error={state.invalid}
        helperText={state.invalid ? t("period.invalid") : undefined}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { dir: "ltr", max: today() } }}
      />
      {scope === "admin" && (
        <TextField
          select
          size="small"
          label={t("period.department")}
          value={department}
          onChange={(event) => state.update({ department: event.target.value, service: "", employee: "" })}
          sx={{ minWidth: 170 }}
        >
          <MenuItem value="">{t("period.allDepartments")}</MenuItem>
          {options.data?.departments?.map((item) => (
            <MenuItem key={item.id} value={String(item.id)}>
              {tx(item)}
            </MenuItem>
          ))}
        </TextField>
      )}
      {showService && (
        <TextField
          select
          size="small"
          label={t("period.service")}
          value={state.params.get("service") ?? ""}
          onChange={(event) => state.update({ service: event.target.value })}
          sx={{ minWidth: 170 }}
        >
          <MenuItem value="">{t("period.allServices")}</MenuItem>
          {services.map((item) => (
            <MenuItem key={item.id} value={String(item.id)}>
              {tx(item)}
            </MenuItem>
          ))}
        </TextField>
      )}
      {showEmployee && (
        <TextField
          select
          size="small"
          label={t("period.employee")}
          value={state.params.get("employee") ?? ""}
          onChange={(event) => state.update({ employee: event.target.value })}
          sx={{ minWidth: 170 }}
        >
          <MenuItem value="">{t("period.allEmployees")}</MenuItem>
          {employees.map((item) => (
            <MenuItem key={item.id} value={String(item.id)}>
              {item.name}
            </MenuItem>
          ))}
        </TextField>
      )}
      <Button color="inherit" onClick={state.reset} sx={{ mt: 0.25 }}>
        {t("period.reset")}
      </Button>
    </Box>
  );
}

/** An indicator: a value read from the API, or "No data for this period" (never an estimate). */
export function KpiCard({
  label,
  value,
  hint,
  icon,
  tone = "primary",
  loading,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon: ReactNode;
  tone?: "primary" | "gold" | "error";
  loading?: boolean;
}) {
  const theme = useTheme();
  const color =
    tone === "gold"
      ? theme.palette.gold.main
      : tone === "error"
        ? theme.palette.error.main
        : theme.palette.primary.main;
  return (
    <Card sx={{ height: "100%", position: "relative" }}>
      <Box
        aria-hidden="true"
        sx={{
          position: "absolute",
          insetInlineStart: 18,
          top: 0,
          width: 28,
          height: 3,
          borderRadius: "0 0 3px 3px",
          bgcolor: color,
        }}
      />
      <CardContent sx={{ p: 2.25, "&:last-child": { pb: 2.25 }, display: "grid", gap: 1.25 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
          <Box
            aria-hidden="true"
            sx={{
              width: 34,
              height: 34,
              borderRadius: `${theme.radii.radiusSmall}px`,
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
              color: "text.secondary",
              bgcolor: "surface.sunken",
              "& svg": { fontSize: 19 },
            }}
          >
            {icon}
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500, lineHeight: 1.4 }}>
            {label}
          </Typography>
        </Box>
        <Typography
          component="p"
          sx={{
            fontFamily: theme.typography.h1.fontFamily,
            fontWeight: 600,
            fontSize: "1.6rem",
            lineHeight: 1.15,
            ...numericSx,
          }}
        >
          {loading ? <Skeleton width={60} /> : value}
        </Typography>
        {hint && (
          <Typography variant="caption" color="text.secondary" component="div">
            {hint}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

export function Panel({
  title,
  hint,
  children,
  action,
}: {
  title: string;
  hint?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card sx={{ height: "100%" }}>
      <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
        <Box
          sx={{ display: "flex", justifyContent: "space-between", gap: 2, alignItems: "flex-start", mb: 2 }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6" component="h2" sx={{ fontWeight: 600, fontSize: "1rem" }}>
              {title}
            </Typography>
            {hint && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                {hint}
              </Typography>
            )}
          </Box>
          {action}
        </Box>
        {children}
      </CardContent>
    </Card>
  );
}

/** A horizontal bar chart drawn with plain boxes: label, bar, value. */
export function BarList({
  items,
  emptyText,
  format = (value) => formatNumber(value),
}: {
  items: { key: string | number; label: string; value: number; note?: string }[];
  emptyText: string;
  format?: (value: number) => string;
}) {
  const theme = useTheme();
  const max = Math.max(...items.map((item) => item.value), 0);
  if (!items.length || max === 0) {
    return (
      <Typography color="text.secondary" variant="body2">
        {emptyText}
      </Typography>
    );
  }
  return (
    <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 1.25 }}>
      {items.map((item) => (
        <Box component="li" key={item.key}>
          <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, mb: 0.5 }}>
            <Typography variant="body2" noWrap title={item.label}>
              {item.label}
            </Typography>
            <Typography variant="body2" fontWeight={600} sx={{ flexShrink: 0 }}>
              {format(item.value)}
              {item.note && (
                <Typography component="span" variant="caption" color="text.secondary" sx={{ ms: 0.5 }}>
                  {" "}
                  {item.note}
                </Typography>
              )}
            </Typography>
          </Box>
          <Box sx={{ height: 8, borderRadius: 4, bgcolor: alpha(theme.palette.primary.main, 0.1) }}>
            <Box
              sx={{
                height: "100%",
                width: `${Math.max((item.value / max) * 100, 2)}%`,
                borderRadius: 4,
                bgcolor: "primary.main",
              }}
            />
          </Box>
        </Box>
      ))}
    </Box>
  );
}

export interface SimpleColumn<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  numeric?: boolean;
}

/** A small read-only table of an indicator (no paging: the rows are already aggregated). */
export function SimpleTable<T>({
  columns,
  rows,
  getRowId,
  emptyText,
  caption,
}: {
  columns: SimpleColumn<T>[];
  rows: T[];
  getRowId: (row: T) => string | number;
  emptyText: string;
  caption: string;
}) {
  if (!rows.length) {
    return (
      <Typography color="text.secondary" variant="body2">
        {emptyText}
      </Typography>
    );
  }
  return (
    <TableContainer>
      <Table size="small" aria-label={caption}>
        <TableHead>
          <TableRow>
            {columns.map((column) => (
              <TableCell
                key={column.key}
                align={column.numeric ? "center" : undefined}
                sx={{ fontWeight: 600 }}
              >
                {column.header}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={getRowId(row)}>
              {columns.map((column) => (
                <TableCell key={column.key} align={column.numeric ? "center" : undefined}>
                  {column.render(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
