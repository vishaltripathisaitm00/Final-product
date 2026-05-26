import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { useSelection, useToasts, useUI } from "@/lib/store";
import { hasPermission } from "@/lib/auth";
import { useAuth } from "@/lib/authStore";
import { fmtRelative, stableSpark } from "@/lib/utils";
import { Sparkline } from "@/components/Sparkline";
import { HoverTip } from "@/components/HoverTip";
import { Modal } from "@/components/Modal";
import { I, type IconName } from "@/lib/icons";
import { GovernanceDashboard } from "@/components/governance/GovernanceDashboard";


type DomainKey =
  | "security"
  | "automation"
  | "connectors"
  | "governance"
  | "assets"
  | "observability"
  | "incidents"
  | "recovery"
  | "agents"
  | "portal"
  | "docs"
  | "devtools";

type RecordItem = Record<string, unknown> & { id: string; name?: string; title?: string; status?: string };

type DomainConfig = {
  key: DomainKey;
  title: string;
  eyebrow: string;
  description: string;
  icon: IconName;
  queryKey: string;
  query: () => Promise<RecordItem[]>;
  primaryAction: string;
  tabs: string[];
  columns: string[];
  accent: string;
};

const asRecordItems = <T extends { id: string }>(items: T[]): RecordItem[] =>
  items.map((item) => item as unknown as RecordItem);

const configs: Record<DomainKey, DomainConfig> = {
  security: {
    key: "security",
    title: "Security",
    eyebrow: "Risk · scans · secrets",
    description: "SAST, DAST, SCA, container, secrets, and infrastructure scans in one AETHER surface.",
    icon: "shield",
    queryKey: "security-scans",
    query: () => api.securityScans().then(asRecordItems),
    primaryAction: "Launch scan",
    tabs: ["all", "failed", "running", "passed"],
    columns: ["type", "target", "status", "owner", "coveragePct"],
    accent: "var(--rose)",
  },
  automation: {
    key: "automation",
    title: "Automation",
    eyebrow: "Runbooks · triggers · approvals",
    description: "Workflow automation for healing, rotation, deploy guardrails, and operator approvals.",
    icon: "automation",
    queryKey: "automation-workflows",
    query: () => api.automationWorkflows().then(asRecordItems),
    primaryAction: "Create workflow",
    tabs: ["all", "enabled", "paused", "failing"],
    columns: ["trigger", "status", "owner", "successRatePct", "runCount24h"],
    accent: "var(--sky)",
  },
  connectors: {
    key: "connectors",
    title: "Connectors",
    eyebrow: "Integrations · webhooks · sync",
    description: "Cloud, Git, identity, data, observability, and security connectors feeding the lattice.",
    icon: "connector",
    queryKey: "connectors",
    query: async () => asRecordItems([...(await api.connectors()), ...(await api.webhooks())]),
    primaryAction: "Bind connector",
    tabs: ["all", "connected", "degraded", "failing"],
    columns: ["provider", "status", "owner", "latencyMs", "successRatePct"],
    accent: "var(--mint)",
  },
  governance: {
    key: "governance",
    title: "Governance",
    eyebrow: "RBAC · controls · evidence",
    description: "Compliance controls, evidence, risk owners, and audit posture without leaving AETHER.",
    icon: "governance",
    queryKey: "governance-controls",
    query: () => api.governanceControls().then(asRecordItems),
    primaryAction: "Collect evidence",
    tabs: ["all", "compliant", "partial", "non_compliant"],
    columns: ["framework", "control", "status", "owner", "risk"],
    accent: "var(--gold)",
  },
  assets: {
    key: "assets",
    title: "Assets",
    eyebrow: "CMDB · dependencies · lifecycle",
    description: "Inventory, ownership, criticality, dependency hints, lifecycle, and monthly cost.",
    icon: "assets",
    queryKey: "assets-inventory",
    query: () => api.assetsInventory().then(asRecordItems),
    primaryAction: "Register asset",
    tabs: ["all", "prod", "stage", "deprecated"],
    columns: ["category", "environment", "owner", "criticality", "lifecycle"],
    accent: "var(--violet)",
  },
  observability: {
    key: "observability",
    title: "Observability",
    eyebrow: "Metrics · logs · traces · SLOs",
    description: "Signals from logs, metrics, traces, alerts, and SLO windows with drawer drilldown.",
    icon: "observability",
    queryKey: "observability-signals",
    query: () => api.observabilitySignals().then(asRecordItems),
    primaryAction: "Open RCA",
    tabs: ["all", "nominal", "warning", "critical"],
    columns: ["kind", "source", "status", "value", "window"],
    accent: "var(--sky)",
  },
  incidents: {
    key: "incidents",
    title: "Incidents",
    eyebrow: "Active · on-call · postmortems",
    description: "Incident command, escalation posture, responders, and postmortem context.",
    icon: "incident",
    queryKey: "incidents",
    query: () => api.incidents().then(asRecordItems),
    primaryAction: "Declare incident",
    tabs: ["all", "active", "watching", "resolved"],
    columns: ["severity", "service", "status", "owner", "responders"],
    accent: "var(--amber)",
  },
  recovery: {
    key: "recovery",
    title: "Recovery",
    eyebrow: "Backups · restore · rollback",
    description: "Backup schedules, restore readiness, rollback bundles, RPO/RTO, and DR verification.",
    icon: "recovery",
    queryKey: "recovery",
    query: () => api.recoveryPlans().then(asRecordItems),
    primaryAction: "Start restore",
    tabs: ["all", "verified", "running", "ready"],
    columns: ["target", "status", "owner", "rpo", "rto"],
    accent: "var(--mint)",
  },
  agents: {
    key: "agents",
    title: "Agents",
    eyebrow: "Policies · sandbox · MCP",
    description: "AI agent control, sandboxing, MCP bridges, policies, and audit-ready autonomy.",
    icon: "agents",
    queryKey: "agents",
    query: () => api.agents().then(asRecordItems),
    primaryAction: "Deploy agent",
    tabs: ["all", "online", "guarded", "offline"],
    columns: ["mode", "status", "model", "policy", "updatedAt"],
    accent: "var(--violet)",
  },
  portal: {
    key: "portal",
    title: "Portal",
    eyebrow: "Catalog · templates · scorecards",
    description: "Developer portal with service catalog, golden paths, requests, scorecards, and workspaces.",
    icon: "portal",
    queryKey: "portal",
    query: () => api.portalItems().then(asRecordItems),
    primaryAction: "Request service",
    tabs: ["all", "available", "review"],
    columns: ["status", "owner", "score", "requests", "updatedAt"],
    accent: "var(--gold)",
  },
  docs: {
    key: "docs",
    title: "Docs",
    eyebrow: "Architecture · diagrams · YAML",
    description: "HLD, LLD, diagrams, runbooks, ADRs, and YAML contracts in one searchable panel.",
    icon: "docs",
    queryKey: "docs-items",
    query: () => api.docsItems().then(asRecordItems),
    primaryAction: "Generate doc",
    tabs: ["all", "published", "review", "draft", "stale"],
    columns: ["kind", "status", "owner", "path", "updatedAt"],
    accent: "var(--sky)",
  },
  devtools: {
    key: "devtools",
    title: "DevTools",
    eyebrow: "Debug · flags · diagnostics",
    description: "Feature flags, error inspection, live debugging, mobile diagnostics, and release toggles.",
    icon: "devtools",
    queryKey: "devtools-flags",
    query: () => api.devtoolsFlags().then(asRecordItems),
    primaryAction: "Create flag",
    tabs: ["all", "prod", "stage", "enabled"],
    columns: ["key", "environment", "enabled", "rolloutPct", "owner"],
    accent: "var(--rose)",
  },
};

export function Security() { return <DomainWorkspace domain="security" />; }
export function Automation() { return <DomainWorkspace domain="automation" />; }
export function Connectors() { return <DomainWorkspace domain="connectors" />; }
export function Governance() { return <GovernanceDashboard />; }
export function Assets() { return <DomainWorkspace domain="assets" />; }
export function Observability() { return <DomainWorkspace domain="observability" />; }
export function Incidents() { return <DomainWorkspace domain="incidents" />; }
export function Recovery() { return <DomainWorkspace domain="recovery" />; }
export function Agents() { return <DomainWorkspace domain="agents" />; }
export function Portal() { return <DomainWorkspace domain="portal" />; }
export function Docs() { return <DomainWorkspace domain="docs" />; }
export function DevTools() { return <DomainWorkspace domain="devtools" />; }

function DomainWorkspace({ domain }: { domain: DomainKey }) {
  const cfg = configs[domain];
  const Icon = I[cfg.icon];
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [detailItem, setDetailItem] = useState<RecordItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ title: "", service: "", severity: "high" });
  const setCtx = useSelection((s) => s.setCtx);
  const setDrawer = useUI((s) => s.setDrawer);
  const push = useToasts((s) => s.push);
  const qc = useQueryClient();
  const role = useAuth((s) => s.role);
  const customPermissions = useAuth((s) => s.customPermissions);
  const data = useQuery({ queryKey: [cfg.queryKey], queryFn: cfg.query, refetchInterval: 5_000 });
  const managePermission = managePermissionFor(domain);
  const canManageDomain = managePermission ? hasPermission(role, managePermission, customPermissions) : false;
  const canCreateDomain = canManageDomain && domain === "incidents";

  const toggleFlag = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => api.toggleFlag(id, enabled),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [cfg.queryKey] }); push({ title: "Flag toggled", tone: "ok" }); },
  });
  const toggleWorkflow = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.toggleWorkflow(id, status),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [cfg.queryKey] }); push({ title: "Workflow updated", tone: "ok" }); },
  });
  const toggleAgent = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.toggleAgent(id, status),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [cfg.queryKey] }); push({ title: "Agent updated", tone: "ok" }); },
  });
  const resolveInc = useMutation({
    mutationFn: (id: string) => api.resolveIncident(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: [cfg.queryKey] }); push({ title: "Incident resolved", tone: "ok" }); },
  });
  const declareInc = useMutation({
    mutationFn: api.declareIncident,
    onSuccess: (incident) => {
      qc.invalidateQueries({ queryKey: [cfg.queryKey] });
      setCreateOpen(false);
      setCreateForm({ title: "", service: "", severity: "high" });
      setCtx({ title: `Incident · ${incident.title}`, kind: "info", data: incident });
      setDrawer("open");
      push({ title: "Incident declared", body: incident.title, tone: "ok" });
    },
    onError: (err) => push({ title: "Incident declaration failed", body: err instanceof Error ? err.message : "Check incident fields.", tone: "err" }),
  });

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data.data ?? []).filter((item) => {
      const text = JSON.stringify(item).toLowerCase();
      const status = String(item.status ?? item.environment ?? "");
      const tabOk = tab === "all" || status === tab || text.includes(`"${tab}"`);
      return tabOk && (!needle || text.includes(needle));
    });
  }, [data.data, query, tab]);

  const open = (item: RecordItem) => {
    setCtx({ title: String(item.title ?? item.name ?? item.id), kind: "info", data: item });
    setDrawer("open");
  };

  const quickAction = (item: RecordItem) => {
    if (!canManageDomain) {
      push({ title: "Action blocked", body: `Your role can inspect ${cfg.title.toLowerCase()} but cannot change it.`, tone: "warn" });
      return;
    }
    if (domain === "devtools") { toggleFlag.mutate({ id: item.id, enabled: !(item.enabled as boolean) }); return; }
    if (domain === "automation") { toggleWorkflow.mutate({ id: item.id, status: item.status === "enabled" ? "paused" : "enabled" }); return; }
    if (domain === "agents") { toggleAgent.mutate({ id: item.id, status: item.status === "online" ? "guarded" : "online" }); return; }
    if (domain === "incidents" && item.status !== "resolved") { resolveInc.mutate(item.id); return; }
    push({ title: "No direct mutation", body: "Open the backend action console for advanced control-plane operations.", tone: "info" });
  };

  const criticalCount = filtered.filter((item) => /critical|failed|failing|non_compliant|active|blocked/i.test(JSON.stringify(item))).length;
  const healthyCount = filtered.filter((item) => /passed|connected|compliant|nominal|verified|online|available|published|enabled/i.test(JSON.stringify(item))).length;

  return (
    <div className="flex flex-col gap-5 animate-view-in">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="font-mono text-[.66rem] uppercase tracking-[.22em] text-accent-sky flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-xl border bg-bg-glass animate-glow-pulse" style={{ borderColor: "var(--border)" }}>
              <Icon width={15} height={15} />
            </span>
            {cfg.eyebrow}
          </div>
          <h1 className="mt-2 font-display text-3xl md:text-4xl font-bold tracking-tight text-ink-hi">{cfg.title}</h1>
          <p className="mt-1 text-ink-muted max-w-3xl">{cfg.description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-sm" onClick={() => data.refetch()}><I.refresh width={14} height={14} /> Sync</button>
          {canCreateDomain && <button className="btn btn-sm btn-primary" onClick={() => setCreateOpen(true)}>
            <I.plus width={14} height={14} /> {cfg.primaryAction}
          </button>}
        </div>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Metric label="Records" value={String(filtered.length)} accent={cfg.accent} seed={`${domain}:records`} />
        <Metric label="Attention" value={String(criticalCount)} accent="var(--rose)" seed={`${domain}:attention`} />
        <Metric label="Healthy" value={String(healthyCount)} accent="var(--mint)" seed={`${domain}:healthy`} />
      </section>

      <section className="panel">
        <div className="panel-h flex-wrap">
          <div>
            <div className="panel-kicker">{cfg.title} · control plane</div>
            <div className="panel-title">Connected records</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="tabs" role="tablist" aria-label={`${cfg.title} filters`}>
              {cfg.tabs.map((item) => (
                <button key={item} role="tab" aria-selected={tab === item} className="tab" onClick={() => setTab(item)}>
                  {item.replace(/_/g, " ")}
                </button>
              ))}
            </div>
            <label className="input flex max-w-[260px] items-center gap-2 py-2">
              <I.search width={14} height={14} className="text-ink-muted" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${cfg.title.toLowerCase()}...`} className="min-w-0 flex-1 bg-transparent text-sm outline-hidden placeholder:text-ink-muted" />
            </label>
          </div>
        </div>

        <div className="panel-b">
          {data.isError ? (
            <StateMessage tone="err" title="AETHER link interrupted" body={`Could not load ${cfg.title}. Check API base in Settings or retry sync.`} />
          ) : filtered.length === 0 ? (
            <StateMessage tone="info" title="No matching records" body="Adjust the filter or search query." />
          ) : (
            <div className="domain-grid">
              {filtered.map((item, i) => (
                <DomainCard key={item.id} cfg={cfg} item={item} index={i} canAct={canManageDomain && canQuickAction(domain, item)} onOpen={() => open(item)} onAction={() => quickAction(item)} onDetail={() => setDetailItem(item)} />
              ))}
            </div>
          )}
        </div>
      </section>

      <Modal open={!!detailItem} onClose={() => setDetailItem(null)} title={detailItem ? String(detailItem.title ?? detailItem.name ?? detailItem.id) : ""} wide actions={
        detailItem && (
          <>
            {canManageDomain && canQuickAction(domain, detailItem) && <button className="btn btn-sm" onClick={() => { quickAction(detailItem); setDetailItem(null); }}>
              <I.bolt width={12} height={12} /> {actionLabel(domain, detailItem)}
            </button>}
            <button className="btn btn-sm btn-ghost" onClick={() => setDetailItem(null)}>Close</button>
          </>
        )
      }>
        {detailItem && (
          <div className="flex flex-col gap-3">
            {Object.entries(detailItem).filter(([k]) => k !== "id").map(([k, v]) => (
              <div key={k} className="grid grid-cols-[120px_1fr] gap-3 py-2 border-b last:border-b-0 text-sm" style={{ borderColor: "var(--hairline)" }}>
                <span className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted self-center">{k}</span>
                <span className="text-ink-hi wrap-break-word">{formatValue(v)}</span>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal open={createOpen && canCreateDomain} onClose={() => setCreateOpen(false)} title={cfg.primaryAction} actions={
        <>
          <button className="btn btn-sm btn-ghost" onClick={() => setCreateOpen(false)}>Cancel</button>
          <button className="btn btn-sm btn-primary" disabled={declareInc.isPending || !createForm.title.trim() || !createForm.service.trim()} onClick={() => declareInc.mutate({ title: createForm.title.trim(), service: createForm.service.trim(), severity: createForm.severity })}>
            <I.bolt width={12} height={12} /> {declareInc.isPending ? "Declaring..." : "Declare"}
          </button>
        </>
      }>
        <div className="flex flex-col gap-4">
          <div>
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Title</label>
            <input className="input" value={createForm.title} onChange={(event) => setCreateForm((next) => ({ ...next, title: event.target.value }))} placeholder="e.g. API latency breach" />
          </div>
          <div>
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Service</label>
            <input className="input" value={createForm.service} onChange={(event) => setCreateForm((next) => ({ ...next, service: event.target.value }))} placeholder="e.g. api-gateway" />
          </div>
          <div>
            <label className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Severity</label>
            <select className="input" value={createForm.severity} onChange={(event) => setCreateForm((next) => ({ ...next, severity: event.target.value }))}>
              {["low", "medium", "high", "critical"].map((severity) => <option key={severity} value={severity}>{severity}</option>)}
            </select>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function actionLabel(domain: DomainKey, item: RecordItem): string {
  if (domain === "devtools") return item.enabled ? "Disable" : "Enable";
  if (domain === "automation") return item.status === "enabled" ? "Pause" : "Enable";
  if (domain === "agents") return item.status === "online" ? "Guard" : "Activate";
  if (domain === "incidents") return item.status === "resolved" ? "Resolved" : "Resolve";
  return "Action";
}

function canQuickAction(domain: DomainKey, item: RecordItem): boolean {
  if (domain === "devtools" || domain === "automation" || domain === "agents") return true;
  if (domain === "incidents") return item.status !== "resolved";
  return false;
}

function managePermissionFor(domain: DomainKey) {
  const permissions: Partial<Record<DomainKey, string>> = {
    security: "security_manage",
    automation: "automation_manage",
    connectors: "connectors_manage",
    governance: "governance_manage",
    assets: "assets_manage",
    observability: "observability_manage",
    incidents: "incidents_manage",
    recovery: "backups_manage",
    agents: "agents_manage",
    portal: "portal_manage",
    docs: "docs_manage",
    devtools: "devtools_manage",
  };
  return permissions[domain] ?? null;
}

function DomainCard({ cfg, item, index, canAct, onOpen, onAction, onDetail }: { cfg: DomainConfig; item: RecordItem; index: number; canAct: boolean; onOpen: () => void; onAction: () => void; onDetail: () => void }) {
  const title = String(item.title ?? item.name ?? item.key ?? item.id);
  const status = String(item.status ?? item.environment ?? item.kind ?? "tracked");
  const tone = /critical|failed|failing|non_compliant|blocked|active/i.test(status)
    ? "err"
    : /warning|partial|paused|review|draft|degraded|running|queued/i.test(status)
      ? "warn"
      : "ok";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 12) * 0.025, duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ y: -4, scale: 1.01 }}
      className="connected-card panel text-left"
      style={{ cursor: "pointer" }}
    >
      <div className="panel-b" onClick={onOpen}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-base font-semibold text-ink-hi">{title}</div>
            <div className="mt-1 font-mono text-[.66rem] uppercase tracking-[.16em] text-ink-muted">{cfg.eyebrow}</div>
          </div>
          <span className={`chip ${tone}`}>{status.replace(/_/g, " ")}</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {cfg.columns.slice(0, 4).map((field) => (
            <div key={field} className="rounded-2xl border bg-[rgba(120,148,255,.04)] px-3 py-2" style={{ borderColor: "var(--hairline)" }}>
              <div className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-faint">{field.replace(/([A-Z])/g, " $1")}</div>
              <div className="mt-1 truncate text-sm font-semibold text-ink-hi">{formatValue(item[field])}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="panel-f justify-between">
        <div className="flex items-center gap-1.5">
          {canAct && <button className="btn btn-sm btn-ghost" onClick={(e) => { e.stopPropagation(); onAction(); }}>
            <I.bolt width={12} height={12} /> Action
          </button>}
          <button className="btn btn-sm btn-ghost" onClick={(e) => { e.stopPropagation(); onDetail(); }}>
            <I.search width={12} height={12} /> Detail
          </button>
        </div>
        <div className="flex items-center gap-2">
          <div className="max-w-[80px]">
            <Sparkline data={stableSpark(item.id, 22, 18, 96)} stroke={cfg.accent} fill="rgba(120,148,255,.12)" height={20} />
          </div>
          <span className="font-mono text-[.68rem] text-ink-faint">{lastUpdated(item)}</span>
        </div>
      </div>
    </motion.div>
  );
}

function Metric({ label, value, accent, seed }: { label: string; value: string; accent: string; seed: string }) {
  // Pick a glow color that matches the stroke accent so the sparkline
  // gets a depth halo even when the host theme is light.
  const glow = accent.includes("rose")    ? "rgba(239,68,68,0.20)"
             : accent.includes("amber")   ? "rgba(245,158,11,0.22)"
             : accent.includes("mint")    ? "rgba(34,197,94,0.22)"
             : accent.includes("violet")  ? "rgba(167,139,250,0.22)"
             : accent.includes("gold")    ? "rgba(234,179,8,0.22)"
             : accent.includes("sky")     ? "rgba(56,189,248,0.22)"
             : "rgba(99,102,241,0.22)";
  return (
    <HoverTip
      title={label}
      rows={[
        ["Value",  value],
        ["Series", "Last 20 samples"],
        ["Source", "Backend stream"],
      ]}
      hint="Hover the sparkline for the per-sample trend; click to drill in."
    >
      <motion.div
        whileHover={{ y: -3, scale: 1.012 }}
        whileTap={{ scale: 0.98 }}
        transition={{ type: "spring", stiffness: 360, damping: 28 }}
        className="panel panel-fx panel-fx-particles tilt-3d panel-b metric-card"
      >
        <div className="metric-card-label">{label}</div>
        <div className="metric-card-value">{value}</div>
        <div className="metric-card-spark">
          <Sparkline data={stableSpark(seed, 20, 24, 92)} stroke={accent} fill={glow} height={36} />
        </div>
      </motion.div>
    </HoverTip>
  );
}

function StateMessage({ tone, title, body }: { tone: "info" | "err"; title: string; body: string }) {
  return (
    <div className={`rounded-3xl border px-5 py-6 text-center ${tone === "err" ? "text-accent-rose" : "text-ink-muted"}`} style={{ borderColor: "var(--border)" }}>
      <div className="font-semibold text-ink-hi">{title}</div>
      <div className="mt-1 text-sm">{body}</div>
    </div>
  );
}

function formatValue(value: unknown) {
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "boolean") return value ? "enabled" : "disabled";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : value.toFixed(2);
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return fmtRelative(value);
  if (value === undefined || value === null || value === "") return "—";
  return String(value);
}

function lastUpdated(item: RecordItem) {
  const value = item.updatedAt ?? item.finishedAt ?? item.lastRunAt ?? item.lastSyncAt ?? item.startedAt ?? item.dueAt;
  return typeof value === "string" ? fmtRelative(value) : "live";
}
