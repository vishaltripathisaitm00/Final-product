import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { I } from "@/lib/icons";

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
}

export function Modal({ open, onClose, title, children, actions, wide }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[140] grid place-items-center px-3 py-4 sm:px-6"
          style={{ background: "var(--bg-overlay)", backdropFilter: "blur(12px)" }}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onMouseDown={onClose}
        >
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`rounded-3xl border glass-hi shadow-lift-3 overflow-hidden flex max-h-[min(86dvh,760px)] flex-col ${wide ? "w-[min(880px,94vw)]" : "w-[min(540px,94vw)]"}`}
            style={{ borderColor: "var(--border-strong)" }}
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b" style={{ borderColor: "var(--border)" }}>
              <h2 className="font-display font-semibold text-lg text-ink-hi">{title}</h2>
              <button className="w-8 h-8 rounded-full border bg-bg-glass text-ink hover:bg-bg-glassHi transition" style={{ borderColor: "var(--border)" }} onClick={onClose} aria-label="Close">
                <I.close width={14} height={14} className="m-auto" />
              </button>
            </div>
            <div className="flex-1 overflow-auto px-5 py-4 scroll-fade">{children}</div>
            {actions && (
              <div className="px-5 py-3 border-t flex items-center justify-end gap-2" style={{ borderColor: "var(--border)" }}>
                {actions}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
