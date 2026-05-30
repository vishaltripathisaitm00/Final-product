"use client";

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
    <div className={cn("narada-prose", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={{
          /* ── Headings — clear visual hierarchy ── */
          h1: ({ children }) => (
            <h1 className="text-xl font-semibold tracking-tight text-foreground mt-6 mb-3 pb-2 border-b border-border/50 first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-base font-semibold tracking-tight text-foreground mt-5 mb-2 first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm font-semibold text-foreground/90 mt-4 mb-1.5 flex items-center gap-2 before:content-[''] before:block before:w-1 before:h-3 before:rounded-full before:bg-primary/60 first:mt-0">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-sm font-medium text-foreground/80 mt-3 mb-1 uppercase tracking-wider text-xs first:mt-0">
              {children}
            </h4>
          ),
          /* ── Body ── */
          p: ({ children }) => (
            <p className="text-sm leading-[1.75] text-foreground/85 my-2.5 first:mt-0 last:mb-0">
              {children}
            </p>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold text-foreground">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="italic text-foreground/80">{children}</em>
          ),
          /* ── Lists ── */
          ul: ({ children }) => (
            <ul className="my-2.5 space-y-1 text-sm text-foreground/85">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2.5 space-y-1 text-sm text-foreground/85 list-decimal list-inside">{children}</ol>
          ),
          li: ({ children }) => (
            <li className="flex items-start gap-2 leading-relaxed">
              <span className="mt-[6px] size-1.5 rounded-full bg-primary/50 shrink-0" />
              <span className="flex-1">{children}</span>
            </li>
          ),
          /* ── Links ── */
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer noopener"
              className="text-primary font-medium underline underline-offset-4 decoration-primary/40 hover:decoration-primary transition-colors"
            >
              {children}
            </a>
          ),
          /* ── Blockquote ── */
          blockquote: ({ children }) => (
            <blockquote className="my-3 border-l-2 border-primary/50 bg-muted/20 pl-4 pr-3 py-2.5 rounded-r-lg">
              <div className="text-sm text-foreground/70 italic">{children}</div>
            </blockquote>
          ),
          /* ── HR ── */
          hr: () => <hr className="my-4 border-border/40" />,
          /* ── Table ── */
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-xl border border-border/50">
              <table className="w-full text-xs">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-muted/40 border-b border-border/50">{children}</thead>
          ),
          th: ({ children }) => (
            <th className="px-3 py-2 text-left font-medium text-foreground/70 uppercase tracking-wider text-[10px]">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 text-foreground/80 border-b border-border/30 last:border-0">
              {children}
            </td>
          ),
          /* ── Code ── */
          code: CodeBlock,
          pre: ({ children }) => <>{children}</>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

/* ── Code block — Apple terminal style ── */
function CodeBlock(props: React.HTMLAttributes<HTMLElement> & { className?: string }) {
  const { className, children } = props;
  const match = /language-(\w+)/.exec(className ?? "");
  const isInline = !match;

  if (isInline) {
    return (
      <code className="rounded-md bg-muted/60 px-1.5 py-0.5 text-[0.82em] font-mono text-foreground/90 border border-border/30">
        {children}
      </code>
    );
  }

  const language = match[1];
  const codeText = String(children).replace(/\n$/, "");
  return <AppleTerminal language={language} code={codeText} className={className} />;
}

function AppleTerminal({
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
    <div className="my-3 rounded-xl overflow-hidden border border-white/8 shadow-lg" style={{ background: "#161618" }}>
      {/* Title bar — Apple style */}
      <div className="flex items-center px-3.5 py-2.5 border-b border-white/8" style={{ background: "#1e1e20" }}>
        {/* Traffic lights */}
        <div className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: "#ff5f57" }} />
          <span className="size-2.5 rounded-full" style={{ background: "#febc2e" }} />
          <span className="size-2.5 rounded-full" style={{ background: "#28c840" }} />
        </div>
        {/* Language label — centered */}
        <span className="flex-1 text-center text-[10px] font-mono tracking-widest uppercase" style={{ color: "#86868b" }}>
          {language || "code"}
        </span>
        {/* Copy button */}
        <button
          type="button"
          onClick={copy}
          disabled={copyState !== "idle"}
          className="flex items-center gap-1 text-[10px] font-mono transition-colors disabled:opacity-50"
          style={{ color: copyState === "error" ? "#ff5f57" : copyState === "copied" ? "#28c840" : "#86868b" }}
          aria-label="Copy code"
        >
          {copyState === "copied" ? (
            <><Check className="size-3" /> copied</>
          ) : copyState === "error" ? (
            <><Copy className="size-3" /> failed</>
          ) : (
            <><Copy className="size-3" /> copy</>
          )}
        </button>
      </div>
      {/* Code body */}
      <pre className="px-4 py-3.5 overflow-x-auto text-[12px] leading-relaxed" style={{ background: "#161618" }}>
        <code className={cn("hljs", className)} style={{ background: "transparent" }}>
          {code}
        </code>
      </pre>
    </div>
  );
}
