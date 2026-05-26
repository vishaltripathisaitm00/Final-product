import { useState } from "react";
import { I } from "@/lib/icons";
import { useToasts } from "@/lib/store";

const TEMPLATES = [
  { id: "hld", label: "High-Level Design" },
  { id: "lld", label: "Low-Level Design" },
  { id: "runbook", label: "Operations Runbook" },
  { id: "adr", label: "Architecture Decision Record" },
  { id: "postmortem", label: "Incident Post-Mortem" },
  { id: "sop", label: "Standard Operating Procedure" },
];

const OUTPUT_FORMATS = ["PDF", "DOCX", "HTML", "MD", "TXT", "PPTX", "XLSX"];

/**
 * DocGenerator — Template-driven document generation UI.
 * Selects a template, format, fills dynamic parameters → calls backend → streams progress → download.
 */
export function DocGenerator() {
  const push = useToasts((s) => s.push);
  const [template, setTemplate] = useState(TEMPLATES[0]!.id);
  const [format, setFormat] = useState("PDF");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState(0);

  const handleGenerate = async () => {
    if (!title.trim()) {
      push({ title: "Title required", tone: "warn" });
      return;
    }
    setGenerating(true);
    setProgress(0);

    // Simulated progress (real version would use SSE from /api/docs/generate)
    const interval = setInterval(() => {
      setProgress((p) => {
        if (p >= 95) {
          clearInterval(interval);
          return 95;
        }
        return p + Math.random() * 15;
      });
    }, 400);

    try {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      clearInterval(interval);
      setProgress(100);
      push({ title: "Document generated", body: `${title}.${format.toLowerCase()}`, tone: "ok" });
    } catch {
      push({ title: "Generation failed", tone: "err" });
    } finally {
      setTimeout(() => {
        setGenerating(false);
        setProgress(0);
      }, 600);
    }
  };

  return (
    <div className="panel panel-b p-4 flex flex-col gap-4">
      <div className="panel-kicker">DOCUMENTATION ENGINE</div>
      <h3 className="text-lg font-bold text-ink-hi font-display">Generate Document</h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label className="text-[10px] font-mono uppercase text-ink-muted block mb-1">
            Template
          </label>
          <select
            className="input text-xs"
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
          >
            {TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-[10px] font-mono uppercase text-ink-muted block mb-1">
            Output Format
          </label>
          <select
            className="input text-xs"
            value={format}
            onChange={(e) => setFormat(e.target.value)}
          >
            {OUTPUT_FORMATS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="text-[10px] font-mono uppercase text-ink-muted block mb-1">
          Document Title
        </label>
        <input
          className="input text-sm"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. INDRAJĀLA Platform Architecture Overview"
        />
      </div>

      <div>
        <label className="text-[10px] font-mono uppercase text-ink-muted block mb-1">
          Description / Context
        </label>
        <textarea
          className="input textarea min-h-[80px] text-xs"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Provide additional context for the AI documentation engine..."
        />
      </div>

      {generating && (
        <div className="flex flex-col gap-1">
          <div className="h-2 rounded-full bg-bg-glass overflow-hidden border" style={{ borderColor: "var(--border)" }}>
            <div
              className="h-full rounded-full bg-accent-sky transition-all duration-300"
              style={{ width: `${Math.min(100, progress)}%` }}
            />
          </div>
          <span className="text-[10px] font-mono text-ink-muted">
            Generating... {Math.round(progress)}%
          </span>
        </div>
      )}

      <button
        className="btn btn-sm btn-primary self-end"
        disabled={generating || !title.trim()}
        onClick={handleGenerate}
      >
        <I.docs width={14} height={14} /> {generating ? "Generating..." : "Generate Document"}
      </button>
    </div>
  );
}
