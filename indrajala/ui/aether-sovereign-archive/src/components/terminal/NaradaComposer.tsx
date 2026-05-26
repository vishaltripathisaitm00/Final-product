// ui/aether/src/components/terminal/NaradaComposer.tsx — INDRAJĀLA
//! NĀRADA composer — Cursor-style floating glass input pinned to the bottom
//! of the terminal workspace.
//!
//! Features:
//!   • Multi-line text area with auto-grow + ⌘↵ to send
//!   • Attachment support: paperclip button + drag-and-drop anywhere on the
//!     composer. Attached files are read as base-64 and shipped alongside
//!     the intent so NĀRADA can apply / scp / kubectl-apply / chmod-run them
//!     on the active node.
//!   • Inline file chips with size, mime, remove
//!   • Active-tab pill so the operator always sees which node will execute
//!   • Live danger badge from the server response
//!
//! Wire format (POST /api/v1/narada/intent):
//!   {
//!     "input":      "<text>",
//!     "session_id": "<uuid>",
//!     "node_id":    "<node>",
//!     "platform":   "<k8s|...>",
//!     "attachments": [
//!       { "filename": "patch.sh", "mime": "application/x-shellscript",
//!         "size": 1234, "content_b64": "..." }
//!     ]
//!   }

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTerminalStore, RISK_THEME } from "@/lib/terminal-store";

interface Attachment {
  id: string;
  filename: string;
  mime: string;
  size: number;
  contentB64: string;
}

interface Danger {
  level: string;
  reason: string;
  requires_approval: boolean;
}

interface Props {
  onIntent?: (intent: unknown, danger: Danger) => void;
  onSuggestion?: (cmds: string[]) => void;
}

const MAX_ATTACH_BYTES   = 8 * 1024 * 1024;   // 8 MB per file
const MAX_TOTAL_BYTES    = 24 * 1024 * 1024;  // 24 MB per request
const MAX_ATTACHMENTS    = 6;

export default function NaradaComposer({ onIntent, onSuggestion }: Props) {
  const tabs       = useTerminalStore((s) => s.tabs);
  const activeId   = useTerminalStore((s) => s.activeId);
  const active     = useMemo(() => tabs.find((t) => t.id === activeId) ?? null, [tabs, activeId]);

  const [input, setInput]           = useState("");
  const [busy, setBusy]             = useState(false);
  const [danger, setDanger]         = useState<Danger | null>(null);
  const [files, setFiles]           = useState<Attachment[]>([]);
  const [dragging, setDragging]     = useState(false);
  const [error, setError]           = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto-grow textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [input]);

  // Reset danger pill when text becomes empty
  useEffect(() => { if (!input.trim()) setDanger(null); }, [input]);

  const totalBytes = files.reduce((n, f) => n + f.size, 0);

  const attach = useCallback(async (list: FileList | File[]) => {
    setError(null);
    const incoming = Array.from(list);
    if (files.length + incoming.length > MAX_ATTACHMENTS) {
      setError(`Up to ${MAX_ATTACHMENTS} attachments per message.`);
      return;
    }
    const next: Attachment[] = [];
    let runningTotal = totalBytes;
    for (const f of incoming) {
      if (f.size > MAX_ATTACH_BYTES) { setError(`${f.name} exceeds 8 MB`); return; }
      runningTotal += f.size;
      if (runningTotal > MAX_TOTAL_BYTES) { setError("Total attachment size exceeds 24 MB"); return; }
      const buf = await f.arrayBuffer();
      next.push({
        id: crypto.randomUUID(),
        filename: f.name,
        mime: f.type || guessMime(f.name),
        size: f.size,
        contentB64: bufferToBase64(buf),
      });
    }
    setFiles((prev) => [...prev, ...next]);
  }, [files.length, totalBytes]);

  const removeFile = (id: string) => setFiles((prev) => prev.filter((f) => f.id !== id));

  async function submit() {
    if (busy) return;
    const text = input.trim();
    if (!text && files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const payload = {
        input: text || describeAttachments(files),
        session_id: active?.id,
        node_id:    active?.nodeId,
        platform:   active?.platform,
        attachments: files.map((f) => ({
          filename: f.filename, mime: f.mime, size: f.size, content_b64: f.contentB64,
        })),
      };
      const r = await fetch("/api/v1/narada/intent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!r.ok) { setError(await r.text() || `HTTP ${r.status}`); return; }
      const data = await r.json() as { intent: unknown; danger: Danger; suggestions?: string[] };
      setDanger(data.danger);
      onIntent?.(data.intent, data.danger);
      if (data.suggestions?.length) onSuggestion?.(data.suggestions);
      // Clear input + files only on success.
      setInput("");
      setFiles([]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Global drag-drop on the composer surface
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) attach(e.dataTransfer.files);
  };

  const tone =
    danger?.level === "critical" ? "ring-rose-500/50 shadow-[0_0_30px_-10px] shadow-rose-500/40" :
    danger?.level === "high"     ? "ring-amber-500/40 shadow-[0_0_30px_-10px] shadow-amber-500/30" :
    danger?.level === "medium"   ? "ring-yellow-500/30" :
    "ring-slate-700/60";

  const accent = active ? RISK_THEME[active.risk] : RISK_THEME.unknown;

  return (
    <div
      onDragEnter={() => setDragging(true)}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={onDrop}
      className={[
        // Full-width: composer is anchored to the workspace, not floating.
        "relative w-full rounded-2xl",
        "bg-slate-900/70 backdrop-blur-xl border border-slate-800/80 ring-1",
        "transition-shadow duration-300",
        tone,
        dragging ? "ring-2 ring-indigo-400/60 shadow-[0_0_60px_-20px] shadow-indigo-500/40" : "",
      ].join(" ")}
    >
      {/* Active-tab pill */}
      <div className="flex items-center justify-between px-4 pt-3 text-[11px] text-slate-400">
        <span className="flex items-center gap-2">
          <span className="opacity-70">target</span>
          {active ? (
            <>
              <span className={`uppercase tracking-wider px-1.5 py-px rounded-sm ${accent.chip} text-[10px]`}>{accent.label}</span>
              <span className="font-mono text-slate-200">{active.nodeId}</span>
              <span className="text-slate-500">·</span>
              <span className="font-mono text-slate-400">{active.platform}</span>
            </>
          ) : (
            <span className="text-slate-500 italic">no active session — NĀRADA will answer without execution</span>
          )}
        </span>
        {danger && (
          <span className={
            "text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-sm border " +
            (danger.level === "critical" ? "bg-rose-900/50 border-rose-500/40 text-rose-200" :
             danger.level === "high"     ? "bg-amber-900/40 border-amber-500/40 text-amber-200" :
             danger.level === "medium"   ? "bg-yellow-900/30 border-yellow-500/30 text-yellow-200" :
                                            "bg-emerald-900/30 border-emerald-500/30 text-emerald-200")
          }>
            {danger.level} · {danger.reason.slice(0, 60)}
          </span>
        )}
      </div>

      {/* Attachments row */}
      {files.length > 0 && (
        <div className="flex flex-wrap gap-2 px-4 pt-2.5">
          {files.map((f) => (
            <span key={f.id}
                  className="inline-flex items-center gap-2 max-w-[260px] px-2.5 py-1 rounded-md bg-slate-800/80 border border-slate-700 text-xs text-slate-200">
              <span className="opacity-70">{iconFor(f.mime, f.filename)}</span>
              <span className="font-mono truncate" title={f.filename}>{f.filename}</span>
              <span className="text-slate-500 text-[10px]">{prettySize(f.size)}</span>
              <button onClick={() => removeFile(f.id)}
                      className="ml-1 text-slate-400 hover:text-rose-300"
                      aria-label={`Remove ${f.filename}`}>×</button>
            </span>
          ))}
        </div>
      )}

      {/* Textarea + actions */}
      <div className="flex items-end gap-2 px-4 py-3">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Attach file (or drag in)"
          className="shrink-0 w-9 h-9 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center"
          aria-label="Attach file"
        >
          <PaperclipIcon />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => { if (e.target.files) attach(e.target.files); e.target.value = ""; }}
        />

        <textarea
          ref={textareaRef}
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); }
          }}
          placeholder={active
            ? "Ask NĀRADA — e.g. 'apply patch.sh on this node', 'why did sshd fail?', 'harden me with cis_ubuntu2204'"
            : "Ask NĀRADA anything — attach a script, manifest, or config"
          }
          className="flex-1 bg-transparent text-slate-100 placeholder:text-slate-500 outline-hidden resize-none py-2 leading-relaxed"
        />

        <button
          onClick={submit}
          disabled={busy || (!input.trim() && files.length === 0)}
          className="shrink-0 h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm flex items-center gap-1.5"
        >
          {busy ? "…" : "Send"}
          <span className="opacity-60 text-[10px] font-mono">⌘↵</span>
        </button>
      </div>

      {/* Footer / error / drag overlay */}
      <div className="px-4 pb-2 text-[10px] text-slate-500 flex items-center justify-between">
        <span>
          {files.length > 0 ? `${files.length} attachment${files.length === 1 ? "" : "s"} · ${prettySize(totalBytes)}` : "drop files anywhere on this card to attach"}
        </span>
        {error && <span className="text-rose-400">{error}</span>}
      </div>

      {dragging && (
        <div className="absolute inset-0 rounded-2xl flex items-center justify-center bg-indigo-900/30 border-2 border-dashed border-indigo-400/60 pointer-events-none">
          <span className="text-indigo-100 font-medium">Drop to attach</span>
        </div>
      )}
    </div>
  );
}

// ── helpers ─────────────────────────────────────────────────────────────────

function bufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function prettySize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function guessMime(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "sh":    return "application/x-shellscript";
    case "yaml":
    case "yml":   return "application/yaml";
    case "json":  return "application/json";
    case "py":    return "text/x-python";
    case "rb":    return "text/x-ruby";
    case "tf":    return "application/x-terraform";
    case "conf":
    case "cfg":   return "text/plain";
    case "tar":   return "application/x-tar";
    case "gz":    return "application/gzip";
    case "zip":   return "application/zip";
    case "txt":   return "text/plain";
    case "md":    return "text/markdown";
    default:      return "application/octet-stream";
  }
}

function iconFor(mime: string, filename: string): string {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "sh" || mime.includes("shell"))      return "⌨";
  if (ext === "yaml" || ext === "yml" || mime.includes("yaml")) return "≡";
  if (ext === "json" || mime.includes("json"))     return "{ }";
  if (ext === "py")                                 return "🐍";
  if (mime.startsWith("text/"))                     return "¶";
  if (mime.includes("zip") || mime.includes("tar") || mime.includes("gzip")) return "📦";
  return "📄";
}

function describeAttachments(files: Attachment[]): string {
  if (files.length === 0) return "";
  if (files.length === 1) return `Apply ${files[0]?.filename ?? "attachment"} on this node`;
  return `Apply ${files.length} attached files on this node`;
}

function PaperclipIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
         strokeLinecap="round" strokeLinejoin="round">
      <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.49" />
    </svg>
  );
}
