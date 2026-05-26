import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { routes } from "@/lib/routes";
import { useUI } from "@/lib/store";
import { canAccessRoute } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { I } from "@/lib/icons";

interface Item { kind: "route" | "action" | "ask"; label: string; hint?: string; icon?: keyof typeof I; run: () => void; }

interface Props { open: boolean; onClose: () => void; }

export function Palette({ open, onClose }: Props) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const nav = useNavigate();
  const toggleTheme = useUI((s) => s.toggleTheme);
  const setRailPinned = useUI((s) => s.setRailPinned);
  const setDrawer = useUI((s) => s.setDrawer);
  const railPinned = useUI((s) => s.railPinned);
  const drawer = useUI((s) => s.drawer);
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);

  useEffect(() => {
    if (open) { setQ(""); setActive(0); setTimeout(() => inputRef.current?.focus(), 30); }
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const ql = q.toLowerCase().trim();
    const acts: Item[] = [
      ...routes.filter((r) => canAccessRoute(role, r.path, customPermissions)).map<Item>((r) => ({
        kind: "route", label: r.label, hint: r.hint, icon: r.icon,
        run: () => { nav(r.path); onClose(); },
      })),
      { kind: "action", label: "Toggle theme", hint: "Light / dark", icon: "sun", run: () => { toggleTheme(); onClose(); } },
      { kind: "action", label: railPinned ? "Unpin sidebar" : "Pin sidebar", icon: "pin", run: () => { setRailPinned(!railPinned); onClose(); } },
      { kind: "action", label: drawer === "open" ? "Close drawer" : "Open drawer", icon: "arrowRight", run: () => { setDrawer(drawer === "open" ? "closed" : "open"); onClose(); } },
      { kind: "action", label: "Refresh data", icon: "refresh", run: () => { window.location.reload(); } },
    ];
    if (ql.length > 0 && !acts.some((a) => a.label.toLowerCase().includes(ql))) {
      acts.unshift({ kind: "ask", label: `Ask Oracle: “${q}”`, hint: "Enter to send", icon: "oracle", run: () => { nav(`/oracle?q=${encodeURIComponent(q)}`); onClose(); } });
    }
    if (!ql) return acts;
    return acts.filter((a) => a.label.toLowerCase().includes(ql) || (a.hint?.toLowerCase().includes(ql) ?? false));
  }, [q, nav, onClose, toggleTheme, setRailPinned, setDrawer, railPinned, drawer, role, customPermissions]);

  useEffect(() => { setActive(0); }, [q]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
      else if (e.key === "Enter") { e.preventDefault(); items[active]?.run(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, items, active, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-50"
            style={{ background: "var(--bg-overlay)", backdropFilter: "blur(10px)" }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog" aria-label="Command palette"
            className="fixed left-1/2 top-[14vh] z-60 w-[min(640px,92vw)] -translate-x-1/2 rounded-3xl border glass-hi shadow-lift-3 overflow-hidden"
            style={{ borderColor: "var(--border-strong)" }}
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="flex items-center gap-3 px-5 py-4 border-b" style={{ borderColor: "var(--border)" }}>
              <I.search width={18} height={18} className="text-ink-muted" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Jump to anywhere · run command · ask oracle…"
                className="flex-1 bg-transparent text-base text-ink-hi placeholder:text-ink-muted focus:outline-hidden"
                autoFocus
              />
              <span className="kbd">Esc</span>
            </div>
            <div className="max-h-[60vh] overflow-auto p-2">
              <div className="px-3 pt-3 pb-1 font-mono text-[.62rem] uppercase tracking-[.22em] text-ink-faint">Results</div>
              {items.length === 0 ? (
                <div className="px-4 py-6 text-center text-ink-muted text-sm">No matches</div>
              ) : items.map((it, i) => {
                const Icon = it.icon ? I[it.icon] : I.arrowRight;
                return (
                  <button
                    key={i}
                    onMouseEnter={() => setActive(i)}
                    onClick={it.run}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-ink transition ${i === active ? "bg-[linear-gradient(135deg,rgba(77,196,255,.18),rgba(140,111,255,.16))] text-ink-hi" : ""}`}
                  >
                    <Icon width={18} height={18} className="text-ink-muted" />
                    <span className="flex-1">{it.label}</span>
                    {it.hint && <span className="font-mono text-[.7rem] text-ink-faint">{it.hint}</span>}
                  </button>
                );
              })}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
