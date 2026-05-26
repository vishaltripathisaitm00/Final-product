import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";
import { api } from "@/lib/api";

/**
 * NotificationCenter — Bell icon with unread badge + animated dropdown panel.
 * Connected to the notification store and backend /api/notifications.
 */
export function NotificationCenter() {
  const [open, setOpen] = useState(false);

  const { data: items = [] } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api.notifications({ limit: 50 }),
    refetchInterval: 15_000,
  });

  const unread = items.filter((n) => !n.read).length;

  const levelColor = (level: string) => {
    if (level === "ERROR") return "var(--rose, #f43f5e)";
    if (level === "WARN") return "var(--amber, #f59e0b)";
    return "var(--mint, #34d399)";
  };

  return (
    <div className="relative">
      <button
        id="notification-bell"
        onClick={() => setOpen((o) => !o)}
        className="relative p-1.5 rounded-xl hover:bg-[rgba(77,196,255,0.08)] text-ink-muted hover:text-ink transition-colors"
        aria-label="Notifications"
      >
        <I.bell width={16} height={16} />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-3.5 px-0.5 rounded-full bg-rose-500 text-[9px] font-bold text-white flex items-center justify-center leading-none">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id="notification-panel"
            initial={{ opacity: 0, y: 8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className="absolute right-0 mt-2 w-80 max-h-[420px] overflow-y-auto rounded-2xl border glass-hi shadow-2xl z-50"
            style={{ borderColor: "var(--border)" }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: "var(--border)" }}>
              <span className="text-xs font-semibold text-ink-hi font-mono uppercase tracking-widest">
                Notifications {unread > 0 && <span className="text-accent-sky">({unread})</span>}
              </span>
              <button
                onClick={() => setOpen(false)}
                className="text-ink-muted hover:text-ink text-xs"
                aria-label="Close"
              >
                <I.x width={12} height={12} />
              </button>
            </div>

            {/* List */}
            <div className="flex flex-col divide-y" style={{ borderColor: "var(--border)" }}>
              {items.length === 0 ? (
                <div className="px-4 py-6 text-xs text-ink-muted text-center font-mono">
                  No notifications
                </div>
              ) : (
                items.map((n) => (
                  <div
                    key={n.id}
                    className={`px-4 py-3 hover:bg-[rgba(77,196,255,0.05)] transition-colors ${!n.read ? "bg-[rgba(77,196,255,0.03)]" : ""}`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        className="mt-1 w-1.5 h-1.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: levelColor(n.level) }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-ink-hi leading-snug truncate">{n.title}</p>
                        <p className="text-[10px] text-ink-muted mt-0.5 leading-snug line-clamp-2">{n.body}</p>
                        <p className="text-[9px] text-ink-muted mt-1 font-mono">
                          {new Date(n.ts).toLocaleTimeString()} · {n.source}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
