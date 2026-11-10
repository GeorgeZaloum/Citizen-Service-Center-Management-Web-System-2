import type {
  NotificationItem,
  NotificationListParams,
  NotificationTemplate,
  OpenedNotification,
  Paginated,
} from "@/api/contracts";
import { ENDPOINTS } from "@/api/endpoints";
import { api, cleanParams, toPaginated } from "@/api/http-client";

export type NotificationPage = Paginated<NotificationItem> & { unread_count: number };

/** UC-52 */
export async function listNotifications(params: NotificationListParams = {}): Promise<NotificationPage> {
  const envelope = await api.get<{ notifications: NotificationItem[]; unread_count: number }>(
    ENDPOINTS.notifications,
    cleanParams(params),
  );
  const page = toPaginated(
    { ...envelope, data: { notifications: envelope.data.notifications } },
    "notifications",
  );
  return { ...page, unread_count: envelope.data.unread_count };
}

export async function getUnreadCount(): Promise<number> {
  return (await api.get<{ unread_count: number }>(ENDPOINTS.notificationsUnreadCount)).data.unread_count;
}

/** UC-52, UC-53: marks it as read and gives its request if it is still within the user's scope. */
export async function openNotification(id: number): Promise<OpenedNotification> {
  return (await api.post<{ opened: OpenedNotification }>(ENDPOINTS.notificationOpen(id))).data.opened;
}

/** UC-52 3a */
export async function markAllRead(): Promise<number> {
  return (await api.post<{ unread_count: number }>(ENDPOINTS.notificationsReadAll)).data.unread_count;
}

/** UC-54 */
export async function listTemplates(): Promise<NotificationTemplate[]> {
  return (await api.get<{ templates: NotificationTemplate[] }>(ENDPOINTS.notificationTemplates)).data
    .templates;
}

export async function updateTemplate(
  event: string,
  input: { subject: string; body: string },
): Promise<NotificationTemplate> {
  return (await api.put<{ template: NotificationTemplate }>(ENDPOINTS.notificationTemplate(event), input))
    .data.template;
}

export async function restoreTemplate(event: string): Promise<NotificationTemplate> {
  return (await api.post<{ template: NotificationTemplate }>(ENDPOINTS.notificationTemplateRestore(event)))
    .data.template;
}
