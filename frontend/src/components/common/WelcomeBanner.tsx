import Box from "@mui/material/Box";
import { useTheme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { primitives } from "@/app/theme/tokens";
import { EmblemSvg } from "@/components/eagle/EmblemSvg";
import { useCurrentUser } from "@/features/auth";
import { formatDate } from "@/lib/format";

const IVORY = "#F1ECDF";

/**
 * The greeting at the top of each role's home. It shares the public site's plaque: an engraved double
 * gold frame with corner brackets. By day it is paper (ink text, the eagle a faint gold line); by
 * night it is velvet. The actions keep the theme's own buttons by day.
 */
export function WelcomeBanner({ body, actions }: { body: string; actions?: ReactNode }) {
  const { t } = useTranslation("ui");
  const { t: tc } = useTranslation();
  const user = useCurrentUser();
  const theme = useTheme();
  if (!user) return null;
  const night = theme.palette.mode === "dark";
  const gold = night ? primitives.gold[300] : primitives.gold[700];
  const corner = (top: boolean, start: boolean) => (
    <Box
      aria-hidden="true"
      sx={{
        position: "absolute",
        width: 16,
        height: 16,
        [top ? "top" : "bottom"]: 9,
        [start ? "insetInlineStart" : "insetInlineEnd"]: 9,
        borderColor: night ? primitives.gold[400] : primitives.gold[500],
        borderStyle: "solid",
        borderWidth: 0,
        [top ? "borderTopWidth" : "borderBottomWidth"]: 1.5,
        [start ? "borderInlineStartWidth" : "borderInlineEndWidth"]: 1.5,
        pointerEvents: "none",
      }}
    />
  );

  return (
    <Box
      sx={{
        position: "relative",
        overflow: "hidden",
        isolation: "isolate",
        borderRadius: `${theme.radii.radius + 2}px`,
        mb: 3,
        color: night ? IVORY : "text.primary",
        bgcolor: night ? primitives.velvet[800] : "background.paper",
        backgroundImage: night
          ? `radial-gradient(90% 140% at 100% 0%, ${primitives.velvet[600]}, transparent 60%)`
          : `radial-gradient(70% 140% at 100% 0%, ${primitives.gold[50]}, transparent 65%)`,
        border: `1px solid ${night ? theme.palette.divider : "rgba(184,145,58,0.35)"}`,
        boxShadow: night ? "none" : theme.customShadows.soft,
        // The engraved inner rule: a certificate's double frame.
        "&::before": {
          content: '""',
          position: "absolute",
          inset: 5,
          borderRadius: `${theme.radii.radius - 2}px`,
          border: `1px solid ${night ? "rgba(217,191,133,0.16)" : "rgba(184,145,58,0.18)"}`,
          pointerEvents: "none",
        },
      }}
    >
      {corner(true, true)}
      {corner(true, false)}
      {corner(false, true)}
      {corner(false, false)}
      <Box
        aria-hidden="true"
        sx={{
          position: "absolute",
          zIndex: -1,
          insetInlineEnd: { xs: -60, md: 40 },
          top: "50%",
          transform: "translateY(-50%)",
          width: { xs: 200, md: 260 },
          opacity: night ? 0.45 : 0.35,
        }}
      >
        <EmblemSvg outline={night ? "rgba(217,191,133,0.45)" : "rgba(154,118,40,0.45)"} />
      </Box>
      <Box
        sx={{
          px: { xs: 2.75, md: 4 },
          py: { xs: 2.75, md: 3.25 },
          display: "flex",
          flexDirection: { xs: "column", md: "row" },
          justifyContent: "space-between",
          alignItems: { md: "flex-end" },
          gap: 2.5,
        }}
      >
        <Box sx={{ maxWidth: 640 }}>
          <Typography
            sx={{ fontSize: "0.78rem", fontWeight: 600, color: gold, mb: 1, display: "flex", gap: 1 }}
          >
            <span>{tc(`roles.${user.role}`)}</span>
            <Box component="span" sx={{ opacity: 0.5 }}>
              ·
            </Box>
            <span>{formatDate(new Date().toISOString())}</span>
          </Typography>
          <Typography variant="h3" component="h1" sx={{ color: "inherit", mb: 0.75 }}>
            {t("home.greeting", { name: user.full_name })}
          </Typography>
          <Typography
            sx={{ color: night ? "rgba(241,236,223,0.78)" : "text.secondary", fontSize: "0.95rem" }}
          >
            {body}
          </Typography>
        </Box>
        {actions && (
          <Box
            sx={{
              display: "flex",
              gap: 1,
              flexWrap: "wrap",
              flexShrink: 0,
              position: "relative",
              // On velvet: gold for the main action, an ivory outline for the others.
              ...(night && {
                "& .MuiButton-contained": {
                  bgcolor: primitives.gold[300],
                  color: "#1A1306",
                  "&:hover": { bgcolor: primitives.gold[200] },
                },
                "& .MuiButton-outlined, & .MuiButton-text": {
                  color: IVORY,
                  borderColor: "rgba(241,236,223,0.35)",
                  "&:hover": { borderColor: IVORY, bgcolor: "rgba(255,255,255,0.06)" },
                },
              }),
            }}
          >
            {actions}
          </Box>
        )}
      </Box>
    </Box>
  );
}
