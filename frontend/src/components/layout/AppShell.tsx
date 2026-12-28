import MenuRounded from "@mui/icons-material/MenuOutlined";
import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import { alpha, useTheme } from "@mui/material/styles";
import Toolbar from "@mui/material/Toolbar";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, ScrollRestoration, matchPath, useLocation } from "react-router-dom";

import { useColorArea } from "@/app/theme/ColorModeProvider";
import { LanguageSwitch } from "@/components/common/LanguageSwitch";
import { Logo } from "@/components/common/Logo";
import { isManager, useCurrentUser } from "@/features/auth";

import { AccountMenu } from "./AccountMenu";
import { BottomNav } from "./BottomNav";
import { NAVIGATION } from "./navigation";
import { NotificationBell } from "./NotificationBell";
import { Sidebar } from "./Sidebar";
import { SkipLink } from "./SkipLink";
import { ThemeToggle } from "./ThemeToggle";

const COLLAPSE_KEY = "csc.sidebar-collapsed";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

/** The signed-in frame: a sidebar for managers, a top bar and bottom navigation for the others. */
export function AppShell() {
  const { t } = useTranslation();
  const theme = useTheme();
  const user = useCurrentUser();
  // Citizens stay in the public look; the staff dashboards are light by default.
  useColorArea(user?.role === "CITIZEN" ? "public" : "staff");
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  if (!user) return null;

  const items = NAVIGATION[user.role];
  const manager = isManager(user);
  const activeIndex = items.findIndex((item) => matchPath({ path: item.to, end: !!item.end }, pathname));

  const toggleCollapsed = () =>
    setCollapsed((value) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, value ? "0" : "1");
      } catch {
        // The choice lasts for this visit only.
      }
      return !value;
    });

  return (
    <Box sx={{ display: "flex", minHeight: "100vh", bgcolor: "background.default" }}>
      <SkipLink />
      {manager && (
        <Sidebar
          items={items}
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          mobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
        />
      )}

      <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <AppBar
          position="sticky"
          color="inherit"
          elevation={0}
          sx={{
            bgcolor: alpha(theme.palette.background.paper, 0.9),
            backdropFilter: "saturate(1.4) blur(10px)",
            borderBottom: `1px solid ${theme.palette.divider}`,
          }}
        >
          <Toolbar
            sx={{
              minHeight: `${theme.layout.topBarHeight}px !important`,
              gap: 0.75,
              px: { xs: 1.5, sm: 2.5 },
            }}
          >
            {manager && (
              <IconButton
                edge="start"
                onClick={() => setMobileOpen(true)}
                aria-label={t("actions.openMenu")}
                sx={{ display: { md: "none" } }}
              >
                <MenuRounded />
              </IconButton>
            )}
            <Box
              component={NavLink}
              to="/"
              aria-label={t("nav.website")}
              sx={{
                display: manager ? { xs: "flex", md: "none" } : "flex",
                minWidth: 0,
                textDecoration: "none",
              }}
            >
              <Logo size={34} withText={!manager} compact={!manager} />
            </Box>
            {!manager && (
              <Box
                component="nav"
                aria-label={t("nav.mainNavigation")}
                sx={{
                  display: { xs: "none", md: "flex" },
                  alignSelf: "stretch",
                  gap: { md: 0, lg: 0.5 },
                  ml: { md: 1.5, lg: 3 },
                }}
              >
                {items.map((item, index) => {
                  const active = index === activeIndex;
                  return (
                    <Button
                      key={item.to}
                      component={NavLink}
                      to={item.to}
                      end={item.end}
                      color="inherit"
                      aria-current={active ? "page" : undefined}
                      sx={{
                        position: "relative",
                        borderRadius: 0,
                        px: { md: 1, lg: 1.5 },
                        minWidth: 0,
                        whiteSpace: "nowrap",
                        fontWeight: active ? 700 : 500,
                        color: active ? "text.primary" : "text.secondary",
                        "&:hover": { bgcolor: "transparent", color: "text.primary" },
                        "&::after": {
                          content: '""',
                          position: "absolute",
                          insetInline: 12,
                          bottom: 0,
                          height: 2,
                          borderRadius: 2,
                          bgcolor: active ? "gold.main" : "transparent",
                        },
                      }}
                    >
                      {t(item.labelKey)}
                    </Button>
                  );
                })}
              </Box>
            )}
            <Box sx={{ flex: 1 }} />
            <NotificationBell />
            <LanguageSwitch />
            <ThemeToggle />
            <Box
              sx={{
                width: "1px",
                height: 28,
                bgcolor: "divider",
                mx: 0.75,
                display: { xs: "none", sm: "block" },
              }}
            />
            <AccountMenu />
          </Toolbar>
        </AppBar>

        <Box
          component="main"
          id="main-content"
          tabIndex={-1}
          sx={{
            flex: 1,
            width: "100%",
            maxWidth: theme.layout.contentMaxWidth,
            mx: "auto",
            px: { xs: 2, sm: 3, md: 4, lg: 5 },
            pt: { xs: 2.5, md: 3.5 },
            pb: { xs: manager ? 4 : `${theme.layout.bottomNavHeight + 24}px`, md: 6 },
            outline: "none",
            animation: "csc-fade-in 200ms ease-out",
            "@keyframes csc-fade-in": { from: { opacity: 0.6 }, to: { opacity: 1 } },
          }}
          key={pathname}
        >
          <Outlet />
        </Box>
        {/* A new page opens at its top; back/forward restore the position. Keyed by path, so filters
            and `?payment=` in the query never move the page. */}
        <ScrollRestoration getKey={(location) => location.pathname} />
      </Box>

      {!manager && <BottomNav role={user.role} />}
    </Box>
  );
}
