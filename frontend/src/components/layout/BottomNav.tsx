import BottomNavigation from "@mui/material/BottomNavigation";
import BottomNavigationAction from "@mui/material/BottomNavigationAction";
import Paper from "@mui/material/Paper";
import { useTheme } from "@mui/material/styles";
import { useTranslation } from "react-i18next";
import { NavLink, matchPath, useLocation } from "react-router-dom";

import type { Role } from "@/api/contracts";

import { NAVIGATION } from "./navigation";

/**
 * The phone's bottom bar of a citizen or an employee: at most five destinations (the profile stays in
 * the account menu). The same bar in the account's pages and in the public pages they open (the
 * service catalogue), so it never disappears while they move around. Hidden from 900px.
 */
export function BottomNav({ role }: { role: Role }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { pathname } = useLocation();
  const items = NAVIGATION[role].filter((item) => item.to !== "/account/profile").slice(0, 5);
  const active = items.findIndex((item) => matchPath({ path: item.to, end: !!item.end }, pathname));
  return (
    <Paper
      component="nav"
      aria-label={t("nav.mainNavigation")}
      sx={{
        display: { xs: "block", md: "none" },
        position: "fixed",
        insetInline: 0,
        bottom: 0,
        zIndex: theme.zIndex.appBar,
        borderTop: `1px solid ${theme.palette.divider}`,
        borderRadius: 0,
        pb: "env(safe-area-inset-bottom)",
        bgcolor: "background.paper",
      }}
    >
      <BottomNavigation
        showLabels
        value={active}
        sx={{
          height: theme.layout.bottomNavHeight,
          bgcolor: "background.paper",
          "& .MuiBottomNavigationAction-root": { minWidth: 0, px: 0.5, color: "text.secondary" },
          "& .MuiBottomNavigationAction-label": {
            fontSize: "0.68rem !important",
            fontWeight: 600,
            whiteSpace: "nowrap",
            mt: 0.25,
          },
          "& .Mui-selected": { color: theme.palette.mode === "light" ? "primary.main" : "gold.text" },
        }}
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <BottomNavigationAction
              key={item.to}
              component={NavLink}
              to={item.to}
              label={t(item.labelKey)}
              icon={<Icon />}
            />
          );
        })}
      </BottomNavigation>
    </Paper>
  );
}
