"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Bot, RefreshCw, Cpu, Zap } from "lucide-react";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useAgents } from "@/lib/api";

const AGENT_META: Record<string, { icon: string; desc: string }> = {
  TriageAgent:    { icon: "⚡", desc: "Initial classification, severity scoring, ownership routing." },
  EvidenceAgent:  { icon: "🔍", desc: "Gathers logs, metrics, traces, manifests for diagnosis." },
  SandboxAgent:   { icon: "🧪", desc: "Spawns ephemeral environments and runs proposed fixes." },
  PolicyAgent:    { icon: "🛡", desc: "Enforces compliance, RBAC, blast-radius, approval policy." },
  FixDesignAgent: { icon: "✨", desc: "Synthesizes patches, manifests, rollback plans." },
  RolloutAgent:   { icon: "🚀", desc: "Executes approved changes against the cluster." },
  VerificationAgent: { icon: "✅", desc: "Validates that the fix resolved the signal." },
  RollbackAgent:  { icon: "↩",  desc: "Reverts state cleanly on failure." },
};

export default function AgentsPage() {
  const agents = useAgents();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agent Fleet"
        description="The autonomous swarm — every role, every state, in real time."
        icon={Bot}
        actions={
          <Button variant="outline" size="sm" onClick={() => agents.refetch()}>
            <RefreshCw className="size-3.5" />
            <span className="ml-1.5 hidden sm:inline">Refresh</span>
          </Button>
        }
      />

      <div className="px-4 lg:px-6">
        {agents.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-44" />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {agents.data?.agents.map((a, i) => {
              const meta = AGENT_META[a.role] ?? { icon: "◆", desc: "Custom role." };
              const accent =
                a.status === "running" ? "var(--success)" :
                a.status === "error"   ? "var(--destructive)" :
                                          "var(--muted-foreground)";
              return (
                <motion.div
                  key={a.role}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05, ease: [0.16, 1, 0.3, 1] }}
                >
                  <Card className="lift card-premium relative overflow-hidden">
                    <div
                      className="absolute top-0 left-0 right-0 h-px"
                      style={{ background: `linear-gradient(90deg, transparent, ${accent}, transparent)` }}
                    />
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div
                            className="size-10 rounded-xl flex items-center justify-center text-lg"
                            style={{
                              background: `color-mix(in oklch, ${accent} 14%, transparent)`,
                              color: accent,
                            }}
                          >
                            <span>{meta.icon}</span>
                          </div>
                          <div className="min-w-0">
                            <CardTitle className="text-sm">{a.role}</CardTitle>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span
                                className="size-1.5 rounded-full status-dot"
                                style={{ background: accent }}
                              />
                              <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono">
                                {a.status}
                              </span>
                            </div>
                          </div>
                        </div>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          L3
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs text-muted-foreground leading-relaxed">{meta.desc}</p>

                      <div className="mt-4 grid grid-cols-2 gap-2 text-[10px]">
                        <div className="rounded-md border bg-muted/30 px-2.5 py-1.5">
                          <p className="uppercase tracking-wider text-muted-foreground">Last run</p>
                          <p className="font-mono mt-0.5">3m ago</p>
                        </div>
                        <div className="rounded-md border bg-muted/30 px-2.5 py-1.5">
                          <p className="uppercase tracking-wider text-muted-foreground">Success</p>
                          <p className="font-mono mt-0.5 text-success">98.4%</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
