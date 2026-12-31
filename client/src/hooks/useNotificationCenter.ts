import { useSyncExternalStore } from "react";
import { getNotifications, getUnreadCount, subscribeNotifications, type NotificationItem } from "../lib/notifications/center";

export function useNotificationItems(): readonly NotificationItem[] {
  return useSyncExternalStore(subscribeNotifications, getNotifications);
}

export function useUnreadNotifications(): number {
  return useSyncExternalStore(subscribeNotifications, getUnreadCount);
}
