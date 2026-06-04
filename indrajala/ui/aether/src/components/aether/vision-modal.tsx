"use client";

import * as React from "react";
import { Eye, Upload, X, Loader2, Image as ImageIcon, Copy } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useVisionAnalyze } from "@/lib/api/aiFeatures";

interface Props {
  open: boolean;
  onClose: () => void;
  onResult?: (text: string) => void;
}

const MAX_BYTES = 30 * 1024 * 1024; // 30 MB (vision models cap input image size)
const MAX_BYTES_LABEL = "30 MB";

export function VisionModal({ open, onClose, onResult }: Props) {
  const [imgDataUrl, setImgDataUrl] = React.useState<string | null>(null);
  const [imgName, setImgName] = React.useState<string>("");
  const [prompt, setPrompt] = React.useState("Describe this image in detail.");
  const [dragOver, setDragOver] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const vision = useVisionAnalyze();
  const [result, setResult] = React.useState<{ text: string; provider: string; model: string; elapsedMs: number } | null>(null);

  React.useEffect(() => {
    if (!open) {
      setImgDataUrl(null);
      setImgName("");
      setResult(null);
      setPrompt("Describe this image in detail.");
    }
  }, [open]);

  const readFile = (f: File) => {
    if (f.size > MAX_BYTES) { toast.error(`${f.name} exceeds ${MAX_BYTES_LABEL}`); return; }
    if (!f.type.startsWith("image/")) { toast.error("File must be an image"); return; }
    const reader = new FileReader();
    reader.onload = () => {
      setImgDataUrl(String(reader.result));
      setImgName(f.name);
    };
    reader.readAsDataURL(f);
  };

  const onAnalyze = () => {
    if (!imgDataUrl) { toast.error("Drop or pick an image first"); return; }
    const vaultKeys = JSON.parse(localStorage.getItem("aether.providers.keys") || "{}") as Record<string, string>;
    const vaultUrls = JSON.parse(localStorage.getItem("aether.providers.urls") || "{}") as Record<string, string>;
    vision.mutate(
      { prompt, imageDataUrl: imgDataUrl, vaultKeys, vaultUrls },
      {
        onSuccess: (r) => { setResult(r); toast.success(`Analyzed via ${r.provider.toUpperCase()} · ${r.elapsedMs}ms`); },
        onError: (e) => toast.error("Vision failed: " + (e as Error).message),
      },
    );
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="w-[820px] max-w-[95vw] max-h-[90vh] rounded-xl border border-border/40 shadow-2xl flex flex-col overflow-hidden bg-popover text-popover-foreground" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between px-4 py-3 border-b border-border/40">
          <div className="flex items-center gap-2">
            <Eye className="size-4 text-cyan-400" />
            <h2 className="text-sm font-mono font-semibold tracking-wider uppercase">Image Vision · Analyze</h2>
            <span className="text-[10px] font-mono text-muted-foreground/50">· auto-routes to best vision model</span>
          </div>
          <button onClick={onClose} className="p-1.5 rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted/40"><X className="size-4" /></button>
        </header>

        <div className="grid grid-cols-2 flex-1 min-h-0">
          {/* Left: image input */}
          <div className="border-r border-border/40 p-4 flex flex-col gap-3 overflow-y-auto">
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files[0];
                if (f) readFile(f);
              }}
              onClick={() => inputRef.current?.click()}
              className={cn(
                "rounded-lg border-2 border-dashed p-4 text-center cursor-pointer transition-colors flex-1 min-h-[200px] flex items-center justify-center",
                dragOver ? "border-cyan-500 bg-cyan-500/10" : "border-border/40 hover:border-cyan-500/50 hover:bg-muted/10"
              )}
            >
              {imgDataUrl ? (
                <div className="space-y-2 w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imgDataUrl} alt="Preview" className="max-h-[260px] mx-auto rounded-md shadow-lg" />
                  <p className="text-[10px] font-mono text-muted-foreground/60">{imgName}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <ImageIcon className="size-10 mx-auto text-muted-foreground/60" />
                  <p className="text-sm text-foreground/80 font-medium">Drop an image or click to browse</p>
                  <p className="text-[11px] text-muted-foreground/60 font-mono">PNG · JPG · WEBP · GIF · max {MAX_BYTES_LABEL}</p>
                </div>
              )}
              <input ref={inputRef} type="file" accept="image/*" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); }} />
            </div>

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              placeholder="Describe what you want to know about the image"
              className="w-full px-2 py-1.5 text-xs font-mono bg-muted/20 border border-border/30 rounded focus:outline-none focus:border-cyan-500/50 resize-none"
            />

            <button onClick={onAnalyze} disabled={!imgDataUrl || vision.isPending}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-mono bg-cyan-500/90 text-white hover:bg-cyan-500 disabled:opacity-40 transition-colors">
              {vision.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Eye className="size-3.5" />}
              {vision.isPending ? "Analyzing…" : "Analyze Image"}
            </button>
          </div>

          {/* Right: result */}
          <div className="p-4 overflow-y-auto flex flex-col">
            {!result && !vision.isPending && (
              <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center text-muted-foreground/60">
                <Eye className="size-10 opacity-40" />
                <p className="text-xs font-mono">Analysis will appear here</p>
                <p className="text-[10px] font-mono opacity-70">Vision-capable models tried in this order: GPT-4o → Claude → Gemini</p>
              </div>
            )}
            {vision.isPending && (
              <div className="flex-1 flex flex-col items-center justify-center gap-2 text-muted-foreground/60">
                <Loader2 className="size-8 animate-spin" />
                <p className="text-xs font-mono">Calling vision model…</p>
              </div>
            )}
            {result && (
              <div className="flex-1 flex flex-col gap-3">
                <div className="flex items-center gap-2 text-[10px] font-mono">
                  <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300">{result.provider.toUpperCase()}</span>
                  <span className="text-muted-foreground/60">{result.model}</span>
                  <span className="text-muted-foreground/40 ml-auto">{result.elapsedMs}ms</span>
                </div>
                <div className="text-xs text-foreground/90 whitespace-pre-wrap leading-relaxed">{result.text}</div>
                <div className="flex items-center gap-1.5 pt-2 border-t border-border/40">
                  <button onClick={() => { navigator.clipboard.writeText(result.text); toast.success("Copied"); }}
                    className="flex items-center gap-1 px-2 py-1 rounded text-xs font-mono bg-muted/30 hover:bg-muted/50">
                    <Copy className="size-3" /> Copy
                  </button>
                  {onResult && (
                    <button onClick={() => { onResult(result.text); onClose(); }}
                      className="flex items-center gap-1 px-2 py-1 rounded text-xs font-mono bg-cyan-500/90 text-white hover:bg-cyan-500">
                      <Upload className="size-3" /> Send to Nārada
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
