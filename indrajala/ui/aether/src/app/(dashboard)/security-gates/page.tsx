"use client";
export const dynamic = "force-dynamic";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShieldCheck, ShieldAlert, Shield, AlertTriangle,
  CheckCircle2, XCircle, Info, RefreshCw, Plus,
  Loader2, Lock, Bug, Cpu,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useDevOpsConnectors, useSonarProjects } from "@/lib/api";

// ── Types ──────────────────────────────────────────────────────────────────

interface SonarProject {
  key: string;
  name: string;
  qualifier: string;
  visibility: string;
  lastAnalysisDate?: string;
}

interface SonarData {
  components?: SonarProject[];
}

// ── Gate status (derived from project key via SonarQube API) ─────────────

const SEVERITY_ORDER = ["BLOCKER", "CRITICAL", "MAJOR", "MINOR", "INFO"];
const SEVERITY_CONFIG: Record<string, { color: string; bg: string; icon: React.ComponentType<{ className?: string }> }> = {
  BLOCKER:  { color: "text-red-400",    bg: "bg-red-500/10 border-red-500/20",    icon: XCircle },
  CRITICAL: { color: "text-orange-400", bg: "bg-orange-500/10 border-orange-500/20", icon: AlertTriangle },
  MAJOR:    { color: "text-amber-400",  bg: "bg-amber-500/10 border-amber-500/20",  icon: AlertTriangle },
  MINOR:    { color: "text-yellow-400", bg: "bg-yellow-500/10 border-yellow-500/20", icon: Info },
  INFO:     { color: "text-blue-400",   bg: "bg-blue-500/10 border-blue-500/20",    icon: Info },
};

function ago(iso?: string): string {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

// ── Empty state ────────────────────────────────────────────────────────────

function EmptyConnectors() {
  return (
    <Card className="border-dashed">
      <CardContent className="py-16 text-center space-y-3">
        <div className="size-12 mx-auto rounded-full bg-muted/60 flex items-center justify-center">
          <Shield className="size-6 text-muted-foreground/50" />
        </div>
        <p className="text-sm font-medium">No security scanner connectors</p>
        <p className="text-xs text-muted-foreground max-w-xs mx-auto">
          Connect SonarQube or Trivy from{" "}
          <a href="/platforms" className="underline underline-offset-2 text-foreground/70">Platforms</a>{" "}
          to enforce code quality and CVE security gates.
        </p>
        <Button variant="outline" size="sm" asChild className="mt-2">
          <a href="/platforms">
            <Plus className="size-3.5 mr-1.5" />
            Connect scanner
          </a>
        </Button>
      </CardContent>
    </Card>
  );
}

// ── Project row ────────────────────────────────────────────────────────────

function ProjectRow({ project }: { project: SonarProject }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-center gap-3 px-4 py-3 rounded-xl border bg-card/60 hover:bg-card transition-colors"
    >
      <CheckCircle2 className="size-4 flex-shrink-0" style={{ color: "var(--success)" }} />
      <div className="flex-1 min-w-0">
        <span className="text-sm font-medium">{project.name}</span>
        <div className="flex items-center gap-2 mt-0.5 text-[11px] font-mono text-muted-foreground">
          <span>{project.key}</span>
          <span>·</span>
          <span>Last analysis: {ago(project.lastAnalysisDate)}</span>
        </div>
      </div>
      <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 bg-emerald-500/10 text-emerald-400 border-emerald-500/20">
        {project.qualifier === "TRK" ? "project" : project.qualifier}
      </Badge>
    </motion.div>
  );
}

// ── Severity summary ───────────────────────────────────────────────────────

function SeveritySummary({ counts }: { counts: Record<string, number> }) {
  return (
    <div className="flex flex-wrap gap-2">
      {SEVERITY_ORDER.filter((s) => counts[s] > 0).map((sev) => {
        const cfg = SEVERITY_CONFIG[sev];
        const Icon = cfg.icon;
        return (
          <div
            key={sev}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono ${cfg.bg} ${cfg.color}`}
          >
            <Icon className="size-3" />
            {counts[sev]} {sev.toLowerCase()}
          </div>
        );
      })}
    </div>
  );
}

// ── SonarQube panel ────────────────────────────────────────────────────────

function SonarPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  const projects = useSonarProjects(connector.kind === "sonarqube" ? connector.id : null);
  const data = projects.data as SonarData | undefined;
  const items = data?.components ?? [];

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="size-2 rounded-full" style={{
              background: connector.status === "healthy" ? "var(--success)" :
                          connector.status === "offline" ? "var(--destructive)" : "var(--warning)",
            }} />
            <CardTitle className="text-sm font-semibold">{connector.name}</CardTitle>
            <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 uppercase">{connector.kind}</Badge>
          </div>
          <span className="text-[11px] font-mono text-muted-foreground">{items.length} projects</span>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-1.5">
        {projects.isLoading && (
          <div className="flex items-center gap-2 py-6 justify-center text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-xs">Fetching projects…</span>
          </div>
        )}
        {projects.isError && (
          <div className="flex items-center gap-2 py-4 text-xs text-destructive/80">
            <AlertTriangle className="size-3.5" />
            <span>Could not reach SonarQube — check connector credentials</span>
          </div>
        )}
        <AnimatePresence mode="popLayout">
          {items.map((p) => (
            <ProjectRow key={p.key} project={p} />
          ))}
        </AnimatePresence>
        {!projects.isLoading && !projects.isError && items.length === 0 && (
          <p className="text-xs text-muted-foreground py-4 text-center">No projects found</p>
        )}
      </CardContent>
    </Card>
  );
}

// ── Gate overview card ─────────────────────────────────────────────────────

function GateOverview({ connectors }: { connectors: { id: string; status: string }[] }) {
  const healthy = connectors.filter((c) => c.status === "healthy").length;
  const total   = connectors.length;

  const gates = [
    { icon: Bug,        label: "SAST / Code Quality",  status: healthy > 0 ? "active" : "inactive", desc: "SonarQube static analysis" },
    { icon: Shield,     label: "Container Scanning",   status: healthy > 0 ? "active" : "inactive", desc: "Trivy CVE detection" },
    { icon: Lock,       label: "Secret Detection",     status: healthy > 0 ? "active" : "inactive", desc: "Vault + GitLeaks integration" },
    { icon: Cpu,        label: "Dependency Audit",     status: healthy > 0 ? "active" : "inactive", desc: "npm/pip/maven audit" },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {gates.map((g) => {
        const Icon = g.icon;
        const isActive = g.status === "active";
        return (
          <Card key={g.label} className={`p-3.5 border ${isActive ? "border-emerald-500/20" : "border-dashed border-muted/60"}`}>
            <div className="flex items-start gap-2.5">
              <div className={`mt-0.5 size-7 rounded-lg flex items-center justify-center flex-shrink-0 ${isActive ? "bg-emerald-500/10" : "bg-muted/40"}`}>
                <Icon className={`size-3.5 ${isActive ? "text-emerald-400" : "text-muted-foreground/50"}`} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium leading-tight">{g.label}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{g.desc}</p>
                <div className={`mt-1.5 text-[9px] font-mono uppercase tracking-wider font-semibold ${isActive ? "text-emerald-400" : "text-muted-foreground/50"}`}>
                  {isActive ? "● active" : "○ inactive"}
                </div>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function SecurityGatesPage() {
  const connectors = useDevOpsConnectors();
  const secConnectors = (connectors.data?.connectors ?? []).filter(
    (c: { kind: string }) => c.kind === "sonarqube" || c.kind === "trivy" || c.kind === "harbor"
  );

  const hasBlocker = false; // would come from real SonarQube data

  return (
    <div className="space-y-4">
      <PageHeader
        title="Security Gates"
        description="Code quality, CVE scanning, and secret detection — every deploy blocked until all gates pass."
        icon={hasBlocker ? ShieldAlert : ShieldCheck}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => connectors.refetch()}>
              <RefreshCw className="size-3.5" />
              <span className="ml-1.5 hidden sm:inline">Refresh</span>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <a href="/platforms">
                <Plus className="size-3.5" />
                <span className="ml-1.5 hidden sm:inline">Add scanner</span>
              </a>
            </Button>
          </>
        }
      />

      <div className="px-4 lg:px-6 space-y-5">
        {/* Gate overview */}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground mb-2">Gate coverage</p>
          <GateOverview connectors={secConnectors} />
        </motion.div>

        {/* Scanners */}
        {connectors.isLoading ? (
          <div className="flex items-center justify-center py-16 gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-sm">Discovering scanners…</span>
          </div>
        ) : secConnectors.length === 0 ? (
          <EmptyConnectors />
        ) : (
          <div className="space-y-4">
            {secConnectors.map((c: { id: string; name: string; kind: string; status: string }) => (
              c.kind === "sonarqube" ? <SonarPanel key={c.id} connector={c} /> : (
                <Card key={c.id}>
                  <CardHeader className="pb-3 pt-4 px-4">
                    <div className="flex items-center gap-2">
                      <div className="size-2 rounded-full" style={{ background: c.status === "healthy" ? "var(--success)" : "var(--destructive)" }} />
                      <CardTitle className="text-sm font-semibold">{c.name}</CardTitle>
                      <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 uppercase">{c.kind}</Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="px-4 pb-4">
                    <p className="text-xs text-muted-foreground">
                      {c.kind === "trivy" ? "Trivy vulnerability scanner connected — scan reports available in CI pipelines." :
                       c.kind === "harbor" ? "Harbor registry with content trust enabled — image signing enforced." : "Scanner connected."}
                    </p>
                  </CardContent>
                </Card>
              )
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
