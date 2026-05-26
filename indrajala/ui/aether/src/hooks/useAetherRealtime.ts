import { useEffect, useMemo } from "react";
import { useSSE, type SSEPayload, type SSEStatus } from "@/hooks/useSSE";
import { markMetricsDisconnected, publishMetrics } from "@/stores/metrics";
import { normalizeNotification, useNotificationStore } from "@/stores/notifications";
import type { Metrics, NotificationItem } from "@/lib/types";

function asRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    : [];
}

/**
 * Subscribes to the BFF realtime stream and fans events into fine-grained stores.
 * HTTP polling still remains active as a safety net when SSE is unavailable.
 */
export function useAetherRealtime(enabled: boolean): SSEStatus {
  const mergeNotifications = useNotificationStore((state) => state.mergeNotifications);
  const addNotification = useNotificationStore((state) => state.addNotification);
  const events = useMemo(() => ["metrics", "notification", "notification_snapshot"], []);

  const status = useSSE({
    url: "/realtime/stream",
    enabled,
    events,
    onEvent: (payload: SSEPayload, eventName) => {
      const type = payload.type ?? eventName;
      if (type === "metrics" && payload.metrics && typeof payload.metrics === "object") {
        publishMetrics(payload.metrics as Partial<Metrics>);
        return;
      }
      if (type === "notification" && payload.notification && typeof payload.notification === "object") {
        addNotification(normalizeNotification(payload.notification as NotificationItem));
        return;
      }
      if (type === "notification_snapshot") {
        const rows = asRecords(payload.notifications).map((item) => normalizeNotification(item));
        mergeNotifications(rows);
      }
    },
  });

  useEffect(() => {
    if (enabled && status === "closed") markMetricsDisconnected();
  }, [enabled, status]);

  return status;
}
