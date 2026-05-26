import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { I } from "@/lib/icons";
import { motion, AnimatePresence } from "framer-motion";

type Column = "open" | "investigating" | "fix_testing" | "awaiting_approval" | "resolved";

const COLUMNS: { key: Column; label: string; color: string }[] = [
  { key: "open", label: "Open", color: "var(--rose)" },
  { key: "investigating", label: "Investigating", color: "var(--amber)" },
  { key: "fix_testing", label: "Fix Testing", color: "var(--sky)" },
  { key: "awaiting_approval", label: "Awaiting Approval", color: "var(--purple, #a78bfa)" },
  { key: "resolved", label: "Resolved", color: "var(--mint)" },
];

function statusToColumn(status: string): Column {
  if (status === "active") return "open";
  if (status === "watching") return "investigating";
  if (status === "resolved") return "resolved";
  return "open";
}

/**
 * IncidentKanban — Kanban board for incident workflow management.
 * Columns: Open → Investigating → Fix Testing → Awaiting Approval → Resolved.
 */
export function IncidentKanban() {
  const queryClient = useQueryClient();
  const { data: incidents = [], isLoading } = useQuery({
    queryKey: ["incidents"],
    queryFn: () => api.incidents(),
  });

  const resolveMutation = useMutation({
    mutationFn: (id: string) => api.resolveIncident(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["incidents"] }),
  });

  const [draggedId, setDraggedId] = useState<string | null>(null);

  // Group incidents by column
  const grouped: Record<Column, typeof incidents> = {
    open: [],
    investigating: [],
    fix_testing: [],
    awaiting_approval: [],
    resolved: [],
  };
  for (const inc of incidents) {
    const col = statusToColumn(inc.status);
    grouped[col].push(inc);
  }

  const handleDragStart = (id: string) => {
    setDraggedId(id);
  };

  const handleDrop = (targetColumn: Column) => {
    if (!draggedId) return;
    if (targetColumn === "resolved") {
      resolveMutation.mutate(draggedId);
    }
    setDraggedId(null);
  };

  const severityColor = (sev: string) => {
    if (sev === "critical") return "var(--rose)";
    if (sev === "high") return "var(--amber)";
    if (sev === "medium") return "var(--sky)";
    return "var(--mint)";
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="w-6 h-6 rounded-full border-2 border-accent-sky border-t-transparent animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center justify-between">
        <div>
          <div className="panel-kicker">INCIDENT WORKFLOW</div>
          <h2 className="text-xl font-bold text-ink-hi font-display">Incident Kanban Board</h2>
        </div>
        <button
          className="btn btn-sm"
          onClick={() => queryClient.invalidateQueries({ queryKey: ["incidents"] })}
        >
          <I.refresh width={14} height={14} /> Refresh
        </button>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3 min-h-[400px]">
        {COLUMNS.map((col) => (
          <div
            key={col.key}
            className="flex flex-col rounded-2xl border bg-bg-glass p-3"
            style={{ borderColor: "var(--border)" }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(col.key)}
          >
            {/* Column header */}
            <div className="flex items-center justify-between mb-3 px-1">
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: col.color }}
                />
                <span className="text-[10px] font-mono uppercase tracking-widest text-ink-muted font-bold">
                  {col.label}
                </span>
              </div>
              <span className="text-[10px] font-mono text-ink-muted">
                {grouped[col.key].length}
              </span>
            </div>

            {/* Cards */}
            <div className="flex-1 flex flex-col gap-2 overflow-y-auto">
              <AnimatePresence>
                {grouped[col.key].map((inc) => (
                  <motion.div
                    key={inc.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    draggable
                    onDragStart={() => handleDragStart(inc.id)}
                    className="p-3 rounded-xl border bg-bg-card cursor-grab active:cursor-grabbing hover:border-line-strong transition-colors"
                    style={{
                      borderColor: draggedId === inc.id ? col.color : "var(--border)",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-ink-hi leading-tight">
                        {inc.title}
                      </span>
                      <span
                        className="flex-shrink-0 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider text-black"
                        style={{ backgroundColor: severityColor(inc.severity) }}
                      >
                        {inc.severity}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[9px] text-ink-muted font-mono">
                      <span>{inc.service}</span>
                      <span>{inc.responders} resp.</span>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>

              {grouped[col.key].length === 0 && (
                <div className="flex-1 flex items-center justify-center text-[10px] text-ink-muted opacity-50 font-mono">
                  Drop incidents here
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
