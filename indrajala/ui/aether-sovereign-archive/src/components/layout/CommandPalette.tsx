import { useNavigate } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { I } from "@/lib/icons";
import { spaces } from "@/lib/spaces";
import { motion, AnimatePresence } from "framer-motion";

interface CommandEntry {
  id: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  action: () => void;
  group: string;
  kbd?: string;
}

/**
 * CommandPalette — Ctrl+K / Cmd+K global command palette.
 * Searches across platform routes, spaces, and quick actions.
 * Must be mounted once near App root.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  /* ── Keyboard shortcut ─────────────────────────────────────────── */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  /* ── Command registry ──────────────────────────────────────────── */
  const commands: CommandEntry[] = [
    ...spaces.map((s) => ({
      id: s.path,
      label: s.label,
      description: `Navigate to ${s.label}`,
      group: "Navigation",
      kbd: s.kbd ? `g ${s.kbd}` : undefined,
      action: () => { navigate(s.path); setOpen(false); },
    })),
    {
      id: "oracle",
      label: "Ask Oracle",
      description: "Open AI assistant",
      group: "Actions",
      icon: <I.brain width={14} height={14} />,
      action: () => { navigate("/oracle"); setOpen(false); },
    },
    {
      id: "terminal",
      label: "Open Terminal",
      description: "Launch Narada terminal",
      group: "Actions",
      icon: <I.terminal width={14} height={14} />,
      action: () => { navigate("/terminal"); setOpen(false); },
    },
    {
      id: "settings",
      label: "Settings",
      description: "API keys, SSO, theme",
      group: "Actions",
      action: () => { navigate("/settings"); setOpen(false); },
    },
  ];

  const filtered = query.trim()
    ? commands.filter(
        (c) =>
          c.label.toLowerCase().includes(query.toLowerCase()) ||
          (c.description ?? "").toLowerCase().includes(query.toLowerCase()),
      )
    : commands;

  const groups = [...new Set(filtered.map((c) => c.group))];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[999] flex items-start justify-center pt-[15vh] px-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />

          {/* Panel */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -12 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className="relative w-full max-w-[580px] rounded-2xl border glass-hi shadow-2xl overflow-hidden"
            style={{ borderColor: "var(--border)" }}
          >
            {/* Search input */}
            <div className="flex items-center gap-3 px-4 py-3 border-b" style={{ borderColor: "var(--border)" }}>
              <I.search width={15} height={15} className="text-ink-muted flex-shrink-0" />
              <input
                ref={inputRef}
                id="command-palette-input"
                type="text"
                placeholder="Search platforms, actions, settings…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted"
              />
              <kbd className="text-[10px] font-mono text-ink-muted bg-[rgba(255,255,255,0.06)] px-1.5 py-0.5 rounded">
                ESC
              </kbd>
            </div>

            {/* Results */}
            <div className="max-h-[360px] overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <p className="text-xs text-ink-muted text-center py-6 font-mono">No results</p>
              ) : (
                groups.map((group) => (
                  <div key={group} className="mb-2">
                    <p className="text-[9px] font-mono uppercase tracking-widest text-ink-muted px-3 py-1.5">
                      {group}
                    </p>
                    {filtered
                      .filter((c) => c.group === group)
                      .map((cmd) => (
                        <button
                          key={cmd.id}
                          onClick={cmd.action}
                          className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left hover:bg-[rgba(77,196,255,0.10)] transition-colors group"
                        >
                          <span className="text-ink-muted group-hover:text-accent-sky transition-colors">
                            {cmd.icon ?? <I.chevronRight width={13} height={13} />}
                          </span>
                          <span className="flex-1">
                            <span className="text-xs font-semibold text-ink-hi block">{cmd.label}</span>
                            {cmd.description && (
                              <span className="text-[10px] text-ink-muted">{cmd.description}</span>
                            )}
                          </span>
                          {cmd.kbd && (
                            <kbd className="text-[9px] font-mono text-ink-muted bg-[rgba(255,255,255,0.06)] px-1.5 py-0.5 rounded">
                              {cmd.kbd}
                            </kbd>
                          )}
                        </button>
                      ))}
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
