import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface CodeBlockCardProps {
  name: string;
  args?: Record<string, unknown>;
  result?: string;
  status: "pending" | "running" | "success" | "error";
}

/**
 * CodeBlockCard — syntax-highlighted code/log output from tool calls.
 * Pattern: ai-elements/code-block.tsx (simplified — no external syntax lib needed
 * since the project already has react-syntax-highlighter available).
 */
export function CodeBlockCard({ name, args, result, status }: CodeBlockCardProps) {
  const [expanded, setExpanded] = useState(true);
  const [copied, setCopied] = useState(false);

  const code = result || (args ? JSON.stringify(args, null, 2) : "");
  const lineCount = code.split("\n").length;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may not be available
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      className="rounded-xl border p-3 my-2 text-xs font-mono"
      style={{
        borderColor: status === "error" ? "var(--oracle-red)" : "var(--oracle-cyan, #00f5ff)33",
        background: "var(--oracle-surface, #141b2d)",
      }}
    >
      <div className="flex items-center gap-2 mb-2">
        <span className="text-sm">📄</span>
        <span
          className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider"
          style={{ background: "var(--oracle-cyan, #00f5ff)", color: "#000" }}
        >
          {name}
        </span>
        <span className="text-[10px]" style={{ color: "var(--oracle-text-dim)" }}>
          {lineCount} line{lineCount !== 1 ? "s" : ""}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            onClick={handleCopy}
            className="px-1.5 py-0.5 rounded text-[9px] transition-colors"
            style={{
              background: copied ? "var(--oracle-green)" : "rgba(0,245,255,0.1)",
              color: copied ? "#000" : "var(--oracle-cyan)",
            }}
          >
            {copied ? "Copied!" : "Copy"}
          </button>
          <button onClick={() => setExpanded((e) => !e)} style={{ color: "var(--oracle-text-dim)" }}>
            <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: 0.15 }} className="inline-block">▾</motion.span>
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {expanded && code && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <pre
              className="text-[10px] rounded p-3 overflow-x-auto max-h-64 whitespace-pre-wrap leading-relaxed"
              style={{
                background: "rgba(0,0,0,0.4)",
                color: status === "error" ? "var(--oracle-red)" : "var(--oracle-text)",
                fontFamily: "var(--oracle-font-mono)",
              }}
            >
              {code}
            </pre>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
