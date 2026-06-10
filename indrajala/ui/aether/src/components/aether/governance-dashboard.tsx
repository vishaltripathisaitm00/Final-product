"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Shield, TrendingUp, AlertTriangle, CheckCircle2, Users, Activity, Lock, BarChart3 } from "lucide-react";
import { AgentTrustCard, type AgentTrustCardProps, type TrustTier } from "./agent-trust-card";
import { KPICard } from "./kpi-card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";

interface PolicyEvent {
  id: string;
  timestamp: string;
  type: "promotion" | "demotion" | "policy_change" | "violation" | "approval";
  agentId: string;
  description: string;
  severity: "info" | "warning" | "critical";
}

interface GovernanceDashboardProps {
  agents?: AgentTrustCardProps[];
  events?: PolicyEvent[];
  complianceScore?: number;
  policyViolations?: number;
  pendingApprovals?: number;
  activeAgents?: number;
}

const SAMPLE_AGENTS: AgentTrustCardProps[] = [
  { agentId: "agent-heal-01", displayName: "Healer Alpha", tier: "TRUSTED",    trustScore: 87, actionsExecuted: 4320, successRate: 96.2, specialization: "Infrastructure", lastSeen: "2m ago" },
  { agentId: "agent-obs-02",  displayName: "Observer Beta", tier: "SUPERVISED", trustScore: 62, actionsExecuted: 1108, successRate: 88.4, specialization: "Observability",  lastSeen: "5m ago" },
  { agentId: "agent-sec-03",  displayName: "Sentinel Gamma",tier: "AUTONOMOUS", trustScore: 96, actionsExecuted: 9812, successRate: 99.1, specialization: "Security",       lastSeen: "just now", promoted: true },
  { agentId: "agent-net-04",  displayName: "NetWarden Delta",tier: "RESTRICTED", trustScore: 34, actionsExecuted: 221,  successRate: 71.0, specialization: "Networking",     lastSeen: "12m ago" },
];

const SAMPLE_EVENTS: PolicyEvent[] = [
  { id: "ev-1", timestamp: "2m ago",  type: "promotion",     agentId: "agent-sec-03",  description: "Sentinel Gamma promoted to AUTONOMOUS after 1000-action milestone", severity: "info" },
  { id: "ev-2", timestamp: "15m ago", type: "violation",     agentId: "agent-net-04",  description: "NetWarden Delta exceeded rate limit, demoted to RESTRICTED",         severity: "warning" },
  { id: "ev-3", timestamp: "1h ago",  type: "policy_change", agentId: "system",        description: "Max parallel agents increased from 4 → 8 (board vote: 5/5)",        severity: "info" },
  { id: "ev-4", timestamp: "2h ago",  type: "approval",      agentId: "agent-heal-01", description: "Healer Alpha requested and received HITL approval for node drain",   severity: "info" },
  { id: "ev-5", timestamp: "3h ago",  type: "violation",     agentId: "agent-obs-02",  description: "Observer Beta read unauthorized secret path (auto-blocked)",         severity: "critical" },
];

const SEV_COLOR = { info: "var(--success)", warning: "var(--warning)", critical: "var(--destructive)" } as const;
const EVT_ICON  = { promotion: TrendingUp, demotion: AlertTriangle, policy_change: Lock, violation: AlertTriangle, approval: CheckCircle2 };

export function GovernanceDashboard({
  agents = SAMPLE_AGENTS,
  events = SAMPLE_EVENTS,
  complianceScore = 94,
  policyViolations = 2,
  pendingApprovals = 1,
  activeAgents = agents.length,
}: GovernanceDashboardProps) {
  const [selectedTier, setSelectedTier] = React.useState<TrustTier | "ALL">("ALL");

  const tierOptions: Array<TrustTier | "ALL"> = ["ALL", "AUTONOMOUS", "TRUSTED", "SUPERVISED", "RESTRICTED", "UNTRUSTED"];
  const filtered = selectedTier === "ALL" ? agents : agents.filter((a) => a.tier === selectedTier);

  return (
    <div className="space-y-6">
      {/* KPI row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard label="Compliance Score" value={`${complianceScore}%`} icon={Shield}        accent="success"      description="Weighted policy adherence across all active agents" />
        <KPICard label="Active Agents"    value={activeAgents}          icon={Users}         accent="primary"      description="Agents currently registered and reporting heartbeat" />
        <KPICard label="Policy Violations"value={policyViolations}      icon={AlertTriangle} accent="destructive"  description="Violations detected in the last 24 hours" />
        <KPICard label="Pending Approvals"value={pendingApprovals}       icon={CheckCircle2}  accent="warning"      description="HITL approvals awaiting operator action" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Agent trust grid */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Shield className="size-4 text-primary" aria-hidden />
              Agent Trust Registry
            </h3>
            <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Filter by trust tier">
              {tierOptions.map((t) => (
                <button
                  key={t}
                  onClick={() => setSelectedTier(t)}
                  aria-pressed={selectedTier === t}
                  className="text-[9px] uppercase tracking-widest font-semibold px-2 py-1 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  style={{
                    background: selectedTier === t ? "var(--primary)" : "transparent",
                    color: selectedTier === t ? "var(--primary-foreground)" : "var(--muted-foreground)",
                    borderColor: selectedTier === t ? "var(--primary)" : "var(--border)",
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {filtered.map((agent) => (
              <AgentTrustCard key={agent.agentId} {...agent} />
            ))}
            {filtered.length === 0 && (
              <p className="col-span-2 text-sm text-muted-foreground text-center py-8">
                No agents in {selectedTier} tier.
              </p>
            )}
          </div>
        </div>

        {/* Policy event log */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Activity className="size-4 text-primary" aria-hidden />
            Policy Event Log
          </h3>
          <ScrollArea className="h-[380px] rounded-xl border bg-card p-3">
            {events.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center py-12">
                <Activity className="size-7 text-muted-foreground/30" aria-hidden />
                <p className="text-xs text-muted-foreground/60">No policy events recorded yet.</p>
                <p className="text-[10px] text-muted-foreground/40 max-w-[200px]">Promotions, violations, and approvals will appear here as agents act.</p>
              </div>
            )}
            <ol className="space-y-2" aria-label="Policy events timeline">
              {events.map((ev) => {
                const Icon = EVT_ICON[ev.type];
                return (
                  <motion.li
                    key={ev.id}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="flex gap-3 text-sm"
                  >
                    <div className="mt-0.5 shrink-0">
                      <Icon className="size-3.5" style={{ color: SEV_COLOR[ev.severity] }} aria-hidden />
                    </div>
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <p className="text-xs leading-snug">{ev.description}</p>
                      <div className="flex items-center gap-2">
                        <span className="text-[9px] font-mono text-muted-foreground">{ev.timestamp}</span>
                        <Badge variant="outline" className="text-[8px] h-3.5 px-1">
                          {ev.type.replace("_", " ")}
                        </Badge>
                      </div>
                    </div>
                  </motion.li>
                );
              })}
            </ol>
          </ScrollArea>
        </div>
      </div>

      {/* Compliance bar */}
      <div className="rounded-xl border bg-card p-4 flex items-center gap-4">
        <BarChart3 className="size-5 text-primary shrink-0" aria-hidden />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-medium">Overall Platform Compliance</span>
            <span className="text-xs font-mono tabular-nums" style={{ color: "var(--success)" }}>{complianceScore}%</span>
          </div>
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${complianceScore}%` }}
              transition={{ duration: 1.2, ease: "easeOut" }}
              className="h-full rounded-full"
              style={{ background: "var(--success)" }}
              role="progressbar"
              aria-valuenow={complianceScore}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Compliance score ${complianceScore}%`}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
