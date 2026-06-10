"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeHighlight from "rehype-highlight";
import rehypeKatex from "rehype-katex";
import { Check, Copy, Download, Maximize2, X } from "lucide-react";
import "highlight.js/styles/github-dark.css";
import "katex/dist/katex.min.css";
import { cn } from "@/lib/utils";
import { ArchDiagram } from "./arch-renderer";

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

// Strip the model's internal <think>…</think> scratchpad from the visible
// answer (it's shown separately in the collapsible reasoning panel). Also
// removes orphan tags that appear mid-stream so the output never flashes raw.
function stripThink(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<\/?think>/gi, "")
    .replace(/^\s*\n+/, "");
}

export function MarkdownRenderer({ content, className }: MarkdownRendererProps) {
  const clean = stripThink(content);
  return (
    <div className={cn("narada-prose", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          rehypeKatex,
          [rehypeHighlight, { detect: true, ignoreMissing: true }],
        ]}
        // Default urlTransform strips data: URLs — which neuters our generated
        // images (data:image/svg+xml, data:image/png). Allow safe data:image
        // URLs and the normal web protocols; still block javascript: etc.
        urlTransform={(url) => {
          if (/^data:image\//i.test(url)) return url;
          if (/^(https?:|mailto:|tel:|\/|#|\.)/i.test(url)) return url;
          return "";
        }}
        components={{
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
          a: ({ href, children }) => (
            <a
              href={href}
              target={href?.startsWith("/") ? undefined : "_blank"}
              rel="noreferrer noopener"
              className="text-primary font-medium underline underline-offset-4 decoration-primary/40 hover:decoration-primary transition-colors"
            >
              {children}
            </a>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-3 border-l-2 border-primary/50 bg-muted/20 pl-4 pr-3 py-2.5 rounded-r-lg">
              <div className="text-sm text-foreground/70 italic">{children}</div>
            </blockquote>
          ),
          hr: () => <hr className="my-4 border-border/40" />,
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
          code: CodeBlock,
          pre: ({ children }) => <>{children}</>,
          img: SafeImage,
        }}
      >
        {clean}
      </ReactMarkdown>
    </div>
  );
}

/* ── Safe image renderer ──
 * The default ReactMarkdown <img> has no error handling, so a broken URL,
 * a rate-limited provider (Pollinations 429), or an oversized data-URL can
 * crash the render tree. This renders defensively: lazy-loads, constrains
 * size, shows a graceful fallback on error, and opens full-size on click. */
function SafeImage(props: React.ImgHTMLAttributes<HTMLImageElement>) {
  const [errored, setErrored] = React.useState(false);
  const [fullscreen, setFullscreen] = React.useState(false);
  const src = typeof props.src === "string" ? props.src : "";
  const alt = typeof props.alt === "string" ? props.alt : "image";

  if (!src) {
    return <span className="text-[11px] font-mono text-muted-foreground/50">[image: no source]</span>;
  }

  if (errored) {
    return (
      <span className="inline-flex items-center gap-1.5 my-2 px-3 py-2 rounded-lg border border-border/40 bg-muted/20 text-[11px] font-mono text-muted-foreground/70">
        🖼️ Couldn&apos;t load image{alt && alt !== "image" ? ` · ${alt}` : ""}
        {src.startsWith("http") && (
          <a href={src} target="_blank" rel="noreferrer noopener" className="text-primary underline underline-offset-2">open source</a>
        )}
      </span>
    );
  }

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setErrored(true)}
        onClick={() => setFullscreen(true)}
        className="my-3 rounded-xl border border-border/40 shadow-lg max-w-full h-auto cursor-zoom-in inline-block"
        style={{ maxHeight: 520, objectFit: "contain" }}
      />
      {/* Fullscreen overlay is portaled to <body> — markdown wraps images in a
          <p>, and a block <div> inside <p> is invalid HTML (hydration error). */}
      {fullscreen && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/92 backdrop-blur-sm cursor-zoom-out p-4"
          onClick={() => setFullscreen(false)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={alt} className="max-w-[95vw] max-h-[95vh] rounded-xl shadow-2xl" onError={() => setErrored(true)} />
        </div>,
        document.body,
      )}
    </>
  );
}

/* ── XSS-safe SVG sanitizer ── */
function sanitizeSvg(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\s(on\w+)\s*=/gi, " data-removed=")
    .replace(/href\s*=\s*["']?\s*javascript:/gi, 'href="javascript:void(0)"')
    .replace(/xlink:href\s*=\s*["']?\s*javascript:/gi, 'xlink:href=""')
    .trim();
}

/* ── Mermaid syntax auto-fixer ── */
function fixMermaidSyntax(code: string): string {
  return code
    .replace(/-->\|([^|]*)\|>/g, "-->|$1|")      // -->|text|> → -->|text|
    .replace(/==>\|([^|]*)\|>/g, "==>|$1|")      // ==>|text|> → ==>|text|
    .replace(/\.->\|([^|]*)\|>/g, ".->|$1|")     // .->|text|> → .->|text|
    .replace(/~~~([^~]+)~~~/g, "[[[$1]]]")        // triple tilde → cylinder notation
    .replace(/\bgraph\b(?!\s+(TD|LR|RL|BT|TB))/g, "graph TD") // bare `graph` → graph TD
    .trim();
}

/* ── Recursively extract raw text from React children (rehype-highlight wraps content in spans) ── */
function extractText(node: React.ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string") return node;
  if (typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (React.isValidElement(node)) {
    const props = node.props as { children?: React.ReactNode };
    return extractText(props.children);
  }
  return "";
}

/* ── Code block router ── */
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
  const codeText = extractText(children).replace(/\n$/, "");

  if (language === "svg") return <SvgRenderer svgCode={codeText} />;
  if (language === "mermaid" || language === "mmd") return <MermaidDiagram code={codeText} />;
  if (language === "arch" || language === "architecture" || language === "diagram") return <ArchDiagram dsl={codeText} />;

  return <AppleTerminal language={language} code={codeText} className={className} />;
}

/* ── SVG inline renderer ── */
function SvgRenderer({ svgCode }: { svgCode: string }) {
  const [copied, setCopied] = React.useState(false);
  const [fullscreen, setFullscreen] = React.useState(false);

  const sanitized = React.useMemo(() => sanitizeSvg(svgCode), [svgCode]);

  const copy = () => {
    navigator.clipboard.writeText(svgCode).then(
      () => { setCopied(true); setTimeout(() => setCopied(false), 1600); },
      () => {},
    );
  };

  const download = () => {
    const blob = new Blob([svgCode], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "narada-output.svg";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      <div className="my-3 rounded-xl overflow-hidden border border-white/8 shadow-xl" style={{ background: "#0d0d10" }}>
        {/* Header bar */}
        <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/8" style={{ background: "#1a1a1e" }}>
          <div className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-emerald-400/70" />
            <span className="text-[10px] font-mono tracking-widest uppercase" style={{ color: "#86868b" }}>SVG · Live Preview</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setFullscreen(true)}
              className="flex items-center gap-1 text-[10px] font-mono transition-colors hover:opacity-80" style={{ color: "#86868b" }}>
              <Maximize2 className="size-3" />
            </button>
            <button type="button" onClick={download}
              className="flex items-center gap-1 text-[10px] font-mono transition-colors hover:opacity-80" style={{ color: "#86868b" }}>
              <Download className="size-3" />
            </button>
            <button type="button" onClick={copy}
              className="flex items-center gap-1 text-[10px] font-mono transition-colors"
              style={{ color: copied ? "#28c840" : "#86868b" }}>
              {copied ? <><Check className="size-3" /> copied</> : <><Copy className="size-3" /> copy</>}
            </button>
          </div>
        </div>
        {/* Inline SVG render — animations play, gradients work */}
        <div
          className="flex items-center justify-center p-6 overflow-auto [&_svg]:max-w-full [&_svg]:h-auto"
          style={{ background: "#0d0d10", minHeight: 120, maxHeight: 540 }}
          dangerouslySetInnerHTML={{ __html: sanitized }}
        />
      </div>

      {/* Fullscreen overlay */}
      {fullscreen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/92 backdrop-blur-sm cursor-zoom-out"
          onClick={() => setFullscreen(false)}
        >
          <button
            type="button"
            onClick={() => setFullscreen(false)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
            style={{ color: "#86868b" }}
          >
            <X className="size-4" />
          </button>
          <div
            className="max-w-[95vw] max-h-[95vh] overflow-auto rounded-xl shadow-2xl [&_svg]:max-w-full [&_svg]:max-h-[90vh]"
            dangerouslySetInnerHTML={{ __html: sanitized }}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}

/* ── Mermaid diagram renderer ── */
function MermaidDiagram({ code }: { code: string }) {
  const [svg, setSvg] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [fullscreen, setFullscreen] = React.useState(false);
  const idRef = React.useRef(`mmd-${Math.random().toString(36).slice(2, 9)}`);
  const fixedCode = React.useMemo(() => fixMermaidSyntax(code), [code]);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    setError(null);
    setSvg(null);

    const render = async () => {
      try {
        const { default: mermaid } = await import("mermaid");
        if (cancelled) return;

        // Register icon packs for architecture-beta diagrams (logos: aws, gcp, azure; fa: solid icons)
        const mermaidWithIcons = mermaid as unknown as {
          registerIconPacks?: (packs: Array<{ name: string; loader: () => Promise<unknown> }>) => void;
        };
        if (mermaidWithIcons.registerIconPacks && !(window as unknown as { __mermaidIconsRegistered?: boolean }).__mermaidIconsRegistered) {
          try {
            mermaidWithIcons.registerIconPacks([
              { name: "logos", loader: () => fetch("https://unpkg.com/@iconify-json/logos@1/icons.json").then((r) => r.json()).catch(() => ({ icons: {} })) },
              { name: "fa", loader: () => fetch("https://unpkg.com/@iconify-json/fa6-solid@1/icons.json").then((r) => r.json()).catch(() => ({ icons: {} })) },
              { name: "mdi", loader: () => fetch("https://unpkg.com/@iconify-json/mdi@1/icons.json").then((r) => r.json()).catch(() => ({ icons: {} })) },
            ]);
            (window as unknown as { __mermaidIconsRegistered?: boolean }).__mermaidIconsRegistered = true;
          } catch {
            // icons optional — diagrams still render without them
          }
        }

        mermaid.initialize({
          startOnLoad: false,
          theme: "dark",
          suppressErrorRendering: true,
          themeVariables: {
            darkMode: true,
            background: "#0d0d10",
            primaryColor: "#6366f1",
            primaryTextColor: "#e2e8f0",
            primaryBorderColor: "#4f46e5",
            lineColor: "#64748b",
            secondaryColor: "#1e1e2e",
            tertiaryColor: "#1a1a2e",
            fontSize: "14px",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
            edgeLabelBackground: "#1a1a2e",
            clusterBkg: "#1a1a2e",
            clusterBorder: "#4f46e5",
            titleColor: "#e2e8f0",
            nodeTextColor: "#e2e8f0",
          },
          flowchart: { htmlLabels: true, curve: "basis" },
          sequence: { actorMargin: 60, messageMargin: 35, useMaxWidth: true },
          securityLevel: "loose",
        });

        const { svg: rendered } = await mermaid.render(idRef.current, fixedCode);
        if (!cancelled) setSvg(rendered);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    };

    render();
    return () => { cancelled = true; };
  }, [fixedCode]);

  const copy = () => {
    navigator.clipboard.writeText(code).then(
      () => { setCopied(true); setTimeout(() => setCopied(false), 1600); },
      () => {},
    );
  };

  const download = () => {
    if (!svg) return;
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "narada-diagram.svg";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (error) {
    return <AppleTerminal language="mermaid" code={code} className="language-mermaid" />;
  }

  return (
    <>
      <div className="my-3 rounded-xl overflow-hidden border border-white/8 shadow-xl" style={{ background: "#0d0d10" }}>
        <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/8" style={{ background: "#1a1a1e" }}>
          <div className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-secondary/70" />
            <span className="text-[10px] font-mono tracking-widest uppercase" style={{ color: "#86868b" }}>Diagram · Mermaid</span>
          </div>
          <div className="flex items-center gap-2">
            {svg && (
              <>
                <button type="button" onClick={() => setFullscreen(true)}
                  className="text-[10px] font-mono flex items-center gap-1 hover:opacity-80" style={{ color: "#86868b" }}>
                  <Maximize2 className="size-3" />
                </button>
                <button type="button" onClick={download}
                  className="text-[10px] font-mono flex items-center gap-1 hover:opacity-80" style={{ color: "#86868b" }}>
                  <Download className="size-3" />
                </button>
              </>
            )}
            <button type="button" onClick={copy}
              className="text-[10px] font-mono flex items-center gap-1"
              style={{ color: copied ? "#28c840" : "#86868b" }}>
              {copied ? <><Check className="size-3" /> copied</> : <><Copy className="size-3" /> copy</>}
            </button>
          </div>
        </div>
        <div className="flex items-center justify-center p-6 min-h-[120px]" style={{ background: "#0d0d10" }}>
          {!svg ? (
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground/50 font-mono">
              <span className="size-1.5 rounded-full bg-secondary animate-pulse" />
              Rendering diagram…
            </div>
          ) : (
            <div
              className="w-full overflow-auto [&_svg]:max-w-full [&_text]:fill-slate-300 [&_.label]:fill-slate-300 [&_.edgeLabel]:text-slate-300"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          )}
        </div>
      </div>

      {fullscreen && svg && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/92 backdrop-blur-sm cursor-zoom-out"
          onClick={() => setFullscreen(false)}
        >
          <button
            type="button"
            onClick={() => setFullscreen(false)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
            style={{ color: "#86868b" }}
          >
            <X className="size-4" />
          </button>
          <div
            className="max-w-[95vw] max-h-[95vh] overflow-auto rounded-xl shadow-2xl p-4 [&_svg]:max-w-full [&_svg]:max-h-[90vh]"
            style={{ background: "#0d0d10" }}
            dangerouslySetInnerHTML={{ __html: svg }}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}

/* ── Apple Terminal code block ── */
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
      <div className="flex items-center px-3.5 py-2.5 border-b border-white/8" style={{ background: "#1e1e20" }}>
        <div className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: "#ff5f57" }} />
          <span className="size-2.5 rounded-full" style={{ background: "#febc2e" }} />
          <span className="size-2.5 rounded-full" style={{ background: "#28c840" }} />
        </div>
        <span className="flex-1 text-center text-[10px] font-mono tracking-widest uppercase" style={{ color: "#86868b" }}>
          {language || "code"}
        </span>
        <button
          type="button"
          onClick={copy}
          disabled={copyState !== "idle"}
          className="flex items-center gap-1 text-[10px] font-mono transition-colors disabled:opacity-50"
          style={{ color: copyState === "error" ? "#ff5f57" : copyState === "copied" ? "#28c840" : "#86868b" }}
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
      <pre className="px-4 py-3.5 overflow-x-auto text-[12px] leading-relaxed" style={{ background: "#161618" }}>
        <code className={cn("hljs", className)} style={{ background: "transparent" }}>
          {code}
        </code>
      </pre>
    </div>
  );
}
