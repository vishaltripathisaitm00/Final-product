// ui/aether/src/components/Workbench.tsx — INDRAJĀLA
//
// Claude-identical Artifacts splitscreen panel. Pixel-perfect reproduction of
// the Claude.ai code workspace: flat dark header, title + language badge,
// Copy (with dropdown chevron), checkmark, download, and close icons.
// Clean dark code body with line-numbered syntax highlighting.

import { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import { springs } from "@/lib/springs";
import type { InlineArtifact } from "@/lib/conversations";

// ── Inline SVG icons (matching Claude's exact icon set) ────────────────

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

// ── Component ──────────────────────────────────────────────────────────

interface Props {
  artifact: InlineArtifact;
  onClose: () => void;
}

export function Workbench({ artifact, onClose }: Props) {
  const [copied, setCopied] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Reset copy state when artifact changes
  useEffect(() => {
    setCopied(false);
  }, [artifact.id]);

  const langBadge = artifact.kind === "yaml" ? "YAML"
    : artifact.kind === "json" ? "JSON"
    : artifact.kind === "shell" ? "SH"
    : artifact.kind === "markdown" ? "MD"
    : "TXT";

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.body);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch { /* ignore */ }
  };

  const onDownload = () => {
    const ext = artifact.kind === "yaml" ? "yaml" : artifact.kind === "json" ? "json" : artifact.kind === "shell" ? "sh" : artifact.kind === "markdown" ? "md" : "txt";
    const blob = new Blob([artifact.body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${slug(artifact.title)}.${ext}`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 24 }}
      transition={springs.smooth}
      className="claude-artifact-panel"
    >
      {/* ── Header — flat, matches Claude exactly ── */}
      <header className="claude-artifact-header">
        <div className="claude-artifact-title-area">
          <span className="claude-artifact-name">{artifact.title}</span>
          <span className="claude-artifact-lang">{langBadge}</span>
        </div>

        <div className="claude-artifact-actions">
          {/* Copy button — prominent, with chevron like Claude */}
          <button
            className="claude-artifact-copy-btn"
            onClick={onCopy}
            data-copied={copied || undefined}
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
            <span>{copied ? "Copied" : "Copy"}</span>
            <ChevronDownIcon />
          </button>

          {/* Checkmark / tick */}
          <button className="claude-artifact-icon-btn" title="Mark as reviewed">
            <CheckIcon />
          </button>

          {/* Download */}
          <button className="claude-artifact-icon-btn" onClick={onDownload} title="Download file">
            <DownloadIcon />
          </button>

          {/* Close ✕ */}
          <button className="claude-artifact-icon-btn claude-artifact-close" onClick={onClose} title="Close panel">
            <CloseIcon />
          </button>
        </div>
      </header>

      {/* ── Code body — clean dark, line numbers, no glass ── */}
      <div ref={scrollRef} className="claude-artifact-body">
        <SyntaxHighlighter
          style={vscDarkPlus}
          language={artifact.language || "text"}
          showLineNumbers={true}
          lineNumberStyle={{
            color: "rgba(148, 163, 184, 0.35)",
            minWidth: "3em",
            paddingRight: "1em",
            textAlign: "right",
            userSelect: "none",
            fontSize: "13px",
          }}
          customStyle={{
            margin: 0,
            padding: "16px 0 16px 8px",
            background: "transparent",
            fontSize: "13px",
            lineHeight: "1.65",
            fontFamily: "'Fira Code', 'JetBrains Mono', 'Cascadia Code', var(--font-mono), monospace",
          }}
        >
          {artifact.body}
        </SyntaxHighlighter>
      </div>
    </motion.div>
  );
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "artifact";
}
