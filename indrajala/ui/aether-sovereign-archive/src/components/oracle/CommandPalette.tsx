import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";

interface CommandItem {
  cmd: string;
  desc: string;
  category: "Discovery" | "Diagnostics" | "Self-Healing" | "Observability";
  icon: keyof typeof I;
}

const COMMANDS: CommandItem[] = [
  { cmd: "/discover", desc: "Scan and map cluster resources and endpoints", category: "Discovery", icon: "net" },
  { cmd: "/diagnose", desc: "Audit cluster nodes for anomalies and silent errors", category: "Diagnostics", icon: "insights" },
  { cmd: "/heal", desc: "Deploy automated recovery workflows for broken state", category: "Self-Healing", icon: "shield" },
  { cmd: "/logs", desc: "Stream logs from services, Deployments, or pods", category: "Observability", icon: "copy" },
  { cmd: "/metrics", desc: "Fetch real-time cluster memory and CPU topologies", category: "Observability", icon: "bolt" },
  { cmd: "/vitals", desc: "Run assertions on consensus status & replication health", category: "Discovery", icon: "oracle" },
];

export function CommandPalette({
  isOpen,
  onClose,
  onSelectCommand,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSelectCommand: (cmd: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setSearch("");
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen]);

  const filtered = COMMANDS.filter(
    (c) =>
      c.cmd.toLowerCase().includes(search.toLowerCase()) ||
      c.desc.toLowerCase().includes(search.toLowerCase())
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIdx((prev) => (prev + 1) % filtered.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIdx((prev) => (prev - 1 + filtered.length) % filtered.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (filtered[selectedIdx]) {
          onSelectCommand(filtered[selectedIdx].cmd);
          onClose();
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, filtered, selectedIdx, onSelectCommand, onClose]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div style={{ position: "fixed", inset: 0, zIndex: 400, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(6,9,15,0.72)", backdropFilter: "blur(4px)" }}>
        {/* Backdrop close */}
        <div className="absolute inset-0" onClick={onClose} />

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: -20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -20 }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
          style={{
            position: "relative",
            width: "100%",
            maxWidth: 520,
            overflow: "hidden",
            borderRadius: "var(--sov-radius)",
            border: "1px solid rgba(6,182,212,0.3)",
            background: "var(--sov-d3)",
            backdropFilter: "blur(32px)",
            WebkitBackdropFilter: "blur(32px)",
            boxShadow: "var(--sov-d3-shadow)",
            display: "flex",
            flexDirection: "column",
            fontFamily: "var(--font-sovereign-mono)",
          }}
        >
          {/* Header Input */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              borderBottom: "1px solid var(--sov-border-hairline)",
              padding: "8px 12px",
              background: "rgba(255,255,255,0.02)",
            }}
          >
            <span
              style={{
                color: "var(--sov-cyan-400)",
                fontWeight: 700,
                fontSize: 14,
                userSelect: "none",
              }}
            >
              ›
            </span>
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setSelectedIdx(0);
              }}
              placeholder="Search or execute system commands…"
              style={{
                flex: 1,
                background: "transparent",
                fontSize: 13,
                color: "var(--sov-text-primary)",
                fontFamily: "var(--font-sovereign-mono)",
                outline: "none",
                border: "none",
              }}
            />
            <kbd
              style={{
                fontSize: 9,
                color: "var(--sov-text-muted)",
                background: "var(--sov-d2)",
                border: "1px solid var(--sov-border-hairline)",
                borderRadius: "var(--sov-radius)",
                padding: "2px 6px",
                userSelect: "none",
                fontFamily: "var(--font-sovereign-mono)",
              }}
            >
              ESC
            </kbd>
          </div>

          {/* Search results */}
          <div style={{ flex: 1, overflowY: "auto", maxHeight: 320, padding: 8, display: "flex", flexDirection: "column", gap: 4 }}>
            {filtered.length === 0 ? (
              <div
                style={{
                  padding: 16,
                  textAlign: "center",
                  fontSize: 12,
                  color: "var(--sov-text-muted)",
                }}
              >
                No matching commands found.
              </div>
            ) : (
              filtered.map((item, idx) => {
                const isSelected = idx === selectedIdx;
                const IconComponent = I[item.icon];

                return (
                  <div
                    key={item.cmd}
                    onClick={() => {
                      onSelectCommand(item.cmd);
                      onClose();
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "8px 12px",
                      borderRadius: "var(--sov-radius)",
                      cursor: "pointer",
                      transition: "background 120ms",
                      background: isSelected ? "rgba(6,182,212,0.06)" : "transparent",
                      border: `1px solid ${isSelected ? "rgba(6,182,212,0.25)" : "transparent"}`,
                    }}
                  >
                    <div
                      style={{
                        padding: 6,
                        borderRadius: "var(--sov-radius)",
                        background: isSelected ? "rgba(6,182,212,0.15)" : "rgba(255,255,255,0.04)",
                        color: isSelected ? "var(--sov-cyan-400)" : "var(--sov-text-muted)",
                        flexShrink: 0,
                      }}
                    >
                      {IconComponent && <IconComponent width={14} height={14} />}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: isSelected ? "var(--sov-cyan-400)" : "var(--sov-text-primary)",
                            fontFamily: "var(--font-sovereign-mono)",
                          }}
                        >
                          {item.cmd}
                        </span>
                        <span
                          style={{
                            fontSize: 8,
                            color: "var(--sov-text-muted)",
                            textTransform: "uppercase",
                            letterSpacing: "0.12em",
                            background: "var(--sov-d2)",
                            border: "1px solid var(--sov-border-hairline)",
                            borderRadius: "var(--sov-radius)",
                            padding: "2px 6px",
                            fontFamily: "var(--font-sovereign-mono)",
                            flexShrink: 0,
                          }}
                        >
                          {item.category}
                        </span>
                      </div>
                      <p
                        style={{
                          fontSize: 10,
                          color: "var(--sov-text-secondary)",
                          marginTop: 2,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.desc}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer bar */}
          <div
            style={{
              borderTop: "1px solid var(--sov-border-hairline)",
              padding: "6px 12px",
              background: "rgba(255,255,255,0.01)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: 8,
              color: "var(--sov-text-muted)",
              letterSpacing: "0.1em",
              fontFamily: "var(--font-sovereign-mono)",
            }}
          >
            <span>↑↓ SELECT</span>
            <span>↵ EXECUTE</span>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
