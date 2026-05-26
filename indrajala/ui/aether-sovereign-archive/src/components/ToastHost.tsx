import { AnimatePresence, motion } from "framer-motion";
import { useToasts } from "@/lib/store";

export function ToastHost() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <>
      {/* Critical (error) alerts — assertive live region */}
      <div
        className="fixed right-5 z-70 flex flex-col gap-2 max-w-sm"
        style={{ bottom: "calc(var(--cmdbar-h) + 16px)" }}
        aria-live="assertive"
        aria-atomic="true"
        aria-relevant="additions"
      >
        <AnimatePresence>
          {toasts.filter((t) => t.tone === "err").map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.32, ease: [0.34, 1.56, 0.64, 1] }}
              className="relative px-4 py-3 rounded-2xl border glass-hi shadow-lift-2 overflow-hidden cursor-pointer [&]:border-[rgba(255,107,139,.35)]"
              style={{ borderColor: "var(--border-strong)" }}
              onClick={() => dismiss(t.id)}
            >
              <div className="font-semibold text-ink-hi text-sm">{t.title}</div>
              {t.body && <div className="text-ink-muted text-xs mt-0.5">{t.body}</div>}
              <motion.span
                className="absolute left-0 bottom-0 h-0.5 w-full"
                style={{ background: "var(--grad-primary)", transformOrigin: "left" }}
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: 4, ease: "linear" }}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {/* Non-critical toasts — polite live region */}
      <div className="fixed right-5 z-70 flex flex-col gap-2 max-w-sm" style={{ bottom: "calc(var(--cmdbar-h) + 80px)" }} aria-live="polite" aria-atomic="false">
        <AnimatePresence>
          {toasts.filter((t) => t.tone !== "err").map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={{ duration: 0.32, ease: [0.34, 1.56, 0.64, 1] }}
              className={`relative px-4 py-3 rounded-2xl border glass-hi shadow-lift-2 overflow-hidden cursor-pointer ${
                t.tone === "ok" ? "[&]:border-[rgba(78,229,177,.35)]"
                : t.tone === "warn" ? "[&]:border-[rgba(255,178,77,.35)]"
                : "[&]:border-line-strong"
              }`}
              style={{ borderColor: "var(--border-strong)" }}
              onClick={() => dismiss(t.id)}
            >
              <div className="font-semibold text-ink-hi text-sm">{t.title}</div>
              {t.body && <div className="text-ink-muted text-xs mt-0.5">{t.body}</div>}
              <motion.span
                className="absolute left-0 bottom-0 h-0.5 w-full"
                style={{ background: "var(--grad-primary)", transformOrigin: "left" }}
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: 4, ease: "linear" }}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}
