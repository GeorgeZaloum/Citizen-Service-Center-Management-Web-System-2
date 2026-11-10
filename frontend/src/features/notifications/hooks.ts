import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { NotificationListParams } from "@/api/contracts";

import {
  getUnreadCount,
  listNotifications,
  listTemplates,
  markAllRead,
  openNotification,
  restoreTemplate,
  updateTemplate,
} from "./api";

const REFRESH_MS = 60_000;

export const notificationKeys = {
  all: ["notifications"] as const,
  list: (params: NotificationListParams) => ["notifications", "list", params] as const,
  unread: ["notifications", "unread"] as const,
  templates: ["notifications", "templates"] as const,
};

export function useNotifications(params: NotificationListParams) {
  return useQuery({
    queryKey: notificationKeys.list(params),
    queryFn: () => listNotifications(params),
    placeholderData: keepPreviousData,
  });
}

/** The number on the icon: refreshed every minute, since the system has no push channel. */
export function useUnreadCount() {
  return useQuery({
    queryKey: notificationKeys.unread,
    queryFn: getUnreadCount,
    refetchInterval: REFRESH_MS,
  });
}

export function useOpenNotification() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: openNotification,
    onSuccess: () => void client.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useMarkAllRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: markAllRead,
    onSuccess: () => void client.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useTemplates() {
  return useQuery({ queryKey: notificationKeys.templates, queryFn: listTemplates });
}

export function useUpdateTemplate(event: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { subject: string; body: string }) => updateTemplate(event, input),
    onSuccess: () => void client.invalidateQueries({ queryKey: notificationKeys.templates }),
  });
}

export function useRestoreTemplate(event: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => restoreTemplate(event),
    onSuccess: () => void client.invalidateQueries({ queryKey: notificationKeys.templates }),
  });
}
