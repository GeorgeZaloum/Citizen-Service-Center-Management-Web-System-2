import InboxRounded from "@mui/icons-material/InboxOutlined";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <Box sx={{ textAlign: "center", py: 6, px: 2, maxWidth: 460, mx: "auto" }}>
      <Box
        aria-hidden="true"
        sx={{
          width: 56,
          height: 56,
          mx: "auto",
          mb: 2,
          borderRadius: "14px",
          display: "grid",
          placeItems: "center",
          border: "1px dashed",
          borderColor: "borderStrong",
          bgcolor: "surface.raised",
          color: "gold.text",
          "& svg": { fontSize: 26 },
        }}
      >
        {icon ?? <InboxRounded />}
      </Box>
      <Typography variant="h6" component="h2" sx={{ fontWeight: 600, mb: 0.5 }}>
        {title}
      </Typography>
      {description && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: action ? 2.5 : 0 }}>
          {description}
        </Typography>
      )}
      {action}
    </Box>
  );
}
