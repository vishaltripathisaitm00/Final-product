import { useRef, useState } from "react";
import type { DragEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { I } from "@/lib/icons";
import { useToasts } from "@/lib/store";
import {
  useConnectivityStatus,
  useDeleteKnowledge,
  useFineTuneStatus,
  useIngestDocument,
  useIngestKCS,
  useIngestURL,
  useKnowledgeSources,
  useRefreshKnowledge,
  useTriggerFineTune,
} from "@/hooks/useBrainCore";

type UploadTab = "document" | "url";

const typeMap: Record<string, string> = {
  pdf: "pdf",
  txt: "txt",
  md: "markdown",
  markdown: "markdown",
  json: "json",
  yaml: "yaml",
  yml: "yaml",
  csv: "csv",
  kcs: "kcs",
  xlsx: "xlsx",
  xlsm: "xlsm",
};

export function AITrainingPanel() {
  const [tab, setTab] = useState<UploadTab>("document");
  const [dragOver, setDragOver] = useState(false);
  const [url, setUrl] = useState("");
  const [depth, setDepth] = useState(1);
  const fileRef = useRef<HTMLInputElement>(null);
  const push = useToasts((s) => s.push);

  const sources = useKnowledgeSources();
  const fineTune = useFineTuneStatus();
  const connectivity = useConnectivityStatus();
  const ingestDocument = useIngestDocument();
  const ingestURL = useIngestURL();
  const ingestKCS = useIngestKCS();
  const deleteKnowledge = useDeleteKnowledge();
  const refreshKnowledge = useRefreshKnowledge();
  const triggerFineTune = useTriggerFineTune();
  const urlDisabled = connectivity.data?.connected === false;

  const ingestFiles = async (files: FileList | null) => {
    const incoming = Array.from(files ?? []);
    for (const file of incoming) {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "txt";
      const source_type = typeMap[ext] ?? "txt";
      const content = ["pdf", "xlsx", "xlsm"].includes(source_type) ? await fileToBase64(file) : await file.text();
      ingestDocument.mutate({ source_name: file.name, source_type, content }, {
        onSuccess: () => push({ title: "Knowledge source ingested", body: file.name, tone: "ok" }),
        onError: (error) => push({ title: "Ingestion failed", body: error instanceof Error ? error.message : file.name, tone: "err" }),
      });
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    void ingestFiles(event.dataTransfer.files);
  };

  const ingestLink = () => {
    if (!url.trim() || urlDisabled) return;
    ingestURL.mutate({ url: url.trim(), depth, max_pages: 20 }, {
      onSuccess: () => {
        setUrl("");
        push({ title: "URL ingested", tone: "ok" });
      },
      onError: (error) => push({ title: "URL ingestion failed", body: error instanceof Error ? error.message : "Could not scrape URL.", tone: "err" }),
    });
  };

  const syncKCS = () => {
    if (urlDisabled) return;
    ingestKCS.mutate({ urls: url.trim() ? [url.trim()] : [], depth, max_pages_per_url: 20 }, {
      onSuccess: () => {
        setUrl("");
        push({ title: "KCS sync completed", tone: "ok" });
      },
      onError: (error) => push({ title: "KCS sync failed", body: error instanceof Error ? error.message : "Could not sync KCS.", tone: "err" }),
    });
  };

  const runFineTune = () => {
    triggerFineTune.mutate(undefined, {
      onSuccess: () => push({ title: "Fine-tune started", tone: "ok" }),
      onError: (error) => push({ title: "Fine-tune failed", body: error instanceof Error ? error.message : "Could not start fine-tune.", tone: "err" }),
    });
  };

  return (
    <div className="flex flex-col gap-4 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="panel-kicker">BrainCore · knowledge</div>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink-hi">Training & Knowledge</h1>
          <p className="mt-1 text-ink-muted">Upload operational knowledge, ingest documentation URLs, and train the local predictor.</p>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-sm" onClick={() => sources.refetch()}><I.refresh width={14} height={14} /> Refresh</button>
          <button className="btn btn-sm btn-primary" onClick={runFineTune} disabled={triggerFineTune.isPending || fineTune.data?.running}>
            <I.bolt width={14} height={14} /> {fineTune.data?.running ? "Training..." : "Run fine-tune"}
          </button>
        </div>
      </header>

      <AnimatePresence>
        {fineTune.data?.running && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="panel panel-b border-accent-sky" role="status" aria-live="polite">
            <div className="flex items-center gap-2 text-accent-sky"><I.refresh width={16} height={16} className="animate-spin" /> Fine-tuning is running on local accelerator resources.</div>
          </motion.div>
        )}
        {fineTune.data?.result && !fineTune.data.running && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="panel panel-b" role="status" aria-live="polite">
            <span className="chip info">last run</span>
            <span className="ml-2 text-sm text-ink-muted">{fineTune.data.result} {fineTune.data.entries_used ? `· ${fineTune.data.entries_used} entries` : ""}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <section className="panel panel-fx panel-fx-aurora panel-b xl:col-span-2">
          <div className="tabs mb-4">
            <button className="tab" aria-selected={tab === "document"} onClick={() => setTab("document")}>Documents</button>
            <button className="tab" aria-selected={tab === "url"} onClick={() => setTab("url")}>URL</button>
          </div>

          {tab === "document" ? (
            <div
              onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              onClick={() => fileRef.current?.click()}
              className={`rounded-3xl border border-dashed px-6 py-10 text-center cursor-pointer transition ${dragOver ? "bg-bg-glassHi" : "bg-bg-glass"}`}
              style={{ borderColor: dragOver ? "var(--sky)" : "var(--border)" }}
              aria-label="Upload documents to knowledge base"
            >
              <I.attach width={30} height={30} className="mx-auto text-accent-sky" />
              <div className="mt-3 font-semibold text-ink-hi">Drop files or browse</div>
              <div className="mt-1 text-xs text-ink-muted">PDF, Excel, TXT, KCS, JSON, YAML, CSV, Markdown</div>
              {ingestDocument.isPending && <div className="mt-4 text-xs text-accent-sky" aria-live="polite">Embedding and indexing...</div>}
              <input ref={fileRef} type="file" multiple className="hidden" accept=".pdf,.xlsx,.xlsm,.txt,.kcs,.json,.yaml,.yml,.csv,.md,.markdown" onChange={(event) => void ingestFiles(event.target.files)} />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {urlDisabled && (
                <div className="chip warn self-start" role="alert">Air-gapped mode · URL ingestion disabled</div>
              )}
              <label className="block">
                <span className="mb-1.5 block text-xs font-mono uppercase tracking-[.14em] text-ink-muted">URL to ingest</span>
                <input className="input" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://docs.example.com/runbook" disabled={urlDisabled} />
              </label>
              <label className="block">
                <div className="mb-2 flex justify-between text-sm text-ink-muted"><span>Link depth</span><span className="font-mono text-accent-sky">{depth}</span></div>
                <input aria-label="URL crawl depth" aria-valuetext={String(depth)} className="w-full accent-[var(--sky)]" type="range" min={0} max={3} step={1} value={depth} onChange={(event) => setDepth(Number.parseInt(event.target.value, 10))} disabled={urlDisabled} />
              </label>
              <button className="btn btn-primary" onClick={ingestLink} disabled={!url.trim() || ingestURL.isPending || urlDisabled} title={urlDisabled ? "Internet required for URL ingestion" : undefined}>
                <I.arrowRight width={14} height={14} /> {ingestURL.isPending ? "Ingesting..." : "Ingest URL"}
              </button>
              <button className="btn" onClick={syncKCS} disabled={ingestKCS.isPending || urlDisabled} title={urlDisabled ? "Internet required for KCS sync" : undefined}>
                <I.refresh width={14} height={14} /> {ingestKCS.isPending ? "Syncing..." : "Sync KCS"}
              </button>
            </div>
          )}
        </section>

        <section className="panel panel-fx panel-fx-aurora xl:col-span-3 overflow-hidden">
          <div className="panel-h">
            <div>
              <div className="panel-kicker">ChromaDB</div>
              <div className="panel-title">Knowledge sources</div>
            </div>
            <span className="chip info">{sources.data?.length ?? 0} sources</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-ink-muted border-b" style={{ borderColor: "var(--border)" }}>
                  <th className="px-4 py-3 font-mono text-[.68rem] uppercase tracking-[.14em]">Name</th>
                  <th className="px-4 py-3 font-mono text-[.68rem] uppercase tracking-[.14em]">Type</th>
                  <th className="px-4 py-3 font-mono text-[.68rem] uppercase tracking-[.14em]">Chunks</th>
                  <th className="px-4 py-3 font-mono text-[.68rem] uppercase tracking-[.14em]">Ingested</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {sources.isLoading && <tr><td className="px-4 py-8 text-center text-ink-muted" colSpan={5}>Loading knowledge...</td></tr>}
                {!sources.isLoading && (sources.data ?? []).length === 0 && <tr><td className="px-4 py-10 text-center text-ink-muted" colSpan={5}>No knowledge sources yet.</td></tr>}
                {(sources.data ?? []).map((source) => (
                  <tr key={source.id} className="border-b hover:bg-bg-glass transition" style={{ borderColor: "var(--hairline)" }}>
                    <td className="px-4 py-3 text-ink-hi max-w-[260px] truncate">{source.name}</td>
                    <td className="px-4 py-3"><span className="chip info">{source.source_type}</span></td>
                    <td className="px-4 py-3 font-mono text-ink-muted">{source.chunk_count.toLocaleString()}</td>
                    <td className="px-4 py-3 font-mono text-xs text-ink-muted">{source.ingested_at ? new Date(source.ingested_at).toLocaleDateString() : "-"}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={() => refreshKnowledge.mutate(source.id, {
                          onSuccess: () => push({ title: "Knowledge source refreshed", body: source.name, tone: "ok" }),
                          onError: (error) => push({ title: "Refresh failed", body: error instanceof Error ? error.message : source.name, tone: "err" }),
                        })}
                        aria-label={`Refresh ${source.name}`}
                        disabled={refreshKnowledge.isPending}
                      >
                        <I.refresh width={14} height={14} />
                      </button>
                      <button className="btn btn-sm btn-ghost" onClick={() => deleteKnowledge.mutate(source.id)} aria-label={`Delete ${source.name}`}>
                        <I.close width={14} height={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.onload = () => {
      const value = String(reader.result ?? "");
      resolve(value.includes(",") ? value.split(",")[1] ?? "" : value);
    };
    reader.readAsDataURL(file);
  });
}
