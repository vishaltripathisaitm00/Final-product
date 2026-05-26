// AETHER v4 — NeuralEngineCore
//
// Dashboard panel rendering the "physical face" of the Sovereign Neural
// Engine alongside live subsystem status (AI providers, oracle, agentic
// loop, memory, sandbox, constitution gates). Hover any row for the
// detail breakdown.

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { REFRESH_MS } from "@/lib/qc";
import { HeroNet } from "./HeroNet";
import { HoverTip } from "./HoverTip";
import { fmtInt, fmtRelative } from "@/lib/utils";
import { I } from "@/lib/icons";

// State drives the panel's edge tint + status pill colour. The actual
// 3D visual is the existing HeroNet (animated globe-net lattice).
type NeuralFaceState = "healthy" | "degraded" | "offline" | "thinking";

export function NeuralEngineCore() {
  const aiStatus    = useQuery({ queryKey: ["ai-providers"], queryFn: api.connectedAiProviders, refetchInterval: REFRESH_MS });
  const oracleHist  = useQuery({ queryKey: ["oracle-hist"],  queryFn: api.oracle,               refetchInterval: REFRESH_MS });
  const agentic     = useQuery({ queryKey: ["agentic-ops"],  queryFn: api.agenticOps,           refetchInterval: REFRESH_MS });
  const metrics     = useQuery({ queryKey: ["metrics"],      queryFn: api.metrics,              refetchInterval: REFRESH_MS });

  const providers = aiStatus.data ?? [];
  const ready     = providers.filter((p) => p.enabled && p.api_key_set).length;
  const total     = providers.length;
  const activity  = total > 0 ? ready / total : 0;

  // Engine face state:
  //   • offline   → 0 providers ready
  //   • thinking  → there's an agentic execution in flight
  //   • degraded  → less than half the providers are ready, or error rate high
  //   • healthy   → otherwise
  const inFlight = useMemo(() => {
    const execs = (agentic.data?.executions ?? []) as Array<{ status?: string }>;
    return execs.filter((e) => e.status === "running" || e.status === "queued").length;
  }, [agentic.data]);

  const state: NeuralFaceState = useMemo(() => {
    if (total === 0 || ready === 0) return "offline";
    if (inFlight > 0) return "thinking";
    const errRate = metrics.data?.errorRate ?? 0;
    if (ready / total < 0.5 || errRate > 0.05) return "degraded";
    return "healthy";
  }, [total, ready, inFlight, metrics.data]);

  const oracleCount  = (oracleHist.data ?? []).length;
  const lastQuery    = oracleHist.data?.[0];
  const sandboxQueued= ((agentic.data?.queued_knowledge ?? []) as unknown[]).length;
  const timelineSize = ((agentic.data?.timeline ?? []) as unknown[]).length;

  // Subsystem rows — each one is a HoverTip-decorated stat
  const subsystems: Array<{
    key: string; label: string; status: "ok" | "warn" | "err" | "info" | "violet";
    value: string; caption: string; tooltip: { title: string; sections: Array<{ title?: string; rows: Array<[string, string]> }>; hint?: string };
  }> = [
    {
      key: "providers",
      label: "AI providers",
      status: ready === 0 ? "err" : ready === total ? "ok" : "warn",
      value: `${ready}/${total}`,
      caption: providers.map((p) => p.label).slice(0, 3).join(" · ") || "no providers",
      tooltip: {
        title: "AI provider mesh",
        sections: [
          { title: "Readiness", rows: providers.map((p) => [p.label, p.enabled && p.api_key_set ? "ready" : "setup"] as [string, string]) },
          { title: "Models",    rows: providers.slice(0, 3).map((p) => [p.label, p.predict_model] as [string, string]) },
        ],
        hint: "Settings → AI providers to configure keys.",
      },
    },
    {
      key: "oracle",
      label: "Oracle history",
      status: "violet",
      value: fmtInt(oracleCount),
      caption: lastQuery ? `last · ${fmtRelative(lastQuery.ts)}` : "no queries yet",
      tooltip: {
        title: "Oracle session memory",
        sections: [
          { rows: [["Queries", String(oracleCount)], ["Provider mix", Array.from(new Set((oracleHist.data ?? []).map((q) => q.provider))).join(", ") || "—"]] },
        ],
        hint: "Recent reasoning Nārada performed for this operator.",
      },
    },
    {
      key: "agentic",
      label: "Agentic loop",
      status: inFlight > 0 ? "violet" : "ok",
      value: inFlight > 0 ? `${inFlight} in flight` : "idle",
      caption: `${timelineSize} timeline events`,
      tooltip: {
        title: "Agentic execution",
        sections: [
          { rows: [["In flight", String(inFlight)], ["Timeline size", String(timelineSize)], ["Queued knowledge", String(sandboxQueued)]] },
        ],
        hint: "Tool-use loop, multi-agent orchestration, sandbox runs.",
      },
    },
    {
      key: "memory",
      label: "Pattern recall",
      status: "info",
      value: "local",
      caption: "pgvector · TF-IDF · spec-store",
      tooltip: {
        title: "Memory tiers",
        sections: [
          { title: "Layers", rows: [["L1", "pgvector (semantic)"], ["L2", "Embedded TF-IDF (air-gapped)"], ["L3", "Spec-store Jaccard"]] },
        ],
        hint: "Privacy: full memory stays local. Only the last 2 turns ship to the 3rd-party model.",
      },
    },
    {
      key: "constitution",
      label: "Constitution",
      status: "ok",
      value: "8 invariants",
      caption: "no :latest · requests/limits · non-root · default-deny",
      tooltip: {
        title: "Server-side admission",
        sections: [
          { rows: [
            ["§0.1", "No mutable image tags"],
            ["§0.2", "requests + limits required"],
            ["§0.3", "non-root securityContext"],
            ["§0.4", "default-deny NetworkPolicy"],
            ["§0.5", "no plaintext secrets"],
            ["§0.6", "destructive verbs require approval"],
            ["§0.7", "tightest namespace scope"],
            ["§0.8", "every tool call audit-logged"],
          ] },
        ],
        hint: "Hard rules enforced before kube-apply, regardless of permission mode.",
      },
    },
    {
      key: "sandbox",
      label: "Sandbox runner",
      status: ((agentic.data?.sandbox_runner as Record<string, unknown> | undefined)?.ready === true) ? "ok" : "warn",
      value: ((agentic.data?.sandbox_runner as Record<string, unknown> | undefined)?.ready === true) ? "ready" : "setup",
      caption: `${sandboxQueued} queued`,
      tooltip: {
        title: "Sandbox executor",
        sections: [
          { rows: [["State", ((agentic.data?.sandbox_runner as Record<string, unknown> | undefined)?.ready === true) ? "ready" : "setup"], ["Queued", String(sandboxQueued)]] },
        ],
      },
    },
  ];

  return (
    <motion.article
      className="dash-panel panel-fx panel-fx-circuit neural-engine-card"
      initial={{ opacity: 0, y: 20, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 28 }}
    >
      <header className="dash-panel-head">
        <div>
          <div className="text-eyebrow">Sovereign Neural Engine · v4.0</div>
          <h2 className="text-headline">Engine core</h2>
        </div>
        <span className={`status-badge ${state === "offline" ? "err" : state === "degraded" ? "warn" : state === "thinking" ? "violet" : "ok"}`}>
          <span className="status-badge-dot" />{state}
        </span>
      </header>
      <div className="dash-panel-body neural-engine-body">
        <div className={`neural-engine-face neural-engine-face-${state === "offline" ? "off" : state === "degraded" ? "warn" : state === "thinking" ? "think" : "ok"}`}>
          <div className="neural-engine-canvas">
            <HeroNet />
          </div>
          {/* Status pill overlay */}
          <div className="neural-face-state">
            <span className={`neural-face-dot ${state === "offline" ? "off" : state === "degraded" ? "warn" : state === "thinking" ? "think" : "ok"}`} />
            <span className="neural-face-state-label">
              {state === "offline" ? "Offline" : state === "degraded" ? "Degraded" : state === "thinking" ? "Reasoning" : "Online"}
            </span>
            <span className="neural-face-state-activity">{Math.round(activity * 100)}% activity</span>
          </div>
        </div>
        <div className="neural-engine-side">
          <div className="text-eyebrow neural-engine-side-head">
            <I.bolt width={11} height={11} /> Subsystem activity
          </div>
          <ul className="neural-engine-list">
            {subsystems.map((s) => (
              <HoverTip key={s.key} {...s.tooltip}>
                <li className="neural-engine-row" data-tone={s.status}>
                  <span className={`neural-engine-row-dot ${s.status}`} />
                  <div className="min-w-0 flex-1">
                    <div className="neural-engine-row-label">{s.label}</div>
                    <div className="neural-engine-row-caption">{s.caption}</div>
                  </div>
                  <div className="neural-engine-row-value">{s.value}</div>
                </li>
              </HoverTip>
            ))}
          </ul>
        </div>
      </div>
    </motion.article>
  );
}
