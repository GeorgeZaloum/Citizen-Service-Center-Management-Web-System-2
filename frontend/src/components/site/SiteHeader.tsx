import ThreeDRotationOutlined from "@mui/icons-material/ThreeDRotationOutlined";
import DarkModeRounded from "@mui/icons-material/DarkModeOutlined";
import LightModeRounded from "@mui/icons-material/LightModeOutlined";
import MenuRounded from "@mui/icons-material/MenuOutlined";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { useColorMode } from "@/app/theme/ColorModeProvider";
import { LanguageSwitch } from "@/components/common/LanguageSwitch";
import { EagleMark } from "@/components/eagle/EagleMark";
import { isLiteMode, setPerformanceMode } from "@/components/eagle/use-emblem-mode";
import { homeFor, useAuthStore } from "@/features/auth";
import { useCenterSettings } from "@/features/center-settings/hooks";
import { tx } from "@/lib/data-text";

// The header of the public site: transparent over the hero, a band of dark glass once the page
// scrolls. The links, the color mode, the performance mode (3D or light) and the account.

const LINKS = [
  { key: "header.services", to: "/services" },
  { key: "header.governorates", to: "/#governorates" },
  { key: "header.track", to: "/#track" },
];

export function SiteHeader() {
  const { t, i18n } = useTranslation("landing");
  const center = useCenterSettings().data;
  const user = useAuthStore((state) => state.user);
  const { mode, toggle } = useColorMode();
  const [scrolled, setScrolled] = useState(false);
  const [lite, setLite] = useState(isLiteMode);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const switchPerformance = () => {
    const next = !lite;
    setLite(next);
    setPerformanceMode(next ? "lite" : "full");
  };

  const linkSx = {
    color: "text.primary",
    fontWeight: 500,
    fontSize: "0.95rem",
    px: 1.5,
    minHeight: 44,
    position: "relative",
    "&::after": {
      content: '""',
      position: "absolute",
      insetInline: 12,
      bottom: 6,
      height: 2,
      bgcolor: "gold.main",
      transform: "scaleX(0)",
      transformOrigin: "center",
      transition: "transform 250ms cubic-bezier(0.2, 0, 0, 1)",
    },
    "&:hover::after, &:focus-visible::after": { transform: "scaleX(1)" },
  } as const;

  return (
    <Box
      component="header"
      sx={{
        position: "fixed",
        top: 0,
        insetInline: 0,
        zIndex: 1100,
        transition: "background-color 300ms, border-color 300ms, backdrop-filter 300ms",
        bgcolor: scrolled
          ? mode === "dark"
            ? "rgba(6, 26, 21, 0.72)"
            : "rgba(247, 245, 239, 0.82)"
          : "transparent",
        backdropFilter: scrolled ? "blur(14px) saturate(1.3)" : "none",
        borderBottom: "1px solid",
        borderColor: scrolled ? "divider" : "transparent",
      }}
    >
      <Box
        sx={{
          maxWidth: 1360,
          mx: "auto",
          px: { xs: 2, md: 4 },
          height: 72,
          display: "flex",
          alignItems: "center",
          gap: 2,
        }}
      >
        <Box
          component={RouterLink}
          to="/"
          aria-label={t("header.homeLabel")}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.25,
            color: "text.primary",
            textDecoration: "none",
            minWidth: 0,
          }}
        >
          <EagleMark size={34} />
          <Box sx={{ lineHeight: 1.15 }}>
            <Typography
              sx={{
                fontFamily: "Alexandria",
                fontWeight: 700,
                fontSize: { xs: "0.9rem", sm: "1rem" },
                // The administrator writes this name: on a phone it takes two lines, never the room of the buttons.
                lineHeight: { xs: 1.3, sm: 1.5 },
                display: "-webkit-box",
                WebkitLineClamp: { xs: 2, sm: 1 },
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {tx(center) || t("header.centerName")}
            </Typography>
            <Typography
              sx={{ fontSize: "0.72rem", color: "text.secondary", display: { xs: "none", sm: "block" } }}
            >
              {t("header.country")}
            </Typography>
          </Box>
        </Box>

        <Box
          component="nav"
          aria-label={t("header.navLabel")}
          sx={{ display: { xs: "none", md: "flex" }, mx: "auto", gap: 0.5 }}
        >
          {LINKS.map((link) => (
            <Button key={link.to} component={RouterLink} to={link.to} sx={linkSx}>
              {t(link.key)}
            </Button>
          ))}
        </Box>

        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.5,
            flexShrink: 0,
            marginInlineStart: { xs: "auto", md: 0 },
          }}
        >
          <LanguageSwitch />
          <Tooltip title={lite ? t("header.liteOn") : t("header.liteOff")}>
            {/* The 3D view as an on/off switch: the "3D" sign, gold when on, crossed out when off. */}
            <IconButton
              onClick={switchPerformance}
              aria-pressed={!lite}
              aria-label={t("header.liteLabel")}
              sx={{
                display: { xs: "none", sm: "inline-flex" },
                position: "relative",
                color: lite ? "action.active" : "gold.text",
                "&::after": {
                  content: '""',
                  position: "absolute",
                  width: 26,
                  height: 2,
                  borderRadius: 1,
                  bgcolor: "currentColor",
                  transform: "rotate(-45deg) scaleX(var(--slash, 0))",
                  transition: "transform 200ms ease",
                  "--slash": lite ? 1 : 0,
                },
              }}
            >
              <ThreeDRotationOutlined />
            </IconButton>
          </Tooltip>
          <Tooltip title={mode === "dark" ? t("header.toLight") : t("header.toDark")}>
            <IconButton onClick={toggle} aria-label={t("header.colorLabel")}>
              {mode === "dark" ? <LightModeRounded /> : <DarkModeRounded />}
            </IconButton>
          </Tooltip>
          {user ? (
            <Button
              component={RouterLink}
              to={homeFor(user)}
              variant="contained"
              sx={{ display: { xs: "none", sm: "inline-flex" } }}
            >
              {t("header.myAccount")}
            </Button>
          ) : (
            <Button
              component={RouterLink}
              to="/login"
              variant="contained"
              sx={{ display: { xs: "none", sm: "inline-flex" } }}
            >
              {t("header.login")}
            </Button>
          )}
          <IconButton
            onClick={() => setOpen(true)}
            aria-label={t("header.menu")}
            sx={{ display: { md: "none" } }}
          >
            <MenuRounded />
          </IconButton>
        </Box>
      </Box>

      <Drawer
        anchor={i18n.language === "en" ? "left" : "right"}
        open={open}
        onClose={() => setOpen(false)}
        PaperProps={{ sx: { width: 280, p: 2 } }}
      >
        <Box component="nav" aria-label={t("header.navLabel")} sx={{ display: "grid", gap: 1, mt: 2 }}>
          {LINKS.map((link) => (
            <Button
              key={link.to}
              component={RouterLink}
              to={link.to}
              onClick={() => setOpen(false)}
              sx={{ justifyContent: "flex-start" }}
            >
              {t(link.key)}
            </Button>
          ))}
          <Button
            component={RouterLink}
            to={user ? homeFor(user) : "/login"}
            variant="contained"
            onClick={() => setOpen(false)}
          >
            {user ? t("header.myAccount") : t("header.login")}
          </Button>
          {/* A phone's bar has no room for the 3D switch: it is here instead. */}
          <Button
            onClick={switchPerformance}
            aria-pressed={!lite}
            startIcon={<ThreeDRotationOutlined />}
            sx={{ display: { sm: "none" }, justifyContent: "flex-start" }}
          >
            {lite ? t("header.liteOn") : t("header.liteOff")}
          </Button>
        </Box>
      </Drawer>
    </Box>
  );
}
