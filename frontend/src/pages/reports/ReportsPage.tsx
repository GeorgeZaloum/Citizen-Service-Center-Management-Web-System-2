import FileDownloadRounded from "@mui/icons-material/FileDownloadOutlined";
import PlayArrowRounded from "@mui/icons-material/PlayArrowOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import CircularProgress from "@mui/material/CircularProgress";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Report, ReportFormat, ReportType, ScopeParams } from "@/api/contracts";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { PageHeader } from "@/components/common/PageHeader";
import { useExportReport, useReport } from "@/features/reports/hooks";
import { errorMessage } from "@/lib/error-messages";
import { formatDateTime, formatNumber } from "@/lib/format";
import { toast } from "@/lib/toast";

import { ScopeFilters, SimpleTable } from "./parts";
import { AREA_BASE, useScopeParams, type ReportScopeName } from "./scope";
import { tx } from "@/lib/data-text";
import { EagleLoader } from "@/components/eagle/EagleLoader";

const TYPES: ReportType[] = ["REQUESTS", "PROCESSING_TIME", "PRODUCTIVITY", "SATISFACTION", "REVENUE"];

/** UC-64 Filter Reports and UC-65 Export Report: the server applies the role's scope every time. */
export default function ReportsPage({ scope }: { scope: ReportScopeName }) {
  const { t } = useTranslation("feedback");
  const state = useScopeParams();
  const type = (state.params.get("type") as ReportType) || "REQUESTS";
  // The report runs with the filters as they were when "Show report" was selected.
  const [shown, setShown] = useState<{ type: ReportType; params: ScopeParams } | null>(null);
  const report = useReport(shown?.type ?? type, shown?.params ?? {}, !!shown);
  const exporter = useExportReport();

  const exportAs = (format: ReportFormat) => {
    if (!shown) return;
    exporter.mutate(
      { type: shown.type, format, params: shown.params },
      {
        onSuccess: () => toast.success(t("reports.exported")),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <>
      <PageHeader
        title={t("reports.title")}
        description={t("reports.subtitle")}
        breadcrumbs={[
          { label: t("nav.dashboard"), to: `${AREA_BASE[scope]}/dashboard` },
          { label: t("reports.title") },
        ]}
      />
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Stack spacing={2}>
            <TextField
              select
              size="small"
              label={t("reports.type")}
              value={type}
              onChange={(event) => state.update({ type: event.target.value })}
              sx={{ maxWidth: 280 }}
            >
              {TYPES.map((value) => (
                <MenuItem key={value} value={value}>
                  {t(`reports.types.${value}`)}
                </MenuItem>
              ))}
            </TextField>
            <ScopeFilters scope={scope} state={state} showEmployee={type !== "REVENUE"} />
            <Box>
              <Button
                variant="contained"
                startIcon={<PlayArrowRounded />}
                disabled={state.invalid}
                onClick={() => setShown({ type, params: { ...state.scope } })}
              >
                {t("reports.show")}
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      {!shown ? (
        <EmptyState title={t("reports.pickTitle")} description={t("reports.pickBody")} />
      ) : report.isPending ? (
        <Box sx={{ py: 6, display: "grid", placeItems: "center" }}>
          <EagleLoader size={88} />
        </Box>
      ) : report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : (
        <ReportResult
          report={report.data}
          exporting={exporter.isPending ? exporter.variables?.format : undefined}
          onExport={exportAs}
        />
      )}
    </>
  );
}

function ReportResult({
  report,
  exporting,
  onExport,
}: {
  report: Report;
  exporting: ReportFormat | undefined;
  onExport: (format: ReportFormat) => void;
}) {
  const { t } = useTranslation("feedback");
  const { t: ts } = useTranslation("services");
  const cell = (value: string | number | null, kind: string) => {
    if (value === null || value === "") return "—";
    if (kind === "status") {
      const known = ["NEW", "IN_PROGRESS", "AWAITING_DOCUMENTS", "COMPLETED", "REJECTED", "CANCELLED"];
      if (known.includes(String(value))) return ts(`requestStatus.${value}`);
      return value === "REFUNDED" ? t("dashboard.refunded") : t("dashboard.gross");
    }
    if (kind === "datetime") return formatDateTime(String(value));
    if (kind === "number" && typeof value === "number") return formatNumber(value);
    return String(value);
  };

  if (!report.rows.length) {
    return <EmptyState title={t("reports.emptyTitle")} description={t("reports.emptyBody")} />;
  }
  return (
    <Card>
      <CardContent>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          justifyContent="space-between"
          alignItems={{ sm: "center" }}
          sx={{ mb: 2 }}
        >
          <Box>
            <Typography variant="h6" component="h2">
              {tx(report, "title")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              <span dir="ltr">
                {report.filters.date_from} – {report.filters.date_to}
              </span>{" "}
              · {t("reports.rows", { count: report.rows.length })}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            {(["pdf", "xlsx"] as const).map((format) => (
              <Button
                key={format}
                variant="outlined"
                startIcon={exporting === format ? <CircularProgress size={16} /> : <FileDownloadRounded />}
                disabled={!!exporting}
                onClick={() => onExport(format)}
              >
                {t(format === "pdf" ? "reports.exportPdf" : "reports.exportExcel")}
              </Button>
            ))}
          </Stack>
        </Stack>
        <SimpleTable
          caption={tx(report, "title")}
          rows={report.rows.map((row, index) => ({ ...row, __index: index }))}
          getRowId={(row) => row.__index}
          emptyText={t("reports.emptyBody")}
          columns={report.columns.map((column) => ({
            key: column.key,
            header: tx(column, "label"),
            numeric: column.kind === "number",
            render: (row: Record<string, string | number | null>) =>
              cell(tx(row, column.key) || row[column.key], column.kind),
          }))}
        />
        <Box sx={{ mt: 2, display: "flex", gap: 3, flexWrap: "wrap" }}>
          {report.totals.map((total) => (
            <Box key={total.label}>
              <Typography variant="body2" color="text.secondary">
                {tx(total, "label")}
              </Typography>
              <Typography fontWeight={700}>
                {total.value === null
                  ? "—"
                  : typeof total.value === "number"
                    ? formatNumber(total.value)
                    : total.value}
              </Typography>
            </Box>
          ))}
        </Box>
      </CardContent>
    </Card>
  );
}
