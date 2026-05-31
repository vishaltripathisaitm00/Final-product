"use client";

import * as React from "react";
import { motion } from "framer-motion";
import {
  Eye,
  Brain,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  Activity,
  Server,
  ShieldCheck,
} from "lucide-react";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useRoutingStatus } from "@/lib/api";
import type { PhaseRouting, RoutingChainEntry } from "@/lib/api/schemas";

// Display names — never expose internal provider IDs to users
const _PROVIDER_LABEL: Record<string, string> = {
  cerebras:    "Inference Cluster A",
  groq:        "Inference Cluster B",
  sambanova:   "Inference Cluster C",
  openrouter:  "Inference Gateway",
  openai:      "Cloud Intelligence",
  anthropic:   "Reasoning Core",
  ollama:      "Local Inference",
  custom:      "Custom Endpoint",
};

// Model label stripping — never surface raw model IDs
const _MODEL_LABEL: Record<string, string> = {
  // cerebras
  "llama-3.3-70b":                                "Cognition 70B",
  "llama3.1-8b":                                  "Swift 8B",
  "llama-4-scout-17b-16e-instruct":               "Scout 17B",
  // groq
  "llama-3.3-70b-versatile":                      "Versatile 70B",
  "llama-3.1-8b-instant":                         "Instant 8B",
  "mixtral-8x7b-32768":                           "Mixture Expert 8x7B",
  "gemma2-9b-it":                                 "Gemma 9B",
  // sambanova
  "Meta-Llama-3.3-70B-Instruct":                  "High-Capacity 70B",
  "Meta-Llama-3.1-8B-Instruct":                   "Rapid 8B",
  "Meta-Llama-3.1-405B-Instruct":                 "Flagship 405B",
  // openrouter free
  "deepseek/deepseek-r1:free":                     "Deep Reasoner (Free)",
  "meta-llama/llama-3.3-70b-instruct:free":       "Agentic 70B (Free)",
  "thudm/glm-4-5-air:free":                       "Conversational Air (Free)",
  "mistralai/mistral-7b-instruct:free":           "Efficient 7B (Free)",
  // openrouter premium
  "deepseek/deepseek-r1":                         "Deep Reasoner (Premium)",
  "anthropic/claude-opus-4":                      "Elite Reasoning (Premium)",
  "openai/gpt-4o":                                "Tool-Calling (Premium)",
  "google/gemini-2.5-pro":                        "Long-Context 2M (Premium)",
};

function labelProvider(id: string): string {
  return _PROVIDER_LABEL[id] ?? "Intelligence Node";
}

function labelModel(raw: string | null | undefined): string {
  if (!raw) return "—";
  return _MODEL_LABEL[raw] ?? "Language Model";
}

// ── Phase metadata ─────────────────────────────────────────────
const PHASE_META = {
  see: {
    icon: Eye,
    label: "Observe",
    description: "Real-time signal ingestion, anomaly detection, platform monitoring",
    color: "text-info",
    bg: "bg-info/10",
    border: "border-info/20",
  },
  predict: {
    icon: Brain,
    label: "Predict",
    description: "Root-cause reasoning, impact forecasting, pattern synthesis",
    color: "text-violet-500",
    bg: "bg-violet-500/10",
    border: "border-violet-500/20",
  },
  heal: {
    icon: Wrench,
    label: "Heal",
    description: "Autonomous remediation planning, action generation, rollout verification",
    color: "text-success",
    bg: "bg-success/10",
    border: "border-success/20",
  },
} as const;

type PhaseKey = keyof typeof PHASE_META;

function ProviderNode({
  entry,
  index,
  isPrimary,
}: {
  entry: RoutingChainEntry;
  index: number;
  isPrimary: boolean;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.07 }}
      className={`relative flex items-center gap-3 rounded-xl border p-3 ${
        isPrimary
          ? "border-primary/30 bg-primary/5"
          : "border-border/50 bg-card/60"
      }`}
    >
      <div
        className={`size-8 rounded-lg flex items-center justify-center shrink-0 ${
          isPrimary ? "bg-primary/15 text-primary" : "bg-muted/50 text-muted-foreground"
        }`}
      >
        <Server className="size-4" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs font-semibold truncate">
            {labelProvider(entry.provider_id)}
          </span>
          {isPrimary && (
            <Badge className="text-[9px] h-4 px-1.5 bg-primary/15 text-primary border-0">
              primary
            </Badge>
          )}
        </div>
        <span className="text-[11px] text-muted-foreground truncate block mt-0.5">
          {labelModel(entry.active_model)}
        </span>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <div className="size-1.5 rounded-full bg-success animate-pulse" />
        <span className="text-[10px] text-muted-foreground">live</span>
      </div>
    </motion.div>
  );
}

function PhaseCard({ routing }: { routing: PhaseRouting }) {
  const phase = routing.phase as PhaseKey;
  const meta = PHASE_META[phase];
  const Icon = meta.icon;

  return (
    <Card className={`border ${meta.border} card-premium`}>
      <CardHeader className="pb-3">
        <div className="flex items-start gap-3">
          <div className={`size-10 rounded-xl flex items-center justify-center shrink-0 ${meta.bg}`}>
            <Icon className={`size-5 ${meta.color}`} />
          </div>
          <div className="min-w-0">
            <CardTitle className="text-sm">{meta.label}</CardTitle>
            <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
              {meta.description}
            </p>
          </div>
          <div className="ml-auto shrink-0">
            {routing.primary ? (
              <Badge
                variant="outline"
                className="text-[10px] border-success/40 text-success"
              >
                <CheckCircle2 className="size-2.5 mr-1" />
                active
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[10px] border-warning/40 text-warning">
                <AlertTriangle className="size-2.5 mr-1" />
                no route
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-0">
        {routing.chain.length === 0 ? (
          <div className="rounded-lg bg-muted/30 border border-dashed border-border/40 py-5 text-center">
            <AlertTriangle className="size-4 text-warning mx-auto mb-1.5" />
            <p className="text-xs text-muted-foreground">
              No provider configured for this phase.
            </p>
            <p className="text-[11px] text-muted-foreground/60 mt-0.5">
              Add a provider in Settings to enable {meta.label.toLowerCase()} intelligence.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {routing.chain.map((entry, i) => (
              <React.Fragment key={entry.provider_id + i}>
                <ProviderNode entry={entry} index={i} isPrimary={i === 0} />
                {i < routing.chain.length - 1 && (
                  <div className="flex items-center justify-center py-0.5">
                    <ChevronRight className="size-3 text-muted-foreground/40 rotate-90" />
                    <span className="text-[9px] text-muted-foreground/40 ml-1">fallback</span>
                  </div>
                )}
              </React.Fragment>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SkeletonPhase() {
  return (
    <Card className="border-border/40">
      <CardHeader className="pb-3">
        <div className="flex items-start gap-3">
          <Skeleton className="size-10 rounded-xl" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-3 w-40" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0 space-y-2">
        <Skeleton className="h-14 rounded-xl" />
        <Skeleton className="h-14 rounded-xl" />
      </CardContent>
    </Card>
  );
}

export default function ModelsPage() {
  const { data, isLoading, isError } = useRoutingStatus();

  const healthColor =
    data?.health === "operational"
      ? "text-success"
      : data?.health === "degraded"
      ? "text-warning"
      : "text-muted-foreground";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Intelligence Router"
        description="Live routing chains for each cognition phase — Observe, Predict, Heal."
        icon={Activity}
      />

      <div className="px-4 lg:px-6 space-y-5">
        {/* Summary bar */}
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center gap-3"
        >
          {isLoading ? (
            <>
              <Skeleton className="h-8 w-32 rounded-full" />
              <Skeleton className="h-8 w-24 rounded-full" />
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 rounded-full border border-border/50 bg-card/80 px-3 py-1.5">
                <ShieldCheck className={`size-3.5 ${healthColor}`} />
                <span className={`text-xs font-medium capitalize ${healthColor}`}>
                  {data?.health ?? "unknown"}
                </span>
              </div>
              <div className="flex items-center gap-2 rounded-full border border-border/50 bg-card/80 px-3 py-1.5">
                <Activity className="size-3.5 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">
                  {data?.active_provider_count ?? 0} of {data?.total_provider_count ?? 0} providers active
                </span>
              </div>
            </>
          )}
        </motion.div>

        {/* Phase routing cards */}
        {isLoading ? (
          <div className="grid gap-4 lg:grid-cols-3">
            <SkeletonPhase />
            <SkeletonPhase />
            <SkeletonPhase />
          </div>
        ) : isError ? (
          <div className="rounded-xl border border-destructive/20 bg-destructive/5 py-12 text-center">
            <AlertTriangle className="size-5 text-destructive mx-auto mb-2" />
            <p className="text-sm font-medium">Could not load routing status</p>
            <p className="text-xs text-muted-foreground mt-1">
              Check that the intelligence layer is running.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            {(data?.routing ?? []).map((r, i) => (
              <motion.div
                key={r.phase}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1 }}
              >
                <PhaseCard routing={r} />
              </motion.div>
            ))}
          </div>
        )}

        {/* Legend */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 }}
          className="rounded-xl border border-border/40 bg-muted/20 px-4 py-3 flex flex-wrap gap-x-6 gap-y-2"
        >
          <div className="flex items-center gap-2">
            <div className="size-1.5 rounded-full bg-success" />
            <span className="text-[11px] text-muted-foreground">Live — receiving requests</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge className="text-[9px] h-4 px-1.5 bg-primary/15 text-primary border-0">primary</Badge>
            <span className="text-[11px] text-muted-foreground">First in fallback chain</span>
          </div>
          <div className="flex items-center gap-2">
            <ChevronRight className="size-3 text-muted-foreground/60 rotate-90" />
            <span className="text-[11px] text-muted-foreground">Fallback order (top → bottom)</span>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
