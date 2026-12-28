import CloseRounded from "@mui/icons-material/CloseOutlined";
import OpenInFullRounded from "@mui/icons-material/OpenInFullOutlined";
import Box from "@mui/material/Box";
import Dialog from "@mui/material/Dialog";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

/**
 * The full-screen view of one chart (professor's note 7): a button that opens the same chart, drawn
 * again at the size of the screen, in a dialog (Escape or the close button returns to the page).
 * `render` receives the height available to the chart.
 */
export function ChartFullscreen({ title, render }: { title: string; render: (height: number) => ReactNode }) {
  const { t } = useTranslation("admin");
  const [open, setOpen] = useState(false);
  const height = typeof window === "undefined" ? 480 : Math.max(320, window.innerHeight - 200);
  return (
    <>
      <Tooltip title={t("charts.fullscreen")}>
        <IconButton size="small" aria-label={t("charts.fullscreen")} onClick={() => setOpen(true)}>
          <OpenInFullRounded sx={{ fontSize: 17 }} />
        </IconButton>
      </Tooltip>
      <Dialog fullScreen open={open} onClose={() => setOpen(false)} aria-labelledby="chart-fullscreen-title">
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 2,
            px: { xs: 2, md: 4 },
            py: 1.5,
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          <Typography
            id="chart-fullscreen-title"
            variant="h5"
            component="h2"
            sx={{ flex: 1, fontWeight: 600 }}
          >
            {title}
          </Typography>
          <IconButton onClick={() => setOpen(false)} aria-label={t("charts.closeFullscreen")}>
            <CloseRounded />
          </IconButton>
        </Box>
        <Box sx={{ flex: 1, px: { xs: 2, md: 4 }, py: 3, overflow: "auto" }}>{open && render(height)}</Box>
      </Dialog>
    </>
  );
}
