"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Library, Plus, Search, Pin, PinOff, Trash2, Edit2, Copy, Send,
  Tag, Save, X, Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { VoiceInputButton } from "@/components/aether/voice-input-button";
import { usePrompts, useCreatePrompt, useUpdatePrompt, useDeletePrompt, useBumpPromptUsage, type SavedPrompt, type PromptCategory } from "@/lib/api/aiFeatures";

const CATEGORY_LABELS: Record<PromptCategory, string> = {
  general: "General", coding: "Coding", diagram: "Diagram", writing: "Writing",
  analysis: "Analysis", research: "Research", devops: "DevOps", security: "Security",
  data: "Data", creative: "Creative", custom: "Custom",
};
const CATEGORY_COLORS: Record<PromptCategory, string> = {
  general: "text-slate-400", coding: "text-blue-400", diagram: "text-violet-400",
  writing: "text-rose-400", analysis: "text-amber-400", research: "text-emerald-400",
  devops: "text-orange-400", security: "text-red-400", data: "text-cyan-400",
  creative: "text-fuchsia-400", custom: "text-zinc-400",
};

const EMPTY_DRAFT: Omit<SavedPrompt, "id" | "createdAt" | "updatedAt" | "useCount" | "variables"> = {
  title: "New Prompt",
  prompt: "Describe your task here. Use {{variable}} for placeholders.",
  description: "",
  category: "general",
  tags: [],
  pinned: false,
};

export default function PromptsPage() {
  const router = useRouter();
  const prompts = usePrompts();
  const create = useCreatePrompt();
  const update = useUpdatePrompt();
  const del = useDeletePrompt();
  const bumpUsage = useBumpPromptUsage();

  const [search, setSearch] = React.useState("");
  const [filterCategory, setFilterCategory] = React.useState<PromptCategory | "all">("all");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<typeof EMPTY_DRAFT>(EMPTY_DRAFT);
  const [editing, setEditing] = React.useState(false);
  const [varValues, setVarValues] = React.useState<Record<string, string>>({});

  const items = prompts.data?.items || [];
  const selected = selectedId ? items.find((p) => p.id === selectedId) : null;

  React.useEffect(() => {
    if (selected) {
      setDraft({
        title: selected.title,
        prompt: selected.prompt,
        description: selected.description || "",
        category: selected.category,
        tags: selected.tags,
        pinned: selected.pinned,
      });
      setEditing(false);
      setVarValues({});
    }
  }, [selected]);

  const filtered = React.useMemo(() => {
    let list = items.slice();
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((p) => p.title.toLowerCase().includes(q) || p.prompt.toLowerCase().includes(q) || p.tags.join(" ").toLowerCase().includes(q));
    }
    if (filterCategory !== "all") list = list.filter((p) => p.category === filterCategory);
    return list;
  }, [items, search, filterCategory]);

  const onNew = () => {
    setSelectedId(null);
    setDraft({ ...EMPTY_DRAFT });
    setEditing(true);
  };

  const onSave = () => {
    if (selectedId) {
      update.mutate({ id: selectedId, patch: draft }, {
        onSuccess: () => { toast.success("Saved"); setEditing(false); },
        onError: (e) => toast.error("Save failed: " + (e as Error).message),
      });
    } else {
      create.mutate(draft, {
        onSuccess: (r) => { setSelectedId(r.prompt.id); toast.success("Created"); setEditing(false); },
        onError: (e) => toast.error("Create failed: " + (e as Error).message),
      });
    }
  };

  const onDelete = () => {
    if (!selectedId) return;
    if (!confirm(`Delete "${draft.title}"?`)) return;
    del.mutate(selectedId, {
      onSuccess: () => { toast.success("Deleted"); setSelectedId(null); setDraft(EMPTY_DRAFT); setEditing(false); },
    });
  };

  const onTogglePin = () => {
    if (!selectedId) return;
    update.mutate({ id: selectedId, patch: { pinned: !draft.pinned } }, {
      onSuccess: () => { setDraft((d) => ({ ...d, pinned: !d.pinned })); toast.success(draft.pinned ? "Unpinned" : "Pinned"); },
    });
  };

  const filledPrompt = React.useMemo(() => {
    if (!selected) return draft.prompt;
    let out = selected.prompt;
    for (const v of selected.variables) out = out.replace(new RegExp(`\\{\\{\\s*${v}\\s*\\}\\}`, "g"), varValues[v] || `{{${v}}}`);
    return out;
  }, [selected, draft.prompt, varValues]);

  const onSendToNarada = () => {
    if (!selected) return;
    bumpUsage.mutate(selected.id);
    // Pass through query param — Nārada will read it on mount
    const url = `/narada?prompt=${encodeURIComponent(filledPrompt)}`;
    router.push(url);
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden" style={{ background: "var(--background)" }}>
      <header className="flex items-center justify-between px-4 py-2.5 border-b border-border/40 shrink-0">
        <div className="flex items-center gap-2">
          <Library className="size-4 text-violet-400" />
          <h1 className="text-sm font-mono font-semibold tracking-wider uppercase text-foreground/90">Prompt Library</h1>
          <span className="text-[10px] font-mono text-muted-foreground/60 ml-2">{items.length} saved</span>
        </div>
        <button onClick={onNew}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono bg-violet-500/90 text-white hover:bg-violet-500 transition-colors">
          <Plus className="size-3.5" /> New Prompt
        </button>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Left rail */}
        <aside className="w-[300px] border-r border-border/40 flex flex-col">
          <div className="px-3 py-2 border-b border-border/40 space-y-1.5">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-3 text-muted-foreground/50" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search prompts…"
                className="w-full pl-7 pr-2 py-1.5 text-xs font-mono bg-muted/20 border border-border/30 rounded focus:outline-none focus:border-violet-500/50" />
            </div>
            <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value as typeof filterCategory)}
              className="w-full px-1.5 py-1 text-[10px] font-mono bg-muted/20 border border-border/30 rounded focus:outline-none focus:border-violet-500/50">
              <option value="all">All categories</option>
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="flex-1 overflow-y-auto py-1">
            {prompts.isLoading && <div className="text-[11px] text-muted-foreground/50 px-3 py-2 font-mono">Loading…</div>}
            {filtered.map((p) => (
              <button key={p.id} onClick={() => setSelectedId(p.id)}
                className={cn(
                  "w-full text-left px-3 py-2 border-l-2 transition-colors",
                  selectedId === p.id ? "bg-violet-500/10 border-violet-500" : "border-transparent hover:bg-muted/20"
                )}>
                <div className="flex items-center gap-1.5 mb-0.5">
                  {p.pinned && <Pin className="size-2.5 text-amber-400" />}
                  <span className={cn("text-[9px] font-mono uppercase tracking-wider", CATEGORY_COLORS[p.category])}>
                    {CATEGORY_LABELS[p.category]}
                  </span>
                  {p.useCount > 0 && <span className="text-[9px] text-muted-foreground/40 font-mono ml-auto">×{p.useCount}</span>}
                </div>
                <p className="text-xs font-medium text-foreground/90 truncate">{p.title}</p>
                <p className="text-[10px] text-muted-foreground/60 line-clamp-2 mt-0.5 font-mono">{p.description || p.prompt.slice(0, 90)}</p>
              </button>
            ))}
            {!prompts.isLoading && filtered.length === 0 && (
              <div className="text-[11px] text-muted-foreground/40 px-3 py-6 text-center font-mono">
                {search ? "No matches" : "No prompts yet — create one"}
              </div>
            )}
          </div>
        </aside>

        {/* Right pane */}
        <div className="flex-1 overflow-y-auto p-6 min-w-0">
          {(!selectedId && !editing) ? (
            <div className="flex flex-col items-center justify-center h-full text-center px-8 gap-3">
              <Library className="size-12 text-muted-foreground/30" />
              <h2 className="text-sm font-mono text-foreground/70">Select a prompt or create a new one</h2>
              <p className="text-[11px] text-muted-foreground/60 font-mono max-w-md">Prompts can include <code className="text-violet-300">{`{{variable}}`}</code> placeholders. Fill them in, then send to Nārada.</p>
            </div>
          ) : (
            <div className="max-w-3xl space-y-4">
              <div className="flex items-center gap-2">
                <input
                  value={draft.title}
                  onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                  disabled={!editing}
                  className="flex-1 bg-transparent text-lg font-semibold text-foreground/95 focus:outline-none focus:ring-1 focus:ring-violet-500/40 rounded px-2 py-1 disabled:opacity-100"
                />
                <select
                  value={draft.category}
                  onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value as PromptCategory }))}
                  disabled={!editing}
                  className="px-2 py-1 text-xs font-mono bg-muted/20 border border-border/30 rounded focus:outline-none disabled:opacity-100"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                {selectedId && !editing && (
                  <button onClick={onTogglePin} title={draft.pinned ? "Unpin" : "Pin"}
                    className={cn("p-1.5 rounded-md transition-colors", draft.pinned ? "text-amber-400 bg-amber-500/10" : "text-muted-foreground/60 hover:text-amber-400")}>
                    {draft.pinned ? <Pin className="size-3.5" /> : <PinOff className="size-3.5" />}
                  </button>
                )}
                {editing ? (
                  <button onClick={onSave} disabled={create.isPending || update.isPending}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono bg-violet-500/90 text-white hover:bg-violet-500 disabled:opacity-50">
                    {(create.isPending || update.isPending) ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                    Save
                  </button>
                ) : (
                  <>
                    <button onClick={() => setEditing(true)}
                      className="p-1.5 rounded-md text-muted-foreground/70 hover:text-foreground hover:bg-muted/40">
                      <Edit2 className="size-3.5" />
                    </button>
                    {selectedId && <button onClick={onDelete}
                      className="p-1.5 rounded-md text-rose-400/70 hover:text-rose-400 hover:bg-rose-500/10">
                      <Trash2 className="size-3.5" />
                    </button>}
                  </>
                )}
              </div>

              {editing && (
                <input
                  value={draft.description || ""}
                  onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                  placeholder="One-line description…"
                  className="w-full bg-muted/20 border border-border/30 rounded px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-violet-500/50"
                />
              )}
              {!editing && draft.description && <p className="text-xs text-muted-foreground/80">{draft.description}</p>}

              {editing && (
                <input
                  value={draft.tags.join(", ")}
                  onChange={(e) => setDraft((d) => ({ ...d, tags: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) }))}
                  placeholder="tags, comma, separated"
                  className="w-full bg-muted/20 border border-border/30 rounded px-3 py-1.5 text-xs font-mono focus:outline-none focus:border-violet-500/50"
                />
              )}
              {!editing && draft.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {draft.tags.map((t) => (
                    <span key={t} className="px-2 py-0.5 rounded text-[10px] font-mono bg-violet-500/10 text-violet-300">#{t}</span>
                  ))}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/60">Prompt Template</label>
                  {editing && (
                    <VoiceInputButton
                      size={12}
                      onTranscript={(t, isFinal) => { if (isFinal) setDraft((d) => ({ ...d, prompt: (d.prompt + " " + t).trim() })); }}
                    />
                  )}
                </div>
                <textarea
                  value={draft.prompt}
                  onChange={(e) => setDraft((d) => ({ ...d, prompt: e.target.value }))}
                  disabled={!editing}
                  rows={10}
                  className="w-full px-3 py-2 text-xs font-mono bg-muted/20 border border-border/30 rounded focus:outline-none focus:border-violet-500/50 resize-y disabled:opacity-95"
                  style={{ tabSize: 2 }}
                />
              </div>

              {selected && !editing && selected.variables.length > 0 && (
                <div className="space-y-2 rounded-md border border-violet-500/30 p-3" style={{ background: "rgba(139,92,246,0.05)" }}>
                  <label className="text-[10px] font-mono uppercase tracking-wider text-violet-300">Fill variables</label>
                  {selected.variables.map((v) => (
                    <div key={v} className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-violet-300 min-w-[100px]">{`{{${v}}}`}</span>
                      <input
                        value={varValues[v] || ""}
                        onChange={(e) => setVarValues((m) => ({ ...m, [v]: e.target.value }))}
                        placeholder={`value for ${v}`}
                        className="flex-1 px-2 py-1 text-xs font-mono bg-muted/20 border border-border/30 rounded focus:outline-none focus:border-violet-500/50"
                      />
                    </div>
                  ))}
                </div>
              )}

              {selected && !editing && (
                <div className="space-y-2">
                  <label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/60">Filled prompt (ready to send)</label>
                  <pre className="bg-muted/10 border border-border/30 rounded p-3 text-xs font-mono text-foreground/85 whitespace-pre-wrap">{filledPrompt}</pre>
                  <div className="flex items-center gap-2">
                    <button onClick={() => { navigator.clipboard.writeText(filledPrompt); toast.success("Copied"); }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono bg-muted/30 hover:bg-muted/50">
                      <Copy className="size-3.5" /> Copy
                    </button>
                    <button onClick={onSendToNarada}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono bg-violet-500/90 text-white hover:bg-violet-500">
                      <Send className="size-3.5" /> Send to Nārada
                    </button>
                    {selected.lastUsedAt && (
                      <span className="text-[10px] font-mono text-muted-foreground/50 ml-auto">last used {new Date(selected.lastUsedAt).toLocaleString()}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
