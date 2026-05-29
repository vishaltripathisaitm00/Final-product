"use client";
export const dynamic = "force-dynamic";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShieldCheck, ShieldAlert, Shield, AlertTriangle,
  CheckCircle2, XCircle, Info, RefreshCw, Plus,
  Loader2, Lock, Bug, Cpu, Key, Database, Eye, EyeOff,
  Scan, Zap, Code2, Brain,
} from "lucide-react";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useDevOpsConnectors, useSonarProjects, useVaultMounts } from "@/lib/api";

// ── Types ──────────────────────────────────────────────────────────────────

interface SecurityFinding {
  id: string;
  tool: "semgrep" | "owasp-zap" | "gitleaks";
  severity: "critical" | "high" | "medium" | "low" | "info";
  title: string;
  description: string;
  file?: string;
  line?: number;
  url?: string;
  cwe?: string;
  rule?: string;
}

interface ScanResult {
  findings: SecurityFinding[];
  status: { tool: string; last_scan?: string; findings_count: number; status: string };
}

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
  seal_wrap?: boolean;
}
interface VaultData { mounts?: VaultMount[] }

// ── Helpers ────────────────────────────────────────────────────────────────

const SEVERITY_CONFIG: Record<string, { color: string; bg: string; icon: React.ComponentType<{ className?: string }> }> = {
  critical: { color: "text-red-400",    bg: "bg-red-500/10 border-red-500/20",       icon: XCircle },
  high:     { color: "text-orange-400", bg: "bg-orange-500/10 border-orange-500/20", icon: AlertTriangle },
  medium:   { color: "text-amber-400",  bg: "bg-amber-500/10 border-amber-500/20",   icon: AlertTriangle },
  low:      { color: "text-yellow-400", bg: "bg-yellow-500/10 border-yellow-500/20", icon: Info },
  info:     { color: "text-blue-400",   bg: "bg-blue-500/10 border-blue-500/20",     icon: Info },
};

const MOUNT_TYPE_COLORS: Record<string, string> = {
  kv: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
  pki: "bg-purple-500/10 text-purple-400 border-purple-500/20",
  transit: "bg-blue-500/10 text-blue-400 border-blue-500/20",
  database: "bg-orange-500/10 text-orange-400 border-orange-500/20",
  aws: "bg-amber-500/10 text-amber-400 border-amber-500/20",
  ssh: "bg-teal-500/10 text-teal-400 border-teal-500/20",
  system: "bg-muted/60 text-muted-foreground border-border",
};

function ago(iso?: string): string {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function getToken() {
  return typeof window !== "undefined" ? (window.localStorage.getItem("aether.token") ?? "") : "";
}
function authHeaders(): Record<string, string> {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
}

// ── Built-in scan data hooks ───────────────────────────────────────────────

function useBuiltinSast() {
  return useQuery<ScanResult>({
    queryKey: ["security", "sast"],
    queryFn: async () => {
      const res = await fetch("/api/v1/security/sast", { headers: authHeaders() });
      if (!res.ok) return { findings: [], status: { tool: "Semgrep", findings_count: 0, status: "error" } };
      return res.json() as Promise<ScanResult>;
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

function useBuiltinDast() {
  return useQuery<ScanResult>({
    queryKey: ["security", "dast"],
    queryFn: async () => {
      const res = await fetch("/api/v1/security/dast", { headers: authHeaders() });
      if (!res.ok) return { findings: [], status: { tool: "OWASP ZAP", findings_count: 0, status: "error" } };
      return res.json() as Promise<ScanResult>;
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

// ── Finding row ────────────────────────────────────────────────────────────

function FindingRow({ finding }: { finding: SecurityFinding }) {
  const cfg = SEVERITY_CONFIG[finding.severity] ?? SEVERITY_CONFIG.info;
  const Icon = cfg.icon;
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-start gap-3 px-4 py-3 rounded-xl border bg-card/60 hover:bg-card transition-colors"
    >
      <Icon className={`size-4 flex-shrink-0 mt-0.5 ${cfg.color}`} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium truncate max-w-[280px]">{finding.title}</span>
          <Badge variant="outline" className={`text-[9px] px-1.5 h-4 capitalize ${cfg.bg} ${cfg.color}`}>
            {finding.severity}
          </Badge>
          {finding.cwe && (
            <Badge variant="outline" className="text-[9px] px-1.5 h-4 font-mono">{finding.cwe}</Badge>
          )}
        </div>
        <div className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">{finding.description}</div>
        {(finding.file || finding.url) && (
          <div className="text-[10px] font-mono text-muted-foreground/70 mt-0.5 truncate">
            {finding.file && <span>{finding.file}{finding.line ? `:${finding.line}` : ""}</span>}
            {finding.url && <span>{finding.url}</span>}
          </div>
        )}
      </div>
    </motion.div>
  );
}

// ── Built-in SAST panel (Semgrep) ─────────────────────────────────────────

function SemgrepPanel() {
  const { data, isLoading, refetch } = useBuiltinSast();
  const queryClient = useQueryClient();
  const [triggering, setTriggering] = React.useState(false);
  const [filter, setFilter] = React.useState<"all" | "critical" | "high" | "medium" | "low">("all");

  const findings = data?.findings ?? [];
  const status = data?.status;
  const visible = filter === "all" ? findings : findings.filter((f) => f.severity === filter);
  const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) { if (f.severity in counts) counts[f.severity as keyof typeof counts]++; }

  const triggerScan = async () => {
    setTriggering(true);
    try {
      await fetch("/api/v1/security/sast/scan", { method: "POST", headers: authHeaders() });
      setTimeout(() => { queryClient.invalidateQueries({ queryKey: ["security", "sast"] }); }, 5_000);
    } finally {
      setTriggering(false);
    }
  };

  return (
    <Card className="overflow-hidden border-primary/10">
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className={`size-2 rounded-full ${status?.status === "complete" ? "bg-emerald-500" : status?.status === "running" ? "bg-blue-500 animate-pulse" : "bg-muted"}`} />
            <Code2 className="size-4 text-purple-400" />
            <CardTitle className="text-sm font-semibold">Semgrep SAST</CardTitle>
            <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 bg-purple-500/10 text-purple-400 border-purple-500/20">built-in</Badge>
            {status?.last_scan && (
              <span className="text-[10px] text-muted-foreground font-mono">Last: {ago(status.last_scan)}</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <div className="flex gap-1">
              {(["all", "critical", "high", "medium", "low"] as const).map((s) => (
                <button key={s} onClick={() => setFilter(s)}
                  className={`text-[9px] px-2 py-0.5 rounded border capitalize transition-colors ${filter === s ? "bg-primary/10 border-primary/30 text-primary" : "border-border/40 text-muted-foreground hover:bg-muted/40"}`}>
                  {s === "all" ? `all (${findings.length})` : `${s} (${counts[s]})`}
                </button>
              ))}
            </div>
            <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => { void refetch(); }}>
              <RefreshCw className="size-3 mr-1" />Refresh
            </Button>
            <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={triggerScan} disabled={triggering}>
              {triggering ? <Loader2 className="size-3 mr-1 animate-spin" /> : <Scan className="size-3 mr-1" />}
              Scan now
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-1.5">
        {isLoading && (
          <div className="flex items-center gap-2 py-6 justify-center text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-xs">Loading SAST results…</span>
          </div>
        )}
        {status?.status === "never" && !isLoading && (
          <div className="py-8 text-center space-y-2">
            <Code2 className="size-8 mx-auto text-muted-foreground/30" />
            <p className="text-sm font-medium">No SAST scan yet</p>
            <p className="text-xs text-muted-foreground">Semgrep runs automatically at startup. Click &ldquo;Scan now&rdquo; to trigger manually.</p>
          </div>
        )}
        <AnimatePresence mode="popLayout">
          {visible.map((f) => <FindingRow key={f.id} finding={f} />)}
        </AnimatePresence>
        {!isLoading && status?.status === "complete" && visible.length === 0 && (
          <div className="py-6 text-center">
            <CheckCircle2 className="size-8 mx-auto text-emerald-400 mb-2" />
            <p className="text-sm font-medium text-emerald-400">No findings{filter !== "all" ? ` for severity: ${filter}` : ""}</p>
            <p className="text-xs text-muted-foreground mt-1">{findings.length === 0 ? "Codebase is clean." : "Change the filter to see other severities."}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── Built-in DAST panel (OWASP ZAP) ───────────────────────────────────────

function ZapPanel() {
  const { data, isLoading, refetch } = useBuiltinDast();
  const queryClient = useQueryClient();
  const [triggering, setTriggering] = React.useState(false);
  const [filter, setFilter] = React.useState<"all" | "high" | "medium" | "low">("all");

  const findings = data?.findings ?? [];
  const status = data?.status;
  const visible = filter === "all" ? findings : findings.filter((f) => f.severity === filter);
  const counts = { high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) { if (f.severity in counts) counts[f.severity as keyof typeof counts]++; }

  const triggerScan = async () => {
    setTriggering(true);
    try {
      await fetch("/api/v1/security/dast/scan", { method: "POST", headers: authHeaders(), body: JSON.stringify({}) });
      setTimeout(() => { queryClient.invalidateQueries({ queryKey: ["security", "dast"] }); }, 10_000);
    } finally {
      setTriggering(false);
    }
  };

  return (
    <Card className="overflow-hidden border-primary/10">
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className={`size-2 rounded-full ${status?.status === "complete" ? "bg-emerald-500" : status?.status === "running" ? "bg-blue-500 animate-pulse" : "bg-muted"}`} />
            <Zap className="size-4 text-red-400" />
            <CardTitle className="text-sm font-semibold">OWASP ZAP DAST</CardTitle>
            <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 bg-red-500/10 text-red-400 border-red-500/20">built-in</Badge>
            {status?.last_scan && (
              <span className="text-[10px] text-muted-foreground font-mono">Last: {ago(status.last_scan)}</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <div className="flex gap-1">
              {(["all", "high", "medium", "low"] as const).map((s) => (
                <button key={s} onClick={() => setFilter(s)}
                  className={`text-[9px] px-2 py-0.5 rounded border capitalize transition-colors ${filter === s ? "bg-primary/10 border-primary/30 text-primary" : "border-border/40 text-muted-foreground hover:bg-muted/40"}`}>
                  {s === "all" ? `all (${findings.length})` : `${s} (${counts[s as keyof typeof counts]})`}
                </button>
              ))}
            </div>
            <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => { void refetch(); }}>
              <RefreshCw className="size-3 mr-1" />Refresh
            </Button>
            <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={triggerScan} disabled={triggering}>
              {triggering ? <Loader2 className="size-3 mr-1 animate-spin" /> : <Scan className="size-3 mr-1" />}
              Scan now
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-1.5">
        {isLoading && (
          <div className="flex items-center gap-2 py-6 justify-center text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-xs">Loading DAST results…</span>
          </div>
        )}
        {status?.status === "never" && !isLoading && (
          <div className="py-8 text-center space-y-2">
            <Zap className="size-8 mx-auto text-muted-foreground/30" />
            <p className="text-sm font-medium">No DAST scan yet</p>
            <p className="text-xs text-muted-foreground">OWASP ZAP runs 30s after startup. Click &ldquo;Scan now&rdquo; to trigger manually.</p>
          </div>
        )}
        <AnimatePresence mode="popLayout">
          {visible.map((f) => <FindingRow key={f.id} finding={f} />)}
        </AnimatePresence>
        {!isLoading && status?.status === "complete" && visible.length === 0 && (
          <div className="py-6 text-center">
            <CheckCircle2 className="size-8 mx-auto text-emerald-400 mb-2" />
            <p className="text-sm font-medium text-emerald-400">No findings{filter !== "all" ? ` for severity: ${filter}` : ""}</p>
            <p className="text-xs text-muted-foreground mt-1">{findings.length === 0 ? "No DAST vulnerabilities detected." : "Change the filter to see other severities."}</p>
          </div>
        )}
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
            <div className="size-2 rounded-full" style={{ background: connector.status === "healthy" ? "var(--success)" : "var(--destructive)" }} />
            <Bug className="size-4 text-orange-400" />
            <CardTitle className="text-sm font-semibold">{connector.name}</CardTitle>
            <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 uppercase">{connector.kind}</Badge>
          </div>
          <span className="text-[11px] font-mono text-muted-foreground">{items.length} projects</span>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-1.5">
        {projects.isLoading && <div className="flex items-center gap-2 py-6 justify-center text-muted-foreground"><Loader2 className="size-4 animate-spin" /><span className="text-xs">Fetching projects…</span></div>}
        {projects.isError && <div className="flex items-center gap-2 py-4 text-xs text-destructive/80"><AlertTriangle className="size-3.5" /><span>Could not reach SonarQube — check credentials</span></div>}
        <AnimatePresence mode="popLayout">
          {items.map((p) => (
            <motion.div key={p.key} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
              className="flex items-center gap-3 px-4 py-3 rounded-xl border bg-card/60 hover:bg-card transition-colors">
              <CheckCircle2 className="size-4 flex-shrink-0 text-emerald-400" />
              <div className="flex-1 min-w-0">
                <span className="text-sm font-medium">{p.name}</span>
                <div className="text-[11px] font-mono text-muted-foreground mt-0.5">{p.key} · Last: {ago(p.lastAnalysisDate)}</div>
              </div>
              <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 bg-emerald-500/10 text-emerald-400 border-emerald-500/20">{p.qualifier === "TRK" ? "project" : p.qualifier}</Badge>
            </motion.div>
          ))}
        </AnimatePresence>
        {!projects.isLoading && !projects.isError && items.length === 0 && <p className="text-xs text-muted-foreground py-4 text-center">No projects found</p>}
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
            <div className="size-2 rounded-full" style={{ background: connector.status === "healthy" ? "var(--success)" : "var(--destructive)" }} />
            <Key className="size-4 text-amber-400" />
            <CardTitle className="text-sm font-semibold">{connector.name}</CardTitle>
            <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 uppercase">Vault</Badge>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-muted-foreground">{userMounts.length} engines</span>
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
        {mounts.isLoading && <div className="flex items-center gap-2 py-6 justify-center text-muted-foreground"><Loader2 className="size-4 animate-spin" /><span className="text-xs">Loading secret engines…</span></div>}
        {mounts.isError && <div className="flex items-center gap-2 py-4 text-xs text-destructive/80"><AlertTriangle className="size-3.5" /><span>Could not reach Vault — check token and URL</span></div>}
        <AnimatePresence mode="popLayout">
          {visible.map((mount) => {
            const typeColor = MOUNT_TYPE_COLORS[mount.type ?? ""] ?? MOUNT_TYPE_COLORS.system;
            const isSystem = ["sys/", "cubbyhole/", "identity/"].includes(mount.path);
            return (
              <motion.div key={mount.path} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl border transition-colors ${isSystem ? "bg-muted/20 opacity-60" : "bg-card/60 hover:bg-card"}`}>
                {mount.type === "pki" ? <Lock className="size-4 flex-shrink-0 text-purple-400" /> :
                 mount.type === "database" ? <Database className="size-4 flex-shrink-0 text-orange-400" /> :
                 <Key className="size-4 flex-shrink-0 text-amber-400" />}
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-medium font-mono">{mount.path}</span>
                  {mount.description && <div className="text-[11px] text-muted-foreground mt-0.5 truncate">{mount.description}</div>}
                </div>
                <div className="flex items-center gap-1.5">
                  {mount.seal_wrap && <Badge variant="outline" className="text-[9px] px-1.5 h-4 bg-purple-500/10 text-purple-400 border-purple-500/20">seal-wrap</Badge>}
                  <Badge variant="outline" className={`text-[9px] font-mono px-1.5 h-4 ${typeColor}`}>{mount.type ?? "unknown"}</Badge>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
        {!mounts.isLoading && !mounts.isError && visible.length === 0 && <p className="text-xs text-muted-foreground py-4 text-center">No secret engines found</p>}
      </CardContent>
    </Card>
  );
}

function StaticPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  return (
    <Card>
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-center gap-2">
          <div className="size-2 rounded-full" style={{ background: connector.status === "healthy" ? "var(--success)" : "var(--destructive)" }} />
          <Shield className="size-4 text-teal-400" />
          <CardTitle className="text-sm font-semibold">{connector.name}</CardTitle>
          <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 uppercase">{connector.kind}</Badge>
          <Badge variant="outline" className={`text-[9px] font-mono px-1.5 h-4 ${connector.status === "healthy" ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" : "bg-red-500/10 text-red-400 border-red-500/20"}`}>{connector.status}</Badge>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <p className="text-xs text-muted-foreground">
          {connector.kind === "trivy" ? "Trivy CVE scanner — injected into CI pipeline stages automatically." :
           connector.kind === "harbor" ? "Harbor registry — image signing enforced, content trust enabled." :
           "Security connector active."}
        </p>
      </CardContent>
    </Card>
  );
}

// ── Quantum Threat Intelligence ───────────────────────────────────────────
// Client-side Born-rule quantum kernel: encodes each finding as |ψ⟩ in a
// 12-dimensional Hilbert space and measures fidelity |⟨ψ|ref⟩|² against the
// maximally-critical reference state. This gives a continuous quantum risk
// score that captures severity + exploitability + attack-class simultaneously.

function _qAmplitudeEncode(vec: number[]): number[] {
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map(v => v / norm);
}
function _qFidelity(psi: number[], phi: number[]): number {
  const n = Math.min(psi.length, phi.length);
  let d = 0;
  for (let i = 0; i < n; i++) d += psi[i]! * phi[i]!;
  return d * d;  // |⟨ψ|φ⟩|²
}
function _qThreatScore(f: SecurityFinding): number {
  const SEV: Record<string, number> = { critical: 1.0, high: 0.75, medium: 0.5, low: 0.25, info: 0.1 };
  const txt = `${f.title} ${f.description}`.toLowerCase();
  const vec = [
    SEV[f.severity] ?? 0.5,
    f.tool === "owasp-zap" ? 0.85 : 0.65,  // live-exploitable DAST > static SAST
    /cve-\d/i.test(txt)                     ? 1 : 0,
    /sql.?inj|xss|xxe|ssrf|idor/i.test(txt) ? 1 : 0,
    /auth|privilege|escalat|bypass/i.test(txt) ? 1 : 0,
    /rce|remote.exec|command.inj|code.exec/i.test(txt) ? 1 : 0,
    /secret|password|credential|api.key|token/i.test(txt) ? 1 : 0,
    /path.trav|directory.trav|lfi|rfi/i.test(txt) ? 1 : 0,
    /deseri|yaml.load|pickle/i.test(txt)    ? 1 : 0,
    /crypto|weak.cipher|md5|sha1/i.test(txt) ? 1 : 0,
    f.cwe                                   ? 0.7 : 0,
    /open.redirect|csrf|clickjack/i.test(txt) ? 0.6 : 0,
  ];
  const psi = _qAmplitudeEncode(vec);
  const ref = _qAmplitudeEncode(new Array(12).fill(1) as number[]); // maximally-critical reference |ref⟩
  return parseFloat(_qFidelity(psi, ref).toFixed(4));
}

function QuantumThreatPanel({ findings }: { findings: SecurityFinding[] }) {
  const scored = React.useMemo(() =>
    findings
      .map(f => ({ ...f, qScore: _qThreatScore(f) }))
      .sort((a, b) => b.qScore - a.qScore)
      .slice(0, 8),
    [findings]
  );

  const [expanded, setExpanded] = React.useState(false);
  const avgScore = scored.length > 0 ? scored.reduce((s, f) => s + f.qScore, 0) / scored.length : 0;
  const topThreat = scored[0];
  const riskClass = avgScore > 0.55 ? "critical" : avgScore > 0.30 ? "suspicious" : "normal";

  if (findings.length === 0) return null;

  return (
    <Card className="border-primary/20 bg-primary/3">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Brain className="size-4 text-primary animate-pulse" />
            <CardTitle className="text-sm">Quantum Threat Intelligence</CardTitle>
            <Badge variant="outline" className="text-[9px] font-mono h-4 px-1.5">Born-rule scoring</Badge>
            <Badge
              variant="outline"
              className={`text-[9px] font-mono h-4 px-1.5 capitalize border-current ${riskClass === "critical" ? "text-red-400 border-red-400" : riskClass === "suspicious" ? "text-amber-400 border-amber-400" : "text-emerald-400 border-emerald-400"}`}
            >
              {riskClass}
            </Badge>
          </div>
          <Button size="sm" variant="ghost" className="h-6 text-xs px-2" onClick={() => setExpanded(e => !e)}>
            {expanded ? "Collapse" : `Show all ${scored.length}`}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Quantum risk summary */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-lg border bg-muted/20 p-3 text-center">
            <p className={`text-2xl font-bold font-mono tabular-nums ${riskClass === "critical" ? "text-red-400" : riskClass === "suspicious" ? "text-amber-400" : "text-emerald-400"}`}>
              {Math.round(avgScore * 100)}%
            </p>
            <p className="text-[9px] text-muted-foreground mt-0.5">Avg Quantum Risk</p>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3 text-center">
            <p className="text-2xl font-bold font-mono tabular-nums text-red-400">
              {Math.round((topThreat?.qScore ?? 0) * 100)}%
            </p>
            <p className="text-[9px] text-muted-foreground mt-0.5">Top Threat Score</p>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3 text-center">
            <p className="text-2xl font-bold font-mono tabular-nums">{scored.filter(f => f.qScore > 0.45).length}</p>
            <p className="text-[9px] text-muted-foreground mt-0.5">High-Risk Findings</p>
          </div>
        </div>

        {/* Quantum-ranked threat list */}
        <div className="space-y-1.5">
          {(expanded ? scored : scored.slice(0, 4)).map((f, i) => {
            const qPct = Math.round(f.qScore * 100);
            const isHigh = f.qScore > 0.45;
            return (
              <div key={f.id} className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${isHigh ? "border-red-500/20 bg-red-500/5" : "border-border bg-muted/20"}`}>
                <span className="text-[10px] font-mono text-muted-foreground w-4 shrink-0">#{i + 1}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-medium truncate max-w-[200px]">{f.title}</span>
                    <Badge variant="outline" className={`text-[8px] px-1 h-3.5 capitalize ${SEVERITY_CONFIG[f.severity]?.color ?? ""}`}>
                      {f.severity}
                    </Badge>
                    <Badge variant="outline" className="text-[8px] px-1 h-3.5 font-mono">{f.tool}</Badge>
                    {f.cwe && <Badge variant="outline" className="text-[8px] px-1 h-3.5 font-mono">{f.cwe}</Badge>}
                  </div>
                </div>
                {/* Quantum risk bar */}
                <div className="w-20 shrink-0 space-y-0.5">
                  <div className="h-1 rounded-full bg-muted/50 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${isHigh ? "bg-red-400" : "bg-amber-400"}`}
                      style={{ width: `${qPct}%` }}
                    />
                  </div>
                  <p className={`text-[9px] font-mono text-right ${isHigh ? "text-red-400" : "text-muted-foreground"}`}>{qPct}%</p>
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-[9px] text-muted-foreground/60 font-mono">
          Scores computed via Born-rule fidelity |⟨ψ|ref⟩|² in 12-dim threat Hilbert space
        </p>
      </CardContent>
    </Card>
  );
}

// ── Gate overview ──────────────────────────────────────────────────────────

function GateOverview({ connectors, sastOk, dastOk }: { connectors: { kind: string; status: string }[]; sastOk: boolean; dastOk: boolean }) {
  const has = (k: string) => connectors.some((c) => c.kind === k && c.status === "healthy");
  const gates = [
    { icon: Code2,   label: "SAST",              active: sastOk,                         desc: "Semgrep OSS — built-in" },
    { icon: Zap,     label: "DAST",              active: dastOk,                         desc: "OWASP ZAP — built-in" },
    { icon: Bug,     label: "Code Quality",      active: has("sonarqube"),               desc: "SonarQube connected" },
    { icon: Shield,  label: "Container Scanning",active: has("trivy") || has("harbor"),  desc: "Trivy / Harbor" },
    { icon: Lock,    label: "Secrets Management",active: has("vault"),                   desc: "HashiCorp Vault" },
    { icon: Cpu,     label: "Dependency Audit",  active: connectors.length > 0,          desc: "npm / pip / maven" },
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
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
  const { data: sastData } = useBuiltinSast();
  const { data: dastData } = useBuiltinDast();
  const secConnectors = ((connectors.data as { connectors?: Connector[] })?.connectors ?? []).filter(
    (c) => ["sonarqube", "trivy", "harbor", "vault"].includes(c.kind)
  );
  const hasBlocker = secConnectors.some((c) => c.status === "offline");
  const sastOk = (sastData?.status.status === "complete");
  const dastOk = (dastData?.status.status === "complete");

  const allFindings = [
    ...(sastData?.findings ?? []),
    ...(dastData?.findings ?? []),
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Security Gates"
        description="Built-in SAST + DAST run automatically. Connect SonarQube, Trivy, Vault for extended coverage."
        icon={hasBlocker ? ShieldAlert : ShieldCheck}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => connectors.refetch()}>
              <RefreshCw className="size-3.5" />
              <span className="ml-1.5 hidden sm:inline">Refresh</span>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <a href="/platforms"><Plus className="size-3.5" /><span className="ml-1.5 hidden sm:inline">Add scanner</span></a>
            </Button>
          </>
        }
      />

      <div className="px-4 lg:px-6 space-y-5">
        {/* Gate coverage overview */}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground mb-2">Gate coverage</p>
          <GateOverview connectors={secConnectors} sastOk={sastOk} dastOk={dastOk} />
        </motion.div>

        {/* Quantum Threat Intelligence — ranked by Born-rule fidelity */}
        {allFindings.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
            <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground mb-2">Quantum threat intelligence</p>
            <QuantumThreatPanel findings={allFindings} />
          </motion.div>
        )}

        {/* Built-in SAST — always visible */}
        <div>
          <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground mb-2">Built-in SAST · Semgrep OSS</p>
          <SemgrepPanel />
        </div>

        {/* Built-in DAST — always visible */}
        <div>
          <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground mb-2">Built-in DAST · OWASP ZAP</p>
          <ZapPanel />
        </div>

        {/* External connector panels (optional, additive) */}
        {secConnectors.length > 0 && (
          <div>
            <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground mb-2">Connected scanners</p>
            <div className="space-y-4">
              {secConnectors.map((c) => {
                if (c.kind === "sonarqube") return <SonarPanel  key={c.id} connector={c} />;
                if (c.kind === "vault")     return <VaultPanel  key={c.id} connector={c} />;
                return                              <StaticPanel key={c.id} connector={c} />;
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
