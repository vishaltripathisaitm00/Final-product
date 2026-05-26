import { motion } from "framer-motion";

interface PlanTrackerCardProps {
  name: string;
  args?: Record<string, unknown>;
  result?: string;
  status: "pending" | "running" | "success" | "error";
}

interface PlanStep {
  name: string;
  status: "pending" | "running" | "done" | "error";
  detail?: string;
}

const STEP_ICONS: Record<string, string> = {
  pending: "○",
  running: "◎",
  done: "●",
  error: "✕",
};

/**
 * PlanTrackerCard — renders a multi-step plan with progress.
 * Pattern: ai-elements/plan.tsx + solar-system-agents roadmap items.
 */
export function PlanTrackerCard({ name, args, result, status: cardStatus }: PlanTrackerCardProps) {
  let steps: PlanStep[] = [];

  // Try to parse steps from result or args
  try {
    const source = result ? JSON.parse(result) : args;
    if (source && typeof source === "object") {
      const obj = source as Record<string, unknown>;
      if (Array.isArray(obj.steps)) {
        steps = (obj.steps as Array<Record<string, unknown>>).map((s, i) => ({
          name: String(s.name ?? s.title ?? s.description ?? `Step ${i + 1}`),
          status: (s.status as PlanStep["status"]) ?? "pending",
          detail: s.detail ? String(s.detail) : undefined,
        }));
      } else if (Array.isArray(source)) {
        steps = (source as Array<Record<string, unknown>>).map((s, i) => ({
          name: String(s.name ?? s.title ?? `Step ${i + 1}`),
          status: (s.status as PlanStep["status"]) ?? "done",
          detail: s.detail ? String(s.detail) : undefined,
        }));
      }
    }
  } catch {
    // Not parseable — show raw
  }

  const completedCount = steps.filter((s) => s.status === "done").length;
  const progress = steps.length > 0 ? (completedCount / steps.length) * 100 : 0;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      className="rounded-xl border p-3 my-2 text-xs font-mono"
      style={{
        borderColor: cardStatus === "error" ? "var(--oracle-red)" : "var(--oracle-cyan, #00f5ff)33",
        background: "var(--oracle-surface, #141b2d)",
      }}
    >
      <div className="flex items-center gap-2 mb-3">
        <span className="text-sm">🗺️</span>
        <span
          className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider"
          style={{ background: "var(--oracle-amber, #ff9500)", color: "#000" }}
        >
          {name}
        </span>
        <span className="ml-auto text-[10px]" style={{ color: "var(--oracle-text-dim)" }}>
          {completedCount}/{steps.length}
        </span>
      </div>

      {/* Progress bar */}
      {steps.length > 0 && (
        <div className="rounded-full h-1.5 mb-3 overflow-hidden" style={{ background: "rgba(0,0,0,0.4)" }}>
          <motion.div
            className="h-full rounded-full"
            style={{ background: "linear-gradient(90deg, var(--oracle-cyan), var(--oracle-green))" }}
            initial={{ width: 0 }}
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.5 }}
          />
        </div>
      )}

      {/* Steps timeline */}
      <div className="space-y-1">
        {steps.map((step, i) => {
          const isCurrent = step.status === "running";
          const color =
            step.status === "done" ? "var(--oracle-green)"
            : step.status === "running" ? "var(--oracle-cyan)"
            : step.status === "error" ? "var(--oracle-red)"
            : "var(--oracle-text-dim)";

          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.05 }}
              className="flex items-start gap-2 py-0.5"
            >
              <motion.span
                style={{ color, minWidth: "12px", textAlign: "center" }}
                animate={isCurrent ? { opacity: [1, 0.3, 1] } : undefined}
                transition={isCurrent ? { repeat: Infinity, duration: 1.2 } : undefined}
              >
                {STEP_ICONS[step.status]}
              </motion.span>
              <div className="flex-1">
                <span style={{ color: step.status === "pending" ? "var(--oracle-text-dim)" : "var(--oracle-text)" }}>
                  {step.name}
                </span>
                {step.detail && (
                  <div className="text-[9px] mt-0.5" style={{ color: "var(--oracle-text-dim)" }}>
                    {step.detail}
                  </div>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Fallback if no steps parsed */}
      {steps.length === 0 && result && (
        <pre
          className="text-[10px] rounded p-2 overflow-x-auto max-h-32 whitespace-pre-wrap"
          style={{ background: "rgba(0,0,0,0.3)", color: "var(--oracle-text)" }}
        >
          {result}
        </pre>
      )}
    </motion.div>
  );
}
