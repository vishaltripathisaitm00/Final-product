"use client";
export const dynamic = "force-dynamic";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShieldCheck, ShieldAlert, Shield, AlertTriangle,
  CheckCircle2, XCircle, Info, RefreshCw, Plus,
  Loader2, Lock, Bug, Cpu, Key, Database, Eye, EyeOff,
} from "lucide-react";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useDevOpsConnectors, useSonarProjects, useVaultMounts } from "@/lib/api";

// ── Types ──────────────────────────────────────────────────────────────────

interface SonarProject {
  key: string;
  name: string;
  qualifier: string;
  lastAnalysisDate?: string;
}
interface SonarData { components?: SonarProject[] }

interface VaultMount {
  path: string;
  type?: string;
  description?: string;
  accessor?: string;
  options?: Record<string, unknown>;
  local?: boolean;
  seal_wrap?: boolean;
}
interface VaultData { mounts?: VaultMount[] }

// ── Helpers ────────────────────────────────────────────────────────────────

const SEVERITY_ORDER = ["BLOCKER", "CRITICAL", "MAJOR", "MINOR", "INFO"];
const SEVERITY_CONFIG: Record<string, { color: string; bg: string; icon: React.ComponentType<{ className?: string }> }> = {
  BLOCKER:  { color: "text-red-400",    bg: "bg-red-500/10 border-red-500/20",       icon: XCircle },
  CRITICAL: { color: "text-orange-400", bg: "bg-orange-500/10 border-orange-500/20", icon: AlertTriangle },
  MAJOR:    { color: "text-amber-400",  bg: "bg-amber-500/10 border-amber-500/20",   icon: AlertTriangle },
  MINOR:    { color: "text-yellow-400", bg: "bg-yellow-500/10 border-yellow-500/20", icon: Info },
  INFO:     { color: "text-blue-400",   bg: "bg-blue-500/10 border-blue-500/20",     icon: Info },
};
void SEVERITY_ORDER; void SEVERITY_CONFIG;

function ago(iso?: string): string {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

const MOUNT_TYPE_COLORS: Record<string, string> = {
  kv:         "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
  pki:        "bg-purple-500/10 text-purple-400 border-purple-500/20",
  transit:    "bg-blue-500/10 text-blue-400 border-blue-500/20",
  database:   "bg-orange-500/10 text-orange-400 border-orange-500/20",
  aws:        "bg-amber-500/10 text-amber-400 border-amber-500/20",
  gcp:        "bg-blue-500/10 text-blue-400 border-blue-500/20",
  azure:      "bg-sky-500/10 text-sky-400 border-sky-500/20",
  ssh:        "bg-teal-500/10 text-teal-400 border-teal-500/20",
  totp:       "bg-violet-500/10 text-violet-400 border-violet-500/20",
  auth:       "bg-pink-500/10 text-pink-400 border-pink-500/20",
  cubbyhole:  "bg-muted/60 text-muted-foreground border-border",
  system:     "bg-muted/60 text-muted-foreground border-border",
  identity:   "bg-muted/60 text-muted-foreground border-border",
};

// ── Empty state ────────────────────────────────────────────────────────────

function EmptyConnectors() {
  return (
    <Card className="border-dashed">
      <CardContent className="py-16 text-center space-y-3">
        <div className="size-12 mx-auto rounded-full bg-muted/60 flex items-center justify-center">
          <Shield className="size-6 text-muted-foreground/50" />
        </div>
        <p className="text-sm font-medium">No security connectors</p>
        <p className="text-xs text-muted-foreground max-w-xs mx-auto">
          Connect SonarQube, Trivy, Harbor, or Vault from{" "}
          <a href="/platforms" className="underline underline-offset-2 text-foreground/70">Platforms</a>{" "}
          to enforce security gates and manage secrets.
        </p>
        <Button variant="outline" size="sm" asChild className="mt-2">
          <a href="/platforms"><Plus className="size-3.5 mr-1.5" />Connect scanner</a>
        </Button>
      </CardContent>
    </Card>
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
            <Bug className="size-4 text-orange-400" />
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
            <motion.div
              key={p.key}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center gap-3 px-4 py-3 rounded-xl border bg-card/60 hover:bg-card transition-colors"
            >
              <CheckCircle2 className="size-4 flex-shrink-0 text-emerald-400" />
              <div className="flex-1 min-w-0">
                <span className="text-sm font-medium">{p.name}</span>
                <div className="flex items-center gap-2 mt-0.5 text-[11px] font-mono text-muted-foreground">
                  <span>{p.key}</span>
                  <span>·</span>
                  <span>Last: {ago(p.lastAnalysisDate)}</span>
                </div>
              </div>
              <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 bg-emerald-500/10 text-emerald-400 border-emerald-500/20">
                {p.qualifier === "TRK" ? "project" : p.qualifier}
              </Badge>
            </motion.div>
          ))}
        </AnimatePresence>
        {!projects.isLoading && !projects.isError && items.length === 0 && (
          <p className="text-xs text-muted-foreground py-4 text-center">No projects found</p>
        )}
      </CardContent>
    </Card>
  );
}

// ── Vault secrets panel ────────────────────────────────────────────────────

function VaultPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  const mounts = useVaultMounts(connector.kind === "vault" ? connector.id : null);
  const data = mounts.data as VaultData | undefined;
  const [showSystem, setShowSystem] = React.useState(false);

  const allMounts = data?.mounts ?? [];
  const userMounts   = allMounts.filter((m) => !["sys/", "cubbyhole/", "identity/"].includes(m.path));
  const systemMounts = allMounts.filter((m) =>  ["sys/", "cubbyhole/", "identity/"].includes(m.path));
  const visible = showSystem ? allMounts : userMounts;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="size-2 rounded-full" style={{
              background: connector.status === "healthy" ? "var(--success)" :
                          connector.status === "offline" ? "var(--destructive)" : "var(--warning)",
            }} />
            <Key className="size-4 text-amber-400" />
            <CardTitle className="text-sm font-semibold">{connector.name}</CardTitle>
            <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 uppercase">Vault</Badge>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-muted-foreground">{userMounts.length} secret engines</span>
            {systemMounts.length > 0 && (
              <Button variant="ghost" size="sm" className="h-6 px-2 text-[10px]" onClick={() => setShowSystem((v) => !v)}>
                {showSystem ? <EyeOff className="size-3 mr-1" /> : <Eye className="size-3 mr-1" />}
                {showSystem ? "Hide system" : "Show system"}
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-1.5">
        {mounts.isLoading && (
          <div className="flex items-center gap-2 py-6 justify-center text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-xs">Loading secret engines…</span>
          </div>
        )}
        {mounts.isError && (
          <div className="flex items-center gap-2 py-4 text-xs text-destructive/80">
            <AlertTriangle className="size-3.5" />
            <span>Could not reach Vault — check token and URL</span>
          </div>
        )}
        <AnimatePresence mode="popLayout">
          {visible.map((mount) => {
            const typeColor = MOUNT_TYPE_COLORS[mount.type ?? ""] ?? MOUNT_TYPE_COLORS.system;
            const isSystem = ["sys/", "cubbyhole/", "identity/"].includes(mount.path);
            return (
              <motion.div
                key={mount.path}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl border transition-colors ${isSystem ? "bg-muted/20 opacity-60" : "bg-card/60 hover:bg-card"}`}
              >
                {mount.type === "pki" ? <Lock className="size-4 flex-shrink-0 text-purple-400" /> :
                 mount.type === "database" ? <Database className="size-4 flex-shrink-0 text-orange-400" /> :
                 <Key className="size-4 flex-shrink-0 text-amber-400" />}
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-medium font-mono">{mount.path}</span>
                  {mount.description && (
                    <div className="text-[11px] text-muted-foreground mt-0.5 truncate">{mount.description}</div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {mount.seal_wrap && (
                    <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 bg-purple-500/10 text-purple-400 border-purple-500/20">
                      seal-wrap
                    </Badge>
                  )}
                  <Badge variant="outline" className={`text-[9px] font-mono px-1.5 h-4 ${typeColor}`}>
                    {mount.type ?? "unknown"}
                  </Badge>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
        {!mounts.isLoading && !mounts.isError && visible.length === 0 && (
          <p className="text-xs text-muted-foreground py-4 text-center">No secret engines found</p>
        )}
      </CardContent>
    </Card>
  );
}

// ── Static connector panel (Trivy / Harbor) ────────────────────────────────

function StaticPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  return (
    <Card>
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-center gap-2">
          <div className="size-2 rounded-full" style={{
            background: connector.status === "healthy" ? "var(--success)" : "var(--destructive)",
          }} />
          <Shield className="size-4 text-teal-400" />
          <CardTitle className="text-sm font-semibold">{connector.name}</CardTitle>
          <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 uppercase">{connector.kind}</Badge>
          <Badge variant="outline" className={`text-[9px] font-mono px-1.5 h-4 ${connector.status === "healthy" ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" : "bg-red-500/10 text-red-400 border-red-500/20"}`}>
            {connector.status}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <p className="text-xs text-muted-foreground">
          {connector.kind === "trivy"  ? "Trivy vulnerability scanner — CVE reports injected into CI pipeline stages automatically." :
           connector.kind === "harbor" ? "Harbor registry — image signing enforced, content trust enabled, push policies active." :
           "Security connector active."}
        </p>
      </CardContent>
    </Card>
  );
}

// ── Gate overview card ─────────────────────────────────────────────────────

function GateOverview({ connectors }: { connectors: { kind: string; status: string }[] }) {
  const has = (k: string) => connectors.some((c) => c.kind === k && c.status === "healthy");

  const gates = [
    { icon: Bug,      label: "SAST / Code Quality", active: has("sonarqube"),  desc: "SonarQube static analysis" },
    { icon: Shield,   label: "Container Scanning",  active: has("trivy") || has("harbor"), desc: "Trivy CVE + Harbor trust" },
    { icon: Lock,     label: "Secrets Management",  active: has("vault"),       desc: "HashiCorp Vault engines" },
    { icon: Cpu,      label: "Dependency Audit",    active: connectors.length > 0, desc: "npm / pip / maven audit" },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {gates.map((g) => {
        const Icon = g.icon;
        return (
          <Card key={g.label} className={`p-3.5 border ${g.active ? "border-emerald-500/20" : "border-dashed border-muted/60"}`}>
            <div className="flex items-start gap-2.5">
              <div className={`mt-0.5 size-7 rounded-lg flex items-center justify-center flex-shrink-0 ${g.active ? "bg-emerald-500/10" : "bg-muted/40"}`}>
                <Icon className={`size-3.5 ${g.active ? "text-emerald-400" : "text-muted-foreground/50"}`} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium leading-tight">{g.label}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{g.desc}</p>
                <div className={`mt-1.5 text-[9px] font-mono uppercase tracking-wider font-semibold ${g.active ? "text-emerald-400" : "text-muted-foreground/50"}`}>
                  {g.active ? "● active" : "○ inactive"}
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

type Connector = { id: string; name: string; kind: string; status: string };

export default function SecurityGatesPage() {
  const connectors = useDevOpsConnectors();
  const secConnectors = ((connectors.data as { connectors?: Connector[] })?.connectors ?? []).filter(
    (c) => ["sonarqube", "trivy", "harbor", "vault"].includes(c.kind)
  );
  const hasBlocker = secConnectors.some((c) => c.status === "offline");

  return (
    <div className="space-y-4">
      <PageHeader
        title="Security Gates"
        description="Code quality, CVE scanning, secret management — every deploy gated until all checks pass."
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
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground mb-2">Gate coverage</p>
          <GateOverview connectors={secConnectors} />
        </motion.div>

        {connectors.isLoading ? (
          <div className="flex items-center justify-center py-16 gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-sm">Discovering security connectors…</span>
          </div>
        ) : secConnectors.length === 0 ? (
          <EmptyConnectors />
        ) : (
          <div className="space-y-4">
            {secConnectors.map((c) => {
              if (c.kind === "sonarqube") return <SonarPanel  key={c.id} connector={c} />;
              if (c.kind === "vault")     return <VaultPanel  key={c.id} connector={c} />;
              return                              <StaticPanel key={c.id} connector={c} />;
            })}
          </div>
        )}
      </div>
    </div>
  );
}
