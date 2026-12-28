import RefreshOutlined from "@mui/icons-material/RefreshOutlined";
import WifiOffOutlined from "@mui/icons-material/WifiOffOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { useTranslation } from "react-i18next";

import { primitives } from "@/app/theme/tokens";
import { useOnlineStatus } from "@/hooks/use-online-status";

import { LogoMark } from "./Logo";

/**
 * "No connection": shown over the page while the phone or browser is offline. The installed app
 * (PWA) keeps only its shell, never account data, so without a network there is nothing to show.
 * It covers the page instead of replacing it, so a half-filled form is still there when the
 * connection returns, and it disappears by itself on the `online` event. It never shows on the computer
 * that serves the site (useOnlineStatus).
 */
export function OfflineScreen() {
  const { t } = useTranslation();
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <Box
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="offline-title"
      aria-describedby="offline-body"
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: (theme) => theme.zIndex.modal + 10,
        display: "grid",
        placeItems: "center",
        p: 3,
        color: primitives.ivory[50],
        background: `radial-gradient(120% 80% at 50% 0%, ${primitives.velvet[700]} 0%, ${primitives.velvet[900]} 55%, ${primitives.velvet[950]} 100%)`,
      }}
    >
      <Box sx={{ maxWidth: 360, textAlign: "center", display: "grid", justifyItems: "center", gap: 2 }}>
        <LogoMark size={88} />
        <Box
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: 0.75,
            px: 1.5,
            py: 0.5,
            borderRadius: 999,
            border: `1px solid ${primitives.gold[400]}55`,
            color: primitives.gold[300],
            fontSize: 13,
          }}
        >
          <WifiOffOutlined sx={{ fontSize: 18 }} />
          {t("offline.badge")}
        </Box>
        <Typography id="offline-title" component="h1" variant="h5" sx={{ fontWeight: 700 }}>
          {t("offline.title")}
        </Typography>
        <Typography id="offline-body" sx={{ color: `${primitives.ivory[50]}CC`, lineHeight: 1.8 }}>
          {t("offline.body")}
        </Typography>
        <Button
          variant="contained"
          startIcon={<RefreshOutlined />}
          onClick={() => window.location.reload()}
          sx={{
            mt: 1,
            bgcolor: primitives.gold[300],
            color: primitives.velvet[900],
            "&:hover": { bgcolor: primitives.gold[200] },
          }}
        >
          {t("offline.retry")}
        </Button>
      </Box>
    </Box>
  );
}
