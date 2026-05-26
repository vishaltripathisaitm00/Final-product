import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Sparkline } from "@/components/Sparkline";
import { I } from "@/lib/icons";
import { useSelection, useToasts, useUI } from "@/lib/store";
import { useAnalyzeReport } from "@/hooks/useBrainCore";
import type { ReportAnalysis } from "@/hooks/useBrainCore";
import type { HealingPlanInput, Platform } from "@/lib/types";
import { ResourceTree } from "@/components/platform/ResourceTree";

const DASHBOARD_REFRESH_MS = 15_000;

type JsonRecord = Record<string, unknown>;

interface LocalDashboardMeta {
  alias: string;
  notes: string;
  tags: string;
}

const emptyMeta: LocalDashboardMeta = { alias: "", notes: "", tags: "" };

export function PlatformDashboard() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const push = useToasts((s) => s.push);
  const setCtx = useSelection((s) => s.setCtx);
  const setDrawer = useUI((s) => s.setDrawer);
  const [, setSelected] = useState<{ title: string; data: unknown } | null>(null);
  const [meta, setMeta] = useState<LocalDashboardMeta>(emptyMeta);
  const reportFileRef = useRef<HTMLInputElement>(null);
  const [reportText, setReportText] = useState("");
  const [reportName, setReportName] = useState("manual-report.txt");
  const [reportType, setReportType] = useState("txt");
  const [reportBase64, setReportBase64] = useState(false);
  const [environment, setEnvironment] = useState("production");
  const [reportAnalysis, setReportAnalysis] = useState<ReportAnalysis | null>(null);
  const analyzeReport = useAnalyzeReport();
  const createRemediation = useMutation({
    mutationFn: api.createHealing,
    onSuccess: (plan) => {
      qc.invalidateQueries({ queryKey: ["healings"] });
      qc.invalidateQueries({ queryKey: ["backend-summary"] });
      setCtx({ title: `Healing · ${plan.title}`, kind: "healing", data: plan });
      setDrawer("open");
      navigate("/healings");
      push({ title: "Approval-gated fix plan created", body: plan.title, tone: "ok" });
    },
    onError: (error) => {
      push({ title: "Fix plan creation failed", body: error instanceof Error ? error.message : "Could not create healing plan.", tone: "err" });
    },
  });

  const dashboard = useQuery({
    queryKey: ["platform-dashboard", id],
    queryFn: () => api.platformDashboard(id),
    enabled: Boolean(id),
    refetchInterval: DASHBOARD_REFRESH_MS,
  });

  const sync = useMutation({
    mutationFn: () => api.syncPlatform(id),
    onSuccess: (data) => {
      qc.setQueryData(["platform-dashboard", id], data);
      qc.invalidateQueries({ queryKey: ["platforms"] });
      push({ title: "Cluster sync completed", body: `${data.platform.name} refreshed without cluster mutations.`, tone: "ok" });
    },
    onError: (err) => {
      push({ title: "Cluster sync failed", body: err instanceof Error ? err.message : "Could not refresh platform.", tone: "err" });
    },
  });

  useEffect(() => {
    if (!id) return;
    try {
      const saved = window.localStorage.getItem(`aether.platform.${id}.meta`);
      setMeta(saved ? { ...emptyMeta, ...JSON.parse(saved) } : emptyMeta);
    } catch {
      setMeta(emptyMeta);
    }
  }, [id]);

  // Deep-link handling: `/platforms/<id>#events` from a "View logs" click on
  // the Platforms list. Scroll once the dashboard data is in.
  useEffect(() => {
    if (!dashboard.data) return;
    const hash = window.location.hash.replace("#", "");
    if (!hash) return;
    const target = document.getElementById(hash);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [dashboard.data]);

  const data = dashboard.data;
  const platform = data?.platform;
  const discovery = asRecord(data?.discovery);
  const liveMetrics = asRecord(data?.liveMetrics);
  const summary = asRecord(data?.summary);
  const history = Array.isArray(data?.history) ? data.history as JsonRecord[] : [];
  const counts = asRecord(discovery.component_counts);
  const breakdowns = asRecord(discovery.breakdowns);
  const nodes = asArray(discovery.nodes);
  const workloads = asArray(discovery.workloads);
  const networks = asArray(discovery.networks);
  const storage = asArray(discovery.storage);
  const events = asArray(discovery.events);
  const namespaces = asArray(discovery.namespaces);

  const series = useMemo(() => ({
    cpu: numericSeries(history, "cpu_usage_pct"),
    memory: numericSeries(history, "memory_usage_pct"),
    ready: numericSeries(history, "nodes_ready"),
    workloads: numericSeries(history, "workloads"),
    events: numericSeries(history, "events"),
  }), [history]);

  const saveMeta = () => {
    if (!id) return;
    window.localStorage.setItem(`aether.platform.${id}.meta`, JSON.stringify(meta));
    push({ title: "Dashboard metadata saved", body: "Alias, tags, and notes were saved locally for this operator view.", tone: "ok" });
  };

  const openInspector = (title: string, item: unknown) => {
    setSelected({ title, data: item });
    setCtx({ title, kind: "platform", data: item });
    setDrawer("open");
  };

  const loadReportFile = async (file: File | null) => {
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "txt";
    const binary = ["pdf", "xlsx", "xlsm", "tar", "tgz", "gz", "xz", "zip"].includes(ext);
    setReportName(file.name);
    setReportType(ext);
    setReportBase64(binary);
    setReportText(binary ? await fileToBase64(file) : await file.text());
  };

  const runReportAnalysis = () => {
    if (!reportText.trim()) {
      push({ title: "Report required", body: "Upload or paste must-gather, sosreport, SCD, YAML, CSV, or logs first.", tone: "warn" });
      return;
    }
    analyzeReport.mutate({
      source_name: reportName,
      source_type: reportType,
      content: reportText,
      content_base64: reportBase64,
      platform_id: platform?.id,
      platform_type: platform?.type,
      environment,
    }, {
      onSuccess: (result) => {
        setReportAnalysis(result);
        openInspector(`Report analysis · ${result.source_name}`, result);
        push({ title: "Report analyzed", body: `${result.finding_count} findings · ${result.prediction.risk_level} risk`, tone: result.prediction.risk_level === "critical" || result.prediction.risk_level === "high" ? "warn" : "ok" });
      },
      onError: (error) => push({ title: "Report analysis failed", body: error instanceof Error ? error.message : "Could not analyze report.", tone: "err" }),
    });
  };

  const createRemediationFromAnalysis = () => {
    if (!reportAnalysis || !platform) return;
    const input = healingInputFromReport(reportAnalysis, platform, nodes, workloads);
    createRemediation.mutate(input);
  };

  if (dashboard.isLoading) {
    return <div className="panel panel-fx panel-fx-hex panel-b animate-view-in text-sm text-ink-muted">Loading platform dashboard...</div>;
  }

  if (!platform || dashboard.isError) {
    return (
      <div className="flex flex-col gap-4 animate-view-in">
        <button className="btn btn-sm w-fit" onClick={() => navigate("/platforms")}><I.arrowRight width={14} height={14} className="rotate-180" /> Platforms</button>
        <div className="panel panel-b">
          <h1 className="font-display text-2xl font-bold text-ink-hi">Platform not available</h1>
          <p className="mt-2 text-sm text-ink-muted">The dashboard could not load this platform. The platform may have been disconnected.</p>
        </div>
      </div>
    );
  }

  const displayName = meta.alias.trim() || platform.name;
  const statusTone = platform.status === "healthy" ? "ok" : platform.status === "degraded" || platform.status === "syncing" ? "warn" : "err";

  return (
    <motion.div className="flex flex-col gap-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }}>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <button className="btn btn-sm btn-ghost mb-3" onClick={() => navigate("/platforms")}><I.arrowRight width={14} height={14} className="rotate-180" /> Platforms</button>
          <div className="panel-kicker">Cluster dashboard · {platform.type}</div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl font-bold tracking-tight text-ink-hi wrap-break-word">{displayName}</h1>
            <span className={`chip ${statusTone}`}>{platform.status}</span>
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            Read-only discovery refreshes every {Number(summary.sync_interval_seconds ?? platform.syncIntervalSeconds ?? 15)}s. Last sync {relativeTime(String(summary.last_sync_at ?? platform.lastSyncAt ?? platform.updatedAt))}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-sm" onClick={() => dashboard.refetch()}><I.refresh width={14} height={14} /> Refresh view</button>
          <button className="btn btn-sm btn-primary" disabled={sync.isPending} onClick={() => sync.mutate()}><I.bolt width={14} height={14} /> {sync.isPending ? "Syncing..." : "Sync now"}</button>
        </div>
      </header>

      <motion.section
        className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
        initial="hidden"
        animate="visible"
        variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.06 } } }}
      >
        <MetricTile title="Ready nodes" value={`${num(liveMetrics.nodes_ready ?? summary.nodes_ready ?? platform.nodeCount)}/${num(summary.node_count ?? platform.nodeCount)}`} series={series.ready} stroke="var(--mint)" onClick={() => openInspector("Node readiness", asRecord(breakdowns.node_statuses))} />
        <MetricTile title="Workloads" value={String(num(liveMetrics.workloads ?? summary.workload_count ?? platform.workloadCount))} series={series.workloads} stroke="var(--sky)" onClick={() => openInspector("Workloads", workloads)} />
        <MetricTile title="CPU" value={`${num(liveMetrics.cpu_usage_pct).toFixed(1)}%`} series={series.cpu} stroke="var(--amber)" onClick={() => openInspector("CPU metrics", liveMetrics)} />
        <MetricTile title="Memory" value={`${num(liveMetrics.memory_usage_pct).toFixed(1)}%`} series={series.memory} stroke="var(--violet)" onClick={() => openInspector("Memory metrics", liveMetrics)} />
        <MetricTile title="Events" value={String(num(liveMetrics.events ?? summary.event_count))} series={series.events} stroke="var(--rose)" onClick={() => openInspector("Recent events", events)} />
      </motion.section>

      <DashboardTabs
        activeTabHash={typeof window !== "undefined" ? window.location.hash.replace("#", "") : ""}
        tabs={[
          {
            id: "overview",
            label: "Overview",
            badge: `${num(counts.nodes)} · ${num(counts.workloads)}`,
            render: () => (
              <Panel title="Discovered Components" action={`${num(counts.nodes)} nodes · ${num(counts.workloads)} workloads`}>
                <motion.div
                  className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
                  initial="hidden"
                  animate="visible"
                  variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.035 } } }}
                >
                  {Object.entries(counts).map(([key, value]) => (
                    <motion.button
                      key={key}
                      variants={{ hidden: { opacity: 0, y: 8 }, visible: { opacity: 1, y: 0 } }}
                      whileHover={{ y: -3, scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      className="rounded-xl border px-3 py-3 text-left transition-colors hover:border-(--sky) hover:bg-[rgba(77,196,255,.04)]"
                      style={{ borderColor: "var(--hairline)" }}
                      onClick={() => openInspector(labelize(key), value)}
                    >
                      <div className="font-mono text-[.62rem] uppercase tracking-[.16em] text-ink-muted">{labelize(key)}</div>
                      <div className="mt-1 font-display text-2xl font-bold text-ink-hi tabular-nums">{String(value)}</div>
                    </motion.button>
                  ))}
                </motion.div>
              </Panel>
            ),
          },
          {
            id: "nodes",
            label: "Nodes",
            badge: String(nodes.length),
            render: () => (
              <Panel title="Nodes" action={`${nodes.length} fetched`}>
                <NodesTable nodes={nodes} onInspect={openInspector} />
              </Panel>
            ),
          },
          {
            id: "workloads",
            label: "Workloads",
            badge: String(workloads.length),
            render: () => (
              <Panel title="Workloads" action={`${workloads.length} workloads · ${namespaces.length} namespaces`}>
                <WorkloadsTable
                  workloads={workloads}
                  onInspect={openInspector}
                  onHeal={(item) => {
                    setCtx({ title: `Heal · ${String(item.name ?? "workload")}`, kind: "platform", data: item });
                    setDrawer("open");
                    navigate(`/healings?target=${encodeURIComponent(String(item.name ?? ""))}`);
                  }}
                  canHeal={true}
                />
              </Panel>
            ),
          },
          {
            id: "resources",
            label: "Resources",
            badge: String(namespaces.length + networks.length + storage.length),
            render: () => (
              <div className="flex flex-col gap-5">
                <ResourceTree platformId={id} />
                <Panel title="Namespaces / Services / Storage" action="grouped">
                  <GroupedResources
                    namespaces={namespaces}
                    networks={networks}
                    storage={storage}
                    onInspect={openInspector}
                  />
                </Panel>
              </div>
            ),
          },
          {
            id: "events",
            label: "Events",
            badge: String(events.length),
            render: () => (
              <Panel title="Cluster events" action={`${events.length} captured`}>
                <EventsTimeline events={events} onInspect={openInspector} />
              </Panel>
            ),
          },
          {
            id: "diagnostics",
            label: "Diagnostics",
            badge: reportAnalysis ? reportAnalysis.prediction.risk_level : "report",
            render: () => (
              <Panel title="Diagnostic Report Analysis" action={reportAnalysis ? `${reportAnalysis.prediction.risk_level} risk` : "must-gather · sos · SCD"}>
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_auto] gap-2">
                    <button className="btn btn-sm justify-center" onClick={() => reportFileRef.current?.click()}><I.attach width={14} height={14} /> Upload report</button>
                    <select className="input min-w-[150px]" value={environment} onChange={(event) => setEnvironment(event.target.value)} aria-label="Environment">
                      <option value="production">Production</option>
                      <option value="non-prod">Non-prod</option>
                      <option value="development">Development</option>
                    </select>
                    <button className="btn btn-sm btn-primary" disabled={analyzeReport.isPending || !reportText.trim()} onClick={runReportAnalysis}><I.bolt width={14} height={14} /> {analyzeReport.isPending ? "Analyzing..." : "Analyze"}</button>
                    <input ref={reportFileRef} type="file" className="hidden" accept=".txt,.log,.json,.yaml,.yml,.csv,.md,.markdown,.pdf,.xlsx,.xlsm,.tar,.tgz,.gz,.xz,.zip" onChange={(event) => void loadReportFile(event.target.files?.[0] ?? null)} />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    <Field label="Report name" value={reportName} onChange={setReportName} placeholder="must-gather.tar excerpt" />
                    <Field label="Type" value={reportType} onChange={setReportType} placeholder="txt, pdf, xlsx, csv" />
                    <label className="flex items-end gap-2 text-sm text-ink-muted">
                      <input type="checkbox" checked={reportBase64} onChange={(event) => setReportBase64(event.target.checked)} />
                      Base64 content
                    </label>
                  </div>
                  <textarea className="input textarea min-h-[130px]" value={reportText} onChange={(event) => { setReportText(event.target.value); setReportBase64(false); }} placeholder="Paste must-gather snippets, sosreport output, SCD CSV/text, YAML, logs, or upload PDF/XLSX/archive above." />
                  {reportAnalysis && <ReportAnalysisSummary analysis={reportAnalysis} onInspect={openInspector} onOpenHealing={createRemediationFromAnalysis} creating={createRemediation.isPending} />}
                </div>
              </Panel>
            ),
          },
          {
            id: "metadata",
            label: "Metadata",
            badge: "editable",
            render: () => (
              <div className="grid gap-6 grid-cols-1 xl:grid-cols-2">
                <Panel title="Operator Metadata" action="editable">
                  <div className="flex flex-col gap-3">
                    <Field label="Alias" value={meta.alias} onChange={(value) => setMeta((draft) => ({ ...draft, alias: value }))} placeholder={platform.name} />
                    <Field label="Tags" value={meta.tags} onChange={(value) => setMeta((draft) => ({ ...draft, tags: value }))} placeholder="prod, tier-0, owner" />
                    <label className="block">
                      <span className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">Notes</span>
                      <textarea className="input textarea" value={meta.notes} onChange={(event) => setMeta((draft) => ({ ...draft, notes: event.target.value }))} placeholder="Runbook, owner context, maintenance window" />
                    </label>
                    <button className="btn btn-sm btn-primary w-fit" onClick={saveMeta}><I.copy width={13} height={13} /> Save metadata</button>
                  </div>
                </Panel>
                <Panel title="Low Impact Policy" action={`${num(asRecord(data?.impact).mutating_requests_per_sync)} writes`}>
                  <KeyValue data={asRecord(data?.impact)} onInspect={openInspector} />
                </Panel>
                <Panel title="Network And Storage" action={`${networks.length + storage.length} objects`}>
                  <DataGrid items={[...networks.slice(0, 8), ...storage.slice(0, 8)]} titlePrefix="Resource" columns={["name", "kind", "namespace", "status", "storage_class"]} onInspect={openInspector} />
                </Panel>
              </div>
            ),
          },
        ]}
      />

    </motion.div>
  );
}

// ─── Tab navigator ───────────────────────────────────────────────────────────
//
// Single-focus dashboard view: the operator picks a category, that section
// becomes the only thing on screen. Per-panel filtering already lives
// inside NodesTable / WorkloadsTable / EventsTimeline, so each tab is
// self-contained. Deep-linkable via the URL hash (e.g. `#events`).

interface DashboardTab {
  id: string;
  label: string;
  badge?: string;
  render: () => ReactNode;
}

function DashboardTabs({ tabs, activeTabHash }: { tabs: DashboardTab[]; activeTabHash?: string }) {
  const initial = tabs.find((t) => t.id === activeTabHash)?.id ?? tabs[0]!.id;
  const [active, setActive] = useState(initial);

  // Sync the URL hash so deep links (#events) work and Back-button round-trips.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const target = `#${active}`;
    if (window.location.hash !== target) {
      window.history.replaceState(null, "", target);
    }
  }, [active]);

  return (
    <motion.section
      className="flex flex-col gap-4"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32 }}
    >
      <div
        className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
        role="tablist"
        aria-label="Dashboard sections"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === active;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              type="button"
              onClick={() => setActive(tab.id)}
              className={`relative flex items-center gap-2 rounded-xl border px-4 py-2 text-sm transition-colors whitespace-nowrap ${
                isActive
                  ? "text-ink-hi"
                  : "text-ink-muted hover:text-ink-hi"
              }`}
              style={{
                borderColor: isActive ? "var(--sky)" : "var(--hairline)",
                background: isActive ? "rgba(77,196,255,.10)" : "transparent",
              }}
            >
              <span className="font-semibold">{tab.label}</span>
              {tab.badge && (
                <span className="chip" style={{ padding: "1px 7px", fontSize: "0.62rem" }}>
                  {tab.badge}
                </span>
              )}
              {isActive && (
                <motion.span
                  layoutId="tab-underline"
                  className="absolute -bottom-px left-2 right-2 h-px"
                  style={{ background: "linear-gradient(90deg, var(--violet), var(--sky))" }}
                  transition={{ type: "spring", stiffness: 350, damping: 32 }}
                />
              )}
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={active}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        >
          {tabs.find((t) => t.id === active)?.render()}
        </motion.div>
      </AnimatePresence>
    </motion.section>
  );
}

function Panel({ title, action, children }: { title: string; action?: string; children: ReactNode }) {
  return (
    <motion.section
      className="panel panel-b"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
    >
      <header className="flex items-center justify-between gap-3 mb-4 pb-3 border-b" style={{ borderColor: "var(--hairline)" }}>
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-1 h-5 rounded-full bg-linear-to-b from-accent-sky to-accent-violet shrink-0" />
          <h2 className="font-display text-base font-bold tracking-tight text-ink-hi truncate">{title}</h2>
        </div>
        {action && <span className="font-mono text-[.62rem] uppercase tracking-[.16em] text-ink-muted text-right shrink-0">{action}</span>}
      </header>
      {children}
    </motion.section>
  );
}

function MetricTile({ title, value, series, stroke, onClick }: { title: string; value: string; series: number[]; stroke: string; onClick: () => void }) {
  const last = series.length ? series[series.length - 1] ?? 0 : 0;
  const tooltip = series.length ? `${title}: last ${last.toFixed(1)}, min ${Math.min(...series).toFixed(1)}, max ${Math.max(...series).toFixed(1)}` : title;
  return (
    <motion.button
      className="panel panel-fx panel-fx-aurora panel-b text-left group relative overflow-hidden"
      title={tooltip}
      onClick={onClick}
      variants={{ hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0 } }}
      whileHover={{ y: -4, scale: 1.015 }}
      whileTap={{ scale: 0.98 }}
      transition={{ type: "spring", stiffness: 320, damping: 28 }}
    >
      <div className="absolute -top-8 -right-8 w-28 h-28 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-500" style={{ background: `radial-gradient(circle, ${stroke}26, transparent 70%)` }} />
      <div className="absolute bottom-0 left-0 right-0 h-[2px] opacity-50 group-hover:opacity-100 transition-opacity" style={{ background: `linear-gradient(90deg, transparent, ${stroke}, transparent)` }} />
      <div className="relative z-10 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="font-mono text-[.62rem] uppercase tracking-[.18em]" style={{ color: stroke }}>{title}</div>
        </div>
        <motion.div
          key={value}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="font-display text-3xl font-bold text-ink-hi tabular-nums leading-none"
        >
          {value}
        </motion.div>
        <div className="mt-1">
          <Sparkline data={series.length ? series : [0, 0, 0]} stroke={stroke} fill="rgba(95,200,255,.12)" height={32} />
        </div>
      </div>
    </motion.button>
  );
}

function DataGrid({ items, columns, titlePrefix, onInspect }: { items: unknown[]; columns: string[]; titlePrefix: string; onInspect: (title: string, data: unknown) => void }) {
  if (!items.length) return <Empty label="No objects fetched in this category yet." />;
  return (
    <div className="flex flex-col gap-2">
      {items.map((raw, index) => {
        const item = asRecord(raw);
        const name = String(item.name ?? `${titlePrefix.toLowerCase()}-${index + 1}`);
        return (
          <button key={`${name}-${index}`} className="rounded-xl border px-3 py-2 text-left hover:border-(--sky) transition-colors" style={{ borderColor: "var(--hairline)" }} onClick={() => onInspect(`${titlePrefix} · ${name}`, item)}>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
              {columns.map((column) => (
                <div key={column} className="min-w-0">
                  <div className="font-mono text-[.6rem] uppercase tracking-[.12em] text-ink-muted">{labelize(column)}</div>
                  <div className="truncate text-ink-hi">{String(item[column] ?? "n/a")}</div>
                </div>
              ))}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function KeyValue({ data, onInspect }: { data: JsonRecord; onInspect: (title: string, data: unknown) => void }) {
  return (
    <div className="flex flex-col gap-2">
      {Object.entries(data).map(([key, value]) => (
        <button key={key} className="rounded-xl border px-3 py-2 text-left hover:border-(--sky) transition-colors" style={{ borderColor: "var(--hairline)" }} onClick={() => onInspect(labelize(key), value)}>
          <div className="font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted">{labelize(key)}</div>
          <div className="mt-1 text-sm text-ink-hi wrap-break-word">{Array.isArray(value) ? `${value.length} controls` : String(value)}</div>
        </button>
      ))}
    </div>
  );
}

function ReportAnalysisSummary({ analysis, onInspect, onOpenHealing, creating }: { analysis: ReportAnalysis; onInspect: (title: string, data: unknown) => void; onOpenHealing: () => void; creating: boolean }) {
  const critical = analysis.findings.filter((finding) => finding.severity === "critical").length;
  const high = analysis.findings.filter((finding) => finding.severity === "high").length;
  const tone = analysis.prediction.risk_level === "critical" || analysis.prediction.risk_level === "high" ? "warn" : "ok";
  return (
    <div className="rounded-xl border p-3" style={{ borderColor: "var(--hairline)" }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-semibold text-ink-hi">{analysis.source_name}</div>
          <div className="text-xs text-ink-muted">sha256 {analysis.report_sha256.slice(0, 12)} · {analysis.finding_count} findings</div>
        </div>
        <span className={`chip ${tone}`}>{analysis.prediction.risk_level} · {Math.round(analysis.prediction.anomaly_score * 100)}%</span>
      </div>
      {analysis.ai_summary?.summary && <p className="mt-3 text-sm text-ink-muted">{analysis.ai_summary.summary}</p>}
      <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <button className="rounded-lg border px-2 py-2 text-left" style={{ borderColor: "var(--hairline)" }} onClick={() => onInspect("Critical findings", analysis.findings.filter((finding) => finding.severity === "critical"))}>
          <div className="font-mono text-[.6rem] uppercase tracking-[.12em] text-ink-muted">Critical</div>
          <b className="text-ink-hi">{critical}</b>
        </button>
        <button className="rounded-lg border px-2 py-2 text-left" style={{ borderColor: "var(--hairline)" }} onClick={() => onInspect("High findings", analysis.findings.filter((finding) => finding.severity === "high"))}>
          <div className="font-mono text-[.6rem] uppercase tracking-[.12em] text-ink-muted">High</div>
          <b className="text-ink-hi">{high}</b>
        </button>
        <button className="rounded-lg border px-2 py-2 text-left" style={{ borderColor: "var(--hairline)" }} onClick={() => onInspect("Future incident prediction", analysis.prediction)}>
          <div className="font-mono text-[.6rem] uppercase tracking-[.12em] text-ink-muted">ETA</div>
          <b className="text-ink-hi">{analysis.prediction.predicted_failure_in_minutes ? `${analysis.prediction.predicted_failure_in_minutes}m` : "n/a"}</b>
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-sm" onClick={() => onInspect("Report evidence", analysis.evidence ?? {})}><I.copy width={13} height={13} /> Evidence</button>
        <button className="btn btn-sm" onClick={() => onInspect("Remediation plan", analysis.remediation_plan)}><I.recovery width={13} height={13} /> Plan</button>
        <button className="btn btn-sm btn-primary" onClick={onOpenHealing} disabled={creating || !analysis.remediation_plan.approval_required}><I.heal width={13} height={13} /> {creating ? "Creating..." : "Approval-gated fix"}</button>
      </div>
    </div>
  );
}

function healingInputFromReport(analysis: ReportAnalysis, platform: Platform, nodes: unknown[], workloads: unknown[]): HealingPlanInput {
  const finding = analysis.findings[0];
  const evidence = [finding?.evidence, finding?.context, analysis.ai_summary?.summary].filter(Boolean).join("\n");
  const findingId = finding?.id ?? "report-analysis";
  let action = "apply-config";
  let adapterTarget = `cluster/${platform.name}`;
  let concreteTarget = false;

  if (["node-not-ready", "disk-pressure", "memory-pressure"].includes(findingId)) {
    action = "drain-node";
    const nodeName = extractNodeName(evidence) ?? firstUnhealthyNode(nodes);
    adapterTarget = `node/${nodeName ?? "unknown-node"}`;
    concreteTarget = Boolean(nodeName);
  } else if (["crash-loop", "image-pull"].includes(findingId)) {
    action = "redeploy-workload";
    const deployment = extractDeploymentTarget(evidence) ?? firstDeploymentTarget(workloads);
    adapterTarget = deployment ? `deployment/${deployment}` : "deployment/default/unknown-workload";
    concreteTarget = Boolean(deployment);
  }

  return {
    target: `${platform.id}::${adapterTarget}`,
    action,
    dry_run: !concreteTarget,
    reason: [
      `Created from report analysis ${analysis.analysis_id} (${analysis.prediction.risk_level} risk) for ${analysis.source_name}.`,
      `Top finding: ${findingId}${finding ? ` · ${finding.recommended_action}` : ""}`,
      concreteTarget
        ? "Live execution remains approval-gated and will capture automated completion evidence."
        : "Concrete resource target could not be inferred with confidence, so this plan starts as dry-run evidence."
    ].join(" "),
  };
}

function extractNodeName(text: string): string | undefined {
  const direct = text.match(/\bnode[/\s:=]+([a-z0-9][a-z0-9.-]*)/i)?.[1];
  if (direct && !/notready|ready|status/i.test(direct)) return direct;
  const statusLine = text.match(/\b([a-z0-9][a-z0-9.-]*)\b.{0,80}\b(NodeNotReady|KubeletNotReady|NotReady|DiskPressure|MemoryPressure)\b/i)?.[1];
  return statusLine && !/node|status|condition|type/i.test(statusLine) ? statusLine : undefined;
}

function firstUnhealthyNode(nodes: unknown[]): string | undefined {
  const records = nodes.map(asRecord);
  const unhealthy = records.find((node) => {
    const status = String(node.status ?? "").toLowerCase();
    return status && status !== "ready" && status !== "healthy";
  });
  return String((unhealthy ?? records[0] ?? {}).name ?? "") || undefined;
}

function extractDeploymentTarget(text: string): string | undefined {
  const direct = text.match(/\bdeployment[/\s:=]+([a-z0-9-]+)\/([a-z0-9][a-z0-9.-]*)/i);
  if (direct) return `${direct[1]}/${direct[2]}`;
  const namespaced = text.match(/\bnamespace[/\s:=]+([a-z0-9-]+).{0,80}\bdeployment[/\s:=]+([a-z0-9][a-z0-9.-]*)/i);
  if (namespaced) return `${namespaced[1]}/${namespaced[2]}`;
  return undefined;
}

function firstDeploymentTarget(workloads: unknown[]): string | undefined {
  const records = workloads.map(asRecord);
  const candidate = records.find((workload) => num(workload.restart_count ?? workload.restartCount) > 0)
    ?? records.find((workload) => !String(workload.status ?? "").toLowerCase().includes("running"))
    ?? records[0];
  const namespace = String(candidate?.namespace ?? "default");
  const name = inferDeploymentName(String(candidate?.name ?? ""));
  return name ? `${namespace}/${name}` : undefined;
}

function inferDeploymentName(podName: string): string | undefined {
  if (!podName.trim()) return undefined;
  const replicaPod = podName.match(/^(.+)-[a-z0-9]{8,10}-[a-z0-9]{5}$/i)?.[1];
  return replicaPod ?? podName;
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <label className="block">
      <span className="font-mono text-[.66rem] uppercase tracking-[.18em] text-ink-muted block mb-1.5">{label}</span>
      <input className="input" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
    </label>
  );
}

function Empty({ label }: { label: string }) {
  return <div className="rounded-xl border border-dashed px-3 py-4 text-sm text-ink-muted" style={{ borderColor: "var(--hairline)" }}>{label}</div>;
}

// ─── Nodes drill-down table ──────────────────────────────────────────────────
//
// Sortable, searchable. Each row opens the right-side drawer with the full
// structured node record (the Drawer pretty-prints nested objects).

type NodeSortKey = "name" | "status" | "role" | "kubelet_version" | "os_image";

function NodesTable({ nodes, onInspect }: { nodes: unknown[]; onInspect: (title: string, data: unknown) => void }) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<NodeSortKey>("name");
  const [sortAsc, setSortAsc] = useState(true);

  const rows = useMemo(() => {
    const cleaned = nodes.map(asRecord);
    const q = query.trim().toLowerCase();
    const filtered = q
      ? cleaned.filter((row) => Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(q)))
      : cleaned;
    const sorted = [...filtered].sort((a, b) => {
      const av = String(a[sortKey] ?? "").toLowerCase();
      const bv = String(b[sortKey] ?? "").toLowerCase();
      if (av < bv) return sortAsc ? -1 : 1;
      if (av > bv) return sortAsc ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [nodes, query, sortKey, sortAsc]);

  if (nodes.length === 0) return <Empty label="No node details are available yet." />;

  const toggleSort = (key: NodeSortKey) => {
    if (key === sortKey) setSortAsc((value) => !value);
    else { setSortKey(key); setSortAsc(true); }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <input
          className="input flex-1 text-sm"
          placeholder="Filter nodes — name, OS, runtime, role, IP…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <span className="font-mono text-[.66rem] uppercase tracking-[.14em] text-ink-muted">
          {rows.length} / {nodes.length}
        </span>
      </div>
      <div className="rounded-xl border overflow-hidden" style={{ borderColor: "var(--hairline)" }}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted bg-[rgba(120,148,255,.04)]">
                <SortHeader label="Name" active={sortKey === "name"} asc={sortAsc} onClick={() => toggleSort("name")} />
                <SortHeader label="Status" active={sortKey === "status"} asc={sortAsc} onClick={() => toggleSort("status")} />
                <SortHeader label="Role" active={sortKey === "role"} asc={sortAsc} onClick={() => toggleSort("role")} />
                <SortHeader label="OS" active={sortKey === "os_image"} asc={sortAsc} onClick={() => toggleSort("os_image")} />
                <th className="px-3 py-2 font-mono">Runtime</th>
                <SortHeader label="Kubelet" active={sortKey === "kubelet_version"} asc={sortAsc} onClick={() => toggleSort("kubelet_version")} />
                <th className="px-3 py-2 font-mono">IPs</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const status = String(row.status ?? "Unknown");
                const tone = status === "Ready" ? "ok" : status === "NotReady" ? "err" : "warn";
                const ips = Array.isArray(row.ip_addresses) ? (row.ip_addresses as unknown[]).map(String) : [];
                return (
                  <tr
                    key={`${String(row.name ?? "node")}-${index}`}
                    className="border-t cursor-pointer hover:bg-[rgba(95,200,255,.06)] transition-colors"
                    style={{ borderColor: "var(--hairline)" }}
                    onClick={() => onInspect(`Node · ${String(row.name ?? index)}`, row)}
                  >
                    <td className="px-3 py-2 font-semibold text-ink-hi whitespace-nowrap">{String(row.name ?? "node")}</td>
                    <td className="px-3 py-2"><span className={`chip ${tone}`}>{status}</span></td>
                    <td className="px-3 py-2 text-ink-muted whitespace-nowrap">{String(row.role ?? "—")}</td>
                    <td className="px-3 py-2 text-ink-muted">
                      <span className="block truncate max-w-[18ch]" title={String(row.os_image ?? "—")}>
                        {String(row.os_image ?? "—")}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-ink-muted">
                      <span className="block truncate max-w-[14ch]" title={String(row.container_runtime ?? "—")}>
                        {String(row.container_runtime ?? "—")}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-ink-muted font-mono text-xs whitespace-nowrap">{String(row.kubelet_version ?? "—")}</td>
                    <td className="px-3 py-2 text-ink-muted font-mono text-xs">
                      {ips.length ? ips.slice(0, 2).join(", ") + (ips.length > 2 ? ` +${ips.length - 2}` : "") : "—"}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-muted text-sm">No nodes match that filter.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Workloads drill-down ────────────────────────────────────────────────────

interface WorkloadRow extends JsonRecord {
  name?: string;
  namespace?: string;
  kind?: string;
  status?: string;
  node?: string;
}

function WorkloadsTable({ workloads, onInspect, onHeal, canHeal }: {
  workloads: unknown[];
  onInspect: (title: string, data: unknown) => void;
  onHeal: (item: WorkloadRow) => void;
  canHeal: boolean;
}) {
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [nsFilter, setNsFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortKey, setSortKey] = useState<keyof WorkloadRow>("name");
  const [sortAsc, setSortAsc] = useState(true);

  const cleaned: WorkloadRow[] = useMemo(() => workloads.map(asRecord) as WorkloadRow[], [workloads]);
  const facets = useMemo(() => {
    const kinds = new Set<string>();
    const namespaces = new Set<string>();
    const statuses = new Set<string>();
    cleaned.forEach((row) => {
      if (row.kind) kinds.add(String(row.kind));
      if (row.namespace) namespaces.add(String(row.namespace));
      if (row.status) statuses.add(String(row.status));
    });
    return {
      kinds: ["all", ...Array.from(kinds).sort()],
      namespaces: ["all", ...Array.from(namespaces).sort()],
      statuses: ["all", ...Array.from(statuses).sort()],
    };
  }, [cleaned]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = cleaned.filter((row) => {
      if (kindFilter !== "all" && String(row.kind) !== kindFilter) return false;
      if (nsFilter !== "all" && String(row.namespace) !== nsFilter) return false;
      if (statusFilter !== "all" && String(row.status) !== statusFilter) return false;
      if (q && !Object.values(row).some((v) => String(v ?? "").toLowerCase().includes(q))) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      const av = String(a[sortKey] ?? "").toLowerCase();
      const bv = String(b[sortKey] ?? "").toLowerCase();
      if (av < bv) return sortAsc ? -1 : 1;
      if (av > bv) return sortAsc ? 1 : -1;
      return 0;
    });
  }, [cleaned, query, kindFilter, nsFilter, statusFilter, sortKey, sortAsc]);

  if (workloads.length === 0) return <Empty label="No workloads discovered yet." />;

  const toggleSort = (key: keyof WorkloadRow) => {
    if (key === sortKey) setSortAsc((v) => !v);
    else { setSortKey(key); setSortAsc(true); }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="input flex-1 min-w-56 text-sm"
          placeholder="Filter workloads…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select className="input text-sm" value={kindFilter} onChange={(e) => setKindFilter(e.target.value)} aria-label="Kind filter">
          {facets.kinds.map((k) => <option key={k} value={k}>{k === "all" ? "all kinds" : k}</option>)}
        </select>
        <select className="input text-sm" value={nsFilter} onChange={(e) => setNsFilter(e.target.value)} aria-label="Namespace filter">
          {facets.namespaces.map((n) => <option key={n} value={n}>{n === "all" ? "all namespaces" : n}</option>)}
        </select>
        <select className="input text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Status filter">
          {facets.statuses.map((s) => <option key={s} value={s}>{s === "all" ? "all statuses" : s}</option>)}
        </select>
        <span className="font-mono text-[.66rem] uppercase tracking-[.14em] text-ink-muted">
          {rows.length} / {workloads.length}
        </span>
      </div>
      <div className="rounded-xl border overflow-hidden" style={{ borderColor: "var(--hairline)" }}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left font-mono text-[.62rem] uppercase tracking-[.14em] text-ink-muted bg-[rgba(120,148,255,.04)]">
                <SortHeader label="Name" active={sortKey === "name"} asc={sortAsc} onClick={() => toggleSort("name")} />
                <SortHeader label="Kind" active={sortKey === "kind"} asc={sortAsc} onClick={() => toggleSort("kind")} />
                <SortHeader label="Namespace" active={sortKey === "namespace"} asc={sortAsc} onClick={() => toggleSort("namespace")} />
                <SortHeader label="Status" active={sortKey === "status"} asc={sortAsc} onClick={() => toggleSort("status")} />
                <th className="px-3 py-2 font-mono">Node</th>
                <th className="px-3 py-2 font-mono text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 100).map((row, index) => {
                const status = String(row.status ?? "Unknown");
                const tone = status === "Running" || status === "Healthy" ? "ok"
                  : status === "Pending" || status === "Warning" || status === "Progressing" ? "warn"
                  : status === "Failed" || status === "CrashLoopBackOff" ? "err"
                  : "info";
                return (
                  <tr key={`${row.name}-${index}`} className="border-t hover:bg-[rgba(95,200,255,.06)] transition-colors" style={{ borderColor: "var(--hairline)" }}>
                    <td className="px-3 py-2 font-semibold text-ink-hi cursor-pointer" onClick={() => onInspect(`Workload · ${String(row.name)}`, row)}>{String(row.name ?? "—")}</td>
                    <td className="px-3 py-2 text-ink-muted">{String(row.kind ?? "—")}</td>
                    <td className="px-3 py-2 text-ink-muted">{String(row.namespace ?? "—")}</td>
                    <td className="px-3 py-2"><span className={`chip ${tone}`}>{status}</span></td>
                    <td className="px-3 py-2 text-ink-muted font-mono text-xs">{String(row.node ?? "—")}</td>
                    <td className="px-3 py-2 text-right">
                      {canHeal && (
                        <button className="btn btn-sm btn-ghost" onClick={() => onHeal(row)}>
                          <I.heal width={11} height={11} /> Heal
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-ink-muted text-sm">No workloads match those filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {rows.length > 100 && (
          <div className="border-t px-3 py-2 text-xs text-ink-muted text-center" style={{ borderColor: "var(--hairline)" }}>
            Showing first 100 of {rows.length} matching rows. Tighten filters to narrow down.
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Grouped namespaces / services / storage ─────────────────────────────────

function GroupedResources({ namespaces, networks, storage, onInspect }: {
  namespaces: unknown[];
  networks: unknown[];
  storage: unknown[];
  onInspect: (title: string, data: unknown) => void;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
      <ResourceGroup title="Namespaces" items={namespaces} onInspect={onInspect} renderLabel={(item) => String(item)} />
      <ResourceGroup title="Services" items={networks.filter((n) => String((asRecord(n)).kind ?? "").toLowerCase().includes("service"))}
        onInspect={onInspect}
        renderLabel={(item) => `${String((asRecord(item)).name ?? "?")}/${String((asRecord(item)).namespace ?? "")}`} />
      <ResourceGroup title="Storage" items={storage} onInspect={onInspect}
        renderLabel={(item) => `${String((asRecord(item)).name ?? "?")} (${String((asRecord(item)).storage_class ?? "—")})`} />
    </div>
  );
}

function ResourceGroup({ title, items, onInspect, renderLabel }: {
  title: string;
  items: unknown[];
  onInspect: (title: string, data: unknown) => void;
  renderLabel: (item: unknown) => string;
}) {
  const [expand, setExpand] = useState(false);
  const visible = expand ? items : items.slice(0, 8);
  return (
    <div className="rounded-xl border px-3 py-3" style={{ borderColor: "var(--hairline)" }}>
      <div className="flex items-center justify-between mb-2">
        <div className="font-mono text-[.66rem] uppercase tracking-[.14em] text-ink-muted">{title}</div>
        <span className="text-xs text-ink-faint">{items.length}</span>
      </div>
      {items.length === 0
        ? <Empty label={`No ${title.toLowerCase()} discovered.`} />
        : (
          <ul className="flex flex-col gap-1">
            {visible.map((item, index) => (
              <li key={index}>
                <button
                  className="w-full text-left rounded-md px-2 py-1.5 text-sm hover:bg-[rgba(120,148,255,.06)] transition-colors text-ink-hi truncate"
                  onClick={() => onInspect(`${title.replace(/s$/, "")} · ${renderLabel(item).slice(0, 60)}`, item)}
                >
                  {renderLabel(item)}
                </button>
              </li>
            ))}
            {items.length > 8 && (
              <button
                className="text-xs text-accent-sky hover:underline mt-1"
                onClick={() => setExpand((v) => !v)}
              >
                {expand ? "Show less" : `Show ${items.length - 8} more`}
              </button>
            )}
          </ul>
        )}
    </div>
  );
}

function SortHeader({ label, active, asc, onClick }: { label: string; active: boolean; asc: boolean; onClick: () => void }) {
  return (
    <th className="px-3 py-2 font-mono select-none">
      <button type="button" onClick={onClick} className="inline-flex items-center gap-1 hover:text-ink-hi transition-colors">
        {label}
        <span className="text-[.6rem] opacity-70">{active ? (asc ? "▲" : "▼") : "↕"}</span>
      </button>
    </th>
  );
}

// ─── Events timeline ─────────────────────────────────────────────────────────
//
// Renders the cluster events captured by the Rust discovery sync as a
// readable feed (severity color, time-ago, source, message). Click a row
// → opens the structured event in the drawer.

function EventsTimeline({ events, onInspect }: { events: unknown[]; onInspect: (title: string, data: unknown) => void }) {
  const [levelFilter, setLevelFilter] = useState<"all" | "error" | "warn" | "info">("all");

  const items = useMemo(() => {
    const records = events.map(asRecord);
    return records
      .filter((row) => {
        if (levelFilter === "all") return true;
        const level = String(row.level ?? row.severity ?? row.type ?? "").toLowerCase();
        if (levelFilter === "error") return level.includes("error") || level.includes("warn");
        if (levelFilter === "warn") return level.includes("warn");
        return level.includes("info") || level === "";
      })
      .sort((a, b) => String(b.ts ?? b.timestamp ?? b.last_seen ?? "").localeCompare(String(a.ts ?? a.timestamp ?? a.last_seen ?? "")));
  }, [events, levelFilter]);

  if (events.length === 0) return <Empty label="No cluster events captured in this sync window." />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 flex-wrap">
        {(["all", "error", "warn", "info"] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setLevelFilter(key)}
            className={`chip ${levelFilter === key ? "info" : ""}`}
            style={{ cursor: "pointer" }}
          >
            {key}
          </button>
        ))}
        <span className="ml-auto font-mono text-[.66rem] uppercase tracking-[.14em] text-ink-muted">
          {items.length} / {events.length}
        </span>
      </div>
      <ul className="flex flex-col gap-2 max-h-[420px] overflow-y-auto pr-1">
        {items.map((row, index) => {
          const level = String(row.level ?? row.severity ?? row.type ?? "info").toLowerCase();
          const dotColor =
            level.includes("error") ? "var(--rose)"
            : level.includes("warn") ? "var(--amber)"
            : "var(--sky)";
          const ts = String(row.ts ?? row.timestamp ?? row.last_seen ?? "");
          const message = String(row.message ?? row.reason ?? row.note ?? "—");
          const source = String(row.source ?? row.involved_object ?? row.kind ?? "");
          return (
            <li
              key={`${ts}-${index}`}
              className="rounded-lg border px-3 py-2 cursor-pointer hover:border-(--sky) transition-colors flex gap-3 items-start"
              style={{ borderColor: "var(--hairline)" }}
              onClick={() => onInspect(`Event · ${message.slice(0, 60)}`, row)}
            >
              <span className="mt-1.5 w-2 h-2 rounded-full shrink-0" style={{ background: dotColor }} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs text-ink-muted font-mono">
                  <span className="uppercase tracking-[.14em]">{level}</span>
                  {source && <span>· {source}</span>}
                  {ts && <span className="ml-auto">{relativeTime(ts)}</span>}
                </div>
                <div className="text-sm text-ink-hi wrap-break-word mt-0.5">{message}</div>
              </div>
            </li>
          );
        })}
        {items.length === 0 && <Empty label="No events match that filter." />}
      </ul>
    </div>
  );
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : Number(value) || 0;
}

function numericSeries(history: JsonRecord[], key: string): number[] {
  const series = history.map((point) => num(point[key])).filter((value) => Number.isFinite(value));
  return series.length ? series : [0, 0, 0, 0, 0, 0];
}

function labelize(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function relativeTime(value: string): string {
  const ts = Date.parse(value);
  if (!Number.isFinite(ts)) return "not yet";
  const seconds = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.round(minutes / 60)}h ago`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"));
    reader.onload = () => {
      const value = String(reader.result ?? "");
      resolve(value.includes(",") ? value.split(",").pop() ?? "" : value);
    };
    reader.readAsDataURL(file);
  });
}
