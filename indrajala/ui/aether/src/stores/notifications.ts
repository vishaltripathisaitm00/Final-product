import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Level, NotificationItem } from "@/lib/types";

export type NotificationType = "info" | "warn" | "error" | "success" | "agent" | "healing";

export interface AetherNotification {
  id: string;
  title: string;
  description: string;
  timestamp: string;
  read: boolean;
  type: NotificationType;
  source?: string;
  action?: string;
  platform?: string;
  level?: Level;
}

interface NotificationState {
  notifications: AetherNotification[];
  addNotification: (notification: AetherNotification) => void;
  mergeNotifications: (notifications: AetherNotification[]) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  clear: () => void;
}

function priority(type: NotificationType): number {
  if (type === "error") return 0;
  if (type === "warn") return 1;
  if (type === "healing" || type === "agent") return 2;
  return 3;
}

function sortNotifications(items: AetherNotification[]): AetherNotification[] {
  return [...items]
    .sort((a, b) => priority(a.type) - priority(b.type) || new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 80);
}

/** Zustand notification center store with persisted read state. */
export const useNotificationStore = create<NotificationState>()(
  persist(
    (set) => ({
      notifications: [],
      addNotification: (notification) =>
        set((state) => {
          const existing = state.notifications.find((item) => item.id === notification.id);
          const read = existing?.read ?? notification.read;
          const merged = [
            { ...notification, read },
            ...state.notifications.filter((item) => item.id !== notification.id),
          ];
          return { notifications: sortNotifications(merged) };
        }),
      mergeNotifications: (notifications) =>
        set((state) => {
          const readById = new Map(state.notifications.map((item) => [item.id, item.read]));
          const byId = new Map<string, AetherNotification>();
          for (const item of [...state.notifications, ...notifications]) {
            byId.set(item.id, { ...item, read: readById.get(item.id) ?? item.read });
          }
          return { notifications: sortNotifications([...byId.values()]) };
        }),
      markRead: (id) =>
        set((state) => ({
          notifications: state.notifications.map((item) => item.id === id ? { ...item, read: true } : item),
        })),
      markAllRead: () =>
        set((state) => ({ notifications: state.notifications.map((item) => ({ ...item, read: true })) })),
      clear: () => set({ notifications: [] }),
    }),
    {
      name: "aether.notifications",
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

function levelToType(level: Level | undefined): NotificationType {
  if (level === "ERROR") return "error";
  if (level === "WARN") return "warn";
  return "info";
}

/** Converts backend notifications and SSE payloads into the center contract. */
export function normalizeNotification(input: NotificationItem | Record<string, unknown>): AetherNotification {
  const record = input as Record<string, unknown>;
  const level = typeof record.level === "string" ? record.level as Level : undefined;
  const title = String(record.title ?? record.message ?? "AETHER notification");
  const description = String(record.body ?? record.description ?? record.detail ?? "");
  const timestamp = String(record.ts ?? record.timestamp ?? new Date().toISOString());
  const rawType = typeof record.type === "string" ? record.type : undefined;
  const type = rawType === "agent" || rawType === "healing" || rawType === "success"
    ? rawType
    : levelToType(level);

  return {
    id: String(record.id ?? `${timestamp}_${title}`),
    title,
    description,
    timestamp,
    read: Boolean(input.read),
    type,
    source: typeof record.source === "string" ? record.source : undefined,
    action: typeof record.action === "string" ? record.action : undefined,
    platform: typeof record.platform === "string" ? record.platform : undefined,
    level,
  };
}
