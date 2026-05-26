import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";

interface MarkdownTextProps {
  content: string;
}

export function MarkdownText({ content }: MarkdownTextProps) {
  return (
    <div className="prose prose-invert max-w-none text-xs md:text-sm font-sans space-y-2">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ node, className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || "");
            const language = match ? match[1] : "";
            const isInline = !match;

            if (isInline) {
              return (
                <code
                  className="bg-[rgba(255,255,255,0.06)] border border-[rgba(255,255,255,0.1)] rounded px-1.5 py-0.5 font-mono text-zinc-300 text-xs"
                  {...props}
                >
                  {children}
                </code>
              );
            }

            return (
              <div className="relative group rounded-lg overflow-hidden my-3 border border-[rgba(0,245,255,0.15)] bg-[rgba(10,14,23,0.9)]">
                {/* Header bar */}
                <div className="flex items-center justify-between px-3 py-1.5 bg-[rgba(255,255,255,0.03)] border-b border-[rgba(0,245,255,0.1)] text-[10px] font-mono text-zinc-400">
                  <span>{(language || "").toUpperCase() || "CODE"}</span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(String(children));
                    }}
                    className="hover:text-[var(--oracle-cyan)] transition-colors"
                  >
                    Copy
                  </button>
                </div>
                {/* Prism highlighting */}
                <SyntaxHighlighter
                  style={vscDarkPlus as any}
                  language={language}
                  PreTag="div"
                  customStyle={{
                    margin: 0,
                    padding: "12px",
                    background: "transparent",
                    fontSize: "11px",
                    fontFamily: "var(--oracle-font-mono)",
                  }}
                  {...(props as any)}
                >
                  {String(children).replace(/\n$/, "")}
                </SyntaxHighlighter>
              </div>
            );
          },
          // Custom stylistic links
          a({ href, children }) {
            return (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="text-[var(--oracle-cyan)] hover:underline font-mono"
              >
                {children}
              </a>
            );
          },
          table({ children }) {
            return (
              <div className="overflow-x-auto my-3 border border-zinc-800 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  {children}
                </table>
              </div>
            );
          },
          th({ children }) {
            return (
              <th className="p-2.5 font-mono text-[var(--oracle-cyan)] bg-[rgba(0,245,255,0.03)] border-b border-zinc-800 uppercase tracking-wider text-[10px]">
                {children}
              </th>
            );
          },
          td({ children }) {
            return (
              <td className="p-2 border-b border-zinc-800 text-zinc-300 font-mono text-[11px]">
                {children}
              </td>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
