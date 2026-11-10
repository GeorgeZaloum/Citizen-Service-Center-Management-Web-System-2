import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import Box from "@mui/material/Box";
import CardActionArea from "@mui/material/CardActionArea";
import { alpha } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";

import { TiltCard } from "@/components/effects/TiltCard";

/** A shortcut on a home page: icon, title and an arrow, the whole card is the link. */
export function LinkCard({ to, icon, title }: { to: string; icon: ReactNode; title: string }) {
  return (
    <TiltCard
      max={8}
      lift={10}
      sx={(theme) => ({
        borderRadius: "18px",
        bgcolor: "background.paper",
        border: 1,
        borderColor: "divider",
        overflow: "hidden",
        "&:hover": { borderColor: alpha(theme.palette.primary.main, 0.4) },
        "&:hover .link-arrow": { transform: "translateX(-6px)", color: "primary.main" },
      })}
    >
      <CardActionArea
        component={RouterLink}
        to={to}
        sx={{ height: "100%", p: 2.5, display: "flex", gap: 2, justifyContent: "flex-start" }}
      >
        <Box
          sx={{
            width: 40,
            height: 40,
            borderRadius: "12px",
            display: "grid",
            placeItems: "center",
            bgcolor: "sage.soft",
            color: "primary.main",
          }}
          aria-hidden="true"
        >
          {icon}
        </Box>
        <Typography fontWeight={600} sx={{ flex: 1 }}>
          {title}
        </Typography>
        <ArrowBackRounded
          className="link-arrow"
          fontSize="small"
          color="action"
          aria-hidden="true"
          sx={{ transition: "transform 250ms, color 250ms" }}
        />
      </CardActionArea>
    </TiltCard>
  );
}
