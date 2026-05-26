// ui/aether/src/components/terminal/TerminalCommandPalette.tsx — INDRAJĀLA
//! Cmd-K palette scoped to the terminal workspace.
//!
//! Items are computed from current store state (open tabs, active tab) so the
//! same keyboard binding switches behaviour as the operator's session evolves.

import { useEffect, useMemo, useRef, useState } from "react";
import { useTerminalStore } from "@/lib/terminal-store";

interface Action {
  id: string;
  title: string;
  hint?: string;
  run: () => void;
}

interface Props {
  onFindInScrollback?: () => void;
  onGenerateReport?:    () => void;
  onCopyNodeId?:        () => void;
  onCloseActive?:       () => void;
}

export default function TerminalCommandPalette(props: Props) {
  const open       = useTerminalStore((s) => s.paletteOpen);
  const toggle     = useTerminalStore((s) => s.togglePalette);
  const tabs       = useTerminalStore((s) => s.tabs);
  const activeId   = useTerminalStore((s) => s.activeId);
  const setActive  = useTerminalStore((s) => s.setActive);
  const removeTab  = useTerminalStore((s) => s.removeTab);
  const togglePicker = useTerminalStore((s) => s.togglePicker);

  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const actions = useMemo<Action[]>(() => {
    const acts: Action[] = [
      { id: "new",   title: "New SSH session…",       hint: "Ctrl+T", run: () => togglePicker(true) },
      { id: "find",  title: "Find in scrollback",     hint: "Ctrl+F", run: () => props.onFindInScrollback?.() },
      { id: "report", title: "Generate report for session", hint: "", run: () => props.onGenerateReport?.() },
      { id: "copy",  title: "Copy active node id",    hint: "Ctrl+Shift+C", run: () => props.onCopyNodeId?.() },
      { id: "close", title: "Close active session",   hint: "Ctrl+W", run: () => props.onCloseActive?.() },
    ];
    for (const t of tabs) {
      if (t.id === activeId) continue;
      acts.push({
        id: `switch:${t.id}`,
        title: `Switch to ${t.label}`,
        hint: `${t.nodeId} · ${t.platform}`,
        run: () => setActive(t.id),
      });
    }
    for (const t of tabs) {
      acts.push({
        id: `kill:${t.id}`,
        title: `Close session ${t.label}`,
        run: () => removeTab(t.id),
      });
    }
    return acts;
  }, [tabs, activeId, props, setActive, removeTab, togglePicker]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) => a.title.toLowerCase().includes(q) || a.hint?.toLowerCase().includes(q));
  }, [actions, query]);

  useEffect(() => { setCursor(0); }, [query, open]);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 10); }, [open]);

  if (!open) return null;

  const invoke = (a: Action) => { a.run(); toggle(false); setQuery(""); };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-24 bg-black/50 backdrop-blur-xs"
         onClick={() => toggle(false)}>
      <div className="w-full max-w-xl rounded-xl border border-slate-700 bg-slate-900/95 shadow-2xl"
           onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { setCursor((c) => Math.min(filtered.length - 1, c + 1)); e.preventDefault(); }
            if (e.key === "ArrowUp")   { setCursor((c) => Math.max(0, c - 1)); e.preventDefault(); }
            if (e.key === "Enter" && filtered[cursor]) invoke(filtered[cursor]);
            if (e.key === "Escape") toggle(false);
          }}
          placeholder="Terminal commands…  (Esc to close)"
          className="w-full bg-transparent border-b border-slate-700 px-4 py-3 text-slate-100 placeholder:text-slate-500 outline-hidden"
        />
        <ul className="max-h-80 overflow-y-auto py-1">
          {filtered.length === 0 && (
            <li className="px-4 py-6 text-sm text-slate-500 text-center">No matches</li>
          )}
          {filtered.map((a, i) => (
            <li key={a.id}
                onMouseEnter={() => setCursor(i)}
                onClick={() => invoke(a)}
                className={[
                  "flex items-center gap-3 px-4 py-2 cursor-pointer text-sm",
                  i === cursor ? "bg-indigo-700/30 text-slate-100" : "text-slate-300 hover:bg-slate-800/60",
                ].join(" ")}>
              <span className="flex-1">{a.title}</span>
              {a.hint && <span className="text-xs text-slate-500 font-mono">{a.hint}</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
