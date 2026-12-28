import NotificationsRounded from "@mui/icons-material/NotificationsOutlined";
import Badge from "@mui/material/Badge";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import { useUnreadCount } from "@/features/notifications/hooks";

/** UC-52: the icon with the number of unread notifications. */
export function NotificationBell() {
  const { t } = useTranslation("notifications");
  const unread = useUnreadCount();
  const count = unread.data ?? 0;
  return (
    <Tooltip title={t("title")}>
      <IconButton component={RouterLink} to="/notifications" aria-label={t("bellLabel", { count })}>
        <Badge badgeContent={count} color="error" max={99}>
          <NotificationsRounded />
        </Badge>
      </IconButton>
    </Tooltip>
  );
}
