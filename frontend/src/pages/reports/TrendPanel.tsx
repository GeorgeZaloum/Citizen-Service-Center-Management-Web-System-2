import ArrowDownwardRounded from "@mui/icons-material/ArrowDownwardOutlined";
import ArrowUpwardRounded from "@mui/icons-material/ArrowUpwardOutlined";
import DownloadRounded from "@mui/icons-material/DownloadOutlined";
import ShowChartRounded from "@mui/icons-material/ShowChartOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import Skeleton from "@mui/material/Skeleton";
import { alpha, useTheme } from "@mui/material/styles";
import Switch from "@mui/material/Switch";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { TrendInterval } from "@/api/contracts";
import { LineChart, type ChartSeries } from "@/components/charts/LineChart";
import { useTrends } from "@/features/reports/hooks";
import { formatMoney, formatNumber } from "@/lib/format";

import { today, type useScopeParams } from "./scope";
import {
  addDays,
  chartPoints,
  compact,
  dayShort,
  INTERVALS,
  METRICS,
  parseDay,
  PRESETS,
  previousPeriod,
  spanDays,
  useMetricLines,
  type PointKey,
  type TrendMetric,
} from "./trends";

/** Line charts of the indicators over the period, with the previous period for comparison. */
export function TrendPanel({ state }: { state: ReturnType<typeof useScopeParams> }) {
  const { t } = useTranslation("feedback");
  const theme = useTheme();
  const lines = useMetricLines();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const metric = (state.params.get("metric") as TrendMetric) || "requests";
  const intervalParam = (state.params.get("interval") as TrendInterval | null) ?? undefined;
  const compare = state.params.get("compare") === "1";

  const current = useTrends({ ...state.scope, interval: intervalParam });
  const data = current.data;
  const previous = useTrends(
    data
      ? {
          ...state.scope,
          ...previousPeriod(String(data.filters.date_from), String(data.filters.date_to)),
          interval: data.interval,
        }
      : {},
    !!data,
  );
  const prev = previous.data;

  const money = (value: number) => formatMoney(value);
  const valueFormat = (key: PointKey) => {
    if (key === "avg_service_score") return (v: number) => t("rating.outOf", { score: formatNumber(v) });
    if (key === "avg_hours") return (v: number) => t("dashboard.hours", { value: formatNumber(v) });
    if (metric === "revenue") return money;
    return (v: number) => formatNumber(v);
  };
  const metricLines = lines[metric];
  // The rating tab draws the average only: the count of ratings is on another scale.
  const drawn = metric === "rating" ? metricLines.slice(0, 1) : metricLines;
  const weekTitle = (from: string, to: string) => t("trends.weekOf", { from, to });
  const points = data ? chartPoints(data, weekTitle) : [];
  const prevPoints = prev ? chartPoints(prev, weekTitle) : [];
  const series: ChartSeries[] = data
    ? drawn
        .filter((line) => !hidden.has(line.key))
        .map((line, index) => ({
          key: line.key,
          name: t(`trends.series.${line.key}`),
          color: line.color,
          area: index === 0,
          values: data.points.map((point) => point[line.key] as number | null),
        }))
    : [];
  if (data && prev && compare && drawn[0] && !hidden.has(drawn[0].key)) {
    const main = drawn[0];
    series.push({
      key: `${main.key}-previous`,
      name: t("trends.previousOf", { name: t(`trends.series.${main.key}`) }),
      color: main.color,
      dashed: true,
      values: data.points.map((_, index) => (prev.points[index]?.[main.key] as number | null) ?? null),
    });
  }
  const mainFormat = valueFormat(drawn[0].key);
  const axisFormat = (v: number) => (metric === "rating" ? formatNumber(v) : compact.format(v));

  const toggle = (key: string) =>
    setHidden((set) => {
      const next = new Set(set);
      if (next.has(key)) next.delete(key);
      else if (drawn.filter((line) => !next.has(line.key)).length > 1) next.add(key);
      return next;
    });

  // Presets: the last N days up to today. Without dates the API uses the last 30 days.
  const activeDays =
    (!state.dateTo || state.dateTo === today()) && state.dateFrom
      ? spanDays(state.dateFrom, today())
      : !state.dateFrom && !state.dateTo
        ? 30
        : null;
  const setPreset = (days: number) =>
    state.update({ date_from: addDays(today(), -(days - 1)), date_to: today() });

  const downloadCsv = () => {
    if (!data) return;
    const keys: PointKey[] = [
      "submitted",
      "completed",
      "rejected",
      "avg_hours",
      "ratings",
      "avg_service_score",
      "complaints",
      "payments",
      "gross",
      "refunded",
      "net",
    ];
    const header = [t("trends.csv.start"), ...keys.map((key) => t(`trends.series.${key}`))];
    const rows = data.points.map((point) => [point.start, ...keys.map((key) => point[key] ?? "")]);
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `trends_${data.filters.date_from}_${data.filters.date_to}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <Card sx={{ mb: 3, overflow: "visible" }}>
      {current.isFetching && (
        <LinearProgress sx={{ borderTopLeftRadius: 10, borderTopRightRadius: 10, height: 2 }} />
      )}
      <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
        <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1.5, mb: 2, flexWrap: "wrap" }}>
          <Box
            aria-hidden="true"
            sx={{
              width: 34,
              height: 34,
              borderRadius: "8px",
              display: "grid",
              placeItems: "center",
              color: "primary.main",
              bgcolor: alpha(theme.palette.primary.main, 0.12),
              flexShrink: 0,
            }}
          >
            <ShowChartRounded />
          </Box>
          <Box sx={{ flexGrow: 1, minWidth: 200 }}>
            <Typography variant="h6" component="h2">
              {t("trends.title")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {data
                ? t("trends.subtitle", {
                    from: dayShort.format(parseDay(String(data.filters.date_from))),
                    to: dayShort.format(parseDay(String(data.filters.date_to))),
                    interval: t(`trends.interval.${data.interval}`),
                  })
                : t("trends.loading")}
            </Typography>
          </Box>
          <Tooltip title={t("trends.download")}>
            <span>
              <IconButton onClick={downloadCsv} disabled={!data} aria-label={t("trends.download")}>
                <DownloadRounded />
              </IconButton>
            </span>
          </Tooltip>
        </Box>

        <Box
          sx={{
            display: "flex",
            gap: 1.5,
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            mb: 2,
          }}
        >
          <Box
            sx={{ display: "flex", gap: 0.75, flexWrap: "wrap" }}
            role="group"
            aria-label={t("trends.range")}
          >
            {PRESETS.map((days) => (
              <Chip
                key={days}
                label={t(`trends.preset.${days}`)}
                onClick={() => setPreset(days)}
                color={activeDays === days ? "primary" : "default"}
                variant={activeDays === days ? "filled" : "outlined"}
                aria-pressed={activeDays === days}
              />
            ))}
          </Box>
          <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap" }}>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={intervalParam ?? "auto"}
              onChange={(_, value: TrendInterval | "auto" | null) =>
                value && state.update({ interval: value === "auto" ? undefined : value }, false)
              }
              aria-label={t("trends.intervalLabel")}
            >
              {INTERVALS.map((interval) => (
                <ToggleButton key={interval} value={interval} sx={{ px: 1.5 }}>
                  {t(`trends.intervalShort.${interval}`)}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            <FormControlLabel
              control={
                <Switch
                  checked={compare}
                  onChange={(event) =>
                    state.update({ compare: event.target.checked ? "1" : undefined }, false)
                  }
                />
              }
              label={t("trends.compare")}
            />
          </Box>
        </Box>

        <Tabs
          value={metric}
          onChange={(_, value: TrendMetric) => {
            setHidden(new Set());
            state.update({ metric: value === "requests" ? undefined : value }, false);
          }}
          variant="scrollable"
          allowScrollButtonsMobile
          sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
        >
          {METRICS.map((item) => (
            <Tab key={item} value={item} label={t(`trends.metric.${item}`)} />
          ))}
        </Tabs>

        {metric === "revenue" && state.scope.employee && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {t("trends.revenueNoEmployee")}
          </Alert>
        )}

        <Box
          sx={{
            display: "grid",
            gap: 1.5,
            gridTemplateColumns: {
              xs: "1fr 1fr",
              md: `repeat(${Math.max(metricLines.length, 2)}, minmax(0, 1fr))`,
            },
            mb: 2.5,
          }}
        >
          {metricLines.map((line, index) => {
            const value = data?.totals[line.total] ?? null;
            const before = prev?.totals[line.total] ?? null;
            const isDrawn = drawn.includes(line);
            const off = hidden.has(line.key);
            return (
              <SummaryTile
                key={line.key}
                label={t(`trends.total.${line.key}`)}
                value={value === null ? t("dashboard.noData") : valueFormat(line.key)(value as number)}
                color={line.color}
                loading={!data}
                delta={delta(value as number | null, before as number | null)}
                better={line.better}
                deltaLabel={t("trends.vsPrevious")}
                selected={isDrawn && !off}
                onClick={isDrawn && drawn.length > 1 ? () => toggle(line.key) : undefined}
                toggleLabel={t(off ? "trends.show" : "trends.hide")}
                emphasis={index === 0}
              />
            );
          })}
        </Box>

        {!data ? (
          <Skeleton variant="rounded" height={300} />
        ) : (
          <LineChart
            points={points}
            series={series}
            format={mainFormat}
            axisFormat={axisFormat}
            maxValue={metric === "rating" ? 5 : undefined}
            integer={metric === "requests" || metric === "complaints"}
            ariaLabel={`${t("trends.title")}: ${t(`trends.metric.${metric}`)}`}
            emptyText={t("dashboard.noData")}
            tooltipNote={
              compare && prev
                ? (index) => {
                    const before = prevPoints[index];
                    return before ? t("trends.previousPoint", { date: before.title }) : undefined;
                  }
                : undefined
            }
          />
        )}
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
          {t("trends.hint")}
        </Typography>
      </CardContent>
    </Card>
  );
}

function delta(value: number | null, before: number | null): number | null {
  if (value === null || before === null || before === 0) return null;
  return Math.round(((value - before) / Math.abs(before)) * 1000) / 10;
}

function SummaryTile({
  label,
  value,
  color,
  loading,
  delta,
  better,
  deltaLabel,
  selected,
  onClick,
  toggleLabel,
  emphasis,
}: {
  label: string;
  value: string;
  color: string;
  loading: boolean;
  delta: number | null;
  better: "up" | "down";
  deltaLabel: string;
  selected: boolean;
  onClick?: () => void;
  toggleLabel: string;
  emphasis: boolean;
}) {
  const theme = useTheme();
  const good = delta === null || delta === 0 ? null : delta > 0 === (better === "up");
  const tone =
    good === null
      ? theme.palette.text.secondary
      : good
        ? theme.palette.primary.main
        : theme.palette.error.main;
  const content = (
    <Box
      sx={{
        width: "100%",
        textAlign: "start",
        p: 1.5,
        borderRadius: "8px",
        border: 1,
        borderColor: selected ? alpha(color, 0.5) : "divider",
        bgcolor: selected ? alpha(color, emphasis ? 0.1 : 0.06) : "transparent",
        opacity: selected || !onClick ? 1 : 0.55,
        transition: "all 180ms ease",
        position: "relative",
        overflow: "hidden",
        "&::before": {
          content: '""',
          position: "absolute",
          insetInlineStart: 0,
          top: 10,
          bottom: 10,
          width: 4,
          borderRadius: 4,
          bgcolor: color,
          opacity: selected ? 1 : 0.35,
        },
      }}
    >
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", ps: 1 }}>
        {label}
      </Typography>
      <Typography
        variant={emphasis ? "h5" : "h6"}
        component="p"
        sx={{
          ps: 1,
          lineHeight: 1.35,
          fontWeight: 600,
          fontFamily: theme.typography.h1.fontFamily,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {loading ? <Skeleton width={70} /> : value}
      </Typography>
      <Box sx={{ ps: 1, display: "flex", alignItems: "center", gap: 0.5, minHeight: 20 }}>
        {delta !== null && (
          <>
            {delta > 0 ? (
              <ArrowUpwardRounded sx={{ fontSize: 15, color: tone }} />
            ) : delta < 0 ? (
              <ArrowDownwardRounded sx={{ fontSize: 15, color: tone }} />
            ) : null}
            <Typography variant="caption" fontWeight={700} sx={{ color: tone }} dir="ltr">
              {`${delta > 0 ? "+" : ""}${formatNumber(delta)}%`}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {deltaLabel}
            </Typography>
          </>
        )}
      </Box>
    </Box>
  );
  return onClick ? (
    <Tooltip title={toggleLabel}>
      <ButtonBase
        onClick={onClick}
        aria-pressed={selected}
        sx={{ borderRadius: "8px", display: "block", width: "100%" }}
      >
        {content}
      </ButtonBase>
    </Tooltip>
  ) : (
    content
  );
}
