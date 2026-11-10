import Box from "@mui/material/Box";
import CardActionArea from "@mui/material/CardActionArea";
import Skeleton from "@mui/material/Skeleton";
import { alpha, useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";

import { TiltCard } from "@/components/effects/TiltCard";
import { formatNumber } from "@/lib/format";

interface StatCardProps {
  label: string;
  value: number | undefined;
  icon: ReactNode;
  tone?: "primary" | "gold" | "error";
  to?: string;
}

/** A real count read from the API (never placeholder numbers). */
export function StatCard({ label, value, icon, tone = "primary", to }: StatCardProps) {
  const theme = useTheme();
  const color =
    tone === "gold"
      ? theme.palette.gold.main
      : tone === "error"
        ? theme.palette.error.main
        : theme.palette.primary.main;
  const content = (
    <Box sx={{ p: 2.5, display: "flex", alignItems: "center", gap: 2, transformStyle: "preserve-3d" }}>
      <Box
        aria-hidden="true"
        data-depth="40"
        sx={{
          width: 52,
          height: 52,
          borderRadius: "16px",
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
          color: tone === "gold" ? "gold.contrastText" : "#fff",
          background: `linear-gradient(145deg, ${alpha(color, 0.7)}, ${color})`,
          boxShadow: `0 10px 24px ${alpha(color, 0.35)}, inset 0 1px 0 ${alpha("#fff", 0.3)}`,
        }}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }} data-depth="20">
        <Typography variant="h4" component="p" sx={{ lineHeight: 1.2 }}>
          {value === undefined ? <Skeleton width={40} /> : formatNumber(value)}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {label}
        </Typography>
      </Box>
    </Box>
  );
  return (
    <TiltCard
      max={12}
      sx={{
        borderRadius: "20px",
        bgcolor: "background.paper",
        border: 1,
        borderColor: "divider",
        boxShadow: theme.customShadows.soft,
        overflow: "hidden",
        "&::after": {
          content: '""',
          position: "absolute",
          insetInlineStart: 0,
          top: 18,
          bottom: 18,
          width: 4,
          borderRadius: 4,
          bgcolor: color,
        },
        "&:hover": { boxShadow: `0 24px 48px ${alpha(color, 0.2)}`, borderColor: alpha(color, 0.45) },
      }}
    >
      {to ? (
        <CardActionArea component={RouterLink} to={to} sx={{ height: "100%", transformStyle: "preserve-3d" }}>
          {content}
        </CardActionArea>
      ) : (
        content
      )}
    </TiltCard>
  );
}
