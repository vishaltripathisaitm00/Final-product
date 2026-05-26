// AETHER — Documentation Engine view.
//
// Hosts the upload→regenerate flow, template generator, markdown editor,
// C4 diagram generator, and a history of generated documents.
// Surfaced as the "Doc Engine" tab of the Governance Space.

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { listGeneratedDocs, downloadGeneratedDoc, type DocHistoryRow, type GeneratedDocRef } from "@/lib/api";
import { UploadRegenerator } from "@/components/documentation/UploadRegenerator";
import { DocGenerator } from "@/components/documentation/DocGenerator";
import { DocEditor } from "@/components/documentation/DocEditor";
import { ArchDocGenerator } from "@/components/documentation/ArchDocGenerator";
import { Badge, Card, EmptyState, PageHeader, Skeleton, cn } from "@/components/ui";

function sizeLabel(bytes: number | undefined): string {
  if (!bytes) return "—";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type TabType = "upload" | "template" | "editor" | "c4";

export function Documents() {
  const [tab, setTab] = useState<TabType>("upload");

  const history = useQuery({
    queryKey: ["doc-history"],
    queryFn: listGeneratedDocs,
    refetchInterval: 30_000,
  });

  const rows: DocHistoryRow[] = Array.isArray(history.data) ? history.data : [];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Documentation Engine"
        subtitle="Generate, edit, and audit system blueprints, C4 architecture models, and runbooks."
      />

      {/* Segmented Control Navigation */}
      <nav
        className="flex flex-wrap items-center gap-1 self-start rounded-2xl border border-line bg-bg-raised/60 p-1 backdrop-blur-xl animate-view-in"
        aria-label="Documentation sections"
      >
        <button
          type="button"
          onClick={() => setTab("upload")}
          aria-current={tab === "upload" ? "page" : undefined}
          className={cn(
            "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-micro cursor-pointer",
            tab === "upload"
              ? "bg-accent-sky/15 text-accent-sky font-bold"
              : "text-ink-muted hover:bg-bg-glass hover:text-ink-hi"
          )}
        >
          Upload & Regenerate
        </button>
        <button
          type="button"
          onClick={() => setTab("template")}
          aria-current={tab === "template" ? "page" : undefined}
          className={cn(
            "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-micro cursor-pointer",
            tab === "template"
              ? "bg-accent-sky/15 text-accent-sky font-bold"
              : "text-ink-muted hover:bg-bg-glass hover:text-ink-hi"
          )}
        >
          Template Generator
        </button>
        <button
          type="button"
          onClick={() => setTab("editor")}
          aria-current={tab === "editor" ? "page" : undefined}
          className={cn(
            "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-micro cursor-pointer",
            tab === "editor"
              ? "bg-accent-sky/15 text-accent-sky font-bold"
              : "text-ink-muted hover:bg-bg-glass hover:text-ink-hi"
          )}
        >
          Markdown Editor
        </button>
        <button
          type="button"
          onClick={() => setTab("c4")}
          aria-current={tab === "c4" ? "page" : undefined}
          className={cn(
            "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-micro cursor-pointer",
            tab === "c4"
              ? "bg-accent-sky/15 text-accent-sky font-bold"
              : "text-ink-muted hover:bg-bg-glass hover:text-ink-hi"
          )}
        >
          C4 Diagrams
        </button>
      </nav>

      {/* Main tab content */}
      <div className="mt-2 flex flex-col gap-5">
        {tab === "upload" && (
          <>
            <UploadRegenerator />
            <Card className="flex flex-col">
              <div className="flex items-center justify-between border-b border-line-hair px-4 py-3">
                <h3 className="font-display text-sm font-semibold text-ink-hi">Recent documents</h3>
                {rows.length > 0 && <Badge>{rows.length}</Badge>}
              </div>
              <div className="p-4">
                {history.isLoading ? (
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-9 w-2/3" />
                  </div>
                ) : history.isError ? (
                  <p className="text-xs text-accent-rose">
                    Could not load document history — is the backend running?
                  </p>
                ) : rows.length === 0 ? (
                  <EmptyState
                    title="No documents yet"
                    detail="Regenerate an uploaded document above, or ask the Oracle to generate one."
                  />
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {rows.map((row) => {
                      const handleDownload = async () => {
                        const ref: GeneratedDocRef = {
                          id: row.id,
                          title: row.title,
                          filename: `${row.title}.${row.format.toLowerCase()}`,
                          format: row.format,
                          mime: row.format.toLowerCase() === "pdf" ? "application/pdf" : "text/plain",
                          size_bytes: row.size_bytes,
                          download_url: `/api/v1/docs/${row.id}/download`,
                        };
                        try {
                          await downloadGeneratedDoc(ref);
                        } catch (err) {
                          alert(err instanceof Error ? err.message : String(err));
                        }
                      };

                      return (
                        <li
                          key={row.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-line-hair bg-bg-deep/30 px-3 py-2 hover:border-line-accent transition-colors duration-150"
                        >
                          <span className="truncate font-display text-sm text-ink-hi">
                            {row.title || "Untitled"}
                          </span>
                          <span className="flex shrink-0 items-center gap-3 text-xs text-ink-muted">
                            {sizeLabel(row.size_bytes)}
                            <Badge tone="sky">{row.format || "—"}</Badge>
                            <button
                              type="button"
                              onClick={handleDownload}
                              title={`Download ${row.title}`}
                              className="p-1 rounded hover:bg-bg-glass text-ink-muted hover:text-accent-sky transition-colors cursor-pointer"
                            >
                              <svg
                                className="w-4 h-4"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                                strokeWidth="2"
                              >
                                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                              </svg>
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </Card>
          </>
        )}

        {tab === "template" && <DocGenerator />}

        {tab === "editor" && <DocEditor />}

        {tab === "c4" && <ArchDocGenerator />}
      </div>
    </div>
  );
}
