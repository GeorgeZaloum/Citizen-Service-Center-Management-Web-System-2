// The helpers of the line charts: metrics, colors, periods and point labels.
import { useSeriesColors } from "@/components/charts/chart-palette";
import { localized } from "@/lib/format";

import type { TrendInterval, TrendPoint, Trends } from "@/api/contracts";
import type { ChartPoint } from "@/components/charts/LineChart";

export type TrendMetric = "requests" | "revenue" | "rating" | "hours" | "complaints";
export const METRICS: TrendMetric[] = ["requests", "revenue", "rating", "hours", "complaints"];
export const PRESETS = [7, 30, 90, 180, 365] as const;
export const INTERVALS: (TrendInterval | "auto")[] = ["auto", "day", "week", "month"];

export type PointKey = keyof Omit<TrendPoint, "start">;
export type TotalKey = keyof Trends["totals"];
export interface Line {
  key: PointKey;
  total: TotalKey;
  color: string;
  /** Up is good (requests, revenue, ratings) or bad (rejections, refunds, hours, complaints). */
  better: "up" | "down";
}

// ---------------------------------------------------------------------- dates
// In the page's language (lib/format.ts `localized`).
export const dayShort = localized("date", { day: "numeric", month: "short" });
const dayLong = localized("date", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
/** The axis: "13/10" keeps the labels short; the tooltip has the full date. */
// Built by hand: Intl adds right-to-left marks that scramble "13/10" inside the left-to-right chart.
const dayAxis = { format: (date: Date) => `${date.getDate()}/${date.getMonth() + 1}` };
const monthShort = localized("date", { month: "short", year: "2-digit" });
const monthLong = localized("date", { month: "long", year: "numeric" });
export const compact = localized("number", { notation: "compact", maximumFractionDigits: 1 });

export function parseDay(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}
function isoDay(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}
export function addDays(iso: string, days: number): string {
  const date = parseDay(iso);
  date.setDate(date.getDate() + days);
  return isoDay(date);
}
export function spanDays(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000) + 1;
}

/** The previous period of the same length, ending the day before this one starts. */
export function previousPeriod(from: string, to: string) {
  const length = spanDays(from, to);
  return { date_from: addDays(from, -length), date_to: addDays(from, -1) };
}

export function useMetricLines(): Record<TrendMetric, Line[]> {
  const c = useSeriesColors();
  return {
    requests: [
      { key: "submitted", total: "submitted", color: c.green, better: "up" },
      { key: "completed", total: "completed", color: c.gold, better: "up" },
      { key: "rejected", total: "rejected", color: c.red, better: "down" },
    ],
    revenue: [
      { key: "net", total: "net", color: c.green, better: "up" },
      { key: "gross", total: "gross", color: c.gold, better: "up" },
      { key: "refunded", total: "refunded", color: c.red, better: "down" },
    ],
    rating: [
      { key: "avg_service_score", total: "avg_service_score", color: c.gold, better: "up" },
      { key: "ratings", total: "ratings", color: c.teal, better: "up" },
    ],
    hours: [{ key: "avg_hours", total: "avg_hours", color: c.teal, better: "down" }],
    complaints: [{ key: "complaints", total: "complaints", color: c.red, better: "down" }],
  };
}

export function chartPoints(trends: Trends, weekTitle: (from: string, to: string) => string): ChartPoint[] {
  return trends.points.map((point) => {
    const date = parseDay(point.start);
    if (trends.interval === "month") {
      return { key: point.start, label: monthShort.format(date), title: monthLong.format(date) };
    }
    if (trends.interval === "week") {
      const end = parseDay(addDays(point.start, 6));
      return {
        key: point.start,
        label: dayAxis.format(date),
        title: weekTitle(dayShort.format(date), dayShort.format(end)),
      };
    }
    return { key: point.start, label: dayAxis.format(date), title: dayLong.format(date) };
  });
}
