"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Layers,
  Bot,
  Cpu,
  Brain,
  Activity,
  AlertTriangle,
} from "lucide-react";

import { AetherConstellation } from "@/components/aether/constellation";
import { TimeScrubber } from "@/components/aether/time-scrubber";
import { KPICard } from "@/components/aether/kpi-card";
import { Gauge } from "@/components/aether/gauge";
import { SwarmActivityChart } from "@/components/aether/swarm-activity-chart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  useAgents,
  useCards,
  useLearningPatterns,
  useModels,
} from "@/lib/api";

export default function DashboardPage() {
  const cards = useCards();
  const agents = useAgents();
  const models = useModels();
  const patterns = useLearningPatterns();

  const openCards = cards.data?.cards.filter((c) => c.status !== "closed").length ?? 0;
  const criticalCards = cards.data?.cards.filter((c) => c.severity === "critical").length ?? 0;
  const activeAgents = agents.data?.agents.filter((a) => a.status === "running").length ?? 0;
  const totalAgents = agents.data?.agents.length ?? 0;
  const modelCount = models.data?.models.length ?? 0;
  const patternCount = patterns.data?.patterns.length ?? 0;

  const spark = (seed: number) =>
    Array.from({ length: 18 }, (_, i) =>
      Math.round(20 + Math.sin(i * 0.6 + seed) * 14 + Math.cos(i * 0.3 + seed) * 6 + 20)
    );

  return (
    <div className="px-4 lg:px-6 space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <motion.h1
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-3xl font-semibold tracking-tight"
          >
            Command Center
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.06 }}
            className="text-sm text-muted-foreground mt-1"
          >
            A living spatial view of your autonomous infrastructure.
          </motion.p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="font-mono text-xs">
            <span className="size-1.5 rounded-full bg-success mr-1.5 inline-block status-dot" />
            v2.0 Aether
          </Badge>
        </div>
      </div>

      <AetherConstellation />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard
          label="Open Cards"
          value={cards.isLoading ? "…" : openCards}
          icon={Layers}
          accent="primary"
          loading={cards.isLoading}
          sparklineData={spark(1)}
          delta={openCards > 0 ? { value: 12.4, positive: false } : undefined}
        />
        <KPICard
          label="Critical"
          value={cards.isLoading ? "…" : criticalCards}
          icon={AlertTriangle}
          accent="destructive"
          loading={cards.isLoading}
          sparklineData={spark(2)}
        />
        <KPICard
          label="Active Agents"
          value={agents.isLoading ? "…" : `${activeAgents}/${totalAgents}`}
          icon={Bot}
          accent="info"
          loading={agents.isLoading}
          sparklineData={spark(3)}
        />
        <KPICard
          label="Models"
          value={models.isLoading ? "…" : modelCount}
          icon={Cpu}
          accent="success"
          loading={models.isLoading}
          sparklineData={spark(4)}
        />
      </div>

      <TimeScrubber />

      {/* Swarm activity chart — full-width, dim background */}
      <Card className="z-2">
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <div className="section-header">
            <span className="eyebrow">Last 24 hours</span>
            <span className="title">Swarm Activity</span>
          </div>
          <div className="flex items-center gap-3 text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full" style={{ background: "var(--chart-1)" }} />
              cards
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full" style={{ background: "var(--chart-2)" }} />
              agents
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full" style={{ background: "var(--chart-3)" }} />
              approvals
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <SwarmActivityChart />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Agent Fleet</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Real-time agent activity across the swarm
              </p>
            </div>
            <Badge variant="secondary" className="font-mono">
              {totalAgents} total
            </Badge>
          </CardHeader>
          <CardContent>
            {agents.isLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : (
              <ul className="space-y-1.5">
                {agents.data?.agents.map((a, i) => (
                  <motion.li
                    key={a.role}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.05 }}
                    className="flex items-center justify-between px-3 py-2.5 rounded-lg border bg-card/50 lift"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="size-2 rounded-full status-dot shrink-0"
                        style={{
                          background:
                            a.status === "running"
                              ? "var(--success)"
                              : a.status === "error"
                              ? "var(--destructive)"
                              : "var(--muted-foreground)",
                        }}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{a.role}</p>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono">
                          {a.status}
                        </p>
                      </div>
                    </div>
                    <Bot className="size-4 text-muted-foreground" />
                  </motion.li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Brain className="size-4" />
              Learning Signals
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              {patternCount} pattern{patternCount !== 1 ? "s" : ""} captured
            </p>
          </CardHeader>
          <CardContent>
            {patterns.isLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : (
              <ScrollArea className="h-[260px] pr-3">
                <ul className="space-y-2">
                  {patterns.data?.patterns.map((p, i) => (
                    <motion.li
                      key={p.pattern_name + i}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.05 }}
                      className="rounded-lg border bg-card/50 px-3 py-2.5 lift"
                    >
                      <p className="text-xs font-medium truncate">{p.pattern_name}</p>
                      <div className="flex items-center justify-between mt-1.5">
                        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          confidence
                        </span>
                        <span className="font-mono text-xs tabular-nums">
                          {Math.round(Number(p.confidence) * 100)}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1 rounded-full bg-muted overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${Number(p.confidence) * 100}%` }}
                          transition={{ duration: 0.8, delay: i * 0.05 + 0.2, ease: [0.16, 1, 0.3, 1] }}
                          className="h-full bg-primary"
                        />
                      </div>
                    </motion.li>
                  ))}
                </ul>
              </ScrollArea>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">Recent Cards</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              The latest incidents and remediations
            </p>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/cards">View all →</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {cards.isLoading ? (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full" />
              ))}
            </div>
          ) : (cards.data?.cards.length ?? 0) === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              <Activity className="size-6 mx-auto mb-2 opacity-40" />
              No cards yet. New signals will arrive here.
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {cards.data?.cards.slice(0, 6).map((c, i) => (
                <Link key={c.id} href={`/cards/${c.id}`} className="block">
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  className="rounded-xl border bg-card/50 p-3 lift block"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Badge
                      variant="outline"
                      className="font-mono text-[10px] py-0 px-1.5 h-4"
                      style={{
                        borderColor:
                          c.severity === "critical"
                            ? "var(--destructive)"
                            : c.severity === "high"
                            ? "var(--warning)"
                            : "var(--border)",
                        color:
                          c.severity === "critical"
                            ? "var(--destructive)"
                            : c.severity === "high"
                            ? "var(--warning)"
                            : "var(--muted-foreground)",
                      }}
                    >
                      {c.severity}
                    </Badge>
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono">
                      {c.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="text-sm font-medium mt-2 line-clamp-2">{c.title}</p>
                  {c.affected_service && (
                    <p className="text-[11px] text-muted-foreground mt-1 truncate font-mono">
                      {c.affected_cluster}/{c.affected_namespace}/{c.affected_service}
                    </p>
                  )}
                </motion.div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
