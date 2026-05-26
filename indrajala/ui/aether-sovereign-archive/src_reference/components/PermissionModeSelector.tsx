// AETHER v4 — PermissionModeSelector
//
// Three-position toggle that mirrors Claude Code's permission modes:
//   • PLAN        — read-only autonomy. Every mutation is forced to dry_run=true
//                   server-side. The model proposes, never applies.
//   • AUTO        — default. Reads + dry-runs autonomous; real mutations require
//                   an in-chat approval keyword ("yes / go ahead / approve").
//   • FULL ACCESS — Nārada applies real changes autonomously after the dry-run
//                   succeeds. SNE constitutional invariants still enforced
//                   server-side; only the human-in-the-loop step is removed.
//
// Visual: pill that cycles on click + opens a popover with the three modes
// described. Mode badge colour codes:
//   plan: violet · auto: indigo · full_access: warning amber (intentional!)

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";
import { springs } from "@/lib/springs";
import type { PermissionMode } from "@/lib/store";

interface Props {
  value: PermissionMode;
  onChange: (mode: PermissionMode) => void;
}

const MODES: Array<{
  id: PermissionMode;
  label: string;
  short: string;
  hint: string;
  caution?: string;
  cls: string;
}> = [
  {
    id: "plan",
    label: "Plan mode",
    short: "Plan",
    hint: "Read-only. Every mutation is forced to dry-run. Nārada proposes; nothing is applied.",
    cls: "mode-plan",
  },
  {
    id: "auto",
    label: "Auto",
    short: "Auto",
    hint: "Default. Reads + dry-runs run autonomously. Real mutations need an in-chat approval keyword.",
    cls: "mode-auto",
  },
  {
    id: "full_access",
    label: "Full access",
    short: "Full",
    hint: "Nārada applies real changes after the dry-run succeeds. No in-chat approval step.",
    caution: "Constitutional invariants (no :latest, requests+limits, non-root, default-deny) still enforced server-side — but operator confirmation is skipped.",
    cls: "mode-full",
  },
];

export function PermissionModeSelector({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onClickOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = MODES.find((m) => m.id === value) ?? MODES[1]!;

  return (
    <div ref={wrapRef} className="mode-pill-wrap">
      <motion.button
        type="button"
        className={`mode-pill ${current.cls}`}
        onClick={() => setOpen((v) => !v)}
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.97 }}
        transition={springs.snappy}
        aria-haspopup="menu"
        aria-expanded={open}
        title={current.hint}
      >
        <span className="mode-pill-dot" aria-hidden />
        <span className="mode-pill-label">{current.short}</span>
        <motion.span
          className="mode-pill-chev"
          animate={{ rotate: open ? 180 : 0 }}
          transition={springs.snappy}
          aria-hidden
        >▾</motion.span>
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={springs.smooth}
            className="mode-menu glass-heavy"
          >
            <div className="mode-menu-head">
              <I.bolt width={11} height={11} />
              <span className="text-eyebrow">Agent autonomy</span>
            </div>
            {MODES.map((m) => {
              const active = m.id === value;
              return (
                <button
                  key={m.id}
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => { onChange(m.id); setOpen(false); }}
                  className={`mode-menu-item ${m.cls}`}
                  data-active={active}
                >
                  <span className="mode-menu-item-head">
                    <span className="mode-pill-dot" aria-hidden />
                    <span className="mode-menu-item-label">{m.label}</span>
                    {active && <I.bolt width={11} height={11} />}
                  </span>
                  <span className="mode-menu-item-hint">{m.hint}</span>
                  {m.caution && (
                    <span className="mode-menu-item-caution">
                      <I.bolt width={9} height={9} /> {m.caution}
                    </span>
                  )}
                </button>
              );
            })}
            <div className="mode-menu-foot">
              <span className="text-eyebrow">SNE invariants always enforced</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
