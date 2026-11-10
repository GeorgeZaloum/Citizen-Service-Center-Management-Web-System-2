import { keyframes } from "@emotion/react";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import { alpha } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import { useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { palette } from "@/app/theme/tokens";
import { useCurrentUser } from "@/features/auth";
import { usePointerVars } from "@/hooks/use-pointer-effects";
import { formatDate } from "@/lib/format";

import { DamascenePattern } from "./DamascenePattern";
import { LogoMark } from "./Logo";

const GOLD = palette.dark.gold.main;

const float = keyframes`
  0%, 100% { transform: translateY(0) rotateX(var(--rx)) rotateY(var(--ry)); }
  50% { transform: translateY(-10px) rotateX(var(--rx)) rotateY(var(--ry)); }
`;

/** The greeting at the top of each role's home; the pattern and the mark follow the pointer. */
export function WelcomeBanner({ body, actions }: { body: string; actions?: ReactNode }) {
  const { t } = useTranslation("ui");
  const { t: tc } = useTranslation();
  const user = useCurrentUser();
  const banner = useRef<HTMLDivElement>(null);
  usePointerVars(banner);
  if (!user) return null;
  return (
    <Box
      ref={banner}
      sx={(theme) => ({
        "--mx": "80%",
        "--my": "30%",
        "--px": "0",
        "--py": "0",
        position: "relative",
        overflow: "hidden",
        isolation: "isolate",
        borderRadius: "24px",
        p: { xs: 3, md: 4.5 },
        mb: 4,
        color: palette.light.background.default,
        background: `radial-gradient(700px 300px at 10% 0%, ${alpha(GOLD, 0.22)}, transparent 70%), linear-gradient(135deg, #0B5D3B 0%, #073F28 55%, #04261A 100%)`,
        boxShadow: `0 24px 60px ${alpha("#04261A", theme.palette.mode === "light" ? 0.28 : 0.6)}`,
      })}
    >
      <DamascenePattern opacity={0.08} sx={{ zIndex: -1, filter: "brightness(4)" }} />
      <DamascenePattern
        opacity={0.45}
        sx={{
          zIndex: -1,
          filter: "brightness(4) sepia(1) saturate(3)",
          maskImage: "radial-gradient(200px circle at var(--mx) var(--my), #000, transparent 70%)",
          WebkitMaskImage: "radial-gradient(200px circle at var(--mx) var(--my), #000, transparent 70%)",
        }}
      />
      <Box
        aria-hidden="true"
        sx={{
          position: "absolute",
          inset: 0,
          zIndex: -1,
          background: `radial-gradient(420px circle at var(--mx) var(--my), ${alpha(GOLD, 0.16)}, transparent 60%)`,
        }}
      />
      <Box
        aria-hidden="true"
        sx={{
          display: { xs: "none", lg: "block" },
          position: "absolute",
          left: 48,
          top: "50%",
          mt: "-70px",
          zIndex: -1,
          perspective: "600px",
        }}
      >
        <Box
          sx={{
            "--rx": "calc(var(--py) * -18deg)",
            "--ry": "calc(var(--px) * 22deg)",
            animation: `${float} 6s ease-in-out infinite`,
            filter: `drop-shadow(0 24px 30px ${alpha("#000", 0.45)})`,
          }}
        >
          <LogoMark size={140} />
        </Box>
      </Box>
      <Box
        sx={{
          position: "relative",
          display: "flex",
          flexDirection: { xs: "column", md: "row" },
          justifyContent: "space-between",
          alignItems: { md: "center" },
          gap: 2.5,
          pl: { lg: 24 },
        }}
      >
        <Box>
          <Box sx={{ display: "flex", gap: 1, mb: 1.5, flexWrap: "wrap" }}>
            <Chip
              size="small"
              label={tc(`roles.${user.role}`)}
              sx={{ bgcolor: GOLD, color: palette.light.gold.contrastText, fontWeight: 600 }}
            />
            <Chip
              size="small"
              label={formatDate(new Date().toISOString())}
              sx={{ bgcolor: "rgba(255,255,255,0.12)", color: "inherit", backdropFilter: "blur(6px)" }}
            />
          </Box>
          <Typography variant="h3" component="h1" sx={{ color: "inherit", mb: 0.75 }}>
            {t("home.greeting", { name: user.full_name })}
          </Typography>
          <Typography sx={{ opacity: 0.85 }}>{body}</Typography>
        </Box>
        {actions && <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", flexShrink: 0 }}>{actions}</Box>}
      </Box>
    </Box>
  );
}
