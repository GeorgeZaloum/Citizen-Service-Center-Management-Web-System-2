import { useTheme } from "@mui/material/styles";
import { useSyncExternalStore } from "react";

import { series } from "@/app/theme/tokens";

/** The default palette's named hues for the current mode (tokens.ts `series`). */
export function useSeriesColors() {
  return series[useTheme().palette.mode];
}

/**
 * Chart colours for every chart (professor's note 7): the default theme colours, the Okabe–Ito
 * palette designed for every kind of colour blindness, or high contrast. In the two accessible
 * modes the colour is never the only carrier: each series also gets its own dash pattern and
 * point marker. The choice is remembered in this browser.
 */
export type ChartPalette = "default" | "colorblind" | "highContrast";

export const OKABE_ITO = [
  "#0072B2",
  "#E69F00",
  "#009E73",
  "#D55E00",
  "#CC79A7",
  "#56B4E9",
  "#F0E442",
  "#000000",
];
export const HIGH_CONTRAST = ["#000000", "#D55E00", "#0072B2", "#7A00A8", "#006B3C", "#B00020"];
export const DASHES = [undefined, "10 6", "2 6", "14 5 3 5", "6 4", "1 4"];
export const MARKERS = ["circle", "square", "triangle", "diamond", "cross", "star"] as const;
export type Marker = (typeof MARKERS)[number];

const KEY = "csc.chart-palette";
const listeners = new Set<() => void>();

function read(): ChartPalette {
  try {
    const value = localStorage.getItem(KEY);
    return value === "colorblind" || value === "highContrast" ? value : "default";
  } catch {
    return "default";
  }
}

export function setChartPalette(value: ChartPalette) {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // Storage unavailable: the choice lasts for this visit.
  }
  listeners.forEach((listener) => listener());
}

export function useChartPalette(): ChartPalette {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => "default" as ChartPalette,
  );
}

/** The colour of series number `index` in the chosen palette (the series' own colour by default). */
export function paletteColor(palette: ChartPalette, index: number, own: string): string {
  if (palette === "colorblind") return OKABE_ITO[index % OKABE_ITO.length];
  if (palette === "highContrast") return HIGH_CONTRAST[index % HIGH_CONTRAST.length];
  return own;
}
