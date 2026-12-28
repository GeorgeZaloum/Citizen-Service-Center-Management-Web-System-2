import ChevronLeftRounded from "@mui/icons-material/ChevronLeftOutlined";
import ChevronRightRounded from "@mui/icons-material/ChevronRightOutlined";
import PublicRounded from "@mui/icons-material/PublicOutlined";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Drawer from "@mui/material/Drawer";
import { useTheme, type Theme } from "@mui/material/styles";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, NavLink, matchPath, useLocation } from "react-router-dom";

import { Logo, LogoMark } from "@/components/common/Logo";

import { groupNavigation, type NavItem } from "./navigation";

interface SidebarProps {
  items: NavItem[];
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
}

const itemSx = (theme: Theme, collapsed: boolean) => ({
  position: "relative",
  width: "100%",
  minHeight: 40,
  borderRadius: `${theme.radii.radiusSmall}px`,
  display: "flex",
  alignItems: "center",
  justifyContent: collapsed ? "center" : "flex-start",
  gap: 1.5,
  px: collapsed ? 0 : 1.5,
  color: theme.sidebar.text,
  fontSize: "0.9rem",
  fontWeight: 500,
  textAlign: "start",
  transition: theme.transitions.create(["background-color", "color"], { duration: 150 }),
  "& svg": { fontSize: 20, flexShrink: 0, opacity: 0.85 },
  "&:hover": { bgcolor: theme.sidebar.hover, color: theme.sidebar.hoverText },
  "&.Mui-focusVisible, &:focus-visible": { outline: `2px solid ${theme.sidebar.marker}`, outlineOffset: -2 },
  "&[aria-current='page']": {
    bgcolor: theme.sidebar.activeBg,
    color: theme.sidebar.activeText,
    fontWeight: 600,
    "& svg": { opacity: 1 },
    // The gold rule on the inner edge marks where you are (not colour alone: weight and the rule too).
    "&::before": {
      content: '""',
      position: "absolute",
      insetInlineStart: -12,
      top: 8,
      bottom: 8,
      width: 3,
      borderRadius: 2,
      bgcolor: theme.sidebar.marker,
    },
  },
});

function NavList({
  items,
  collapsed,
  onNavigate,
}: {
  items: NavItem[];
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { pathname } = useLocation();
  return (
    <Box
      component="nav"
      aria-label={t("nav.mainNavigation")}
      sx={{ px: 1.5, py: 1, display: "grid", gap: collapsed ? 1 : 2.25 }}
    >
      {groupNavigation(items).map((section, index) => (
        <Box key={section.group ?? index} component="section" sx={{ display: "grid", gap: 0.25 }}>
          {section.group &&
            (collapsed ? (
              index > 0 && <Box sx={{ height: 1, mx: 1.5, mb: 0.75, bgcolor: theme.sidebar.border }} />
            ) : (
              <Typography
                component="h2"
                sx={{
                  px: 1.5,
                  pb: 0.5,
                  fontSize: "0.7rem",
                  fontWeight: 600,
                  letterSpacing: theme.direction === "rtl" ? 0 : "0.08em",
                  textTransform: "uppercase",
                  color: theme.sidebar.muted,
                }}
              >
                {t(`nav.groups.${section.group}`)}
              </Typography>
            ))}
          <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 0.25 }}>
            {section.items.map((item) => {
              const active = !!matchPath({ path: item.to, end: !!item.end }, pathname);
              const Icon = item.icon;
              const label = t(item.labelKey);
              const link = (
                <ButtonBase
                  component={NavLink}
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  aria-label={collapsed ? label : undefined}
                  sx={itemSx(theme, collapsed)}
                >
                  <Icon aria-hidden="true" />
                  {!collapsed && (
                    <Box
                      component="span"
                      sx={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                    >
                      {label}
                    </Box>
                  )}
                </ButtonBase>
              );
              return (
                <li key={item.to}>
                  {collapsed ? (
                    <Tooltip title={label} placement={theme.direction === "rtl" ? "left" : "right"}>
                      {link}
                    </Tooltip>
                  ) : (
                    link
                  )}
                </li>
              );
            })}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

function Panel({
  collapsed,
  children,
  footer,
}: {
  collapsed: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  // By night the sidebar is velvet (the bare gold eagle, ivory text); by day it is paper.
  const velvet = theme.palette.mode === "dark";
  return (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        bgcolor: theme.sidebar.background,
        // By night a faint velvet sheen from the top; by day plain paper with a hairline edge.
        backgroundImage: theme.sidebar.sheen,
        borderInlineEnd: `1px solid ${theme.sidebar.border}`,
        color: theme.sidebar.text,
      }}
    >
      <Box
        component={RouterLink}
        to="/"
        aria-label={t("nav.website")}
        sx={{
          height: theme.layout.topBarHeight + 12,
          px: collapsed ? 0 : 2.25,
          display: "flex",
          alignItems: "center",
          justifyContent: collapsed ? "center" : "flex-start",
          textDecoration: "none",
          flexShrink: 0,
          borderBottom: `1px solid ${theme.sidebar.border}`,
        }}
      >
        {collapsed ? (
          <LogoMark size={38} bare={velvet} />
        ) : (
          <Logo size={40} onVelvet={velvet} subtitle={t("nav.workspace")} />
        )}
      </Box>
      <Box sx={{ flex: 1, overflowY: "auto", overflowX: "hidden", py: 1 }}>{children}</Box>
      <Box
        sx={{
          borderTop: `1px solid ${theme.sidebar.border}`,
          p: 1.5,
          display: "flex",
          alignItems: "center",
          gap: 1,
          justifyContent: collapsed ? "center" : "space-between",
          flexDirection: collapsed ? "column" : "row",
        }}
      >
        <Tooltip title={t("nav.website")}>
          <ButtonBase
            component={RouterLink}
            to="/"
            sx={{ ...itemSx(theme, true), width: 40, minHeight: 40 }}
            aria-label={t("nav.website")}
          >
            <PublicRounded />
          </ButtonBase>
        </Tooltip>
        {footer}
      </Box>
    </Box>
  );
}

/** Managers' sidebar: paper by day, velvet by night, grouped sections; collapsible on desktop, a drawer on phones. */
export function Sidebar({ items, collapsed, onToggleCollapsed, mobileOpen, onMobileClose }: SidebarProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const width = collapsed ? theme.layout.sidebarCollapsedWidth : theme.layout.sidebarWidth;
  const paperSx = { border: 0, overflowX: "hidden", bgcolor: theme.sidebar.background } as const;
  const toggleLabel = collapsed ? t("actions.expandSidebar") : t("actions.collapseSidebar");

  return (
    <>
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={onMobileClose}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: "block", md: "none" },
          "& .MuiDrawer-paper": { width: theme.layout.sidebarWidth, ...paperSx },
        }}
      >
        <Panel collapsed={false}>
          <NavList items={items} collapsed={false} onNavigate={onMobileClose} />
        </Panel>
      </Drawer>

      <Drawer
        variant="permanent"
        open
        sx={{
          display: { xs: "none", md: "block" },
          width,
          flexShrink: 0,
          transition: theme.transitions.create("width", { duration: theme.transitions.duration.short }),
          "& .MuiDrawer-paper": {
            width,
            ...paperSx,
            transition: theme.transitions.create("width", { duration: theme.transitions.duration.short }),
          },
        }}
      >
        <Panel
          collapsed={collapsed}
          footer={
            <Tooltip title={toggleLabel}>
              <ButtonBase
                onClick={onToggleCollapsed}
                aria-label={toggleLabel}
                aria-expanded={!collapsed}
                sx={{ ...itemSx(theme, true), width: 40, minHeight: 40 }}
              >
                {/* The sidebar sits at the start edge: right in Arabic, left in English. */}
                {collapsed === (theme.direction === "rtl") ? <ChevronLeftRounded /> : <ChevronRightRounded />}
              </ButtonBase>
            </Tooltip>
          }
        >
          <NavList items={items} collapsed={collapsed} />
        </Panel>
      </Drawer>
    </>
  );
}
