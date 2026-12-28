import { keyframes } from "@emotion/react";
import Box from "@mui/material/Box";
import { alpha, useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import { visuallyHidden } from "@mui/utils";
import AddRounded from "@mui/icons-material/AddOutlined";
import RemoveRounded from "@mui/icons-material/RemoveOutlined";
import RestartAltRounded from "@mui/icons-material/RestartAltOutlined";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { useTranslation } from "react-i18next";

import { ChartFullscreen } from "./ChartFullscreen";
import { ChartPaletteMenu } from "./ChartPaletteMenu";
import {
  DASHES,
  MARKERS,
  paletteColor,
  useChartPalette,
  type Marker,
} from "./chart-palette";

export interface ChartSeries {
  key: string;
  name: string;
  color: string;
  /** One value per point; null leaves a gap (an average with no data behind it). */
  values: (number | null)[];
  /** The comparison series (the previous period): dashed, thinner, no area. */
  dashed?: boolean;
  area?: boolean;
  /** Set by the accessible palettes (note 7): a dash pattern and a point marker of its own. */
  dash?: string;
  marker?: Marker;
}

export interface ChartPoint {
  key: string;
  /** Short label for the axis. */
  label: string;
  /** Full label for the tooltip. */
  title: string;
}

interface Props {
  points: ChartPoint[];
  series: ChartSeries[];
  format: (value: number) => string;
  /** Short format for the vertical axis. */
  axisFormat?: (value: number) => string;
  height?: number;
  /** Extra lines in the tooltip, per point index (e.g. "previous period: 3 Oct"). */
  tooltipNote?: (index: number) => string | undefined;
  ariaLabel: string;
  emptyText?: string;
  /** Upper bound of the axis when the scale is fixed (a 1–5 rating). */
  maxValue?: number;
  /** Whole-number steps on the axis (counts). */
  integer?: boolean;
  /** Drawn inside the full-screen dialog (no second full-screen button). */
  inDialog?: boolean;
}

const draw = keyframes({ from: { strokeDashoffset: 1 }, to: { strokeDashoffset: 0 } });
const fade = keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });
const motionSx = {
  "& .csc-chart-draw": { strokeDasharray: 1, animation: `${draw} 900ms cubic-bezier(.3,.7,.2,1) both` },
  "& .csc-chart-fade": { animation: `${fade} 700ms ease-out both` },
  "@media (prefers-reduced-motion: reduce)": {
    "& .csc-chart-draw, & .csc-chart-fade": { animation: "none" },
  },
} as const;

const PAD = { top: 16, right: 16, bottom: 30, left: 52 };

/** A round axis: 0 … max in 4–5 steps of 1, 2, 2.5 or 5 × 10ⁿ. */
function niceScale(max: number, fixed?: number, integer = false): number[] {
  if (fixed) {
    const step = fixed <= 5 ? 1 : fixed / 5;
    return Array.from({ length: Math.round(fixed / step) + 1 }, (_, i) => i * step);
  }
  if (max <= 0) return [0, 1, 2, 3, 4];
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw && (!integer || Number.isInteger(s))) ??
    Math.ceil(raw);
  const ticks = [];
  for (let value = 0; value < max + step * 0.999; value += step) ticks.push(Number(value.toPrecision(12)));
  return ticks.length < 2 ? [0, step] : ticks;
}

/** A smooth curve that never overshoots the data (monotone cubic, Fritsch–Carlson). */
function monotonePath(xy: [number, number][]): string {
  const n = xy.length;
  if (n === 0) return "";
  if (n === 1) return `M${xy[0][0]},${xy[0][1]}`;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(xy[i + 1][0] - xy[i][0]);
    slope.push((xy[i + 1][1] - xy[i][1]) / (dx[i] || 1));
  }
  const tangent = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    tangent.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
  }
  tangent.push(slope[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      tangent[i] = t * a * slope[i];
      tangent[i + 1] = t * b * slope[i];
    }
  }
  let d = `M${xy[0][0]},${xy[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const third = dx[i] / 3;
    d += `C${xy[i][0] + third},${xy[i][1] + tangent[i] * third} ${xy[i + 1][0] - third},${
      xy[i + 1][1] - tangent[i + 1] * third
    } ${xy[i + 1][0]},${xy[i + 1][1]}`;
  }
  return d;
}

/** The runs of consecutive non-null values: a gap in the data is a gap in the line. */
function segments(values: (number | null)[]): { start: number; values: number[] }[] {
  const runs: { start: number; values: number[] }[] = [];
  values.forEach((value, index) => {
    if (value === null) return;
    const last = runs.at(-1);
    if (last && last.start + last.values.length === index) last.values.push(value);
    else runs.push({ start: index, values: [value] });
  });
  return runs;
}

function useWidth<T extends HTMLElement>() {
  // A callback ref: the measured box mounts only once there is data to draw.
  const [element, setElement] = useState<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!element) return;
    setWidth(element.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [setElement, width] as const;
}

/**
 * An interactive line chart drawn in SVG: hover (or the arrow keys) shows every series at that
 * point; time runs left to right as on every timeline, the labels stay Arabic.
 */
function LineChartCanvas({
  points,
  series,
  format,
  axisFormat = format,
  height = 300,
  tooltipNote,
  ariaLabel,
  emptyText,
  maxValue,
  integer = false,
}: Props) {
  const theme = useTheme();
  const gradientId = useId().replace(/:/g, "");
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const ticks = niceScale(Math.max(0, ...all), maxValue, integer);
  const top = ticks.at(-1) || 1;
  const innerW = Math.max(width - PAD.left - PAD.right, 10);
  const innerH = height - PAD.top - PAD.bottom;
  const x = (index: number) =>
    PAD.left + (points.length <= 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
  const y = (value: number) => PAD.top + innerH - (value / top) * innerH;
  // Room for the longest label (≈ 6.5 px per character at 11.5 px) plus a gap.
  const labelWidth = Math.max(40, ...points.map((point) => point.label.length * 6.5 + 18));
  const slots = Math.max(2, Math.floor(innerW / labelWidth));
  const labelEvery = Math.max(1, Math.ceil((points.length - 1) / (slots - 1)));
  const showLabel = (index: number) =>
    index === points.length - 1 ||
    (index % labelEvery === 0 && points.length - 1 - index >= labelEvery * 0.7);
  const hasData = all.length > 0;

  const pick = (clientX: number, element: Element) => {
    const rect = element.getBoundingClientRect();
    const ratio = (clientX - rect.left - PAD.left) / innerW;
    setActive(Math.min(points.length - 1, Math.max(0, Math.round(ratio * (points.length - 1)))));
  };
  const onKey = (event: KeyboardEvent) => {
    if (!points.length) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      setActive((index) => Math.min(points.length - 1, Math.max(0, (index ?? -step) + step)));
    } else if (event.key === "Escape") setActive(null);
  };

  if (!points.length || !hasData) {
    return (
      <Box
        sx={{
          height,
          display: "grid",
          placeItems: "center",
          borderRadius: 0.8,
          border: 1,
          borderStyle: "dashed",
          borderColor: "divider",
        }}
      >
        <Typography color="text.secondary" variant="body2">
          {emptyText}
        </Typography>
      </Box>
    );
  }

  const tipLeft = active === null ? 0 : x(active);
  const flip = tipLeft > width * 0.6;
  // The key of the data drives the draw-in animation: a new period or filter draws the lines again.
  const drawKey = `${points[0]?.key}-${points.length}-${series.map((s) => s.key).join()}`;

  return (
    <Box
      ref={boxRef}
      // The attribute, not the CSS property: the RTL style plugin would flip `direction: ltr`.
      dir="ltr"
      sx={{ position: "relative", width: "100%", userSelect: "none", ...motionSx }}
    >
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          tabIndex={0}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
          onPointerMove={(event: PointerEvent<SVGSVGElement>) => pick(event.clientX, event.currentTarget)}
          onPointerDown={(event: PointerEvent<SVGSVGElement>) => pick(event.clientX, event.currentTarget)}
          onPointerLeave={() => setActive(null)}
          style={{ display: "block", outline: "none", touchAction: "pan-y", cursor: "crosshair" }}
        >
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`${gradientId}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={PAD.left + innerW}
                y1={y(tick)}
                y2={y(tick)}
                stroke={theme.palette.divider}
                strokeDasharray={tick === 0 ? undefined : "3 5"}
              />
              <text
                x={PAD.left - 10}
                y={y(tick)}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={11.5}
                fill={theme.palette.text.secondary}
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {axisFormat(tick)}
              </text>
            </g>
          ))}
          {points.map((point, index) =>
            showLabel(index) ? (
              <text
                key={point.key}
                x={x(index)}
                y={height - 8}
                textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}
                fontSize={11.5}
                fill={active === index ? theme.palette.text.primary : theme.palette.text.secondary}
                fontWeight={active === index ? 700 : 400}
              >
                {point.label}
              </text>
            ) : null,
          )}
          <g key={drawKey}>
            {series.map((s) =>
              segments(s.values).map((run) => {
                const xy = run.values.map((value, i) => [x(run.start + i), y(value)] as [number, number]);
                const line = monotonePath(xy);
                return (
                  <g key={`${s.key}-${run.start}`}>
                    {s.area && !s.dashed && xy.length > 1 && (
                      <path
                        d={`${line}L${xy.at(-1)![0]},${y(0)}L${xy[0][0]},${y(0)}Z`}
                        fill={`url(#${gradientId}-${s.key})`}
                        className="csc-chart-fade"
                      />
                    )}
                    <path
                      d={line}
                      fill="none"
                      stroke={s.color}
                      strokeWidth={s.dashed ? 2 : s.marker ? 3.25 : 2.75}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray={s.dash ?? (s.dashed ? "6 6" : undefined)}
                      opacity={s.dashed && !s.marker ? 0.65 : 1}
                      pathLength={s.dashed || s.dash ? undefined : 1}
                      className={s.dashed || s.dash ? "csc-chart-fade" : "csc-chart-draw"}
                    />
                    {s.marker &&
                      xy.length <= 45 &&
                      xy.map(([cx, cy], i) => (
                        <MarkerShape
                          key={i}
                          kind={s.marker!}
                          x={cx}
                          y={cy}
                          color={s.color}
                          paper={theme.palette.background.paper}
                        />
                      ))}
                    {xy.length === 1 && <circle cx={xy[0][0]} cy={xy[0][1]} r={3.5} fill={s.color} />}
                  </g>
                );
              }),
            )}
          </g>
          {active !== null && (
            <g pointerEvents="none">
              <line
                x1={x(active)}
                x2={x(active)}
                y1={PAD.top}
                y2={PAD.top + innerH}
                stroke={alpha(theme.palette.text.primary, 0.35)}
                strokeDasharray="4 4"
              />
              {series.map((s) => {
                const value = s.values[active];
                return value === null || value === undefined ? null : (
                  <circle
                    key={s.key}
                    cx={x(active)}
                    cy={y(value)}
                    r={s.dashed ? 4 : 5.5}
                    fill={theme.palette.background.paper}
                    stroke={s.color}
                    strokeWidth={2.5}
                  />
                );
              })}
            </g>
          )}
        </svg>
      )}
      {active !== null && points[active] && (
        <Box
          role="status"
          dir="rtl"
          // Inline, so the RTL style plugin does not swap left and right.
          style={flip ? { right: width - tipLeft + 14 } : { left: tipLeft + 14 }}
          sx={{
            position: "absolute",
            top: 8,
            minWidth: 170,
            px: 1.5,
            py: 1.25,
            borderRadius: 0.8,
            bgcolor: alpha(theme.palette.background.paper, 0.96),
            border: 1,
            borderColor: "divider",
            boxShadow: theme.shadows[6],
            backdropFilter: "blur(6px)",
            pointerEvents: "none",
            zIndex: 2,
          }}
        >
          <Typography variant="caption" fontWeight={700} sx={{ display: "block", mb: 0.75 }}>
            {points[active].title}
          </Typography>
          {series.map((s) => (
            <Box key={s.key} sx={{ display: "flex", alignItems: "center", gap: 1, py: 0.25 }}>
              <Box
                sx={{
                  width: 10,
                  height: s.dashed ? 0 : 10,
                  borderRadius: "50%",
                  bgcolor: s.dashed ? undefined : s.color,
                  borderTop: s.dashed ? `2px dashed ${s.color}` : undefined,
                  flexShrink: 0,
                }}
              />
              <Typography variant="caption" color="text.secondary" sx={{ flexGrow: 1 }}>
                {s.name}
              </Typography>
              <Typography variant="caption" fontWeight={700} sx={{ fontVariantNumeric: "tabular-nums" }}>
                {s.values[active] === null || s.values[active] === undefined
                  ? "—"
                  : format(s.values[active]!)}
              </Typography>
            </Box>
          ))}
          {tooltipNote?.(active) && (
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
              {tooltipNote(active)}
            </Typography>
          )}
        </Box>
      )}
      {/* The values for screen readers. The hiding box wraps the table: a table ignores a 1px width
          and would stretch the page sideways (visible as a scrollbar in left-to-right English). */}
      <Box sx={visuallyHidden}>
        <Box component="table">
          <caption>{ariaLabel}</caption>
          <thead>
            <tr>
              <th scope="col">—</th>
              {series.map((s) => (
                <th key={s.key} scope="col">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {points.map((point, index) => (
              <tr key={point.key}>
                <th scope="row">{point.title}</th>
                {series.map((s) => (
                  <td key={s.key}>{s.values[index] === null ? "—" : format(s.values[index]!)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </Box>
      </Box>
    </Box>
  );
}

/** A point marker: the shape tells the series apart without its colour (note 7). */
function MarkerShape({
  kind,
  x,
  y,
  color,
  paper,
}: {
  kind: Marker;
  x: number;
  y: number;
  color: string;
  paper: string;
}) {
  const r = 4.5;
  const common = { fill: paper, stroke: color, strokeWidth: 2 };
  switch (kind) {
    case "square":
      return <rect x={x - r} y={y - r} width={r * 2} height={r * 2} {...common} />;
    case "triangle":
      return <path d={`M${x},${y - r - 1} L${x + r + 1},${y + r} L${x - r - 1},${y + r} Z`} {...common} />;
    case "diamond":
      return (
        <path
          d={`M${x},${y - r - 1} L${x + r + 1},${y} L${x},${y + r + 1} L${x - r - 1},${y} Z`}
          {...common}
        />
      );
    case "cross":
      return (
        <path
          d={`M${x - r},${y - r} L${x + r},${y + r} M${x + r},${y - r} L${x - r},${y + r}`}
          stroke={color}
          strokeWidth={2.5}
        />
      );
    case "star":
      return (
        <path
          d={`M${x},${y - r - 1} L${x + 1.6},${y - 1.6} L${x + r + 1},${y - 1} L${x + 2.4},${y + 1.6} L${x + 3.4},${y + r + 1} L${x},${y + 3} L${x - 3.4},${y + r + 1} L${x - 2.4},${y + 1.6} L${x - r - 1},${y - 1} L${x - 1.6},${y - 1.6} Z`}
          {...common}
        />
      );
    default:
      return <circle cx={x} cy={y} r={r} {...common} />;
  }
}

const MIN_WINDOW = 4;

/**
 * The template every line chart goes through (professor's note 7): the palette (default, colour
 * blind safe, high contrast; patterns and markers in the accessible ones), and zoom and pan over
 * the points: the + and − buttons, the mouse wheel, dragging sideways, and the keyboard (+ / − to
 * zoom, Shift + arrows to move). The table for screen readers always has every point.
 */
export function LineChart(props: Props) {
  const { t } = useTranslation("admin");
  const palette = useChartPalette();
  const { points, series } = props;
  const count = points.length;
  const [view, setView] = useState<[number, number] | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; view: [number, number] } | null>(null);
  const [from, to] = view ?? [0, Math.max(0, count - 1)];
  const zoomable = count > MIN_WINDOW + 1;

  const firstKey = points[0]?.key;
  useEffect(() => setView(null), [count, firstKey]);

  const clamp = useCallback(
    (start: number, end: number): [number, number] | null => {
      const span = Math.max(MIN_WINDOW, Math.min(count - 1, end - start));
      let a = Math.round(start);
      a = Math.max(0, Math.min(count - 1 - span, a));
      const b = a + span;
      return a === 0 && b === count - 1 ? null : [a, b];
    },
    [count],
  );

  const zoom = useCallback(
    (factor: number, center = 0.5) => {
      if (!zoomable) return;
      setView((current) => {
        const [a, b] = current ?? [0, count - 1];
        const span = b - a;
        const next = Math.round(span * factor);
        const anchor = a + span * center;
        return clamp(anchor - next * center, anchor - next * center + next);
      });
    },
    [clamp, count, zoomable],
  );

  const pan = useCallback(
    (steps: number) =>
      setView((current) => {
        if (!current) return current;
        return clamp(current[0] + steps, current[1] + steps);
      }),
    [clamp],
  );

  // The wheel zooms around the pointer (a non-passive listener, so the page does not scroll).
  useEffect(() => {
    const element = box.current;
    if (!element || !zoomable) return;
    // Ctrl (or ⌘) + wheel zooms; a plain wheel keeps scrolling the page.
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const center = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      zoom(event.deltaY < 0 ? 0.8 : 1.25, center);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [zoom, zoomable]);

  const styled: ChartSeries[] = series.map((item, index) => {
    const color = paletteColor(palette, index, item.color);
    const accessible = palette !== "default";
    return {
      ...item,
      color,
      values: item.values.slice(from, to + 1),
      dash: accessible ? DASHES[index % DASHES.length] : undefined,
      marker: accessible ? MARKERS[index % MARKERS.length] : undefined,
    };
  });

  return (
    <Box>
      <Stack
        direction="row"
        spacing={0.5}
        alignItems="center"
        justifyContent="flex-end"
        sx={{ mb: 0.5, flexWrap: "wrap" }}
      >
        <ChartPaletteMenu />
        <Box sx={{ flex: 1 }} />
        {zoomable && (
          <>
            <Tooltip title={t("charts.zoomIn")}>
              <IconButton size="small" aria-label={t("charts.zoomIn")} onClick={() => zoom(0.6)}>
                <AddRounded fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={t("charts.zoomOut")}>
              <span>
                <IconButton
                  size="small"
                  aria-label={t("charts.zoomOut")}
                  disabled={!view}
                  onClick={() => zoom(1.6)}
                >
                  <RemoveRounded fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title={t("charts.reset")}>
              <span>
                <IconButton
                  size="small"
                  aria-label={t("charts.reset")}
                  disabled={!view}
                  onClick={() => setView(null)}
                >
                  <RestartAltRounded fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </>
        )}
        {!props.inDialog && (
          <ChartFullscreen
            title={props.ariaLabel}
            render={(height) => <LineChart {...props} height={height} inDialog />}
          />
        )}
      </Stack>
      <Box
        ref={box}
        onKeyDown={(event) => {
          if (event.key === "+" || event.key === "=") zoom(0.7);
          else if (event.key === "-") zoom(1.4);
          else if (event.shiftKey && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
            event.preventDefault();
            event.stopPropagation();
            pan(event.key === "ArrowRight" ? 1 : -1);
          }
        }}
        onPointerDown={(event) => {
          if (view) drag.current = { x: event.clientX, view };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start || !box.current || !(event.buttons & 1)) return;
          const perPoint = box.current.clientWidth / Math.max(1, start.view[1] - start.view[0]);
          const steps = Math.round((start.x - event.clientX) / perPoint);
          if (steps) setView(clamp(start.view[0] + steps, start.view[1] + steps));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerLeave={() => (drag.current = null)}
        sx={{ cursor: view ? "grab" : undefined, "&:active": { cursor: view ? "grabbing" : undefined } }}
      >
        <LineChartCanvas
          {...props}
          points={points.slice(from, to + 1)}
          series={styled}
          tooltipNote={props.tooltipNote ? (index) => props.tooltipNote!(index + from) : undefined}
        />
      </Box>
      {zoomable && (
        <RangeBrush
          count={count}
          from={from}
          to={to}
          values={series[0]?.values ?? []}
          color={styled[0]?.color ?? "currentColor"}
          label={t("charts.range")}
          onChange={(start, end) => setView(clamp(start, end))}
        />
      )}
    </Box>
  );
}

/**
 * The range navigator under a zoomable chart: the whole period as a faint outline, and the window
 * shown above it. Drag the window to move it, drag either edge to widen or narrow it, click outside
 * to jump there; each edge is also a slider for the keyboard (arrows, Home, End). Time runs left to
 * right in both languages.
 */
function RangeBrush({
  count,
  from,
  to,
  values,
  color,
  label,
  onChange,
}: {
  count: number;
  from: number;
  to: number;
  values: (number | null)[];
  color: string;
  label: string;
  onChange: (start: number, end: number) => void;
}) {
  const theme = useTheme();
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "start" | "end" | "move"; x: number; from: number; to: number } | null>(null);
  const last = Math.max(1, count - 1);
  const pct = (index: number) => (index / last) * 100;
  const indexAt = (clientX: number) => {
    const rect = box.current!.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * last);
  };

  // The outline of the first series over the whole period.
  const top = Math.max(1, ...values.map((value) => value ?? 0));
  const outline = values
    .map(
      (value, index) =>
        `${index === 0 ? "M" : "L"} ${(index / last) * 100} ${30 - ((value ?? 0) / top) * 26}`,
    )
    .join(" ");

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const target = (event.target as HTMLElement).dataset.part as "start" | "end" | "move" | undefined;
    if (!target) {
      // Outside the window: centre the window on the click.
      const span = to - from;
      const middle = indexAt(event.clientX);
      onChange(middle - span / 2, middle - span / 2 + span);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { mode: target, x: event.clientX, from, to };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start || !box.current) return;
    const steps = Math.round(((event.clientX - start.x) / box.current.clientWidth) * last);
    if (start.mode === "move") onChange(start.from + steps, start.to + steps);
    else if (start.mode === "start") onChange(Math.min(start.from + steps, start.to - MIN_WINDOW), start.to);
    else onChange(start.from, Math.max(start.to + steps, start.from + MIN_WINDOW));
  };
  const stop = () => (drag.current = null);
  const keys = (edge: "start" | "end") => (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 5 : 1;
    const own = edge === "start" ? from : to;
    const targets: Record<string, number> = {
      ArrowLeft: own - step,
      ArrowRight: own + step,
      Home: edge === "start" ? 0 : from + MIN_WINDOW,
      End: edge === "start" ? to - MIN_WINDOW : last,
    };
    if (!(event.key in targets)) return;
    event.preventDefault();
    const a = edge === "start" ? targets[event.key] : from;
    const b = edge === "end" ? targets[event.key] : to;
    if (b - a < MIN_WINDOW) return;
    onChange(Math.max(0, a), Math.min(last, b));
  };
  const handleSx = {
    position: "absolute",
    top: 4,
    bottom: 4,
    width: 10,
    ml: "-5px",
    borderRadius: "4px",
    bgcolor: "background.paper",
    border: `1.5px solid ${theme.palette.primary.main}`,
    cursor: "ew-resize",
    touchAction: "none",
    outline: "none",
    "&::after": {
      content: '""',
      position: "absolute",
      insetBlock: 7,
      left: 2.5,
      width: 2,
      borderLeft: `1px solid ${theme.palette.primary.main}`,
      borderRight: `1px solid ${theme.palette.primary.main}`,
      pointerEvents: "none",
    },
    "&:focus-visible": { boxShadow: `0 0 0 3px ${alpha(theme.palette.primary.main, 0.35)}` },
  } as const;

  return (
    <Box
      ref={box}
      dir="ltr"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      sx={{
        position: "relative",
        height: 40,
        mt: 1,
        borderRadius: 0.8,
        border: 1,
        borderColor: "divider",
        bgcolor: "surface.raised",
        cursor: "pointer",
        touchAction: "none",
        userSelect: "none",
      }}
    >
      <svg
        viewBox="0 0 100 32"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      >
        <path d={`${outline} L 100 32 L 0 32 Z`} fill={color} opacity={0.12} />
        <path
          d={outline}
          fill="none"
          stroke={color}
          strokeWidth={1.2}
          vectorEffect="non-scaling-stroke"
          opacity={0.7}
        />
      </svg>
      {/* Outside the window: dimmed. Inline left/width so the RTL plugin does not swap them. */}
      <Box
        aria-hidden="true"
        sx={{
          position: "absolute",
          top: 0,
          bottom: 0,
          bgcolor: alpha(theme.palette.background.default, 0.7),
        }}
        style={{ left: 0, width: `${pct(from)}%` }}
      />
      <Box
        aria-hidden="true"
        sx={{
          position: "absolute",
          top: 0,
          bottom: 0,
          bgcolor: alpha(theme.palette.background.default, 0.7),
        }}
        style={{ left: `${pct(to)}%`, right: 0 }}
      />
      <Box
        data-part="move"
        sx={{
          position: "absolute",
          top: 0,
          bottom: 0,
          borderTop: `2px solid ${theme.palette.primary.main}`,
          borderBottom: `2px solid ${theme.palette.primary.main}`,
          bgcolor: alpha(theme.palette.primary.main, 0.06),
          cursor: "grab",
          "&:active": { cursor: "grabbing" },
        }}
        style={{ left: `${pct(from)}%`, width: `${pct(to) - pct(from)}%` }}
      />
      {(["start", "end"] as const).map((edge) => (
        <Box
          key={edge}
          data-part={edge}
          role="slider"
          tabIndex={0}
          aria-label={`${label} (${edge === "start" ? "1" : "2"})`}
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={edge === "start" ? from : to}
          onKeyDown={keys(edge)}
          sx={handleSx}
          style={{ left: `${pct(edge === "start" ? from : to)}%` }}
        />
      ))}
    </Box>
  );
}
