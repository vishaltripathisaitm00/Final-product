// AETHER — Document upload + AI regeneration.
//
// Browser-native multipart upload using a local TypeScript adaptation of
// `gui-repo/shadcn-file-upload/src/FileUpload.jsx`, then extraction →
// regeneration → render → authenticated download.

import { useState } from "react";
import { downloadGeneratedDoc, uploadAndRegenerate, type GeneratedDocRef } from "@/lib/api";
import { Badge, Button, Card } from "@/components/ui";
import { DocumentFileUpload } from "@/components/documentation/DocumentFileUpload";

const OUTPUT_FORMATS = [
  { value: "pdf", label: "PDF" },
  { value: "docx", label: "DOCX" },
  { value: "html", label: "HTML" },
  { value: "markdown", label: "Markdown" },
  { value: "txt", label: "Text" },
] as const;

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UploadRegenerator() {
  const [file, setFile] = useState<File | null>(null);
  const [instruction, setInstruction] = useState("");
  const [format, setFormat] = useState<string>("pdf");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GeneratedDocRef | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const choose = (picked: File | null) => {
    setFile(picked);
    setError(null);
    setResult(null);
  };

  const submit = async () => {
    if (!file || !instruction.trim() || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await uploadAndRegenerate(file, instruction.trim(), format));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    if (!result) return;
    setDownloadError(null);
    try {
      await downloadGeneratedDoc(result);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Card className="flex flex-col gap-4 p-5">
      <DocumentFileUpload value={file} onChange={choose} />

      {/* Instruction */}
      <label className="flex flex-col gap-1.5">
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-faint">
          Regeneration instruction
        </span>
        <textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          rows={3}
          placeholder="e.g. Summarize into a one-page executive brief and add a risk section."
          className="resize-y rounded-xl border border-line bg-bg-deep/40 px-3 py-2 text-sm text-ink outline-none focus:border-accent-sky/40"
        />
      </label>

      {/* Format + action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-faint">
            Output
          </span>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            className="rounded-lg border border-line bg-bg-deep/40 px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent-sky/40"
          >
            {OUTPUT_FORMATS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <Button
          variant="primary"
          onClick={submit}
          disabled={!file || !instruction.trim() || busy}
        >
          {busy ? "Regenerating…" : "Regenerate document"}
        </Button>
      </div>

      {error && (
        <p className="rounded-lg border border-accent-rose/30 bg-accent-rose/10 px-3 py-2 text-xs text-accent-rose">
          {error}
        </p>
      )}

      {result && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-mint/25 bg-accent-mint/5 px-4 py-3">
          <div className="flex flex-col gap-0.5">
            <span className="flex items-center gap-2 font-display text-sm font-semibold text-ink-hi">
              {result.title}
              <Badge tone="mint">{result.format}</Badge>
            </span>
            <span className="text-xs text-ink-muted">
              {humanSize(result.size_bytes)} · {result.filename}
            </span>
          </div>
          <Button variant="outline" onClick={download} disabled={!result.download_url}>
            Download
          </Button>
        </div>
      )}
      {downloadError && (
        <p className="text-xs text-accent-rose">{downloadError}</p>
      )}
    </Card>
  );
}
