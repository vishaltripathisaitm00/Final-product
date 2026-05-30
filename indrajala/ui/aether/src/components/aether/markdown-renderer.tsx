"use client";

/* Claude/ChatGPT-grade markdown renderer.
   - GFM tables, task lists, strike-through
   - Syntax-highlighted code blocks with copy + language label
   - Inline code styling
   - Anchored links, scoped images
   - Blockquotes, lists, headings — all optically tuned. */

import * as React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { Check, Copy } from "lucide-react";
import "highlight.js/styles/github-dark.css";
import { cn } from "@/lib/utils";

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

export function MarkdownRenderer({ content, className }: MarkdownRendererProps) {
  return (
    <div
      className={cn(
        "prose prose-sm dark:prose-invert max-w-none",
        "prose-p:my-2.5 prose-p:leading-relaxed",
        "prose-headings:mt-5 prose-headings:mb-2 prose-headings:tracking-tight prose-headings:font-semibold",
        "prose-h1:text-xl prose-h2:text-lg prose-h3:text-base prose-h4:text-sm",
        "prose-strong:font-semibold prose-strong:text-foreground",
        "prose-em:text-foreground/90",
        "prose-a:text-primary prose-a:font-medium prose-a:underline-offset-4 hover:prose-a:underline prose-a:no-underline",
        "prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5 prose-li:marker:text-muted-foreground",
        "prose-blockquote:border-l-2 prose-blockquote:border-primary/50 prose-blockquote:bg-muted/30 prose-blockquote:px-3 prose-blockquote:py-1 prose-blockquote:not-italic prose-blockquote:rounded-r-md",
        "prose-hr:border-border",
        "prose-table:border prose-table:rounded-lg prose-table:overflow-hidden prose-table:my-3",
        "prose-th:bg-muted/50 prose-th:font-medium prose-th:text-xs prose-th:uppercase prose-th:tracking-wider prose-th:py-1.5 prose-th:px-2.5 prose-th:border-b",
        "prose-td:py-1.5 prose-td:px-2.5 prose-td:text-xs prose-td:border-b prose-td:border-border/40",
        className
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          code: CodeBlock,
          pre: ({ children }) => <>{children}</>,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

/* ── Code block with copy button + language tag ─────────────── */
function CodeBlock(props: React.HTMLAttributes<HTMLElement> & { className?: string }) {
  const { className, children, ...rest } = props;
  const match = /language-(\w+)/.exec(className ?? "");
  const isInline = !match;

  if (isInline) {
    return (
      <code
        className="rounded-md bg-muted px-1.5 py-0.5 text-[0.85em] font-mono border border-border/40"
        {...rest}
      >
        {children}
      </code>
    );
  }

  const language = match[1];
  const codeText = String(children).replace(/\n$/, "");

  return (
    <CopyableCodeBlock language={language} code={codeText} className={className} />
  );
}

function CopyableCodeBlock({
  language,
  code,
  className,
}: {
  language: string;
  code: string;
  className?: string;
}) {
  const [copyState, setCopyState] = React.useState<"idle" | "copied" | "error">("idle");
  const copy = () => {
    if (copyState !== "idle") return;
    navigator.clipboard.writeText(code).then(
      () => { setCopyState("copied"); setTimeout(() => setCopyState("idle"), 1600); },
      () => { setCopyState("error"); setTimeout(() => setCopyState("idle"), 2000); },
    );
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border bg-[#0d1117]">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/10 bg-white/5">
        <span className="text-[10px] uppercase tracking-[0.18em] font-mono text-white/60">
          {language || "code"}
        </span>
        <button
          onClick={copy}
          disabled={copyState !== "idle"}
          className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-mono text-white/60 hover:text-white transition-colors disabled:opacity-60"
          aria-label="Copy code"
        >
          {copyState === "copied" ? (
            <>
              <Check className="size-3" />
              Copied
            </>
          ) : copyState === "error" ? (
            <>
              <Copy className="size-3" />
              Failed
            </>
          ) : (
            <>
              <Copy className="size-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="px-4 py-3 overflow-x-auto text-xs leading-relaxed">
        <code className={cn("hljs", className)}>{code}</code>
      </pre>
    </div>
  );
}
