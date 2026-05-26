// AETHER v4 — MarkdownRenderer
//
// Best-in-class chat output rendering matching Claude / ChatGPT / Gemini:
//   • Clean type system (no garish color overrides on bold/italic)
//   • Code blocks: language label + window-chrome header + copy button +
//     syntax-highlighted body
//   • Inline code: indigo-tinted pill
//   • Lists: tight gap with marker color
//   • Tables: card-shell with sticky header style
//   • Blockquotes: indigo left rail
//   • Anchors: indigo underline-on-hover
//   • Heading scale: 18 / 16 / 14 / 13 / 12 (don't dominate body)

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";

function CodeBlock({
  inline, className, children, ...props
}: { inline?: boolean; className?: string; children?: React.ReactNode } & Record<string, unknown>) {
  const [copied, setCopied] = useState(false);
  const match = /language-(\w+)/.exec(className || "");
  const isCodeBlock = !inline && match;
  const langLabel = match?.[1]?.toLowerCase() ?? "code";
  const raw = String(children).replace(/\n$/, "");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(raw);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { /* ignore */ }
  };

  if (!isCodeBlock) {
    return <code className="md-inline-code">{children}</code>;
  }

  return (
    <figure className="md-code">
      <header className="md-code-head">
        <span className="md-code-lang">{langLabel}</span>
        <button type="button" onClick={handleCopy} className="md-code-copy" data-copied={copied || undefined}>
          {copied ? (
            <>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
              Copied
            </>
          ) : (
            <>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
              Copy
            </>
          )}
        </button>
      </header>
      <SyntaxHighlighter
        {...props}
        style={vscDarkPlus}
        language={langLabel}
        PreTag="div"
        customStyle={{
          margin: 0,
          padding: "14px 16px",
          background: "transparent",
          fontSize: "12.5px",
          lineHeight: "1.6",
        }}
        codeTagProps={{ style: { fontFamily: "var(--font-mono)" } }}
      >
        {raw}
      </SyntaxHighlighter>
    </figure>
  );
}

const components: Components = {
  // Code rendering (inline + block)
  code: CodeBlock as Components["code"],

  // Strip the default <pre> wrapper since we provide our own <figure>
  pre: ({ children }) => <>{children}</>,

  // Paragraphs / inline
  p: ({ children }) => <p className="md-p">{children}</p>,
  strong: ({ children }) => <strong className="md-strong">{children}</strong>,
  em: ({ children }) => <em className="md-em">{children}</em>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="md-link">{children}</a>
  ),

  // Headings — restrained scale
  h1: ({ children }) => <h1 className="md-h md-h1">{children}</h1>,
  h2: ({ children }) => <h2 className="md-h md-h2">{children}</h2>,
  h3: ({ children }) => <h3 className="md-h md-h3">{children}</h3>,
  h4: ({ children }) => <h4 className="md-h md-h4">{children}</h4>,

  // Lists
  ul: ({ children }) => <ul className="md-ul">{children}</ul>,
  ol: ({ children }) => <ol className="md-ol">{children}</ol>,
  li: ({ children }) => <li className="md-li">{children}</li>,

  // Quotes + dividers
  blockquote: ({ children }) => <blockquote className="md-quote">{children}</blockquote>,
  hr: () => <hr className="md-hr" />,

  // Tables (GFM)
  table: ({ children }) => (
    <div className="md-table-wrap">
      <table className="md-table">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="md-thead">{children}</thead>,
  tbody: ({ children }) => <tbody className="md-tbody">{children}</tbody>,
  tr:    ({ children }) => <tr className="md-tr">{children}</tr>,
  th:    ({ children }) => <th className="md-th">{children}</th>,
  td:    ({ children }) => <td className="md-td">{children}</td>,
};

export function MarkdownRenderer({ content }: { content: string }) {
  if (!content) return null;

  const detailsRegex = /<details>([\s\S]*?)<\/details>/i;
  const match = content.match(detailsRegex);

  if (match && match[1]) {
    const rawDetailsContent = match[1];
    const mainText = content.replace(detailsRegex, "").trim();

    const summaryRegex = /<summary>([\s\S]*?)<\/summary>/i;
    const summaryMatch = rawDetailsContent.match(summaryRegex);
    const summaryText = summaryMatch && summaryMatch[1] ? summaryMatch[1].trim() : "Swarm Agent Cognitive reasoning loop";
    let bodyText = summaryMatch ? rawDetailsContent.replace(summaryRegex, "").trim() : rawDetailsContent.trim();
    
    bodyText = bodyText.replace(/###/g, "").replace(/\*\*/g, "").trim();

    return (
      <div className="flex flex-col gap-3 md">
        {mainText && (
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
            {mainText}
          </ReactMarkdown>
        )}
        
        <div className="rounded-xl border bg-bg-card/45 p-3.5 mt-2 transition-all duration-300 hover:border-accent-sky/35" style={{ borderColor: "var(--border)" }}>
          <details className="group">
            <summary className="flex items-center justify-between cursor-pointer list-none font-semibold text-xs tracking-wider uppercase text-accent-sky font-mono select-none">
              <span className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-accent-sky animate-ping" />
                {summaryText}
              </span>
              <span className="transition-transform duration-300 group-open:rotate-180 text-ink-muted">
                ▼
              </span>
            </summary>
            
            <div className="mt-2.5 border-t pt-2.5 border-border/40 text-xs font-mono leading-relaxed text-ink-muted whitespace-pre-wrap max-h-[250px] overflow-auto scrollbar-thin">
              {bodyText}
            </div>
          </details>
        </div>
      </div>
    );
  }

  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
