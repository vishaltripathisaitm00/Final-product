import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";

export type PlanStepStatus = "pending" | "running" | "done" | "error";

export interface PlanStep {
  id: string;
  title: string;
  status: PlanStepStatus;
  detail?: string;
  subSteps?: PlanStep[];
}

interface LivePlanTrailProps {
  steps: PlanStep[];
}

const STEP_ICONS: Record<string, string> = {
  discover: "🔍",
  plan: "🧠",
  execute: "🔧",
  verify: "✅",
  default: "◈",
};

function stepIcon(title: string): string {
  const t = title.toLowerCase();
  for (const [key, icon] of Object.entries(STEP_ICONS)) {
    if (key !== "default" && t.includes(key)) return icon;
  }
  return STEP_ICONS.default ?? "◆";
}

const STATUS_COLOR: Record<PlanStepStatus, string> = {
  pending: "var(--sov-text-muted)",
  running: "var(--sov-cyan-500)",
  done: "var(--sov-success)",
  error: "var(--sov-error)",
};

const STATUS_LABEL: Record<PlanStepStatus, string> = {
  pending: "Pending",
  running: "Running",
  done: "Done",
  error: "Error",
};

/**
 * Single step row with premium collapsible sub-steps, replicating assistant-ui & react-o11y
 * tree span primitives with fine-grained motion transitions.
 */
function StepRow({ step, depth = 0 }: { step: PlanStep; depth?: number }) {
  const isRunning = step.status === "running";
  const hasSubSteps = step.subSteps && step.subSteps.length > 0;
  const [collapsed, setCollapsed] = useState(false);

  const dotClass = `sov-plan-step-dot ${step.status === "running" ? "active" : step.status}`;

  return (
    <div
      style={depth > 0 ? { marginLeft: 24, paddingLeft: 12, borderLeft: "1px solid var(--sov-border-hairline)" } : {}}
    >
      <div className="sov-plan-step" style={{ padding: "4px 0" }}>
        {/* Status dot (uses CSS animated classes) */}
        <div style={{ position: "relative", flexShrink: 0, marginTop: 6 }}>
          {hasSubSteps ? (
            <button
              onClick={() => setCollapsed(!collapsed)}
              style={{ width: 16, height: 16, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "var(--sov-radius)", background: "transparent", border: "none", color: "var(--sov-text-muted)", cursor: "pointer", transition: "color 150ms" }}
            >
              <I.chevronDown
                width={10}
                height={10}
                style={{ transform: collapsed ? "rotate(-90deg)" : "none", transition: "transform 200ms" }}
              />
            </button>
          ) : (
            <span className={dotClass} />
          )}
        </div>

        {/* Step card (uses CSS animated .active class for glow pulse) */}
        <div className={`sov-plan-step-card ${isRunning ? "active" : ""}`} style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 11 }}>{stepIcon(step.title)}</span>
            <span
              style={{
                fontSize: 12,
                fontWeight: isRunning ? 700 : 600,
                userSelect: "none",
                cursor: hasSubSteps ? "pointer" : "default",
                color: isRunning ? "var(--sov-cyan-400)" : "var(--sov-text-primary)",
                flex: 1,
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              onClick={() => hasSubSteps && setCollapsed(!collapsed)}
            >
              {step.title}
            </span>
            <span
              style={{
                fontSize: 7,
                fontFamily: "var(--font-sovereign-mono)",
                textTransform: "uppercase",
                padding: "2px 6px",
                borderRadius: "var(--sov-radius)",
                color: step.status === "done" || step.status === "running" ? "var(--sov-d0)" : "var(--sov-text-primary)",
                backgroundColor: STATUS_COLOR[step.status],
                flexShrink: 0,
                letterSpacing: "0.12em",
                fontWeight: 700,
              }}
            >
              {STATUS_LABEL[step.status]}
            </span>
          </div>
          {step.detail && (
            <p
              style={{
                fontSize: 10,
                color: "var(--sov-text-muted)",
                marginTop: 4,
                lineHeight: 1.4,
                fontFamily: "var(--font-sovereign-mono)",
              }}
            >
              {step.detail}
            </p>
          )}
        </div>
      </div>

      {/* Collapsible Sub-steps container with react-o11y smooth animation */}
      {hasSubSteps && (
        <AnimatePresence initial={false}>
          {!collapsed && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              {step.subSteps!.map((sub) => (
                <StepRow key={sub.id} step={sub} depth={depth + 1} />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}

/**
 * LivePlanTrail — vertical timeline visualising agentic plan execution.
 * Receives PlanStep events from SSE (type:"agent_step" / type:"agent_plan").
 * Fully offline-compatible implementation of tree plan timeline primitives.
 */
export function LivePlanTrail({ steps }: LivePlanTrailProps) {
  if (steps.length === 0) return null;

  return (
    <div
      style={{
        borderRadius: "var(--sov-radius)",
        border: "1px solid var(--sov-border-hairline)",
        background: "var(--sov-d1)",
        padding: "var(--sov-space-4)",
      }}
    >
      <div
        className="type-data"
        style={{ color: "var(--sov-text-muted)", marginBottom: "var(--sov-space-2)" }}
      >
        EXECUTION PLAN
      </div>
      <div className="flex flex-col gap-0.5">
        <AnimatePresence initial={false}>
          {steps.map((step) => (
            <motion.div
              key={step.id}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 8 }}
              transition={{ duration: 0.2 }}
            >
              <StepRow step={step} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
