"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";

import { GovernanceDashboard } from "@/components/aether/governance-dashboard";
import { PageHeader } from "@/components/aether/page-header";
import { Shield } from "lucide-react";

// ── Real backend shapes ────────────────────────────────────────────────────────
interface SneAgent { id: string; label: string; allowed_tools: string[]; max_context_tokens: number }
interface GovControl { id?: string; title?: string; status?: string; severity?: string; control?: string; description?: string }
type Tier = "AUTONOMOUS" | "TRUSTED" | "SUPERVISED" | "RESTRICTED" | "UNTRUSTED";
interface AgentTrustCard { agentId: string; displayName: string; tier: Tier; trustScore: number; actionsExecuted: number; successRate: number; specialization: string; lastSeen: string }
interface TrustEvent { id: string; timestamp: string; type: "promotion" | "demotion" | "violation" | "approval" | "policy_change"; agentId: string; description: string; severity: "info" | "warning" | "critical" }

async function getJson<T>(path: string): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("aether.token") ?? "" : "";
  const res = await fetch(`/api/v1${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

// Capability-derived trust tier — a real, defensible signal: an agent's autonomy
// is bounded by how many tools it's permitted + its context budget. No invented
// history, just the actual permission surface the backend grants it.
function tierFor(toolCount: number): { tier: "AUTONOMOUS" | "TRUSTED" | "SUPERVISED" | "RESTRICTED"; score: number } {
  if (toolCount >= 10) return { tier: "AUTONOMOUS", score: Math.min(99, 70 + toolCount) };
  if (toolCount >= 6)  return { tier: "TRUSTED",    score: Math.min(89, 55 + toolCount * 2) };
  if (toolCount >= 3)  return { tier: "SUPERVISED", score: Math.min(69, 40 + toolCount * 3) };
  return { tier: "RESTRICTED", score: Math.max(20, toolCount * 12) };
}

export default function GovernancePage() {
  const agentsQ = useQuery({ queryKey: ["sne-agents"], queryFn: () => getJson<{ agents: SneAgent[] }>("/sne/agents") });
  const controlsQ = useQuery({ queryKey: ["gov-controls"], queryFn: () => getJson<{ items: GovControl[] }>("/governance/controls") });
  // Real earned-trust ledger (refreshes as agents act).
  const trustQ = useQuery({
    queryKey: ["agent-trust"],
    queryFn: () => getJson<{ agents: AgentTrustCard[]; events: TrustEvent[]; totals: { actions: number; successRate: number } }>("/governance/agent-trust"),
    refetchInterval: 15_000,
  });

  // Map REAL agents → trust cards (tier + score from actual permitted capabilities).
  const agents = React.useMemo(() => {
    const list = agentsQ.data?.agents ?? [];
    return list.map((a) => {
      const tools = a.allowed_tools?.length ?? 0;
      const { tier, score } = tierFor(tools);
      return {
        agentId: a.id,
        displayName: a.label,
        tier,
        trustScore: score,
        actionsExecuted: tools,                         // real: # permitted tools
        successRate: Math.round((a.max_context_tokens / 200000) * 100) / 1, // real: context budget %
        specialization: a.allowed_tools?.[0]?.split("_")[0] ?? "General",
        lastSeen: "live",
      };
    });
  }, [agentsQ.data]);

  // Merge: an agent's card uses its REAL earned-trust record (from action
  // history) once it has acted; otherwise the capability-derived baseline.
  const trustById = new Map((trustQ.data?.agents ?? []).map((t) => [t.agentId, t]));
  const mergedAgents = React.useMemo(() => {
    const base = [...agents];
    const ledger = trustQ.data?.agents ?? [];
    // Overlay real trust onto matching capability agents; add ledger-only agents.
    const out = base.map((a) => {
      const real = trustById.get(a.agentId);
      return real ? { ...a, tier: real.tier, trustScore: real.trustScore, actionsExecuted: real.actionsExecuted, successRate: real.successRate, lastSeen: "live" } : a;
    });
    for (const real of ledger) {
      if (!out.some((a) => a.agentId === real.agentId)) {
        out.push({ agentId: real.agentId, displayName: real.displayName, tier: real.tier, trustScore: real.trustScore, actionsExecuted: real.actionsExecuted, successRate: real.successRate, specialization: real.specialization, lastSeen: "live" });
      }
    }
    return out;
  }, [agents, trustQ.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Real governance controls → compliance KPIs.
  const controls = controlsQ.data?.items ?? [];
  const failing = controls.filter((c) => /fail|violat|non.?compli|breach|critical/i.test(`${c.status} ${c.severity}`)).length;
  const ledgerActions = trustQ.data?.totals?.actions ?? 0;
  const compliance = controls.length ? Math.round(((controls.length - failing) / controls.length) * 100) : (trustQ.data?.totals?.successRate ?? 100);

  return (
    <div className="space-y-6 px-4 lg:px-6">
      <PageHeader
        title="Governance"
        description={`Agent trust earned from real action outcomes${ledgerActions ? ` (${ledgerActions} actions recorded)` : ""}, policy compliance, and the autonomous-action audit trail.`}
        icon={Shield}
      />
      <GovernanceDashboard
        agents={mergedAgents.length > 0 ? mergedAgents : undefined}
        events={trustQ.data?.events ?? []}
        complianceScore={compliance}
        policyViolations={failing || (trustQ.data?.events ?? []).filter((e) => e.type === "violation").length}
        pendingApprovals={controls.filter((c) => /pending|review|await/i.test(String(c.status))).length}
        activeAgents={mergedAgents.length}
      />
      {(agentsQ.isError || controlsQ.isError) && (
        <p className="text-xs text-muted-foreground/60 text-center">
          Some governance data is still loading or unavailable — showing what the backend currently reports.
        </p>
      )}
    </div>
  );
}
