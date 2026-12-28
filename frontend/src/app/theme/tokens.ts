// Design tokens of the "New Syria" identity: the golden eagle with three stars on deep velvet green,
// and the colours of the independence flag. The values are inspired by the national visual identity;
// they are not official values. Every component reads them from here, never raw hex.
//
// Three layers:
//   1. primitives  raw colour ramps (velvet, gold, ivory, ink, flag red, teal), named by material;
//   2. palette     semantic roles per mode (primary, surfaces, text, states) built from the primitives;
//   3. component   values for one component family (sidebar, chart) per mode.
//
// Contrast ratios are measured against `background.default` and `background.paper` (WCAG 2.2 AA:
// text 4.5:1, graphics and input borders 3:1); the numbers in the comments are the lower of the two.
//
// Two areas, two default modes: the public site is dark (velvet and gold), the staff dashboards are
// light for long working sessions. Each person may switch either area (ColorModeProvider).

// ---------------------------------------------------------------- 1. primitives
export const primitives = {
  velvet: {
    950: "#03110D",
    900: "#061712",
    850: "#0A1F19",
    800: "#0D2620",
    700: "#123329",
    600: "#1A4437",
    500: "#0A5A3C",
    400: "#2E7D57",
    300: "#6FBF95",
    100: "#DCEBE2",
    50: "#EEF5F0",
  },
  gold: {
    900: "#3A2C0C",
    800: "#5E4614",
    700: "#7A5B17",
    600: "#9A7628",
    500: "#B8913A",
    400: "#C9AE73",
    300: "#D9BF85",
    200: "#E9D7AA",
    100: "#F4EAD2",
    50: "#FAF5E8",
  },
  ivory: {
    0: "#FFFFFF",
    50: "#FBFAF6",
    100: "#F5F3EC",
    200: "#ECE8DC",
    300: "#DFD9C9",
    400: "#C8C1AE",
  },
  ink: {
    900: "#141B17",
    800: "#1F2622",
    700: "#3A433E",
    600: "#545E58",
    500: "#737C76",
    400: "#99A19B",
    300: "#B9C2BB",
    200: "#D6DDD7",
    100: "#EEF1EC",
  },
  red: { 700: "#9E0C24", 600: "#B3122F", 500: "#CE1126", 300: "#FF8A94", 900: "#3A151A" },
  teal: { 700: "#14596B", 500: "#1F7A8C", 300: "#7CC3D1", 900: "#10303A" },
  amber: { 700: "#7A5413", 500: "#B07A1A", 300: "#EDBE5C", 900: "#3A2C12" },
} as const;

const p = primitives;

// ---------------------------------------------------------------- 2. semantic palette
export const palette = {
  light: {
    primary: { main: p.velvet[500], light: p.velvet[400], dark: "#073F28", contrastText: "#FFFFFF" },
    gold: { main: p.gold[500], text: p.gold[700], soft: p.gold[100], contrastText: p.gold[900] },
    sage: { main: "#3F6F56", soft: p.velvet[100], contrastText: "#FFFFFF" },
    success: { main: "#1B6E46", soft: "#E1F0E6", contrastText: "#FFFFFF" },
    error: { main: p.red[600], soft: "#FAE6E8", dark: p.red[700], contrastText: "#FFFFFF" },
    warning: { main: p.amber[700], soft: "#F7EBD2", dark: "#5E4010", contrastText: "#FFFFFF" },
    info: { main: p.teal[700], soft: "#E1EFF2", dark: "#0E4250", contrastText: "#FFFFFF" },
    neutral: { soft: p.ivory[200], text: p.ink[700] },
    background: { default: p.ivory[100], paper: p.ivory[0] },
    surface: { sunken: p.ivory[200], raised: p.ivory[50], hover: "#F1EEE4" },
    text: { primary: p.ink[900], secondary: p.ink[600], disabled: p.ink[400] },
    divider: "#E2DDCF",
    borderStrong: p.ivory[400],
    inputBorder: "#8C8676",
    selection: { background: p.velvet[800], text: "#FFFFFF" },
  },
  dark: {
    // On velvet the call to action is gold, as on the emblem.
    primary: { main: p.gold[300], light: p.gold[200], dark: p.gold[600], contrastText: "#1A1306" },
    gold: { main: p.gold[400], text: p.gold[300], soft: "#2B2614", contrastText: "#1A1306" },
    sage: { main: p.velvet[300], soft: "#123A2E", contrastText: "#04140F" },
    success: { main: "#5CC98F", soft: "#103326", contrastText: "#04140F" },
    error: { main: p.red[300], soft: "#3A161B", dark: "#FFB0B7", contrastText: "#1A0508" },
    warning: { main: p.amber[300], soft: "#33290F", dark: "#F5D58F", contrastText: "#1A1408" },
    info: { main: p.teal[300], soft: "#10303A", dark: "#A8DAE4", contrastText: "#06131D" },
    neutral: { soft: p.velvet[700], text: p.ink[300] },
    background: { default: p.velvet[900], paper: p.velvet[850] },
    surface: { sunken: "#04120E", raised: p.velvet[800], hover: "#11302A" },
    text: { primary: "#F1ECDF", secondary: "#AFBAB2", disabled: "#62726A" },
    divider: "#24443A", // card edges stay visible on the velvet
    borderStrong: "#2B4E43",
    inputBorder: "#4F7466",
    selection: { background: p.gold[400], text: p.velvet[900] },
  },
} as const;

export type ColorMode = keyof typeof palette;
export type ColorArea = "public" | "staff";

/** The default mode of each area, before the person chooses. */
export const areaDefaults: Record<ColorArea, ColorMode> = { public: "dark", staff: "light" };

// ---------------------------------------------------------------- 3. component tokens

/**
 * The staff sidebar follows the mode: paper with green and gold accents by day, velvet by night
 * (one step below the page). Text 10:1, group labels 4.8:1, the active item 7:1 on its tint.
 */
export const sidebar = {
  light: {
    background: p.ivory[0],
    border: "#E2DDCF",
    text: p.ink[700],
    muted: "#6B746E",
    hover: "rgba(20,27,23,0.045)",
    hoverText: p.ink[900],
    activeBg: "#EAF2ED",
    activeText: p.velvet[500],
    marker: p.gold[500],
    sheen: "none",
  },
  dark: {
    background: "#04120E",
    border: "#14302A",
    text: "#C9D3CC",
    muted: "#7E958A",
    hover: "rgba(255,255,255,0.05)",
    hoverText: "#FFFFFF",
    activeBg: "rgba(217,191,133,0.12)",
    activeText: p.gold[200],
    marker: p.gold[400],
    sheen: "radial-gradient(140% 50% at 50% 0%, rgba(26,68,55,0.55), transparent 70%)",
  },
} as const;

/** The emblem's materials, for the 3D scenes, the separators and the ornaments. */
export const identity = {
  velvet: { deep: p.velvet[950], base: "#0A2E26", raised: "#0F3D33", sheen: "#1B5446" },
  // The same velvet in daylight (the public site's light mode): pale sage folds, so dark text reads on it.
  velvetLight: { deep: "#8FBFA6", base: "#B9D9C8", raised: "#D8EBE0", sheen: "#F3FAF6" },
  // Metal gradient stops, dark to bright, for gold surfaces and lines.
  goldMetal: ["#6E5220", p.gold[600], p.gold[400], "#F3E3B3", "#B08D45"],
  goldLine: "rgba(201, 174, 115, 0.28)",
  flag: { green: "#007A3D", white: "#FFFFFF", black: "#000000", red: p.red[500] },
} as const;

/**
 * Chart colours. `identity` is the default: the emblem's velvet green and gold, the flag's red,
 * a teal and charcoal, ordered so neighbouring series never share a hue family, each 3:1 or more on
 * its background. `light`/`dark` are the Okabe–Ito hues (every kind of colour blindness), kept for the
 * accessible palette choice. In the accessible modes colour is never the only cue: every series also
 * gets a line dash and a marker shape (chart-palette.ts).
 */
export const chart = {
  identity: {
    light: ["#0A5A3C", "#A47A22", "#B3122F", "#1F7A8C", "#3A433E", "#6E8F3A", "#7A4E8C"],
    dark: ["#D9BF85", "#5CC98F", "#FF8A94", "#7CC3D1", "#E4E0D4", "#B7CF7A", "#C9A6E0"],
  },
  light: ["#0072B2", "#D55E00", "#007A59", "#AA4499", "#A86800", "#222222", "#6A3D9A"],
  dark: ["#E69F00", "#56B4E9", "#009E73", "#F0E442", "#CC79A7", "#D55E00", "#FFFFFF"],
  dashes: ["solid", [8, 4], [2, 4], [12, 4, 2, 4], [4, 4], [16, 6], [1, 3]] as const,
  symbols: ["circle", "rect", "triangle", "diamond", "pin", "arrow", "roundRect"] as const,
} as const;

/**
 * Named series hues for the charts' default palette: six families far apart on the colour wheel
 * (velvet green, emblem gold, flag red, teal, plum, slate), so no two series ever read as "the same
 * green". Each passes 3:1 on its mode's card; neighbours differ in lightness as well as hue.
 */
export const series = {
  light: {
    green: "#0A5A3C",
    gold: "#A9781A",
    red: "#C0172F",
    teal: "#16788C",
    plum: "#7B4A93",
    slate: "#5B6670",
  },
  dark: {
    green: "#4FC98A",
    gold: "#E3C281",
    red: "#FF7F8C",
    teal: "#6CC6DA",
    plum: "#C7A2E8",
    slate: "#A9B6AE",
  },
} as const;
export type SeriesHue = keyof (typeof series)["light"];

export const typography = {
  headingFont: '"Alexandria", "IBM Plex Sans Arabic", system-ui, sans-serif',
  bodyFont: '"IBM Plex Sans Arabic", system-ui, "Segoe UI", Tahoma, sans-serif',
  // Ceremonial lines only (a word or two over the emblem), never body text.
  displayFont: '"Aref Ruqaa", "Alexandria", serif',
} as const;

export const shape = {
  radius: 10, // cards, dialogs
  radiusSmall: 8, // buttons, inputs, nav items
  radiusTiny: 4, // chips in tables, markers
  radiusPill: 999,
} as const;

export const shadows = {
  // Hairline and a short, sharp drop: paper on a desk, not a floating glow.
  soft: "0 1px 0 rgba(20, 27, 23, 0.04), 0 1px 3px rgba(20, 27, 23, 0.06)",
  raised: "0 1px 2px rgba(20, 27, 23, 0.08), 0 8px 24px -6px rgba(20, 27, 23, 0.16)",
  overlay: "0 24px 64px -12px rgba(3, 17, 13, 0.45)",
  glowGold: "0 0 0 1px rgba(201, 174, 115, 0.35), 0 18px 48px rgba(0, 0, 0, 0.45)",
} as const;

export const motion = {
  durationShort: 150,
  durationBase: 220,
  durationSlow: 600,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
  // GSAP eases for the scroll choreography.
  gsapEnter: "expo.out",
  gsapMove: "power3.inOut",
} as const;

export const layout = {
  sidebarWidth: 260,
  sidebarCollapsedWidth: 72,
  topBarHeight: 60,
  bottomNavHeight: 64,
  contentMaxWidth: 1360,
} as const;
