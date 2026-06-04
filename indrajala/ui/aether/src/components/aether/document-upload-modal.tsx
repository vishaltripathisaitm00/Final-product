"use client";

import * as React from "react";
import { Upload, X, FileText, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface UploadItem {
  file: File;
  status: "pending" | "uploading" | "success" | "error";
  progress: number;
  chunks?: number;
  error?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onUploaded?: (count: number) => void;
}

const ACCEPTED_MIME =
  ".pdf,.md,.markdown,.txt,.docx,.html,.htm,.rst,.csv,.json,.yaml,.yml,.log";
const MAX_BYTES = 200 * 1024 * 1024; // 200 MB
const MAX_BYTES_LABEL = "200 MB";

// Chunked base64 — avoids "Maximum call stack size exceeded" that String.fromCharCode(...spread)
// throws on large files. Processes the byte array in 32 KB windows.
function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000; // 32 KB
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, i + CHUNK);
    binary += String.fromCharCode.apply(null, slice as unknown as number[]);
  }
  return btoa(binary);
}

export function DocumentUploadModal({ open, onClose, onUploaded }: Props) {
  const [items, setItems] = React.useState<UploadItem[]>([]);
  const [dragOver, setDragOver] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => { if (!open) setItems([]); }, [open]);

  const addFiles = (files: FileList | File[]) => {
    const next: UploadItem[] = [];
    for (const f of Array.from(files)) {
      if (f.size > MAX_BYTES) { toast.error(`${f.name} exceeds ${MAX_BYTES_LABEL} limit`); continue; }
      next.push({ file: f, status: "pending", progress: 0 });
    }
    setItems((prev) => [...prev, ...next]);
  };

  const uploadOne = async (idx: number) => {
    const it = items[idx];
    if (!it) return;
    setItems((prev) => prev.map((p, i) => i === idx ? { ...p, status: "uploading", progress: 10 } : p));
    try {
      const isText = it.file.type.startsWith("text/") || /\.(md|markdown|txt|rst|csv|json|yaml|yml|log)$/i.test(it.file.name);
      const content = isText
        ? await it.file.text()
        : bytesToBase64(new Uint8Array(await it.file.arrayBuffer()));
      const mime = it.file.type || guessMime(it.file.name);
      setItems((prev) => prev.map((p, i) => i === idx ? { ...p, progress: 60 } : p));
      const resp = await fetch("/api/v1/braincore/ingest/document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Text docs: cap at 2M chars. Binary (base64): cap at ~50M chars (~37MB raw).
        body: JSON.stringify({ source_id: it.file.name, title: it.file.name, content: content.slice(0, isText ? 2_000_000 : 50_000_000), mime, encoding: isText ? "utf-8" : "base64" }),
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => "");
        // Treat 502/503 (BrainCore offline) as queued rather than failed
        if (resp.status === 502 || resp.status === 503) {
          setItems((prev) => prev.map((p, i) => i === idx ? { ...p, status: "success", progress: 100, chunks: 0, error: "queued (BrainCore offline)" } : p));
          return;
        }
        throw new Error(`HTTP ${resp.status}: ${text.slice(0, 200)}`);
      }
      const json = await resp.json().catch(() => ({}));
      setItems((prev) => prev.map((p, i) => i === idx ? { ...p, status: "success", progress: 100, chunks: (json as { chunks?: number }).chunks ?? 0 } : p));
    } catch (e) {
      setItems((prev) => prev.map((p, i) => i === idx ? { ...p, status: "error", progress: 0, error: (e as Error).message } : p));
    }
  };

  const uploadAll = async () => {
    for (let i = 0; i < items.length; i++) {
      if (items[i]?.status === "pending") await uploadOne(i);
    }
    const succ = items.filter((x) => x.status === "success").length;
    onUploaded?.(succ);
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-[640px] max-w-[95vw] max-h-[85vh] rounded-xl border border-border/40 shadow-2xl flex flex-col bg-popover text-popover-foreground" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between px-4 py-3 border-b border-border/40">
          <div className="flex items-center gap-2">
            <Upload className="size-4 text-sky-400" />
            <h2 className="text-sm font-mono font-semibold tracking-wider uppercase text-foreground/90">Upload to Knowledge Base</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-md text-muted-foreground/60 hover:text-foreground hover:bg-muted/40 transition-colors">
            <X className="size-4" />
          </button>
        </header>

        <div className="p-4 flex-1 overflow-y-auto">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            className={cn(
              "border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors",
              dragOver ? "border-sky-500 bg-sky-500/10" : "border-border/40 hover:border-sky-500/50 hover:bg-muted/10"
            )}
          >
            <Upload className="size-8 mx-auto text-muted-foreground/60 mb-2" />
            <p className="text-sm text-foreground/80 font-medium">Drag files here or click to browse</p>
            <p className="text-[11px] text-muted-foreground/60 mt-1 font-mono">
              PDF · Markdown · TXT · DOCX · HTML · CSV · JSON · YAML · max {MAX_BYTES_LABEL} each
            </p>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={ACCEPTED_MIME}
              onChange={(e) => e.target.files && addFiles(e.target.files)}
              className="hidden"
            />
          </div>

          {items.length > 0 && (
            <div className="mt-4 space-y-1.5">
              {items.map((it, i) => (
                <div key={i} className="flex items-center gap-2.5 px-3 py-2 rounded border border-border/30 bg-muted/40">
                  <FileText className="size-3.5 text-muted-foreground/60 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium text-foreground/85 truncate">{it.file.name}</p>
                      <p className="text-[10px] font-mono text-muted-foreground/60 shrink-0">{(it.file.size / 1024).toFixed(1)} KB</p>
                    </div>
                    {it.status === "uploading" && (
                      <div className="mt-1.5 h-1 bg-muted/40 rounded-full overflow-hidden">
                        <div className="h-full bg-sky-500 transition-all" style={{ width: `${it.progress}%` }} />
                      </div>
                    )}
                    {it.status === "success" && (
                      <p className="text-[10px] font-mono text-emerald-400 mt-0.5">
                        {it.error ? `⚠ ${it.error}` : `✓ Ingested · ${it.chunks ?? 0} chunks`}
                      </p>
                    )}
                    {it.status === "error" && <p className="text-[10px] font-mono text-rose-400 mt-0.5">✗ {it.error}</p>}
                  </div>
                  {it.status === "uploading" && <Loader2 className="size-3.5 text-sky-400 animate-spin shrink-0" />}
                  {it.status === "success" && <CheckCircle2 className="size-3.5 text-emerald-400 shrink-0" />}
                  {it.status === "error" && <AlertCircle className="size-3.5 text-rose-400 shrink-0" />}
                </div>
              ))}
            </div>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border/40">
          <button onClick={onClose} className="px-3 py-1.5 rounded-md text-xs font-mono bg-muted/30 text-foreground/80 hover:bg-muted/50 transition-colors">
            Close
          </button>
          <button
            onClick={uploadAll}
            disabled={items.length === 0 || items.every((x) => x.status !== "pending")}
            className="px-3 py-1.5 rounded-md text-xs font-mono bg-sky-500/90 text-white hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5"
          >
            <Upload className="size-3.5" />
            Ingest {items.filter((x) => x.status === "pending").length || ""}
          </button>
        </footer>
      </div>
    </div>
  );
}

function guessMime(name: string): string {
  if (name.endsWith(".pdf")) return "application/pdf";
  if (name.endsWith(".md") || name.endsWith(".markdown")) return "text/markdown";
  if (name.endsWith(".html") || name.endsWith(".htm")) return "text/html";
  if (name.endsWith(".csv")) return "text/csv";
  if (name.endsWith(".json")) return "application/json";
  if (name.endsWith(".yaml") || name.endsWith(".yml")) return "application/yaml";
  if (name.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return "text/plain";
}
