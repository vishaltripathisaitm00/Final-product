import { useEffect, useState, useRef } from "react";
import { motion } from "framer-motion";
import { Sigil } from "@/components/Sigil";

const TYPEWRITER_TEXT = "NĀRADA";

const BENTO_SUGGESTIONS = [
  {
    title: "Diagnose cluster",
    desc: "Detect anomalies & map blast radius",
    cmd: "/diagnose",
    accent: "var(--sov-cyan-400)",
  },
  {
    title: "Deploy YAML",
    desc: "Generate a production-ready manifest",
    cmd: "Generate nginx deployment YAML",
    accent: "var(--sov-terracotta-400)",
  },
  {
    title: "Check vitals",
    desc: "Fetch real-time metrics & consensus",
    cmd: "/vitals",
    accent: "var(--sov-amber-500)",
  },
  {
    title: "Heal an incident",
    desc: "Run autonomous recovery workflow",
    cmd: "/heal",
    accent: "var(--sov-cyan-500)",
  },
  {
    title: "View platforms",
    desc: "List connected environments",
    cmd: "What platforms are connected?",
    accent: "var(--sov-terracotta-500)",
  },
  {
    title: "Stream logs",
    desc: "Tail service or pod log output",
    cmd: "/logs",
    accent: "var(--sov-amber-400)",
  },
];

interface EmptyStateProps {
  onSelectSuggestion?: (cmd: string) => void;
}

export function OracleEmptyState({ onSelectSuggestion }: EmptyStateProps) {
  const [displayed, setDisplayed] = useState("");
  const [cursorVisible, setCursorVisible] = useState(true);
  const idxRef = useRef(0);
  const doneRef = useRef(false);

  // Typewriter effect for "NĀRADA"
  useEffect(() => {
    const chars = Array.from(TYPEWRITER_TEXT);
    const tick = () => {
      if (idxRef.current >= chars.length) {
        doneRef.current = true;
        return;
      }
      setDisplayed(chars.slice(0, idxRef.current + 1).join(""));
      idxRef.current++;
      const delay = idxRef.current === 1 ? 400 : 90 + Math.random() * 60;
      timer = setTimeout(tick, delay);
    };
    let timer = setTimeout(tick, 600);
    return () => clearTimeout(timer);
  }, []);

  // Cursor blink
  useEffect(() => {
    const t = setInterval(() => setCursorVisible((v) => !v), 530);
    return () => clearInterval(t);
  }, []);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "var(--sov-space-8)",
        padding: "var(--sov-space-10) var(--sov-space-6)",
        height: "100%",
        minHeight: 400,
      }}
    >
      {/* Brand mark */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: "spring", stiffness: 200, damping: 24, delay: 0.1 }}
        style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "var(--sov-space-4)" }}
      >
        <Sigil size={64} className="mb-2" />
        <div
          style={{
            fontFamily: "var(--font-sovereign-display)",
            fontSize: 36,
            fontWeight: 700,
            letterSpacing: "0.18em",
            color: "var(--sov-terracotta-400)",
            display: "flex",
            alignItems: "center",
            gap: 2,
          }}
          aria-label="NĀRADA"
        >
          {displayed}
          <span
            style={{
              display: "inline-block",
              width: 3,
              height: "1em",
              background: "var(--sov-terracotta-400)",
              opacity: cursorVisible ? 1 : 0,
              borderRadius: 1,
              verticalAlign: "text-bottom",
              transition: "opacity 80ms",
            }}
            aria-hidden
          />
        </div>
        <div
          style={{
            fontFamily: "var(--font-sovereign-mono)",
            fontSize: 11,
            color: "var(--sov-text-muted)",
            letterSpacing: "0.14em",
            textTransform: "uppercase",
          }}
        >
          Sovereign Intelligence Engine
        </div>
      </motion.div>

      {/* Bento suggestion grid */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5, duration: 0.4 }}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: "var(--sov-space-3)",
          maxWidth: 560,
          width: "100%",
        }}
      >
        {BENTO_SUGGESTIONS.map((s, i) => (
          <motion.button
            key={s.cmd}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.55 + i * 0.07, type: "spring", stiffness: 300, damping: 25 }}
            onClick={() => onSelectSuggestion?.(s.cmd)}
            style={{
              background: "var(--sov-d2)",
              border: `1px solid var(--sov-border-hairline)`,
              borderTop: `2px solid ${s.accent}`,
              borderRadius: "var(--sov-radius)",
              padding: "var(--sov-space-3)",
              cursor: "pointer",
              textAlign: "left",
              display: "flex",
              flexDirection: "column",
              gap: "var(--sov-space-1)",
              transition: "border-color 150ms ease, background 150ms ease",
            }}
            whileHover={{
              scale: 1.02,
              borderColor: s.accent + "80",
            } as any}
            aria-label={`Suggest: ${s.title} — ${s.desc}`}
          >
            <div
              style={{
                fontFamily: "var(--font-sovereign-mono)",
                fontSize: 11,
                fontWeight: 700,
                color: s.accent,
                letterSpacing: "0.06em",
              }}
            >
              {s.title}
            </div>
            <div
              style={{
                fontSize: 11,
                color: "var(--sov-text-muted)",
                lineHeight: 1.4,
              }}
            >
              {s.desc}
            </div>
          </motion.button>
        ))}
      </motion.div>

      {/* Hint */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.1 }}
        style={{
          fontFamily: "var(--font-sovereign-mono)",
          fontSize: 10,
          color: "var(--sov-text-muted)",
          letterSpacing: "0.1em",
        }}
      >
        Press <kbd style={{ background: "var(--sov-d2)", border: "1px solid var(--sov-border-hairline)", borderRadius: "var(--sov-radius)", padding: "1px 5px", fontFamily: "inherit", fontSize: 9 }}>Ctrl K</kbd> for commands
      </motion.div>
    </div>
  );
}
