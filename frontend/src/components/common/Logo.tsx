import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

import { primitives } from "@/app/theme/tokens";
import { EmblemSvg } from "@/components/eagle/EmblemSvg";
import { useCenterSettings } from "@/features/center-settings/hooks";
import { tx } from "@/lib/data-text";

interface LogoProps {
  size?: number;
  withText?: boolean;
  subtitle?: string;
  /** The text sits on velvet (the staff sidebar): ivory and gold instead of the page's colours. */
  onVelvet?: boolean;
  /** Show the name only on wide screens (the top bar beside the citizen's menu). */
  compact?: boolean;
}

/**
 * The center's mark: the golden eagle with the three stars of the flag above it. On paper it sits on a
 * velvet tile with a thin gold rim (so the gold keeps its contrast); on velvet it stands bare.
 * Decorative: the text beside it, or the link around it, names the center.
 */
export function LogoMark({ size = 40, bare = false }: { size?: number; bare?: boolean }) {
  if (bare) {
    return (
      <Box
        aria-hidden="true"
        sx={{ width: size, height: size, display: "grid", placeItems: "center", flexShrink: 0 }}
      >
        <EmblemSvg width={size} />
      </Box>
    );
  }
  return (
    <Box
      aria-hidden="true"
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        display: "grid",
        placeItems: "center",
        borderRadius: `${Math.round(size * 0.24)}px`,
        background: `radial-gradient(120% 90% at 50% 0%, ${primitives.velvet[600]} 0%, ${primitives.velvet[800]} 60%, ${primitives.velvet[950]} 100%)`,
        boxShadow: "inset 0 0 0 1px rgba(217,191,133,0.35), 0 1px 2px rgba(3,17,13,0.25)",
      }}
    >
      <EmblemSvg width={Math.round(size * 0.78)} />
    </Box>
  );
}

export function Logo({ size = 40, withText = true, subtitle, onVelvet = false, compact = false }: LogoProps) {
  const { t } = useTranslation();
  // The name the administrator gave the center (UC-19).
  const name = tx(useCenterSettings().data) || t("app.name");
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, minWidth: 0 }}>
      <LogoMark size={size} bare={onVelvet} />
      {withText && (
        <Box sx={{ minWidth: 0, display: compact ? { xs: "block", md: "none", lg: "block" } : "block" }}>
          <Typography
            component="span"
            sx={{
              display: "block",
              fontFamily: (theme) => theme.typography.h1.fontFamily,
              fontWeight: 600,
              fontSize: size > 44 ? "1.2rem" : "0.95rem",
              color: onVelvet ? "#F1ECDF" : "text.primary",
              lineHeight: 1.3,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {compact ? (
              <>
                {/* On a phone the short name, so it is never cut. */}
                <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
                  {name}
                </Box>
                <Box component="span" sx={{ display: { xs: "inline", sm: "none" } }}>
                  {name === t("app.name") ? t("app.shortName") : name}
                </Box>
              </>
            ) : (
              name
            )}
          </Typography>
          {subtitle && (
            <Typography
              component="span"
              sx={{
                display: "block",
                fontSize: "0.72rem",
                fontWeight: 500,
                lineHeight: 1.4,
                color: onVelvet ? primitives.gold[300] : "gold.text",
                whiteSpace: "nowrap",
              }}
            >
              {subtitle}
            </Typography>
          )}
        </Box>
      )}
    </Box>
  );
}
