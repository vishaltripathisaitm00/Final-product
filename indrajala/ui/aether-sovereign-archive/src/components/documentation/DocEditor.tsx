import { useState, useCallback } from "react";
import { I } from "@/lib/icons";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { useToasts } from "@/lib/store";

const DEFAULT_MARKDOWN = `# Document Title

Write your Markdown content here. The preview will update in real time.

## Features
- **Bold**, *italic*, ~~strikethrough~~
- Code blocks with syntax highlighting
- Tables, lists, blockquotes
- Mermaid diagram blocks

## Example Table

| Service | Status | Latency |
|---------|--------|---------|
| auth    | ✅ Up  | 24ms    |
| api     | ✅ Up  | 45ms    |

\`\`\`yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: example
spec:
  replicas: 3
\`\`\`
`;

/**
 * DocEditor — Split-pane Markdown editor with live preview.
 * Left pane: raw markdown textarea. Right pane: rendered preview.
 */
export function DocEditor() {
  const push = useToasts((s) => s.push);
  const [content, setContent] = useState(DEFAULT_MARKDOWN);

  const insertAtCursor = useCallback(
    (prefix: string, suffix: string = "") => {
      setContent((prev) => prev + prefix + suffix);
    },
    []
  );

  const handleExport = (format: string) => {
    push({
      title: "Export initiated",
      body: `Exporting document as ${format}...`,
      tone: "ok",
    });
  };

  const handleSendToOracle = () => {
    push({
      title: "Sent to Oracle",
      body: "Document context loaded into Oracle sidebar.",
      tone: "ok",
    });
  };

  return (
    <div className="panel panel-b flex flex-col h-full min-h-[500px]">
      {/* Toolbar */}
      <div
        className="flex items-center gap-1 px-3 py-2 border-b flex-wrap"
        style={{ borderColor: "var(--border)" }}
      >
        <span className="panel-kicker mr-3">MARKDOWN EDITOR</span>
        <button className="btn btn-xs btn-ghost" onClick={() => insertAtCursor("**", "**")} title="Bold">
          <strong>B</strong>
        </button>
        <button className="btn btn-xs btn-ghost" onClick={() => insertAtCursor("*", "*")} title="Italic">
          <em>I</em>
        </button>
        <button className="btn btn-xs btn-ghost" onClick={() => insertAtCursor("\n## ")} title="Heading">
          H2
        </button>
        <button className="btn btn-xs btn-ghost" onClick={() => insertAtCursor("\n- ")} title="List">
          List
        </button>
        <button className="btn btn-xs btn-ghost" onClick={() => insertAtCursor("\n```\n", "\n```")} title="Code Block">
          {"</>"}
        </button>
        <button className="btn btn-xs btn-ghost" onClick={() => insertAtCursor("\n| Col | Col |\n|-----|-----|\n| val | val |\n")} title="Table">
          Table
        </button>

        <div className="flex-1" />

        <button className="btn btn-xs" onClick={() => handleExport("PDF")}>
          PDF
        </button>
        <button className="btn btn-xs" onClick={() => handleExport("DOCX")}>
          DOCX
        </button>
        <button className="btn btn-xs" onClick={() => handleExport("HTML")}>
          HTML
        </button>
        <button className="btn btn-xs btn-primary" onClick={handleSendToOracle}>
          <I.oracle width={12} height={12} /> Send to Oracle
        </button>
      </div>

      {/* Split pane */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-2 min-h-0">
        {/* Editor */}
        <div className="border-r flex flex-col" style={{ borderColor: "var(--border)" }}>
          <div className="px-3 py-1.5 text-[9px] font-mono text-ink-muted uppercase tracking-widest border-b" style={{ borderColor: "var(--border)" }}>
            Source
          </div>
          <textarea
            className="flex-1 w-full resize-none bg-transparent p-4 text-sm font-mono text-ink leading-relaxed outline-none"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            spellCheck={false}
          />
        </div>

        {/* Preview */}
        <div className="flex flex-col overflow-hidden">
          <div className="px-3 py-1.5 text-[9px] font-mono text-ink-muted uppercase tracking-widest border-b" style={{ borderColor: "var(--border)" }}>
            Preview
          </div>
          <div className="flex-1 overflow-y-auto p-4 prose prose-invert max-w-none text-sm">
            <MarkdownRenderer content={content} />
          </div>
        </div>
      </div>
    </div>
  );
}
