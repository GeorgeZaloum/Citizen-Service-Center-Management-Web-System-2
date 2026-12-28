import CheckOutlined from "@mui/icons-material/CheckOutlined";
import PaletteOutlined from "@mui/icons-material/PaletteOutlined";
import IconButton from "@mui/material/IconButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListSubheader from "@mui/material/ListSubheader";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Tooltip from "@mui/material/Tooltip";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { setChartPalette, useChartPalette, type ChartPalette } from "./chart-palette";

/**
 * The chart colours (default, colour-blind safe, high contrast) behind one small button, instead of a
 * drop-down over every chart. The choice applies to every chart in this browser.
 */
export function ChartPaletteMenu() {
  const { t } = useTranslation("admin");
  const palette = useChartPalette();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <Tooltip title={t("charts.palette")}>
        <IconButton
          size="small"
          aria-label={t("charts.palette")}
          aria-haspopup="menu"
          aria-expanded={anchor ? "true" : undefined}
          onClick={(event) => setAnchor(event.currentTarget)}
        >
          <PaletteOutlined sx={{ fontSize: 18 }} />
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        <ListSubheader sx={{ lineHeight: 2.4, bgcolor: "transparent" }}>{t("charts.palette")}</ListSubheader>
        {(["default", "colorblind", "highContrast"] as ChartPalette[]).map((value) => (
          <MenuItem
            key={value}
            selected={value === palette}
            onClick={() => {
              setChartPalette(value);
              setAnchor(null);
            }}
          >
            <ListItemIcon>{value === palette && <CheckOutlined fontSize="small" />}</ListItemIcon>
            {t(`charts.palettes.${value}`)}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
