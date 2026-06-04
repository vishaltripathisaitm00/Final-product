"use client";

import * as React from "react";
import { Layers, Boxes, Library, FileText, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MentionItem {
  kind: "card" | "diagram" | "prompt" | "file";
  id: string;
  title: string;
  subtitle?: string;
  reference: string; // e.g. "@card:abc123" — what gets inserted into the prompt
}

interface Props {
  text: string;
  cursorPos: number;
  onSelect: (item: MentionItem, replaceRange: [number, number]) => void;
  className?: string;
}

const KIND_LABELS: Record<MentionItem["kind"], string> = {
  card: "Card", diagram: "Diagram", prompt: "Prompt", file: "File",
};
const KIND_COLORS: Record<MentionItem["kind"], string> = {
  card: "text-violet-400 bg-violet-500/10",
  diagram: "text-sky-400 bg-sky-500/10",
  prompt: "text-rose-400 bg-rose-500/10",
  file: "text-amber-400 bg-amber-500/10",
};

function iconFor(kind: MentionItem["kind"]): React.ReactNode {
  switch (kind) {
    case "card":    return <Layers className="size-3" />;
    case "diagram": return <Boxes className="size-3" />;
    case "prompt":  return <Library className="size-3" />;
    case "file":    return <FileText className="size-3" />;
  }
}

/* Find the @-mention being typed at the cursor.
   Returns [startIdx, queryText] or null if no active mention. */
export function findActiveMention(text: string, cursor: number): { start: number; query: string } | null {
  // Walk back from cursor until whitespace or '@'
  let i = cursor - 1;
  while (i >= 0) {
    const ch = text[i]!;
    if (ch === "@") {
      // Must be at start of input or after whitespace
      if (i === 0 || /\s/.test(text[i - 1]!)) {
        const query = text.slice(i + 1, cursor);
        // Don't trigger on whitespace-containing queries (closed by space)
        if (/\s/.test(query)) return null;
        return { start: i, query };
      }
      return null;
    }
    if (/\s/.test(ch)) return null;
    i--;
  }
  return null;
}

export function MentionAutocomplete({ text, cursorPos, onSelect, className }: Props) {
  const [items, setItems] = React.useState<MentionItem[]>([]);
  const [selectedIdx, setSelectedIdx] = React.useState(0);
  const [open, setOpen] = React.useState(false);

  const active = findActiveMention(text, cursorPos);

  // Fetch suggestions when the query changes
  React.useEffect(() => {
    if (!active) { setOpen(false); setItems([]); return; }
    setOpen(true);
    const q = active.query.toLowerCase();
    let cancelled = false;
    (async () => {
      const out: MentionItem[] = [];
      // 1. Cards
      try {
        const r = await fetch("/api/v1/cards");
        if (r.ok) {
          const json = await r.json() as { cards?: Array<{ id: string; title: string; status?: string; severity?: string }> };
          for (const c of (json.cards || []).slice(0, 30)) {
            if (!q || c.title.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)) {
              out.push({
                kind: "card", id: c.id, title: c.title,
                subtitle: `${c.severity ?? ""} · ${c.status ?? ""}`,
                reference: `@card:${c.id.slice(0, 8)}`,
              });
            }
          }
        }
      } catch { /* offline OK */ }
      // 2. Diagrams
      try {
        const r = await fetch("/api/v1/diagrams");
        if (r.ok) {
          const json = await r.json() as { items?: Array<{ id: string; title: string; category?: string }> };
          for (const d of (json.items || []).slice(0, 30)) {
            if (!q || d.title.toLowerCase().includes(q) || d.id.toLowerCase().includes(q)) {
              out.push({
                kind: "diagram", id: d.id, title: d.title,
                subtitle: d.category,
                reference: `@diagram:${d.id.slice(0, 8)}`,
              });
            }
          }
        }
      } catch { /* offline OK */ }
      // 3. Prompts
      try {
        const r = await fetch("/api/v1/ai/prompts");
        if (r.ok) {
          const json = await r.json() as { items?: Array<{ id: string; title: string; category?: string }> };
          for (const p of (json.items || []).slice(0, 30)) {
            if (!q || p.title.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)) {
              out.push({
                kind: "prompt", id: p.id, title: p.title,
                subtitle: p.category,
                reference: `@prompt:${p.id.slice(0, 8)}`,
              });
            }
          }
        }
      } catch { /* offline OK */ }
      if (cancelled) return;
      // Sort: cards first (most operational), then diagrams, then prompts
      const order: Record<MentionItem["kind"], number> = { card: 0, diagram: 1, prompt: 2, file: 3 };
      out.sort((a, b) => order[a.kind] - order[b.kind]);
      setItems(out.slice(0, 12));
      setSelectedIdx(0);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.query, active?.start]);

  // Keyboard handler — caller binds this on the composer
  const handleKey = React.useCallback((e: KeyboardEvent | React.KeyboardEvent) => {
    if (!open || items.length === 0 || !active) return false;
    if (e.key === "ArrowDown") { setSelectedIdx((i) => Math.min(items.length - 1, i + 1)); e.preventDefault(); return true; }
    if (e.key === "ArrowUp")   { setSelectedIdx((i) => Math.max(0, i - 1)); e.preventDefault(); return true; }
    if (e.key === "Escape")    { setOpen(false); return true; }
    if (e.key === "Enter" || e.key === "Tab") {
      const it = items[selectedIdx];
      if (it) {
        onSelect(it, [active.start, cursorPos]);
        e.preventDefault();
        return true;
      }
    }
    return false;
  }, [open, items, selectedIdx, active, cursorPos, onSelect]);

  // Expose handler on the window so parent inputs can call it (low-friction wiring)
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    (window as unknown as { __mentionKeyHandler?: typeof handleKey }).__mentionKeyHandler = handleKey;
    return () => {
      if ((window as unknown as { __mentionKeyHandler?: typeof handleKey }).__mentionKeyHandler === handleKey) {
        delete (window as unknown as { __mentionKeyHandler?: typeof handleKey }).__mentionKeyHandler;
      }
    };
  }, [handleKey]);

  if (!open || !active || items.length === 0) return null;

  return (
    <div className={cn("absolute z-50 bottom-full left-2 mb-1 w-[420px] max-w-[90vw] rounded-lg border border-border/40 shadow-2xl overflow-hidden bg-popover text-popover-foreground", className)}>
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/40">
        <Search className="size-3 text-muted-foreground/60" />
        <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/60">@-mention · {items.length} match{items.length !== 1 ? "es" : ""}</span>
      </div>
      <div className="max-h-[280px] overflow-y-auto py-1">
        {items.map((it, i) => (
          <button
            key={`${it.kind}:${it.id}`}
            onClick={() => onSelect(it, [active.start, cursorPos])}
            onMouseEnter={() => setSelectedIdx(i)}
            className={cn(
              "w-full text-left px-3 py-1.5 flex items-center gap-2 transition-colors",
              selectedIdx === i ? "bg-violet-500/15" : "hover:bg-muted/30",
            )}
          >
            <span className={cn("flex items-center justify-center size-5 rounded shrink-0", KIND_COLORS[it.kind])}>
              {iconFor(it.kind)}
            </span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground/70">{KIND_LABELS[it.kind]}</span>
                <span className="text-xs text-foreground/90 truncate font-medium">{it.title}</span>
              </div>
              {it.subtitle && <p className="text-[10px] text-muted-foreground/60 font-mono truncate">{it.subtitle}</p>}
            </div>
            <span className="text-[10px] font-mono text-violet-300/70 shrink-0">{it.reference}</span>
          </button>
        ))}
      </div>
      <div className="px-3 py-1.5 border-t border-border/40 text-[9px] font-mono text-muted-foreground/50 flex items-center gap-3">
        <span>↑↓ navigate</span>
        <span>↵ select</span>
        <span>esc close</span>
      </div>
    </div>
  );
}
