import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface ThinkingStreamProps {
  content: string;
  streaming?: boolean;
}

export function ThinkingStream({ content, streaming = false }: ThinkingStreamProps) {
  const [expanded, setExpanded] = useState(false);

  if (!content) return null;

  return (
    <div style={{ marginBottom: 8 }}>
      <button
        onClick={() => setExpanded((e) => !e)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          fontSize: 10,
          fontFamily: "var(--font-sovereign-mono)",
          color: "var(--sov-text-muted)",
          background: "transparent",
          border: "none",
          cursor: "pointer",
          transition: "color 150ms",
        }}
        aria-expanded={expanded}
      >
        <motion.span animate={{ rotate: expanded ? 90 : 0 }} transition={{ duration: 0.15 }} style={{ display: "inline-block" }}>
          ▶
        </motion.span>
        <span>Thinking{streaming ? "…" : " (done)"}</span>
        {streaming && (
          <motion.span
            style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--sov-cyan-500)", display: "inline-block" }}
            animate={{ opacity: [1, 0.3, 1] }}
            transition={{ repeat: Infinity, duration: 1 }}
          />
        )}
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="thought-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            style={{ overflow: "hidden" }}
          >
            <div
              style={{
                marginTop: 8,
                marginLeft: 16,
                paddingLeft: 12,
                borderLeft: "2px solid var(--sov-cyan-500)",
                fontStyle: "italic",
                fontSize: 11,
                color: "var(--sov-text-muted)",
                lineHeight: 1.6,
                whiteSpace: "pre-wrap",
                fontFamily: "var(--font-sovereign-mono)",
              }}
            >
              {content}
              {streaming && (
                <motion.span
                  animate={{ opacity: [1, 0, 1] }}
                  transition={{ repeat: Infinity, duration: 0.8 }}
                  style={{
                    marginLeft: 2,
                    display: "inline-block",
                    width: 6,
                    height: 12,
                    background: "var(--sov-amber-500)",
                    borderRadius: 2,
                    verticalAlign: "middle",
                  }}
                />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
