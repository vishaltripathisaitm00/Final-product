import { useState } from "react";
import { I } from "@/lib/icons";
import { useToasts } from "@/lib/store";

/**
 * ArchDocGenerator — C4 architecture diagram generator.
 * Two modes: "From Codebase" (analyses INDRAJĀLA source) or "From Platform" (analyses connected cluster).
 */
export function ArchDocGenerator() {
  const push = useToasts((s) => s.push);
  const [mode, setMode] = useState<"codebase" | "platform">("codebase");
  const [generating, setGenerating] = useState(false);
  const [diagramSvg, setDiagramSvg] = useState<string | null>(null);

  const handleGenerate = async () => {
    setGenerating(true);
    setDiagramSvg(null);

    try {
      // Simulated — real version calls POST /api/docs/generate-c4 → SSE stream
      await new Promise((resolve) => setTimeout(resolve, 2500));

      // Produce a placeholder C4 diagram SVG
      setDiagramSvg(`
        <svg viewBox="0 0 600 400" xmlns="http://www.w3.org/2000/svg">
          <rect width="600" height="400" fill="#0a0e1a"/>
          <rect x="230" y="20" width="140" height="60" rx="8" fill="none" stroke="#4dc4ff" stroke-width="1.5"/>
          <text x="300" y="50" fill="#e2e8f0" font-size="12" text-anchor="middle" font-weight="bold">Operator</text>
          <text x="300" y="65" fill="#94a3b8" font-size="9" text-anchor="middle">[Person]</text>

          <rect x="60" y="140" width="140" height="70" rx="8" fill="none" stroke="#4dc4ff" stroke-width="1.5"/>
          <text x="130" y="170" fill="#e2e8f0" font-size="11" text-anchor="middle" font-weight="bold">Aether UI</text>
          <text x="130" y="185" fill="#94a3b8" font-size="9" text-anchor="middle">React + Vite</text>
          <text x="130" y="198" fill="#4dc4ff" font-size="8" text-anchor="middle">[Container]</text>

          <rect x="230" y="140" width="140" height="70" rx="8" fill="none" stroke="#4dc4ff" stroke-width="1.5"/>
          <text x="300" y="170" fill="#e2e8f0" font-size="11" text-anchor="middle" font-weight="bold">Narada Engine</text>
          <text x="300" y="185" fill="#94a3b8" font-size="9" text-anchor="middle">Rust + Axum</text>
          <text x="300" y="198" fill="#4dc4ff" font-size="8" text-anchor="middle">[Container]</text>

          <rect x="400" y="140" width="140" height="70" rx="8" fill="none" stroke="#4dc4ff" stroke-width="1.5"/>
          <text x="470" y="170" fill="#e2e8f0" font-size="11" text-anchor="middle" font-weight="bold">BrainCore</text>
          <text x="470" y="185" fill="#94a3b8" font-size="9" text-anchor="middle">Python + GGUF</text>
          <text x="470" y="198" fill="#4dc4ff" font-size="8" text-anchor="middle">[Container]</text>

          <rect x="230" y="280" width="140" height="70" rx="8" fill="none" stroke="#a78bfa" stroke-width="1.5"/>
          <text x="300" y="310" fill="#e2e8f0" font-size="11" text-anchor="middle" font-weight="bold">SurrealDB</text>
          <text x="300" y="325" fill="#94a3b8" font-size="9" text-anchor="middle">Embedded Store</text>
          <text x="300" y="338" fill="#a78bfa" font-size="8" text-anchor="middle">[Database]</text>

          <line x1="300" y1="80" x2="130" y2="140" stroke="#334155" stroke-dasharray="4 4" stroke-width="1"/>
          <line x1="300" y1="80" x2="300" y2="140" stroke="#334155" stroke-dasharray="4 4" stroke-width="1"/>
          <line x1="200" y1="175" x2="230" y2="175" stroke="#4dc4ff" stroke-width="1.2"/>
          <line x1="370" y1="175" x2="400" y2="175" stroke="#4dc4ff" stroke-width="1.2"/>
          <line x1="300" y1="210" x2="300" y2="280" stroke="#a78bfa" stroke-width="1.2"/>
        </svg>
      `);

      push({ title: "Architecture diagram generated", tone: "ok" });
    } catch {
      push({ title: "Generation failed", tone: "err" });
    } finally {
      setGenerating(false);
    }
  };

  const handleExport = (format: string) => {
    push({ title: `Exporting as ${format}...`, tone: "ok" });
  };

  return (
    <div className="panel panel-b p-4 flex flex-col gap-4">
      <div className="panel-kicker">ARCHITECTURE DOCUMENTATION</div>
      <h3 className="text-lg font-bold text-ink-hi font-display">
        C4 Architecture Diagram Generator
      </h3>

      <div className="flex items-center gap-3">
        <div className="flex rounded-lg overflow-hidden border" style={{ borderColor: "var(--border)" }}>
          {(["codebase", "platform"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`px-4 py-2 text-xs font-mono uppercase tracking-wider transition-colors ${
                mode === m
                  ? "bg-accent-sky text-black font-bold"
                  : "bg-bg-glass text-ink-muted hover:text-ink-hi"
              }`}
            >
              From {m === "codebase" ? "Codebase" : "Platform"}
            </button>
          ))}
        </div>

        <button
          className="btn btn-sm btn-primary"
          disabled={generating}
          onClick={handleGenerate}
        >
          <I.bolt width={14} height={14} /> {generating ? "Analyzing..." : "Generate Diagram"}
        </button>
      </div>

      <p className="text-xs text-ink-muted">
        {mode === "codebase"
          ? "Analyses the INDRAJĀLA source tree to produce a system context and container-level C4 model."
          : "Analyses the connected Kubernetes cluster topology to generate an infrastructure C4 diagram."}
      </p>

      {/* Diagram output */}
      {generating && (
        <div className="flex items-center justify-center py-16">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-accent-sky border-t-transparent animate-spin" />
            <span className="text-xs text-ink-muted font-mono">
              Analyzing {mode === "codebase" ? "source tree" : "cluster topology"}...
            </span>
          </div>
        </div>
      )}

      {diagramSvg && !generating && (
        <div className="flex flex-col gap-3">
          <div
            className="rounded-2xl border bg-black/40 p-6 overflow-auto"
            style={{ borderColor: "var(--border)" }}
            dangerouslySetInnerHTML={{ __html: diagramSvg }}
          />
          <div className="flex gap-2 justify-end">
            <button className="btn btn-xs" onClick={() => handleExport("PNG")}>
              Export PNG
            </button>
            <button className="btn btn-xs" onClick={() => handleExport("SVG")}>
              Export SVG
            </button>
            <button className="btn btn-xs" onClick={() => handleExport("embed")}>
              Embed in Document
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
