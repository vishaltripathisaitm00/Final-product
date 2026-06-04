"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Boxes, Plus, Save, Trash2, Wand2, Search, AlertCircle, CheckCircle2,
  Library, Sparkles, FileText, Download, X, Loader2, Share2, Globe, Image as ImageIcon, FileCode,
  Copy, ZoomIn, ZoomOut, Maximize2, Minimize2, RotateCcw, Banana, ArrowUpDown, Code2,
} from "lucide-react";
import { toast } from "sonner";
import { ArchDiagram } from "@/components/aether/arch-renderer";
import { VoiceInputButton } from "@/components/aether/voice-input-button";
import { cn } from "@/lib/utils";
import {
  useDiagrams, useDiagram, useCatalog, useCreateDiagram, useUpdateDiagram,
  useDeleteDiagram, useValidateDsl, useGenerateDiagram, useInstantiateTemplate,
  useDuplicateDiagram, useStylizeDiagram, useExportMermaid,
  useAvailableModels,
  type Diagram, type DiagramCategory, type ValidationResult,
} from "@/lib/api/diagrams";

const CATEGORY_LABELS: Record<DiagramCategory, string> = {
  kubernetes: "Kubernetes", openshift: "OpenShift", aws: "AWS", gcp: "GCP", azure: "Azure",
  microservices: "Microservices", "event-driven": "Event-Driven", serverless: "Serverless",
  "data-platform": "Data Platform", "ai-ml": "AI / ML", custom: "Custom",
};

const CATEGORY_COLORS: Record<DiagramCategory, string> = {
  kubernetes: "text-blue-400", openshift: "text-red-400", aws: "text-orange-400",
  gcp: "text-sky-400", azure: "text-indigo-400", microservices: "text-violet-400",
  "event-driven": "text-fuchsia-400", serverless: "text-rose-400",
  "data-platform": "text-amber-400", "ai-ml": "text-emerald-400", custom: "text-slate-400",
};

const EMPTY_DSL = `title: New Architecture
direction: LR

group api "API" indigo {
  node gw "API Gateway" gateway
}

group data "Data" emerald {
  node db "Database" database
}

gw -> db : query`;

interface DiagramsStudioProps { initialId?: string }

export function DiagramsStudio({ initialId }: DiagramsStudioProps = {}) {
  const router = useRouter();
  const canvasRef = React.useRef<HTMLDivElement | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(initialId ?? null);
  const [draftStatus, setDraftStatus] = React.useState<"draft" | "published">("draft");
  const [showCatalog, setShowCatalog] = React.useState(false);
  const [showAi, setShowAi] = React.useState(false);
  const [draftDsl, setDraftDsl] = React.useState<string>(EMPTY_DSL);
  const [draftTitle, setDraftTitle] = React.useState<string>("New Architecture");
  const [draftDescription, setDraftDescription] = React.useState<string>("");
  const [draftCategory, setDraftCategory] = React.useState<DiagramCategory>("custom");
  const [draftTags, setDraftTags] = React.useState<string>("");
  const [aiPrompt, setAiPrompt] = React.useState<string>("");
  const [search, setSearch] = React.useState<string>("");
  const [dirty, setDirty] = React.useState<boolean>(false);
  const [validation, setValidation] = React.useState<ValidationResult | null>(null);

  const diagrams = useDiagrams();
  const selected = useDiagram(selectedId);
  const catalog = useCatalog();
  const create = useCreateDiagram();
  const update = useUpdateDiagram();
  const del = useDeleteDiagram();
  const validate = useValidateDsl();
  const generate = useGenerateDiagram();
  const instantiate = useInstantiateTemplate();
  const duplicate = useDuplicateDiagram();
  const stylize = useStylizeDiagram();
  const exportMermaid = useExportMermaid();

  // Sort + filter state
  const [sortBy, setSortBy] = React.useState<"recent" | "oldest" | "a-z" | "z-a">("recent");
  const [filterCategory, setFilterCategory] = React.useState<DiagramCategory | "all">("all");
  const [filterTag, setFilterTag] = React.useState<string | null>(null);

  // Canvas zoom + fullscreen
  const [zoom, setZoom] = React.useState(1);
  const [fullscreen, setFullscreen] = React.useState(false);

  // Stylize modal
  const [stylizeOpen, setStylizeOpen] = React.useState(false);
  const [stylizeImg, setStylizeImg] = React.useState<string | null>(null);
  const [stylizeStyle, setStylizeStyle] = React.useState("isometric");

  // Embed modal
  const [embedOpen, setEmbedOpen] = React.useState(false);

  // Mermaid export modal
  const [mermaidOpen, setMermaidOpen] = React.useState(false);
  const [mermaidText, setMermaidText] = React.useState("");

  // Doc attach for AI panel
  const [attachedDocText, setAttachedDocText] = React.useState<string>("");
  const [attachedDocName, setAttachedDocName] = React.useState<string>("");
  const [alsoGenerateLld, setAlsoGenerateLld] = React.useState<boolean>(false);

  // Auto-save to localStorage (debounced) — recovers on reload if unsaved
  const AUTOSAVE_KEY = "citra.autosave.draft";
  React.useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({
          selectedId, draftTitle, draftDescription, draftCategory, draftTags, draftDsl, draftStatus, at: Date.now(),
        }));
      } catch { /* quota — ignore */ }
    }, 1000);
    return () => clearTimeout(t);
  }, [dirty, selectedId, draftTitle, draftDescription, draftCategory, draftTags, draftDsl, draftStatus]);

  // Restore autosave on first mount IF there's no initialId
  React.useEffect(() => {
    if (initialId) return;
    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw) as { selectedId?: string | null; draftTitle: string; draftDescription: string; draftCategory: DiagramCategory; draftTags: string; draftDsl: string; draftStatus: "draft" | "published"; at: number };
      // Only restore if recent (< 24h) and there's something meaningful
      if (Date.now() - s.at > 24 * 3600_000) return;
      if (s.draftDsl && s.draftDsl !== EMPTY_DSL) {
        setDraftTitle(s.draftTitle);
        setDraftDescription(s.draftDescription);
        setDraftCategory(s.draftCategory);
        setDraftTags(s.draftTags);
        setDraftDsl(s.draftDsl);
        setDraftStatus(s.draftStatus);
        if (s.selectedId) setSelectedId(s.selectedId);
        setDirty(true);
        toast.info("Recovered unsaved draft", { duration: 2500 });
      }
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load selected diagram into editor
  React.useEffect(() => {
    if (selected.data?.diagram) {
      const d = selected.data.diagram;
      setDraftDsl(d.dsl);
      setDraftTitle(d.title);
      setDraftDescription(d.description);
      setDraftCategory(d.category);
      setDraftTags(d.tags.join(", "));
      setDraftStatus(d.status);
      setValidation(selected.data.validation);
      setDirty(false);
    }
  }, [selected.data]);

  // Sync selectedId → URL (so /diagrams/:id is shareable)
  React.useEffect(() => {
    if (selectedId && selectedId !== initialId) {
      router.replace(`/diagrams/${selectedId}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // Re-validate on DSL changes (debounced)
  React.useEffect(() => {
    if (!draftDsl) return;
    const t = setTimeout(() => {
      validate.mutate(draftDsl, { onSuccess: setValidation });
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftDsl]);

  const allTags = React.useMemo(() => {
    const s = new Set<string>();
    for (const d of diagrams.data?.items || []) for (const t of d.tags) s.add(t);
    return Array.from(s).sort();
  }, [diagrams.data]);

  const filteredDiagrams = React.useMemo(() => {
    let items = (diagrams.data?.items || []).slice();
    if (search) {
      const q = search.toLowerCase();
      items = items.filter((d) =>
        d.title.toLowerCase().includes(q) || d.tags.join(" ").toLowerCase().includes(q) || d.category.includes(q),
      );
    }
    if (filterCategory !== "all") items = items.filter((d) => d.category === filterCategory);
    if (filterTag) items = items.filter((d) => d.tags.includes(filterTag));
    items.sort((a, b) => {
      switch (sortBy) {
        case "recent": return b.updatedAt.localeCompare(a.updatedAt);
        case "oldest": return a.updatedAt.localeCompare(b.updatedAt);
        case "a-z":    return a.title.localeCompare(b.title);
        case "z-a":    return b.title.localeCompare(a.title);
      }
    });
    return items;
  }, [diagrams.data, search, filterCategory, filterTag, sortBy]);

  const usedCategories = React.useMemo(() => {
    const s = new Set<DiagramCategory>();
    for (const d of diagrams.data?.items || []) s.add(d.category);
    return Array.from(s).sort();
  }, [diagrams.data]);

  const onNew = () => {
    setSelectedId(null);
    setDraftDsl(EMPTY_DSL);
    setDraftTitle("New Architecture");
    setDraftDescription("");
    setDraftCategory("custom");
    setDraftTags("");
    setDraftStatus("draft");
    setDirty(true);
    router.replace("/diagrams");
  };

  const onSave = () => {
    const tags = draftTags.split(",").map((s) => s.trim()).filter(Boolean);
    if (selectedId) {
      update.mutate(
        { id: selectedId, patch: { title: draftTitle, description: draftDescription, dsl: draftDsl, category: draftCategory, tags, status: draftStatus } },
        {
          onSuccess: () => { toast.success("Saved"); setDirty(false); },
          onError: (e) => toast.error("Save failed: " + (e as Error).message),
        },
      );
    } else {
      create.mutate(
        { title: draftTitle, description: draftDescription, dsl: draftDsl, category: draftCategory, tags, status: draftStatus, source: "user" },
        {
          onSuccess: (r) => { setSelectedId(r.diagram.id); toast.success("Created"); setDirty(false); },
          onError: (e) => toast.error("Create failed: " + (e as Error).message),
        },
      );
    }
  };

  const onDelete = () => {
    if (!selectedId) return;
    if (!confirm(`Delete "${draftTitle}"?`)) return;
    del.mutate(selectedId, {
      onSuccess: () => { toast.success("Deleted"); onNew(); },
      onError: (e) => toast.error("Delete failed: " + (e as Error).message),
    });
  };

  // ── Export helpers ─────────────────────────────────────────────────────
  const getRenderedSvg = (): string | null => {
    const el = canvasRef.current?.querySelector("svg");
    if (!el) return null;
    const clone = el.cloneNode(true) as SVGElement;
    if (!clone.getAttribute("xmlns")) clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    return new XMLSerializer().serializeToString(clone);
  };

  const downloadBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportSvg = () => {
    const svg = getRenderedSvg();
    if (!svg) { toast.error("No diagram rendered"); return; }
    downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${draftTitle.replace(/[^\w]+/g, "_") || "diagram"}.svg`);
    toast.success("SVG exported");
  };

  const exportPng = async () => {
    const svg = getRenderedSvg();
    if (!svg) { toast.error("No diagram rendered"); return; }
    try {
      const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("svg load failed"));
        img.src = url;
      });
      const SCALE = 2;
      const canvas = document.createElement("canvas");
      canvas.width = (img.naturalWidth || 1400) * SCALE;
      canvas.height = (img.naturalHeight || 800) * SCALE;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas ctx");
      ctx.fillStyle = "#0a0d14";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(SCALE, SCALE);
      ctx.drawImage(img, 0, 0);
      canvas.toBlob((blob) => {
        if (!blob) { toast.error("PNG render failed"); return; }
        downloadBlob(blob, `${draftTitle.replace(/[^\w]+/g, "_") || "diagram"}.png`);
        toast.success("PNG exported (2x retina)");
        URL.revokeObjectURL(url);
      }, "image/png");
    } catch (e) { toast.error("PNG export failed: " + (e as Error).message); }
  };

  const exportJson = () => {
    const payload = {
      title: draftTitle,
      description: draftDescription,
      dsl: draftDsl,
      category: draftCategory,
      tags: draftTags.split(",").map((s) => s.trim()).filter(Boolean),
      status: draftStatus,
      exportedAt: new Date().toISOString(),
      validation,
    };
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
      `${draftTitle.replace(/[^\w]+/g, "_") || "diagram"}.json`,
    );
    toast.success("JSON exported");
  };

  const onShare = () => {
    if (!selectedId) { toast.error("Save the diagram before sharing"); return; }
    if (draftStatus !== "published") {
      if (!confirm("Mark this diagram as published to make the share link public?")) return;
      update.mutate(
        { id: selectedId, patch: { status: "published" } },
        {
          onSuccess: () => {
            setDraftStatus("published");
            setEmbedOpen(true);
            toast.success("Published");
          },
          onError: (e) => toast.error("Publish failed: " + (e as Error).message),
        },
      );
    } else {
      setEmbedOpen(true);
    }
  };

  const onFork = () => {
    if (!selectedId) { toast.error("Save the diagram first to fork it"); return; }
    duplicate.mutate(selectedId, {
      onSuccess: (r) => {
        setSelectedId(r.diagram.id);
        toast.success(`Forked as "${r.diagram.title}"`);
      },
      onError: (e) => toast.error("Fork failed: " + (e as Error).message),
    });
  };

  const onStylize = () => {
    setStylizeImg(null);
    setStylizeOpen(true);
    const { vaultKeys } = readVaultState();
    if (!vaultKeys.gemini && !vaultKeys.google) {
      toast.error("Set Gemini API key in Settings → Providers to use Nano Banana");
      setStylizeOpen(false);
      return;
    }
    stylize.mutate(
      { dsl: draftDsl, title: draftTitle, style: stylizeStyle, vaultKeys },
      {
        onSuccess: (r) => { setStylizeImg(r.dataUrl); toast.success("Nano Banana render ready"); },
        onError: (e) => toast.error("Stylize failed: " + (e as Error).message),
      },
    );
  };

  const onExportMermaid = () => {
    exportMermaid.mutate(draftDsl, {
      onSuccess: (r) => { setMermaidText(r.mermaid); setMermaidOpen(true); },
      onError: (e) => toast.error("Mermaid export failed: " + (e as Error).message),
    });
  };

  // Keyboard shortcuts
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      const inEditableInput = tag === "input" || tag === "textarea" || (e.target as HTMLElement)?.isContentEditable;
      // Allow Cmd+S to work even inside the textarea, since that's expected
      if (e.key.toLowerCase() === "s") {
        e.preventDefault(); if (dirty) onSave();
      } else if (e.key.toLowerCase() === "n" && !inEditableInput) {
        e.preventDefault(); onNew();
      } else if (e.key.toLowerCase() === "b" && !inEditableInput) {
        e.preventDefault(); setShowCatalog((v) => !v);
      } else if (e.key.toLowerCase() === "j" && !inEditableInput) {
        e.preventDefault(); setShowAi((v) => !v);
      } else if (e.key.toLowerCase() === "f" && !inEditableInput) {
        e.preventDefault(); setFullscreen((v) => !v);
      } else if (e.key === "=" || e.key === "+") {
        if (!inEditableInput) { e.preventDefault(); setZoom((z) => Math.min(z + 0.1, 3)); }
      } else if (e.key === "-" || e.key === "_") {
        if (!inEditableInput) { e.preventDefault(); setZoom((z) => Math.max(z - 0.1, 0.3)); }
      } else if (e.key === "0") {
        if (!inEditableInput) { e.preventDefault(); setZoom(1); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty, draftDsl, draftTitle, selectedId]);

  // Read vault keys from the canonical storage keys used by the rest of the app
  const readVaultState = () => ({
    vaultKeys: JSON.parse(localStorage.getItem("aether.providers.keys") || "{}") as Record<string, string>,
    vaultUrls: JSON.parse(localStorage.getItem("aether.providers.urls") || "{}") as Record<string, string>,
    vaultEnabled: JSON.parse(localStorage.getItem("aether.providers.enabled") || "{}") as Record<string, boolean>,
    vaultChain: JSON.parse(localStorage.getItem("aether.providers.chain") || "[]") as string[],
  });

  const onGenerate = () => {
    if (!aiPrompt.trim()) return;
    const { vaultKeys, vaultUrls, vaultEnabled, vaultChain } = readVaultState();
    // Auto-pick the first enabled provider that has a key. Order: explicit chain → enabled → any with a key.
    const enabledOrder = vaultChain.filter((p) => vaultEnabled[p] && vaultKeys[p]);
    const fallbackOrder = Object.keys(vaultKeys).filter((p) => vaultKeys[p] && vaultEnabled[p] !== false);
    const preferredProvider = enabledOrder[0] || fallbackOrder[0];

    if (!preferredProvider) {
      // No keys yet — let the server still try (will hit catalog fast-path for canonical prompts)
      toast.message("No provider key found — using catalog match only", { duration: 2500 });
    }

    generate.mutate(
      { prompt: aiPrompt, vaultKeys, vaultUrls, ...(preferredProvider ? { preferredProvider } : {}), attachedText: attachedDocText, generateLld: alsoGenerateLld },
      {
        onSuccess: (r) => {
          setDraftDsl(r.dsl);
          setDraftTitle(r.title);
          setDirty(true);
          setShowAi(false);
          if (r.source === "heuristic") {
            toast.success("Generated locally — refine in the editor", { duration: 4000 });
            if (r.note) toast.message(r.note, { duration: 6000 });
          } else if (r.source === "catalog") {
            toast.success("Loaded from catalog template");
          } else if (preferredProvider) {
            toast.success(`Generated via ${preferredProvider.toUpperCase()}`);
          } else {
            toast.success(`Generated from ${r.source}`);
          }
          if (r.lldDsl) {
            // Save the LLD as a sibling diagram if returned
            create.mutate(
              { title: `${r.title} · LLD`, description: "Low-level breakdown auto-generated alongside HLD.", dsl: r.lldDsl, category: draftCategory, tags: [...draftTags.split(",").map(s=>s.trim()).filter(Boolean), "lld"], status: "draft", source: "ai" },
              { onSuccess: (cr) => toast.success(`LLD also saved: ${cr.diagram.title}`) },
            );
          }
        },
        onError: (e) => toast.error("Generation failed: " + (e as Error).message),
      },
    );
  };

  const onInstantiate = (templateId: string) => {
    instantiate.mutate(
      { templateId, params: {}, save: false },
      {
        onSuccess: (r) => {
          setDraftDsl(r.dsl);
          if (r.template) {
            setDraftTitle(r.template.title);
            setDraftDescription(r.template.description);
            setDraftCategory(r.template.category as DiagramCategory);
            setDraftTags(r.template.tags.join(", "));
          }
          setSelectedId(null);
          setShowCatalog(false);
          setDirty(true);
          toast.success("Template loaded");
        },
      },
    );
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden" style={{ background: "var(--background)" }}>
      {/* Top bar */}
      <header className="flex items-center justify-between px-4 py-2.5 border-b border-border/40 shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <Boxes className="size-4 text-sky-400" />
            <h1 className="text-sm font-mono font-semibold tracking-wider uppercase text-foreground/90">Citra · Architecture Studio</h1>
          </div>
          <div className="h-4 w-px bg-border/40 mx-2" />
          <input
            value={draftTitle}
            onChange={(e) => { setDraftTitle(e.target.value); setDirty(true); }}
            className="bg-transparent text-sm font-medium text-foreground/90 focus:outline-none focus:ring-1 focus:ring-sky-500/40 rounded px-2 py-1 min-w-[280px]"
            placeholder="Diagram title…"
          />
          {dirty && <span className="text-[10px] text-amber-400 font-mono">● unsaved</span>}
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => setShowAi((v) => !v)}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono transition-colors",
              showAi ? "bg-violet-500/20 text-violet-300" : "bg-violet-500/10 text-violet-400 hover:bg-violet-500/20"
            )}>
            <Wand2 className="size-3.5" /> AI Generate
          </button>
          <button onClick={() => setShowCatalog((v) => !v)}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono transition-colors",
              showCatalog ? "bg-emerald-500/20 text-emerald-300" : "bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
            )}>
            <Library className="size-3.5" /> Catalog
          </button>
          <button onClick={onNew}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono bg-muted/30 text-foreground/80 hover:bg-muted/50 transition-colors">
            <Plus className="size-3.5" /> New
          </button>
          <button onClick={onSave} disabled={!dirty || create.isPending || update.isPending}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono bg-sky-500/90 text-white hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
            {create.isPending || update.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            Save
          </button>
          {/* Stylize with Nano Banana */}
          <button onClick={onStylize}
            title="Photoreal stylize via Gemini 2.5 Flash Image"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono bg-yellow-500/10 text-yellow-400 hover:bg-yellow-500/20 transition-colors">
            <Banana className="size-3.5" /> Stylize
          </button>
          {/* Fork */}
          {selectedId && (
            <button onClick={onFork} title="Fork (Cmd+D)" disabled={duplicate.isPending}
              className="p-1.5 rounded-md text-muted-foreground/70 hover:text-foreground hover:bg-muted/40 transition-colors disabled:opacity-50">
              <Copy className="size-3.5" />
            </button>
          )}
          {/* Export dropdown */}
          <div className="relative group">
            <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono bg-muted/30 text-foreground/80 hover:bg-muted/50 transition-colors">
              <Download className="size-3.5" /> Export
            </button>
            <div className="absolute right-0 top-full mt-1 w-44 rounded-md border border-border/40 shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50" style={{ background: "var(--muted)" }}>
              <button onClick={exportSvg} className="w-full text-left px-3 py-2 text-xs font-mono text-foreground/85 hover:bg-muted/30 flex items-center gap-2">
                <FileCode className="size-3" /> SVG
              </button>
              <button onClick={exportPng} className="w-full text-left px-3 py-2 text-xs font-mono text-foreground/85 hover:bg-muted/30 flex items-center gap-2">
                <ImageIcon className="size-3" /> PNG (2×)
              </button>
              <button onClick={exportJson} className="w-full text-left px-3 py-2 text-xs font-mono text-foreground/85 hover:bg-muted/30 flex items-center gap-2">
                <FileText className="size-3" /> JSON
              </button>
              <button onClick={onExportMermaid} className="w-full text-left px-3 py-2 text-xs font-mono text-foreground/85 hover:bg-muted/30 flex items-center gap-2">
                <Code2 className="size-3" /> Mermaid syntax
              </button>
            </div>
          </div>
          {/* Share */}
          {selectedId && (
            <button onClick={onShare}
              title={draftStatus === "published" ? "Public — copy share URL" : "Publish & copy share URL"}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono transition-colors",
                draftStatus === "published" ? "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25" : "bg-muted/30 text-foreground/80 hover:bg-muted/50"
              )}>
              {draftStatus === "published" ? <Globe className="size-3.5" /> : <Share2 className="size-3.5" />}
              {draftStatus === "published" ? "Public" : "Share"}
            </button>
          )}
          {selectedId && (
            <button onClick={onDelete}
              className="p-1.5 rounded-md text-rose-400/70 hover:text-rose-400 hover:bg-rose-500/10 transition-colors">
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Left rail: saved diagrams */}
        <aside className="w-[260px] border-r border-border/40 flex flex-col">
          <div className="px-3 py-2 border-b border-border/40 space-y-1.5">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-3 text-muted-foreground/50" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search…"
                className="w-full pl-7 pr-2 py-1.5 text-xs font-mono bg-muted/20 border border-border/30 rounded focus:outline-none focus:border-sky-500/50"
              />
            </div>
            <div className="flex items-center gap-1">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="flex-1 px-1.5 py-1 text-[10px] font-mono bg-muted/20 border border-border/30 rounded focus:outline-none focus:border-sky-500/50"
              >
                <option value="recent">↓ Recent</option>
                <option value="oldest">↑ Oldest</option>
                <option value="a-z">A→Z</option>
                <option value="z-a">Z→A</option>
              </select>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value as typeof filterCategory)}
                className="flex-1 px-1.5 py-1 text-[10px] font-mono bg-muted/20 border border-border/30 rounded focus:outline-none focus:border-sky-500/50"
              >
                <option value="all">All</option>
                {usedCategories.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
              </select>
            </div>
            {allTags.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {allTags.slice(0, 10).map((t) => (
                  <button
                    key={t}
                    onClick={() => setFilterTag((cur) => cur === t ? null : t)}
                    className={cn(
                      "px-1.5 py-0.5 rounded text-[9px] font-mono transition-colors",
                      filterTag === t ? "bg-sky-500/30 text-sky-200" : "bg-muted/20 text-muted-foreground/70 hover:bg-muted/40"
                    )}
                  >
                    #{t}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex-1 overflow-y-auto py-1">
            {diagrams.isLoading && <div className="text-[11px] text-muted-foreground/50 px-3 py-2 font-mono">Loading…</div>}
            {!diagrams.isLoading && filteredDiagrams.length === 0 && (
              <div className="text-[11px] text-muted-foreground/40 px-3 py-6 text-center font-mono">
                {search ? "No matches" : "No diagrams yet — open the Catalog or AI Generate to start"}
              </div>
            )}
            {filteredDiagrams.map((d) => (
              <button key={d.id} onClick={() => setSelectedId(d.id)}
                className={cn(
                  "w-full text-left px-3 py-2 border-l-2 transition-colors",
                  selectedId === d.id ? "bg-sky-500/10 border-sky-500" : "border-transparent hover:bg-muted/20"
                )}>
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className={cn("text-[9px] font-mono uppercase tracking-wider", CATEGORY_COLORS[d.category])}>
                    {CATEGORY_LABELS[d.category]}
                  </span>
                  <span className="text-[9px] text-muted-foreground/40 font-mono">v{d.version}</span>
                </div>
                <p className="text-xs font-medium text-foreground/90 truncate">{d.title}</p>
                <div className="flex items-center gap-1 mt-1 flex-wrap">
                  {d.tags.slice(0, 3).map((t) => (
                    <span key={t} className="text-[9px] text-muted-foreground/60 font-mono">#{t}</span>
                  ))}
                </div>
              </button>
            ))}
          </div>
        </aside>

        {/* Center: live render */}
        <div className={cn("flex-1 overflow-auto p-4 min-w-0 relative", fullscreen && "fixed inset-0 z-[80] p-8")} style={fullscreen ? { background: "var(--background)" } : {}} ref={canvasRef}>
          {/* Zoom + fullscreen overlay */}
          <div className="absolute top-3 right-3 z-10 flex items-center gap-0.5 rounded-md border border-border/40 px-1 py-0.5" style={{ background: "rgba(15,23,42,0.85)", backdropFilter: "blur(8px)" }}>
            <button onClick={() => setZoom((z) => Math.max(z - 0.1, 0.3))} title="Zoom out (Cmd -)" className="p-1 rounded text-muted-foreground/70 hover:text-foreground hover:bg-muted/40"><ZoomOut className="size-3.5" /></button>
            <button onClick={() => setZoom(1)} title="Reset zoom (Cmd 0)" className="px-1.5 text-[10px] font-mono text-muted-foreground/70 hover:text-foreground min-w-[40px]">{Math.round(zoom * 100)}%</button>
            <button onClick={() => setZoom((z) => Math.min(z + 0.1, 3))} title="Zoom in (Cmd +)" className="p-1 rounded text-muted-foreground/70 hover:text-foreground hover:bg-muted/40"><ZoomIn className="size-3.5" /></button>
            <span className="h-3 w-px bg-border/40 mx-1" />
            <button onClick={() => { setZoom(1); }} title="Fit" className="p-1 rounded text-muted-foreground/70 hover:text-foreground hover:bg-muted/40"><RotateCcw className="size-3.5" /></button>
            <button onClick={() => setFullscreen((v) => !v)} title="Fullscreen (Cmd F)" className="p-1 rounded text-muted-foreground/70 hover:text-foreground hover:bg-muted/40">
              {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            </button>
          </div>
          <div style={{ transform: `scale(${zoom})`, transformOrigin: "top left", transition: "transform 0.1s ease-out" }}>
            <DiagramCanvas dsl={draftDsl} />
          </div>

          {/* Validation summary */}
          {validation && (
            <div className="mt-4 rounded-lg border border-border/40 p-3" style={{ background: "var(--muted)" }}>
              <div className="flex items-center gap-3 text-xs font-mono">
                {validation.ok ? (
                  <span className="flex items-center gap-1.5 text-emerald-400"><CheckCircle2 className="size-3.5" /> Valid</span>
                ) : (
                  <span className="flex items-center gap-1.5 text-rose-400"><AlertCircle className="size-3.5" /> {validation.errors.length} error(s)</span>
                )}
                <span className="text-muted-foreground/60">·</span>
                <span className="text-foreground/70">{validation.stats.nodes} nodes</span>
                <span className="text-muted-foreground/40">/</span>
                <span className="text-foreground/70">{validation.stats.subnodes} sub</span>
                <span className="text-muted-foreground/40">/</span>
                <span className="text-foreground/70">{validation.stats.edges} edges</span>
                <span className="text-muted-foreground/40">/</span>
                <span className="text-foreground/70">{validation.stats.groups} groups</span>
                {validation.warnings.length > 0 && (
                  <>
                    <span className="text-muted-foreground/60">·</span>
                    <span className="text-amber-400">{validation.warnings.length} warning(s)</span>
                  </>
                )}
              </div>
              {(validation.errors.length > 0 || validation.warnings.length > 0) && (
                <div className="mt-2 space-y-1 max-h-[120px] overflow-y-auto">
                  {validation.errors.map((e, i) => (
                    <p key={`e${i}`} className="text-[11px] font-mono text-rose-400/90">✗ {e}</p>
                  ))}
                  {validation.warnings.slice(0, 6).map((w, i) => (
                    <p key={`w${i}`} className="text-[11px] font-mono text-amber-400/80">⚠ {w}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right rail: DSL editor + metadata */}
        <aside className="w-[400px] border-l border-border/40 flex flex-col">
          {showAi && (
            <div className="border-b border-border/40 p-3 space-y-2" style={{ background: "rgba(139,92,246,0.05)" }}>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-violet-400 font-semibold">AI Generation</span>
                <button onClick={() => setShowAi(false)} className="text-muted-foreground/50 hover:text-foreground"><X className="size-3.5" /></button>
              </div>
              <SmartRoutingIndicator />
              <SmartRoutingIndicator.TaskHint promptText={aiPrompt} />
              <div className="relative">
                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Describe what to draw — e.g. 'a 3-tier web app on AWS with WAF, ALB, ECS Fargate, RDS Multi-AZ, and CloudWatch alerts'"
                  rows={4}
                  className="w-full px-2 py-1.5 pr-9 text-xs font-mono bg-muted/20 border border-border/30 rounded focus:outline-none focus:border-violet-500/50 resize-none"
                />
                <div className="absolute right-1.5 bottom-1.5">
                  <VoiceInputButton
                    size={12}
                    onTranscript={(t, isFinal) => { if (isFinal) setAiPrompt((p) => (p + " " + t).trim()); }}
                  />
                </div>
              </div>

              {/* Attach docs to AI context */}
              <div className="flex items-center gap-1.5">
                <label className="flex-1 flex items-center gap-1.5 px-2 py-1 rounded border border-dashed border-violet-500/30 cursor-pointer hover:bg-violet-500/10 transition-colors text-[10px] font-mono text-violet-400">
                  <FileText className="size-3" />
                  {attachedDocName ? `📎 ${attachedDocName} (${(attachedDocText.length/1024).toFixed(1)}KB)` : "Attach doc (md/txt/pdf-text)"}
                  <input
                    type="file"
                    accept=".md,.markdown,.txt,.rst,.html,.json,.yaml,.yml,.csv,.log,.adoc"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const text = await f.text();
                      setAttachedDocText(text.slice(0, 100_000));
                      setAttachedDocName(f.name);
                      toast.success(`Attached ${f.name} — AI will read it`);
                    }}
                  />
                </label>
                {attachedDocName && (
                  <button onClick={() => { setAttachedDocText(""); setAttachedDocName(""); }} className="p-1 rounded text-muted-foreground/60 hover:text-rose-400">
                    <X className="size-3" />
                  </button>
                )}
              </div>

              {/* Generate HLD + LLD checkbox */}
              <label className="flex items-center gap-1.5 cursor-pointer text-[10px] font-mono text-foreground/80">
                <input type="checkbox" checked={alsoGenerateLld} onChange={(e) => setAlsoGenerateLld(e.target.checked)} className="accent-violet-500" />
                Also generate a low-level (LLD) variant as a sibling diagram
              </label>

              <button onClick={onGenerate} disabled={!aiPrompt.trim() || generate.isPending}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono bg-violet-500/90 text-white hover:bg-violet-500 disabled:opacity-40 transition-colors">
                {generate.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                {alsoGenerateLld ? "Generate HLD + LLD" : "Generate DSL"}
              </button>
              <p className="text-[10px] text-muted-foreground/60 font-mono">
                Catalog-matching prompts route to deterministic templates. Custom prompts auto-route to your first configured provider with fallback chain. Attached docs are read as context.
              </p>
            </div>
          )}

          {showCatalog && (
            <div className="border-b border-border/40 p-3 max-h-[40vh] overflow-y-auto" style={{ background: "rgba(16,185,129,0.05)" }}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-semibold">Catalog</span>
                <button onClick={() => setShowCatalog(false)} className="text-muted-foreground/50 hover:text-foreground"><X className="size-3.5" /></button>
              </div>
              <div className="space-y-1.5">
                {(catalog.data?.templates || []).map((t) => (
                  <button key={t.templateId} onClick={() => onInstantiate(t.templateId)}
                    className="w-full text-left px-2.5 py-2 rounded-md bg-muted/20 hover:bg-muted/40 transition-colors">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className={cn("text-[9px] font-mono uppercase tracking-wider", CATEGORY_COLORS[t.category])}>
                        {CATEGORY_LABELS[t.category]}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-foreground/90">{t.title}</p>
                    <p className="text-[10px] text-muted-foreground/70 mt-0.5">{t.description}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="px-3 py-2 border-b border-border/40 space-y-2">
            <div>
              <label className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground/60">Description</label>
              <textarea
                value={draftDescription}
                onChange={(e) => { setDraftDescription(e.target.value); setDirty(true); }}
                rows={2}
                className="w-full mt-0.5 px-2 py-1 text-xs bg-muted/20 border border-border/30 rounded focus:outline-none focus:border-sky-500/50 resize-none"
                placeholder="One-line description…"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground/60">Category</label>
                <select
                  value={draftCategory}
                  onChange={(e) => { setDraftCategory(e.target.value as DiagramCategory); setDirty(true); }}
                  className="w-full mt-0.5 px-2 py-1 text-xs bg-muted/20 border border-border/30 rounded focus:outline-none focus:border-sky-500/50">
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground/60">Tags</label>
                <input
                  value={draftTags}
                  onChange={(e) => { setDraftTags(e.target.value); setDirty(true); }}
                  placeholder="comma, separated"
                  className="w-full mt-0.5 px-2 py-1 text-xs bg-muted/20 border border-border/30 rounded focus:outline-none focus:border-sky-500/50 font-mono"
                />
              </div>
            </div>
          </div>

          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-3 py-1.5 border-b border-border/40 flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/60">DSL</span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(draftDsl);
                  toast.success("DSL copied");
                }}
                className="text-[10px] font-mono text-muted-foreground/60 hover:text-foreground transition-colors flex items-center gap-1"
              >
                <FileText className="size-3" /> copy
              </button>
            </div>
            <textarea
              value={draftDsl}
              onChange={(e) => { setDraftDsl(e.target.value); setDirty(true); }}
              spellCheck={false}
              className="flex-1 p-3 text-[11px] font-mono bg-transparent text-foreground/85 focus:outline-none resize-none leading-relaxed"
              style={{ tabSize: 2 }}
            />
          </div>
        </aside>
      </div>

      {/* Stylize / Nano Banana modal */}
      {stylizeOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={() => setStylizeOpen(false)}>
          <div className="w-[820px] max-w-[95vw] max-h-[90vh] rounded-xl border border-border/40 shadow-2xl flex flex-col overflow-hidden" style={{ background: "var(--popover)" }} onClick={(e) => e.stopPropagation()}>
            <header className="flex items-center justify-between px-4 py-3 border-b border-border/40">
              <div className="flex items-center gap-2">
                <Banana className="size-4 text-yellow-400" />
                <h2 className="text-sm font-mono font-semibold tracking-wider uppercase">Nano Banana · Stylize</h2>
              </div>
              <button onClick={() => setStylizeOpen(false)} className="p-1.5 rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted/40"><X className="size-4" /></button>
            </header>
            <div className="p-4 flex items-center gap-2 border-b border-border/40">
              <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/60">Style:</span>
              {["isometric", "photorealistic", "blueprint", "whitepaper", "neon"].map((s) => (
                <button key={s} onClick={() => { setStylizeStyle(s); onStylize(); }}
                  className={cn("px-2.5 py-1 rounded text-[10px] font-mono transition-colors",
                    stylizeStyle === s ? "bg-yellow-500/30 text-yellow-200" : "bg-muted/20 text-muted-foreground/70 hover:bg-muted/40")}>{s}</button>
              ))}
            </div>
            <div className="flex-1 overflow-auto p-4 flex items-center justify-center min-h-[400px]">
              {stylize.isPending && !stylizeImg ? (
                <div className="flex flex-col items-center gap-3 text-muted-foreground/60">
                  <Loader2 className="size-8 animate-spin" />
                  <p className="text-xs font-mono">Calling Gemini 2.5 Flash Image…</p>
                  <p className="text-[10px] font-mono opacity-50">(can take 20-60s)</p>
                </div>
              ) : stylizeImg ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={stylizeImg} alt="Stylized diagram" className="max-w-full max-h-[60vh] rounded-lg shadow-2xl" />
              ) : (
                <p className="text-xs text-muted-foreground/60 font-mono">No image yet</p>
              )}
            </div>
            {stylizeImg && (
              <footer className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border/40">
                <button onClick={() => { const a = document.createElement("a"); a.href = stylizeImg; a.download = `${draftTitle.replace(/[^\w]+/g, "_")}_${stylizeStyle}.png`; a.click(); }}
                  className="px-3 py-1.5 rounded-md text-xs font-mono bg-yellow-500/90 text-black hover:bg-yellow-500 flex items-center gap-1.5">
                  <Download className="size-3.5" /> Download
                </button>
              </footer>
            )}
          </div>
        </div>
      )}

      {/* Embed / share URL modal */}
      {embedOpen && selectedId && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={() => setEmbedOpen(false)}>
          <div className="w-[640px] max-w-[95vw] rounded-xl border border-border/40 shadow-2xl flex flex-col" style={{ background: "var(--popover)" }} onClick={(e) => e.stopPropagation()}>
            <header className="flex items-center justify-between px-4 py-3 border-b border-border/40">
              <div className="flex items-center gap-2">
                <Share2 className="size-4 text-emerald-400" />
                <h2 className="text-sm font-mono font-semibold tracking-wider uppercase">Share</h2>
              </div>
              <button onClick={() => setEmbedOpen(false)} className="p-1.5 rounded text-muted-foreground/60 hover:text-foreground"><X className="size-4" /></button>
            </header>
            <div className="p-4 space-y-3">
              <div>
                <label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/60">Share URL (read-only)</label>
                <div className="mt-1 flex gap-1">
                  <input readOnly value={`${typeof window !== "undefined" ? window.location.origin : ""}/diagrams/share/${selectedId}`} className="flex-1 px-2 py-1.5 text-xs font-mono bg-muted/20 border border-border/30 rounded" />
                  <button onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/diagrams/share/${selectedId}`); toast.success("Copied"); }} className="px-2 py-1.5 rounded text-xs font-mono bg-sky-500/90 text-white hover:bg-sky-500">Copy</button>
                </div>
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/60">Embed iframe</label>
                <div className="mt-1 flex gap-1">
                  <textarea readOnly value={`<iframe src="${typeof window !== "undefined" ? window.location.origin : ""}/diagrams/share/${selectedId}/embed" width="100%" height="600" frameborder="0" style="background:#0a0d14"></iframe>`} rows={3} className="flex-1 px-2 py-1.5 text-[11px] font-mono bg-muted/20 border border-border/30 rounded resize-none" />
                  <button onClick={() => { navigator.clipboard.writeText(`<iframe src="${window.location.origin}/diagrams/share/${selectedId}/embed" width="100%" height="600" frameborder="0" style="background:#0a0d14"></iframe>`); toast.success("Copied"); }} className="self-start px-2 py-1.5 rounded text-xs font-mono bg-sky-500/90 text-white hover:bg-sky-500">Copy</button>
                </div>
              </div>
              <div>
                <label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/60">JSON endpoint</label>
                <div className="mt-1 flex gap-1">
                  <input readOnly value={`${typeof window !== "undefined" ? window.location.origin : ""}/api/v1/diagrams/public/${selectedId}`} className="flex-1 px-2 py-1.5 text-xs font-mono bg-muted/20 border border-border/30 rounded" />
                  <button onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/api/v1/diagrams/public/${selectedId}`); toast.success("Copied"); }} className="px-2 py-1.5 rounded text-xs font-mono bg-sky-500/90 text-white hover:bg-sky-500">Copy</button>
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground/50 font-mono">Diagram must remain published for these links to work.</p>
            </div>
          </div>
        </div>
      )}

      {/* Mermaid export modal */}
      {mermaidOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={() => setMermaidOpen(false)}>
          <div className="w-[720px] max-w-[95vw] max-h-[85vh] rounded-xl border border-border/40 shadow-2xl flex flex-col" style={{ background: "var(--popover)" }} onClick={(e) => e.stopPropagation()}>
            <header className="flex items-center justify-between px-4 py-3 border-b border-border/40">
              <div className="flex items-center gap-2">
                <Code2 className="size-4 text-violet-400" />
                <h2 className="text-sm font-mono font-semibold tracking-wider uppercase">Mermaid syntax</h2>
              </div>
              <button onClick={() => setMermaidOpen(false)} className="p-1.5 rounded text-muted-foreground/60 hover:text-foreground"><X className="size-4" /></button>
            </header>
            <div className="p-4 flex-1 overflow-auto">
              <pre className="text-[11px] font-mono p-3 rounded border border-border/30 overflow-auto" style={{ background: "var(--background)" }}>{mermaidText}</pre>
            </div>
            <footer className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border/40">
              <button onClick={() => { navigator.clipboard.writeText(mermaidText); toast.success("Copied"); }} className="px-3 py-1.5 rounded text-xs font-mono bg-sky-500/90 text-white hover:bg-sky-500">Copy</button>
              <button onClick={() => { const blob = new Blob([mermaidText], { type: "text/plain" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `${draftTitle.replace(/[^\w]+/g, "_")}.mmd`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }} className="px-3 py-1.5 rounded text-xs font-mono bg-muted/30 hover:bg-muted/50 flex items-center gap-1.5"><Download className="size-3.5" />Download .mmd</button>
            </footer>
          </div>
        </div>
      )}

      {/* Keyboard shortcuts hint */}
      <div className="fixed bottom-3 left-3 text-[9px] font-mono text-muted-foreground/40 pointer-events-none">
        Cmd+S save · Cmd+N new · Cmd+B catalog · Cmd+J AI · Cmd+F fullscreen · Cmd+/- zoom
      </div>
    </div>
  );
}

/* ─── Smart routing indicator — shows live fetched model + task classification ─── */
const TASK_HINTS: Record<string, string> = {
  "image-gen": "🎨 Image generation → Nano Banana",
  "diagram":   "📐 Architecture diagram",
  "reasoning": "🧠 Deep reasoning",
  "fast-chat": "⚡ Fast chat",
  "code":      "💻 Code task",
  "long-doc":  "📄 Long document",
  "vision":    "👁  Vision",
  "default":   "💬 General",
};

function SmartRoutingIndicator() {
  const vault = React.useMemo(() => {
    if (typeof window === "undefined") return { vaultKeys: {} as Record<string, string>, vaultUrls: {} as Record<string, string> };
    return {
      vaultKeys: JSON.parse(localStorage.getItem("aether.providers.keys") || "{}") as Record<string, string>,
      vaultUrls: JSON.parse(localStorage.getItem("aether.providers.urls") || "{}") as Record<string, string>,
    };
  }, []);
  const models = useAvailableModels(vault.vaultKeys, vault.vaultUrls);
  const total = models.data?.totalModels ?? 0;
  const providers = Object.keys(models.data?.registry ?? {});

  if (models.isLoading) {
    return (
      <div className="flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground/60">
        <Loader2 className="size-3 animate-spin" /> Fetching latest models from providers…
      </div>
    );
  }
  if (providers.length === 0) {
    return (
      <div className="text-[10px] font-mono text-amber-400">
        No provider keys configured — using catalog templates only. Add a Gemini / OpenAI / Anthropic / Groq key in Settings → Providers.
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono">
        <span className="text-emerald-400 font-semibold">{total} models live</span>
        <span className="text-muted-foreground/40">·</span>
        {providers.map((p) => (
          <span key={p} className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300">
            {p.toUpperCase()} <span className="text-emerald-400/60">({models.data?.registry[p]?.length})</span>
          </span>
        ))}
      </div>
      <div className="text-[10px] font-mono text-muted-foreground/60">
        Latest per provider:
      </div>
      <div className="flex flex-wrap gap-1">
        {providers.map((p) => {
          const top = models.data?.registry[p]?.[0];
          if (!top) return null;
          return (
            <span key={p} className="px-1.5 py-0.5 rounded bg-muted/20 text-[9px] font-mono text-foreground/70" title={top.capabilities.join(" · ")}>
              {p}: <span className="text-sky-300">{top.id}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

SmartRoutingIndicator.TaskHint = function TaskHint({ promptText }: { promptText: string }) {
  if (!promptText.trim()) return null;
  // Inline task classifier — must mirror server's `classifyTask`
  const p = promptText.toLowerCase();
  let task = "default";
  if (/\b(create|generate|make|draw|render|paint|design|illustrate|produce)\b.{0,40}\b(image|picture|photo|illustration|render|art|drawing|painting|3d)\b/.test(p)) task = "image-gen";
  else if (/\b(architecture|hld|lld|diagram|topology|flow\s*chart|sequence\s*diagram|deployment\s*diagram|microservices|class\s*diagram)\b/.test(p)) task = "diagram";
  else if (/\b(reason|analyze|prove|derive|step.by.step|chain.of.thought|deeply|carefully|thoroughly)\b/.test(p)) task = "reasoning";
  else if (/\b(write|generate|fix|debug|refactor|implement|code|function|class|method|script|program)\b/.test(p)) task = "code";
  else if (/\b(quick|fast|short|summari[sz]e|tldr|one-liner)\b/.test(p)) task = "fast-chat";
  else if (/\b(extract|summari[sz]e|read|process)\b.{0,40}\b(pdf|document|paper|spec|rfc|contract|long)\b/.test(p)) task = "long-doc";
  return (
    <div className="text-[10px] font-mono text-violet-300/80">
      {TASK_HINTS[task] ?? TASK_HINTS.default} → auto-route to best model
    </div>
  );
};

/* Memoized canvas so editor keystrokes don't thrash the heavy re-parse */
const DiagramCanvas = React.memo(function DiagramCanvas({ dsl }: { dsl: string }) {
  return <ArchDiagram dsl={dsl} />;
});
