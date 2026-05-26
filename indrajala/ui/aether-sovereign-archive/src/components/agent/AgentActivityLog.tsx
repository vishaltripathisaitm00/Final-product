import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";
import { api } from "@/lib/api";
import type { NotificationItem } from "@/lib/types";

type AgentFilter = "all" | "Planner" | "Executor" | "DomainAgent" | "Critic";

const FILTER_OPTIONS: AgentFilter[] = ["all", "Planner", "Executor", "DomainAgent", "Critic"];

function agentType(source: string): string {
  if (source.toLowerCase().includes("planner")) return "Planner";
  if (source.toLowerCase().includes("executor")) return "Executor";
  if (source.toLowerCase().includes("domain")) return "DomainAgent";
  if (source.toLowerCase().includes("critic")) return "Critic";
  return source;
}

function statusColor(level: string) {
  if (level === "ERROR") return "var(--rose, #f43f5e)";
  if (level === "WARN") return "var(--amber, #f59e0b)";
  return "var(--mint, #34d399)";
}

/**
 * AgentActivityLog — scrollable card of all agent actions in reverse‑chronological order.
 * Filterable by agent type: Planner, Executor, DomainAgent, Critic.
 * Each entry: timestamp, agent name, action summary, status, expandable raw output.
 */
export function AgentActivityLog() {
  const [filter, setFilter] = useState<AgentFilter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["agent-activity"],
    queryFn: () => api.notifications({ limit: 200 }),
    refetchInterval: 8_000,
  });

  const filtered = (items as NotificationItem[])
    .filter((n) => filter === "all" || agentType(n.source) === filter)
    .slice()
    .reverse();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <div className="panel-kicker">AGENTIC TIMELINE</div>
          <h3 className="text-sm font-bold text-ink-hi font-display">Agent Activity Log</h3>
        </div>

        {/* Filter chips */}
        <div className="flex items-center gap-1 flex-wrap">
          {FILTER_OPTIONS.map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-2 py-0.5 rounded-full text-[9px] font-mono uppercase tracking-widest border transition-colors ${
                filter === f
                  ? "bg-accent-sky text-black border-transparent"
                  : "border-line text-ink-muted hover:border-accent-sky hover:text-accent-sky"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Log rows */}
      <div className="flex flex-col gap-1.5 max-h-[480px] overflow-y-auto pr-1">
        {isLoading ? (
          <div className="flex items-center justify-center h-24">
            <div className="w-5 h-5 rounded-full border-2 border-accent-sky border-t-transparent animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-xs text-ink-muted text-center py-8 font-mono">No activity</div>
        ) : (
          filtered.map((n) => (
            <motion.div
              key={n.id}
              layout
              className="rounded-xl border bg-bg-glass p-2.5 cursor-pointer hover:border-line-strong transition-colors"
              style={{ borderColor: "var(--border)" }}
              onClick={() => setExpanded(expanded === n.id ? null : n.id)}
            >
              <div className="flex items-center gap-2">
                <span
                  className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: statusColor(n.level) }}
                />
                <span className="text-[9px] font-mono text-ink-muted">{new Date(n.ts).toLocaleTimeString()}</span>
                <span
                  className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase text-black"
                  style={{ backgroundColor: statusColor(n.level) }}
                >
                  {agentType(n.source)}
                </span>
                <span className="flex-1 text-xs text-ink-hi truncate">{n.title}</span>
                <I.chevronDown
                  width={12}
                  height={12}
                  className={`text-ink-muted flex-shrink-0 transition-transform ${expanded === n.id ? "rotate-180" : ""}`}
                />
              </div>

              <AnimatePresence>
                {expanded === n.id && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-2 text-[10px] text-ink-muted leading-relaxed border-t pt-2"
                      style={{ borderColor: "var(--border)" }}>
                      {n.body || "No additional details."}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          ))
        )}
      </div>
    </div>
  );
}
