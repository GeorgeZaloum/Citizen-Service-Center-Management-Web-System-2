import Box from "@mui/material/Box";
import { Outlet } from "react-router-dom";

import { useColorArea } from "@/app/theme/ColorModeProvider";
import { SiteFooterNew } from "@/components/site/SiteFooterNew";
import { SiteHeader } from "@/components/site/SiteHeader";
import { useCurrentUser } from "@/features/auth";

import { BottomNav } from "./BottomNav";
import { SkipLink } from "./SkipLink";

/**
 * Frame of the public pages outside the landing (the service catalogue, a missing page): the same
 * header and footer as the landing page, so the public site reads as one place.
 */
export function PublicLayout() {
  useColorArea("public");
  const user = useCurrentUser();
  // A signed-in citizen or employee keeps their bottom bar here too (the catalogue is one of its tabs).
  const bottomNav = user && (user.role === "CITIZEN" || user.role === "EMPLOYEE");
  return (
    <Box sx={{ minHeight: "100vh", display: "flex", flexDirection: "column", bgcolor: "background.default" }}>
      <SkipLink />
      <SiteHeader />
      <Box
        component="main"
        id="main-content"
        tabIndex={-1}
        // The header is fixed (72px): the page starts below it.
        sx={{ flex: 1, outline: "none", position: "relative", pt: "72px" }}
      >
        <Outlet />
      </Box>
      <Box sx={(theme) => ({ pb: bottomNav ? { xs: `${theme.layout.bottomNavHeight}px`, md: 0 } : 0 })}>
        <SiteFooterNew />
      </Box>
      {bottomNav && <BottomNav role={user.role} />}
    </Box>
  );
}
