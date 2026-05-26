import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "@/lib/api";
import { I } from "@/lib/icons";
import { REFRESH_MS } from "@/lib/qc";
import { fmtRelative } from "@/lib/utils";
import { normalizeNotification, useNotificationStore, type AetherNotification } from "@/stores/notifications";

interface Props {
  onSelect: (notification: AetherNotification) => void;
}

function toneClass(type: AetherNotification["type"]): string {
  if (type === "error") return "err";
  if (type === "warn" || type === "healing") return "warn";
  return "info";
}

/**
 * 21st.dev-inspired notification bell with persisted read state and SSE merge.
 * Polling remains as a fallback for air-gapped or proxy-limited deployments.
 */
export function NotificationBell({ onSelect }: Props) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const notifications = useNotificationStore((state) => state.notifications);
  const mergeNotifications = useNotificationStore((state) => state.mergeNotifications);
  const markRead = useNotificationStore((state) => state.markRead);
  const markAllRead = useNotificationStore((state) => state.markAllRead);
  const clear = useNotificationStore((state) => state.clear);
  const serverNotifications = useQuery({
    queryKey: ["notifications", { limit: 20 }],
    queryFn: () => api.notifications({ limit: 20 }),
    refetchInterval: REFRESH_MS,
    retry: false,
  });

  useEffect(() => {
    if (serverNotifications.data) {
      mergeNotifications(serverNotifications.data.map((item) => normalizeNotification(item)));
    }
  }, [mergeNotifications, serverNotifications.data]);

  const unreadCount = notifications.filter((item) => !item.read).length;
  const activeCount = notifications.filter((item) => item.type === "error" || item.type === "warn").length;

  const choose = (item: AetherNotification) => {
    markRead(item.id);
    onSelect(item);
    setOpen(false);
  };

  return (
    <div className="relative">
      <motion.button
        className="relative w-9 h-9 rounded-full border bg-bg-glass text-ink hover:bg-bg-glassHi transition"
        style={{ borderColor: "var(--border)" }}
        aria-label="Notifications"
        onClick={() => setOpen((value) => !value)}
        whileTap={{ scale: 0.9 }}
        whileHover={{ scale: 1.05 }}
      >
        <I.bell width={16} height={16} className="m-auto" />
        {unreadCount > 0 && (
          <motion.span
            className="absolute -top-1 -right-1 min-w-[18px] h-4 px-1 rounded-pill bg-accent-rose text-white text-[.62rem] font-mono font-semibold inline-flex items-center justify-center"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 400, damping: 15 }}
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </motion.span>
        )}
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            className="absolute right-0 top-[calc(100%+10px)] z-90 w-[min(440px,92vw)] overflow-hidden rounded-3xl border glass-hi shadow-lift-3"
            style={{ borderColor: "var(--border-strong)" }}
          >
            <div className="flex items-center justify-between gap-3 border-b px-4 py-3" style={{ borderColor: "var(--border)" }}>
              <div>
                <div className="font-mono text-[.62rem] uppercase tracking-[.2em] text-ink-muted">
                  Event dispatcher {serverNotifications.isFetching ? "· syncing" : ""}
                </div>
                <div className="font-semibold text-ink-hi">{activeCount} active notifications</div>
              </div>
              <div className="flex items-center gap-1.5">
                <button className="btn btn-sm btn-ghost" onClick={markAllRead}>Read all</button>
                <button className="btn btn-sm btn-ghost" onClick={() => { setOpen(false); navigate("/events"); }}>Events</button>
              </div>
            </div>
            <div className="max-h-[420px] overflow-y-auto p-2">
              {notifications.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-ink-muted">No active notifications.</div>
              ) : (
                notifications.map((item) => (
                  <button key={item.id} className="w-full rounded-2xl px-3 py-2.5 text-left hover:bg-bg-glassHi transition" onClick={() => choose(item)}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`chip ${toneClass(item.type)}`}>{item.level ?? item.type}</span>
                          <span className="truncate text-sm font-semibold text-ink-hi">{item.title}</span>
                          {!item.read && <span className="h-1.5 w-1.5 rounded-full bg-accent-sky shadow-[0_0_10px_var(--holo-cyan)]" />}
                        </div>
                        <div className="mt-1 line-clamp-2 text-xs text-ink-muted">{item.description}</div>
                        {item.action && <div className="mt-1 text-[.68rem] font-mono text-ink-faint">{item.action}</div>}
                      </div>
                      <span className="shrink-0 text-[.66rem] font-mono text-ink-faint">{fmtRelative(item.timestamp)}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
            {notifications.length > 0 && (
              <div className="flex justify-between border-t px-4 py-2" style={{ borderColor: "var(--border)" }}>
                <span className="text-[.68rem] font-mono uppercase tracking-[0.16em] text-ink-faint">Unread {unreadCount}</span>
                <button className="text-[.68rem] font-mono uppercase tracking-[0.16em] text-ink-muted hover:text-ink-hi" onClick={clear}>
                  Clear local
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
