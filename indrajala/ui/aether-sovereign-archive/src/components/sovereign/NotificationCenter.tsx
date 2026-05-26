import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useNotificationStore } from "@/stores/notifications";
import type { NotificationType } from "@/stores/notifications";

// Inline SVG icons — the project uses a custom icon system without lucide-react
function BellIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" width={18} height={18} aria-hidden><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>;
}
function XIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={14} height={14} aria-hidden><path d="M18 6 6 18M6 6l12 12"/></svg>;
}
function CheckCheckIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={12} height={12} aria-hidden><path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/></svg>;
}

const TYPE_ICON: Record<NotificationType, string> = {
  info: "ℹ",
  warn: "⚠",
  error: "✕",
  success: "✓",
  agent: "◈",
  healing: "⟳",
};

const TYPE_COLOR: Record<NotificationType, string> = {
  info: "var(--sov-cyan-400)",
  warn: "var(--sov-amber-500)",
  error: "var(--sov-error)",
  success: "var(--sov-success)",
  agent: "var(--sov-cyan-500)",
  healing: "var(--sov-terracotta-500)",
};

const spring = { type: "spring" as const, stiffness: 400, damping: 35 };

export function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const notifications  = useNotificationStore((s) => s.notifications);
  const markAllRead    = useNotificationStore((s) => s.markAllRead);
  const markRead       = useNotificationStore((s) => s.markRead);

  const unread = notifications.filter((n) => !n.read).length;

  return (
    <div className="relative" style={{ zIndex: 300 }}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${unread > 0 ? ` — ${unread} unread` : ""}`}
        aria-expanded={open}
        className="relative flex items-center justify-center"
        style={{
          width: 36,
          height: 36,
          borderRadius: "var(--sov-radius)",
          background: "transparent",
          color: open ? "var(--sov-cyan-400)" : "var(--sov-text-secondary)",
          transition: "color 150ms",
        }}
      >
        <BellIcon />
        {unread > 0 && (
          <motion.span
            key="badge"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            exit={{ scale: 0 }}
            transition={spring}
            style={{
              position: "absolute",
              top: 4,
              right: 4,
              width: 14,
              height: 14,
              borderRadius: "var(--sov-radius-badge)",
              background: "var(--sov-cyan-500)",
              color: "var(--sov-text-inverse)",
              fontSize: 9,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              lineHeight: 1,
            }}
          >
            <span aria-live="polite" aria-atomic="true">{unread > 9 ? "9+" : unread}</span>
          </motion.span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <>
            {/* Backdrop */}
            <button
              className="fixed inset-0"
              style={{ zIndex: 310, background: "transparent", border: "none", cursor: "default" }}
              aria-hidden
              tabIndex={-1}
              onClick={() => setOpen(false)}
            />

            {/* Popover */}
            <motion.div
              key="nc-popover"
              initial={{ opacity: 0, y: -8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              transition={spring}
              style={{
                position: "absolute",
                top: "calc(100% + 8px)",
                right: 0,
                width: 360,
                maxHeight: 480,
                background: "var(--sov-d2)",
                border: "var(--sov-d2-border)",
                borderRadius: "var(--sov-radius-modal)",
                boxShadow: "var(--sov-d3-shadow)",
                backdropFilter: "var(--sov-d2-blur)",
                WebkitBackdropFilter: "var(--sov-d2-blur)",
                zIndex: 320,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
              }}
            >
              {/* Header */}
              <div
                className="flex items-center justify-between px-4 py-3"
                style={{ borderBottom: "1px solid var(--sov-border-hairline)" }}
              >
                <span style={{ fontFamily: "var(--font-sovereign-heading)", fontWeight: 600, fontSize: 13, color: "var(--sov-text-primary)" }}>
                  Notifications
                </span>
                <div className="flex items-center gap-2">
                  {unread > 0 && (
                    <button
                      onClick={markAllRead}
                      className="flex items-center gap-1 text-micro"
                      style={{ color: "var(--sov-cyan-500)", background: "transparent", border: "none", cursor: "pointer" }}
                      aria-label="Mark all notifications as read"
                    >
                      <CheckCheckIcon />
                      Mark all read
                    </button>
                  )}
                  <button
                    onClick={() => setOpen(false)}
                    style={{ color: "var(--sov-text-muted)", background: "transparent", border: "none", cursor: "pointer" }}
                    aria-label="Close notifications"
                  >
                    <XIcon />
                  </button>
                </div>
              </div>

              {/* List */}
              <div className="overflow-y-auto flex-1">
                {notifications.length === 0 ? (
                  <div
                    className="flex flex-col items-center justify-center gap-2 py-10"
                    style={{ color: "var(--sov-text-muted)" }}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" width={32} height={32} aria-hidden style={{ opacity: 0.3 }}><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                    <span style={{ fontSize: 13 }}>No notifications</span>
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      className="w-full text-left flex items-start gap-3 px-4 py-3 relative"
                      style={{
                        background: n.read ? "transparent" : "rgba(6,182,212,0.04)",
                        borderBottom: "1px solid var(--sov-border-hairline)",
                        cursor: "pointer",
                        border: "none",
                        transition: "background 150ms",
                      }}
                      onClick={() => markRead(n.id)}
                    >
                      {/* Unread dot */}
                      {!n.read && (
                        <span
                          style={{
                            position: "absolute",
                            left: 4,
                            top: "50%",
                            transform: "translateY(-50%)",
                            width: 4,
                            height: 4,
                            borderRadius: "50%",
                            background: "var(--sov-cyan-400)",
                          }}
                          aria-hidden
                        />
                      )}
                      {/* Type icon */}
                      <span
                        aria-hidden
                        style={{
                          flexShrink: 0,
                          width: 20,
                          height: 20,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 11,
                          fontWeight: 700,
                          color: TYPE_COLOR[n.type],
                          background: TYPE_COLOR[n.type] + "18",
                          borderRadius: "var(--sov-radius)",
                          marginTop: 1,
                        }}
                      >
                        {TYPE_ICON[n.type]}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p
                          className="text-sm font-semibold truncate"
                          style={{ color: "var(--sov-text-primary)", fontFamily: "var(--font-sovereign-body)" }}
                        >
                          {n.title}
                        </p>
                        {n.description && (
                          <p
                            className="text-sm mt-0.5"
                            style={{ color: "var(--sov-text-secondary)", fontFamily: "var(--font-sovereign-body)" }}
                          >
                            {n.description}
                          </p>
                        )}
                        <p
                          className="text-micro mt-1"
                          style={{ color: "var(--sov-text-muted)", fontFamily: "var(--font-sovereign-data)" }}
                        >
                          {n.timestamp}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
