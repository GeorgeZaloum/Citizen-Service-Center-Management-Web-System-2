import DoneAllRounded from "@mui/icons-material/DoneAllOutlined";
import NotificationsNoneRounded from "@mui/icons-material/NotificationsNoneOutlined";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import Pagination from "@mui/material/Pagination";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import type { NotificationItem, OpenedNotification, RelatedRequest, Role } from "@/api/contracts";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { InfoList } from "@/components/common/InfoList";
import { PageHeader } from "@/components/common/PageHeader";
import { RequestStatusChip } from "@/components/services/StatusChips";
import { useCurrentUser } from "@/features/auth";
import { useMarkAllRead, useNotifications, useOpenNotification } from "@/features/notifications/hooks";
import { errorMessage } from "@/lib/error-messages";
import { formatDate, formatDateTime } from "@/lib/format";
import { toast } from "@/lib/toast";
import { tx } from "@/lib/data-text";
import { EagleLoader } from "@/components/eagle/EagleLoader";

const REQUEST_PATH: Record<Role, string> = {
  CITIZEN: "/citizen/requests",
  EMPLOYEE: "/employee/requests",
  DEPT_MANAGER: "/manager/requests",
  SYSTEM_ADMIN: "/admin/requests",
};

/** UC-52 the user's notifications, and UC-53 what an overdue alert shows about its request. */
export default function NotificationsPage() {
  const { t } = useTranslation("notifications");
  const [page, setPage] = useState(1);
  const [opened, setOpened] = useState<OpenedNotification | null>(null);
  const notifications = useNotifications({ page, page_size: 20 });
  const openMutation = useOpenNotification();
  const markAll = useMarkAllRead();
  const data = notifications.data;

  const open = (item: NotificationItem) =>
    openMutation.mutate(item.id, {
      onSuccess: setOpened,
      onError: (error) => toast.error(errorMessage(error)),
    });

  return (
    <>
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          data && data.unread_count > 0 ? (
            <Button
              variant="outlined"
              startIcon={<DoneAllRounded />}
              disabled={markAll.isPending}
              onClick={() =>
                markAll.mutate(undefined, { onError: (error) => toast.error(errorMessage(error)) })
              }
            >
              {t("markAll")}
            </Button>
          ) : undefined
        }
      />
      {notifications.isError ? (
        <ErrorState error={notifications.error} onRetry={() => void notifications.refetch()} />
      ) : !data ? (
        <Box sx={{ py: 10, display: "grid", placeItems: "center" }}>
          <EagleLoader size={88} />
        </Box>
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={<NotificationsNoneRounded />}
          title={t("emptyTitle")}
          description={t("emptyBody")}
        />
      ) : (
        <Card>
          <List disablePadding>
            {data.items.map((item) => (
              <ListItemButton
                key={item.id}
                divider
                onClick={() => open(item)}
                sx={{ bgcolor: item.is_read ? undefined : "action.hover", alignItems: "flex-start" }}
              >
                <ListItemText
                  primary={
                    <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
                      <Typography fontWeight={item.is_read ? 400 : 700}>{item.title}</Typography>
                      {!item.is_read && <Chip size="small" color="primary" label={t("unread")} />}
                    </Box>
                  }
                  secondary={formatDateTime(item.created_at)}
                />
              </ListItemButton>
            ))}
          </List>
          {data.pagination.total_pages > 1 && (
            <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
              <Pagination
                count={data.pagination.total_pages}
                page={page}
                onChange={(_event, value) => setPage(value)}
              />
            </Box>
          )}
        </Card>
      )}
      <OpenedDialog opened={opened} onClose={() => setOpened(null)} />
    </>
  );
}

function OpenedDialog({ opened, onClose }: { opened: OpenedNotification | null; onClose: () => void }) {
  const { t } = useTranslation("notifications");
  const user = useCurrentUser();
  if (!opened || !user) return null;
  const { notification, request } = opened;
  const hasRequest = notification.request_id !== null;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{notification.title}</DialogTitle>
      <DialogContent>
        <Typography sx={{ whiteSpace: "pre-line", mb: 2 }}>{notification.body}</Typography>
        {request && <RelatedRequestInfo request={request} />}
        {hasRequest && !request && <Alert severity="info">{t("requestUnavailable")}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("close")}</Button>
        {request && (
          <Button variant="contained" component={RouterLink} to={`${REQUEST_PATH[user.role]}/${request.id}`}>
            {t("openRequest")}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

function RelatedRequestInfo({ request }: { request: RelatedRequest }) {
  const { t } = useTranslation("notifications");
  const closed = !request.is_open;
  return (
    <>
      {closed && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t("requestClosed")}
        </Alert>
      )}
      <InfoList
        columns={1}
        items={[
          { label: t("reference"), value: <span dir="ltr">{request.reference_number}</span> },
          { label: t("service"), value: tx(request, "service_name") },
          { label: t("status"), value: <RequestStatusChip status={request.status ?? "NEW"} /> },
          { label: t("dueDate"), value: formatDate(request.due_at) },
          ...(request.days_overdue > 0
            ? [{ label: t("daysOverdue"), value: t("daysCount", { count: request.days_overdue }) }]
            : []),
          ...(request.assigned_to_name ? [{ label: t("responsible"), value: request.assigned_to_name }] : []),
        ]}
      />
    </>
  );
}
