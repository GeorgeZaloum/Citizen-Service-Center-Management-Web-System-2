import Box from "@mui/material/Box";
import { useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import { useState } from "react";

import { ChartFullscreen } from "./ChartFullscreen";
import { ChartPaletteMenu } from "./ChartPaletteMenu";
import { paletteColor, useChartPalette } from "./chart-palette";

import { formatNumber } from "@/lib/format";

export interface DonutItem {
  key: string;
  label: string;
  value: number;
  color: string;
}

/** A ring sector from angle a0 to a1 (radians, 0 = 12 o'clock, clockwise). */
function arcPath(cx: number, cy: number, outer: number, inner: number, a0: number, a1: number): string {
  const point = (radius: number, angle: number) =>
    `${(cx + radius * Math.sin(angle)).toFixed(2)} ${(cy - radius * Math.cos(angle)).toFixed(2)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return [
    `M ${point(outer, a0)}`,
    `A ${outer} ${outer} 0 ${large} 1 ${point(outer, a1)}`,
    `L ${point(inner, a1)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${point(inner, a0)}`,
    "Z",
  ].join(" ");
}

/**
 * A share of a whole (requests by status). Each slice is a true ring sector with a hairline gap in the
 * card's colour; the hovered or focused slice slides a few pixels outward and the others fade, inside
 * a margin kept free for it, so nothing is ever clipped. The legend rows carry the same states.
 */
export function DonutChart({
  items,
  totalLabel,
  emptyText,
  size = 200,
  title,
  inDialog = false,
}: {
  items: DonutItem[];
  totalLabel: string;
  emptyText: string;
  size?: number;
  /** The chart's name, shown over the full-screen view (defaults to the total's label). */
  title?: string;
  /** Drawn inside the full-screen dialog (no second full-screen button). */
  inDialog?: boolean;
}) {
  const theme = useTheme();
  const palette = useChartPalette();
  const [active, setActive] = useState<string | null>(null);
  // The accessible palettes recolour the slices by their order (note 7); the legend rows name them.
  const shown = items
    .filter((item) => item.value > 0)
    .map((item, index) => ({ ...item, color: paletteColor(palette, index, item.color) }));
  const total = shown.reduce((sum, item) => sum + item.value, 0);
  if (!total) {
    return (
      <Typography color="text.secondary" variant="body2">
        {emptyText}
      </Typography>
    );
  }

  const lift = Math.max(6, size * 0.035); // how far the active slice slides out
  const margin = lift + 4; // kept free all around, so the slid slice stays inside the drawing
  const outer = size / 2 - margin;
  const thickness = Math.max(18, size * 0.13);
  const inner = outer - thickness;
  const center = size / 2;
  const gap = shown.length > 1 ? 0.012 : 0; // radians of paper between slices
  const current = shown.find((item) => item.key === active);
  const percent = (value: number) => `${formatNumber(Math.round((value / total) * 1000) / 10)}%`;

  let angle = 0;
  const slices = shown.map((item) => {
    const sweep = (item.value / total) * Math.PI * 2;
    const a0 = angle + gap / 2;
    const a1 = angle + sweep - gap / 2;
    const mid = angle + sweep / 2;
    angle += sweep;
    // A single slice is a whole ring: two half arcs (an arc cannot start and end at the same point).
    const d =
      shown.length === 1
        ? `${arcPath(center, center, outer, inner, 0, Math.PI)} ${arcPath(center, center, outer, inner, Math.PI, Math.PI * 2)}`
        : arcPath(center, center, outer, inner, a0, Math.max(a0 + 0.001, a1));
    return { ...item, d, dx: Math.sin(mid) * lift, dy: -Math.cos(mid) * lift };
  });

  return (
    <Box sx={{ position: "relative" }}>
      {!inDialog && (
        <Box sx={{ position: "absolute", top: -6, insetInlineEnd: -6, zIndex: 1, display: "flex" }}>
          <ChartPaletteMenu />
          <ChartFullscreen
            title={title ?? totalLabel}
            render={(height) => (
              <DonutChart
                items={items}
                totalLabel={totalLabel}
                emptyText={emptyText}
                size={Math.min(460, height - 60)}
                inDialog
              />
            )}
          />
        </Box>
      )}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: inDialog ? 6 : 3,
          flexWrap: "wrap",
          justifyContent: "center",
        }}
      >
        <Box sx={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            aria-hidden="true"
            style={{ overflow: "visible" }}
          >
            {/* The track under the slices, in the card's sunken tone. */}
            <circle
              cx={center}
              cy={center}
              r={(outer + inner) / 2}
              fill="none"
              stroke={theme.palette.surface.sunken}
              strokeWidth={thickness}
            />
            {slices.map((slice) => {
              const on = active === slice.key;
              return (
                <path
                  key={slice.key}
                  d={slice.d}
                  fill={slice.color}
                  opacity={active && !on ? 0.28 : 1}
                  style={{
                    transform: on ? `translate(${slice.dx}px, ${slice.dy}px)` : "none",
                    transition: "transform 240ms cubic-bezier(0.2, 0, 0, 1), opacity 200ms ease",
                    cursor: "pointer",
                    filter: on
                      ? `drop-shadow(0 4px 10px ${theme.palette.mode === "light" ? "rgba(20,27,23,0.25)" : "rgba(0,0,0,0.55)"})`
                      : "none",
                  }}
                  onPointerEnter={() => setActive(slice.key)}
                  onPointerLeave={() => setActive(null)}
                />
              );
            })}
          </svg>
          <Box
            sx={{
              position: "absolute",
              inset: 0,
              display: "grid",
              placeItems: "center",
              textAlign: "center",
              pointerEvents: "none",
            }}
          >
            <Box sx={{ maxWidth: inner * 1.6 }}>
              <Typography
                component="p"
                sx={{
                  fontFamily: theme.typography.h1.fontFamily,
                  fontWeight: 600,
                  fontSize: size > 260 ? "2.6rem" : "1.7rem",
                  lineHeight: 1.1,
                  fontVariantNumeric: "tabular-nums",
                  color: current ? current.color : "text.primary",
                  transition: "color 200ms ease",
                }}
              >
                {formatNumber(current?.value ?? total)}
              </Typography>
              <Typography variant="caption" color="text.secondary" component="p" sx={{ lineHeight: 1.4 }}>
                {current ? `${current.label} · ${percent(current.value)}` : totalLabel}
              </Typography>
            </Box>
          </Box>
        </Box>
        <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 0.5, minWidth: 200 }}>
          {shown.map((item) => (
            <Box
              component="li"
              key={item.key}
              tabIndex={0}
              onPointerEnter={() => setActive(item.key)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(item.key)}
              onBlur={() => setActive(null)}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.25,
                px: 1,
                py: 0.6,
                borderRadius: 0.8,
                cursor: "default",
                outline: "none",
                opacity: active && active !== item.key ? 0.55 : 1,
                bgcolor: active === item.key ? "action.hover" : undefined,
                transition: "background-color 160ms ease, opacity 160ms ease",
                "&:focus-visible": { boxShadow: `inset 0 0 0 2px ${theme.palette.primary.main}` },
              }}
            >
              <Box sx={{ width: 10, height: 10, borderRadius: "3px", bgcolor: item.color, flexShrink: 0 }} />
              <Typography variant="body2" sx={{ flexGrow: 1 }}>
                {item.label}
              </Typography>
              <Typography variant="body2" fontWeight={600} sx={{ fontVariantNumeric: "tabular-nums" }}>
                {formatNumber(item.value)}
              </Typography>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ minWidth: 46, textAlign: "end", fontVariantNumeric: "tabular-nums" }}
              >
                {percent(item.value)}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}
