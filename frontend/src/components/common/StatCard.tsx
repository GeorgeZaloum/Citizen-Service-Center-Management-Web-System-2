import ArrowForwardRounded from "@mui/icons-material/ArrowForwardOutlined";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Skeleton from "@mui/material/Skeleton";
import { alpha, useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";

import { numericSx } from "@/app/theme/theme";
import { formatNumber } from "@/lib/format";

interface StatCardProps {
  label: string;
  value: number | undefined;
  icon: ReactNode;
  tone?: "primary" | "gold" | "error";
  to?: string;
  /** A short line under the figure (a unit, a period, a comparison). */
  hint?: ReactNode;
  /**
   * The weight in the page: "feature" for the one or two figures that matter most (large), "compact"
   * for the secondary row, the default in between.
   */
  size?: "feature" | "default" | "compact";
}

/** A real count read from the API (never placeholder numbers): label, figure, and the tone as a rule. */
export function StatCard({
  label,
  value,
  icon,
  tone = "primary",
  to,
  hint,
  size = "default",
}: StatCardProps) {
  const theme = useTheme();
  const color =
    tone === "gold"
      ? theme.palette.gold.main
      : tone === "error"
        ? theme.palette.error.main
        : theme.palette.primary.main;
  const ink =
    tone === "gold"
      ? theme.palette.gold.text
      : tone === "error"
        ? theme.palette.error.main
        : theme.palette.primary.main;

  const content = (
    <Box
      sx={{
        p: size === "feature" ? 3 : size === "compact" ? 1.75 : 2.25,
        display: "grid",
        gap: size === "compact" ? 0.75 : 1.25,
        width: "100%",
        textAlign: "start",
        alignContent: "space-between",
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
        <Box
          aria-hidden="true"
          sx={{
            width: size === "compact" ? 28 : 34,
            height: size === "compact" ? 28 : 34,
            borderRadius: `${theme.radii.radiusSmall}px`,
            display: "grid",
            placeItems: "center",
            flexShrink: 0,
            // Neutral: the colour is kept for the tone rule, so the page is not green all over.
            color: "text.secondary",
            bgcolor: "surface.sunken",
            "& svg": { fontSize: size === "compact" ? 16 : 19 },
          }}
        >
          {icon}
        </Box>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ fontWeight: 500, lineHeight: 1.4, flex: 1, minWidth: 0 }}
        >
          {label}
        </Typography>
        {to && (
          <ArrowForwardRounded
            className="stat-arrow"
            aria-hidden="true"
            sx={{
              fontSize: 18,
              color: "text.disabled",
              transform: theme.direction === "rtl" ? "scaleX(-1)" : undefined,
              transition: theme.transitions.create(["color", "translate"]),
            }}
          />
        )}
      </Box>
      <Typography
        component="p"
        sx={{
          fontFamily: theme.typography.h1.fontFamily,
          fontWeight: 600,
          fontSize: size === "feature" ? "2.75rem" : size === "compact" ? "1.4rem" : "1.85rem",
          lineHeight: 1.1,
          color: "text.primary",
          ...numericSx,
        }}
      >
        {value === undefined ? <Skeleton width={56} /> : formatNumber(value)}
      </Typography>
      {hint && (
        <Typography variant="caption" color="text.secondary" component="div">
          {hint}
        </Typography>
      )}
    </Box>
  );

  const frame = {
    position: "relative",
    display: "flex",
    height: "100%",
    width: "100%",
    borderRadius: `${theme.radii.radius}px`,
    bgcolor: "background.paper",
    border: `1px solid ${theme.palette.divider}`,
    boxShadow: theme.palette.mode === "light" ? theme.customShadows.soft : "none",
    overflow: "hidden",
    // The tone as a short rule on the top edge.
    "&::before": {
      content: '""',
      position: "absolute",
      insetInlineStart: 18,
      top: 0,
      width: size === "feature" ? 44 : 28,
      height: 3,
      borderRadius: "0 0 3px 3px",
      bgcolor: color,
    },
  } as const;

  if (!to) return <Box sx={frame}>{content}</Box>;
  return (
    <ButtonBase
      component={RouterLink}
      to={to}
      sx={{
        ...frame,
        transition: theme.transitions.create(["border-color", "box-shadow"]),
        "&:hover": {
          borderColor: alpha(color, 0.5),
          boxShadow: theme.customShadows.raised,
          "& .stat-arrow": { color: ink, translate: theme.direction === "rtl" ? "-3px 0" : "3px 0" },
        },
        "&.Mui-focusVisible": { outline: `2px solid ${color}`, outlineOffset: 2 },
      }}
    >
      {content}
    </ButtonBase>
  );
}
