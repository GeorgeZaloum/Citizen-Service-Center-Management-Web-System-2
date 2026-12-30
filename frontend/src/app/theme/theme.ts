import { arSD } from "@mui/material/locale";
import { alpha, createTheme, type Theme } from "@mui/material/styles";

import {
  identity,
  layout,
  motion,
  palette,
  shadows,
  shape,
  sidebar,
  typography,
  type ColorMode,
} from "./tokens";

type SidebarTokens = { [K in keyof (typeof sidebar)["light"]]: string };

declare module "@mui/material/styles" {
  interface Palette {
    gold: { main: string; text: string; soft: string; contrastText: string };
    sage: { main: string; soft: string; contrastText: string };
    neutral: { soft: string; text: string };
    tone: { errorSoft: string; warningSoft: string; infoSoft: string; successSoft: string };
    surface: { sunken: string; raised: string; hover: string };
    borderStrong: string;
  }
  interface PaletteOptions {
    gold?: Palette["gold"];
    sage?: Palette["sage"];
    neutral?: Palette["neutral"];
    tone?: Palette["tone"];
    surface?: Palette["surface"];
    borderStrong?: string;
  }
  interface Theme {
    layout: typeof layout;
    customShadows: typeof shadows;
    identity: typeof identity;
    sidebar: SidebarTokens;
    radii: typeof shape;
  }
  interface ThemeOptions {
    identity?: typeof identity;
    layout?: typeof layout;
    customShadows?: typeof shadows;
    sidebar?: SidebarTokens;
    radii?: typeof shape;
  }
}

/** Figures in tables and KPIs line up (tabular, lining digits). */
export const numericSx = { fontVariantNumeric: "tabular-nums lining-nums" } as const;

export function createAppTheme(mode: ColorMode = "light", direction: "rtl" | "ltr" = "rtl"): Theme {
  const colors = palette[mode];
  const light = mode === "light";
  const headings = {
    fontFamily: typography.headingFont,
    fontWeight: 600,
    lineHeight: 1.35,
    letterSpacing: 0,
  };
  const focusRing = `0 0 0 3px ${alpha(colors.primary.main, light ? 0.28 : 0.4)}`;

  return createTheme(
    {
      direction,
      layout,
      identity,
      radii: shape,
      sidebar: sidebar[mode],
      customShadows: shadows,
      palette: {
        mode,
        primary: colors.primary,
        secondary: { main: colors.sage.main, contrastText: colors.sage.contrastText },
        error: colors.error,
        warning: colors.warning,
        info: colors.info,
        success: colors.success,
        gold: colors.gold,
        sage: colors.sage,
        neutral: colors.neutral,
        tone: {
          errorSoft: colors.error.soft,
          warningSoft: colors.warning.soft,
          infoSoft: colors.info.soft,
          successSoft: colors.success.soft,
        },
        surface: colors.surface,
        borderStrong: colors.borderStrong,
        background: colors.background,
        text: colors.text,
        divider: colors.divider,
        action: {
          hover: alpha(colors.text.primary, light ? 0.04 : 0.06),
          selected: alpha(colors.primary.main, light ? 0.08 : 0.14),
        },
      },
      shape: { borderRadius: shape.radius },
      typography: {
        fontFamily: typography.bodyFont,
        fontSize: 14.5,
        h1: { ...headings, fontSize: "2.25rem", fontWeight: 700 },
        h2: { ...headings, fontSize: "1.85rem", fontWeight: 700 },
        // Page titles: compact and firm, as in a ledger, not a poster.
        h3: { ...headings, fontSize: "1.55rem" },
        h4: { ...headings, fontSize: "1.3rem" },
        h5: { ...headings, fontSize: "1.1rem", fontWeight: 500 },
        h6: { ...headings, fontSize: "1rem", fontWeight: 600 },
        subtitle1: { fontWeight: 600 },
        subtitle2: { fontWeight: 600, fontSize: "0.85rem" },
        body1: { lineHeight: 1.75 },
        body2: { lineHeight: 1.65 },
        caption: { lineHeight: 1.5 },
        overline: { fontWeight: 600, letterSpacing: "0.08em", lineHeight: 1.6, fontSize: "0.7rem" },
        button: { fontWeight: 600, textTransform: "none", letterSpacing: 0 },
      },
      transitions: {
        duration: { short: motion.durationShort, standard: motion.durationBase },
        easing: { easeInOut: motion.easing, easeOut: motion.easing },
      },
      components: {
        MuiCssBaseline: {
          styleOverrides: {
            body: { backgroundColor: colors.background.default },
            // Replace the browser's blues: the text selection (system accent color), the caret and the
            // checkbox accent. The background of autofilled fields is set on MuiOutlinedInput below.
            html: { accentColor: colors.primary.main },
            "::selection": { backgroundColor: colors.selection.background, color: colors.selection.text },
            "input, textarea": { caretColor: colors.primary.main },
            // Quiet scrollbars that follow the mode.
            "*": { scrollbarWidth: "thin", scrollbarColor: `${colors.borderStrong} transparent` },
            "@media (prefers-reduced-motion: reduce)": {
              "*, *::before, *::after": {
                animationDuration: "0.01ms !important",
                transitionDuration: "0.01ms !important",
              },
            },
          },
        },
        MuiButton: {
          defaultProps: { disableElevation: true },
          styleOverrides: {
            root: {
              borderRadius: shape.radiusSmall,
              paddingInline: 16,
              minHeight: 40,
              "&.Mui-focusVisible": { boxShadow: focusRing },
            },
            sizeSmall: { minHeight: 32, paddingInline: 12 },
            sizeLarge: { minHeight: 48, paddingInline: 22, fontSize: "0.98rem" },
            // Secondary actions are ink, not green: green is kept for the one main action of a page.
            outlined: { borderColor: colors.borderStrong },
            outlinedPrimary: {
              color: colors.text.primary,
              borderColor: colors.borderStrong,
              "&:hover": {
                borderColor: colors.text.secondary,
                backgroundColor: alpha(colors.text.primary, 0.04),
              },
            },
          },
        },
        MuiIconButton: {
          styleOverrides: {
            root: { borderRadius: shape.radiusSmall, "&.Mui-focusVisible": { boxShadow: focusRing } },
          },
        },
        MuiPaper: {
          defaultProps: { elevation: 0 },
          styleOverrides: {
            root: { backgroundImage: "none" },
            rounded: { borderRadius: shape.radius },
            outlined: { borderColor: colors.divider },
          },
        },
        MuiCard: {
          styleOverrides: {
            root: {
              border: `1px solid ${colors.divider}`,
              boxShadow: light ? shadows.soft : "none",
              backgroundImage: "none",
            },
          },
        },
        MuiCardHeader: {
          styleOverrides: {
            root: { paddingBlock: 14, borderBottom: `1px solid ${colors.divider}` },
            title: { fontFamily: typography.headingFont, fontWeight: 600, fontSize: "1rem" },
          },
        },
        MuiTextField: { defaultProps: { fullWidth: true } },
        MuiOutlinedInput: {
          styleOverrides: {
            root: {
              borderRadius: shape.radiusSmall,
              backgroundColor: colors.background.paper,
              "&.Mui-focused": { boxShadow: focusRing },
            },
            notchedOutline: { borderColor: colors.inputBorder },
            // MUI paints an autofilled field #266798 in dark mode: keep the field's own colors.
            input: {
              "&:-webkit-autofill": {
                WebkitBoxShadow: `0 0 0 100px ${colors.background.paper} inset`,
                WebkitTextFillColor: colors.text.primary,
                caretColor: colors.primary.main,
                borderRadius: "inherit",
              },
            },
          },
        },
        MuiInputLabel: { styleOverrides: { root: { fontWeight: 500 } } },
        MuiChip: {
          styleOverrides: {
            root: { borderRadius: shape.radiusSmall - 2, fontWeight: 600 },
            sizeSmall: { height: 24, fontSize: "0.76rem" },
          },
        },
        MuiDialog: {
          styleOverrides: {
            paper: {
              borderRadius: shape.radius + 2,
              boxShadow: shadows.overlay,
              border: light ? "none" : `1px solid ${colors.divider}`,
            },
          },
        },
        MuiDialogTitle: {
          styleOverrides: {
            root: { fontFamily: typography.headingFont, fontWeight: 600, fontSize: "1.15rem" },
          },
        },
        MuiBackdrop: {
          styleOverrides: {
            root: { "&:not(.MuiBackdrop-invisible)": { backgroundColor: alpha("#03110D", 0.55) } },
          },
        },
        MuiMenu: {
          styleOverrides: {
            paper: { border: `1px solid ${colors.divider}`, boxShadow: shadows.raised, marginTop: 4 },
          },
        },
        MuiPopover: { styleOverrides: { paper: { boxShadow: shadows.raised } } },
        MuiMenuItem: { styleOverrides: { root: { minHeight: 38, fontSize: "0.92rem" } } },
        MuiTooltip: {
          defaultProps: { arrow: true },
          styleOverrides: {
            tooltip: {
              backgroundColor: light ? "#0D2620" : "#F1ECDF",
              color: light ? "#F1ECDF" : "#0D2620",
              fontSize: "0.78rem",
              fontWeight: 500,
              borderRadius: shape.radiusTiny + 2,
              padding: "6px 10px",
            },
            arrow: { color: light ? "#0D2620" : "#F1ECDF" },
          },
        },
        MuiAlert: {
          styleOverrides: {
            root: { borderRadius: shape.radiusSmall, alignItems: "flex-start" },
            standardError: { border: `1px solid ${alpha(colors.error.main, 0.25)}` },
            standardWarning: { border: `1px solid ${alpha(colors.warning.main, 0.25)}` },
            standardInfo: { border: `1px solid ${alpha(colors.info.main, 0.25)}` },
            standardSuccess: { border: `1px solid ${alpha(colors.success.main, 0.25)}` },
          },
        },
        MuiTableCell: {
          styleOverrides: {
            root: { borderBottomColor: colors.divider, paddingBlock: 11 },
            head: {
              fontWeight: 600,
              fontSize: "0.8rem",
              color: colors.text.secondary,
              backgroundColor: colors.surface.raised,
              borderBottomColor: colors.divider,
              whiteSpace: "nowrap",
            },
            body: { fontSize: "0.9rem", ...numericSx },
          },
        },
        MuiTableRow: {
          styleOverrides: {
            root: {
              "&.MuiTableRow-hover:hover": { backgroundColor: colors.surface.hover },
              "&:last-of-type > td": { borderBottom: 0 },
            },
          },
        },
        MuiTablePagination: { styleOverrides: { root: { borderTop: `1px solid ${colors.divider}` } } },
        MuiTabs: {
          styleOverrides: {
            root: { minHeight: 44, borderBottom: `1px solid ${colors.divider}` },
            indicator: { height: 2, backgroundColor: light ? colors.primary.main : colors.gold.main },
          },
        },
        MuiTab: {
          styleOverrides: { root: { minHeight: 44, fontWeight: 600, paddingInline: 14, minWidth: 0 } },
        },
        MuiToggleButton: {
          styleOverrides: { root: { textTransform: "none", fontWeight: 600, borderColor: colors.divider } },
        },
        MuiLinearProgress: {
          styleOverrides: { root: { borderRadius: 999, backgroundColor: colors.surface.sunken } },
        },
        MuiSkeleton: { styleOverrides: { root: { backgroundColor: alpha(colors.text.primary, 0.07) } } },
        MuiDivider: { styleOverrides: { root: { borderColor: colors.divider } } },
        MuiAccordion: {
          defaultProps: { disableGutters: true, elevation: 0 },
          styleOverrides: {
            root: { border: `1px solid ${colors.divider}`, "&::before": { display: "none" } },
          },
        },
        MuiLink: { defaultProps: { underline: "hover" } },
      },
    },
    arSD,
  );
}
