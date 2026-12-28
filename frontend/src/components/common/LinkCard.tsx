import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import { alpha } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";

import { ForwardArrow } from "@/components/common/ForwardArrow";

/** A shortcut on a home page: icon, title and an arrow, the whole card is the link. */
export function LinkCard({ to, icon, title }: { to: string; icon: ReactNode; title: string }) {
  return (
    <ButtonBase
      component={RouterLink}
      to={to}
      sx={(theme) => ({
        width: "100%",
        height: "100%",
        p: 1.75,
        gap: 1.5,
        justifyContent: "flex-start",
        textAlign: "start",
        borderRadius: `${theme.radii.radius}px`,
        bgcolor: "background.paper",
        border: `1px solid ${theme.palette.divider}`,
        transition: theme.transitions.create(["border-color", "background-color"]),
        "&:hover": {
          borderColor: alpha(theme.palette.primary.main, 0.45),
          bgcolor: "surface.raised",
          "& .link-arrow": {
            translate: theme.direction === "rtl" ? "-4px 0" : "4px 0",
            color: "primary.main",
          },
        },
        "&.Mui-focusVisible": { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 },
      })}
    >
      <Box
        sx={(theme) => ({
          width: 36,
          height: 36,
          borderRadius: `${theme.radii.radiusSmall}px`,
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
          bgcolor: "surface.sunken",
          color: "text.secondary",
          "& svg": { fontSize: 20 },
        })}
        aria-hidden="true"
      >
        {icon}
      </Box>
      <Typography fontWeight={600} fontSize="0.92rem" sx={{ flex: 1 }}>
        {title}
      </Typography>
      <ForwardArrow
        className="link-arrow"
        fontSize="small"
        aria-hidden="true"
        sx={{ color: "text.disabled", transition: "translate 200ms, color 200ms" }}
      />
    </ButtonBase>
  );
}
