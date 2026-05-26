import { toast } from "sonner";

/**
 * Centralised notification helpers for INDRAJĀLA.
 * Call these from API interceptors, SSE handlers, and healing pipeline updates.
 * All notifications gracefully no-op when sonner is not mounted.
 */
export const notify = {
  success: (msg: string) => toast.success(msg),

  error: (msg: string) =>
    toast.error(msg, {
      duration: 10_000,
      action: { label: "Retry", onClick: () => {} },
    }),

  info: (msg: string) => toast.info(msg),

  warn: (msg: string) => toast.warning(msg),

  /** Used when an agentic action completes. */
  agent: (msg: string) =>
    toast(msg, {
      icon: "🧠",
      style: { borderColor: "var(--accent-sky, #4dc4ff)" },
    }),

  /** Used when a healing action is triggered or completed. */
  healing: (msg: string) =>
    toast(msg, {
      icon: "🩺",
      style: { borderColor: "var(--amber, #f59e0b)" },
    }),

  /** Used when a policy approval is required. */
  approval: (msg: string) =>
    toast(msg, {
      icon: "🔐",
      duration: Infinity,
      style: { borderColor: "var(--rose, #f43f5e)" },
    }),
};
