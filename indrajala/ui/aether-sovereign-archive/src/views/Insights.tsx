// AETHER v4 — Insights (whole-product intelligence panel).
//
// Pulls every signal the BFF exposes and renders it as one continuous
// command-and-control report. Sections (top → bottom):
//
//   §1 Hero — composite KPIs (Health · Platforms · Incidents · SLA)
//   §2 Live throughput stream
//   §3 Capacity (radial gauges)
//   §4 Topology lattice
//   §5 Security posture
//   §6 Operational health (healings · incidents · recovery)
//   §7 AI engine status
//   §8 Connector ecosystem
//   §9 Governance & compliance
//   §10 Activity timeline + level distribution
//   §11 Resource pressure heatmap
//   §12 Top-N rankings
//
// Every panel inherits a distinct `.panel-fx-*` background so the page
// reads as a layered intelligence dashboard, not a list of cards.

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import { REFRESH_MS } from "@/lib/qc";
import { Sparkline } from "@/components/Sparkline";
import { StreamChart } from "@/components/StreamChart";
import { ResourceHeatmap } from "@/components/ResourceHeatmap";
import { HoverTip } from "@/components/HoverTip";
import { useSelection, useToasts, useUI } from "@/lib/store";
import { I } from "@/lib/icons";
import { fmtNumber, fmtInt, fmtPct, fmtRelative } from "@/lib/utils";
import { springs } from "@/lib/springs";
import { bentoContainerVariants, bentoTileVariants, staggerContainer } from "@/lib/variants";

const pct = (n: number, d = 0) => fmtPct(n * 100, d);

export function Insights() {
  // ─── Data ─────────────────────────────────────────────────────────
  const m         = useQuery({ queryKey: ["metrics"],              queryFn: api.metrics,              refetchInterval: REFRESH_MS });
  const platforms = useQuery({ queryKey: ["platforms"],            queryFn: api.platforms,            refetchInterval: REFRESH_MS });
  const events    = useQuery({ queryKey: ["events", 64],           queryFn: () => api.events({ limit: 64 }), refetchInterval: REFRESH_MS });
  const healings  = useQuery({ queryKey: ["healings"],             queryFn: api.healings,             refetchInterval: REFRESH_MS });
  const incidents = useQuery({ queryKey: ["incidents"],            queryFn: api.incidents,            refetchInterval: REFRESH_MS });
  const security  = useQuery({ queryKey: ["security-scans"],       queryFn: api.securityScans,        refetchInterval: REFRESH_MS });
  const auto      = useQuery({ queryKey: ["automation-workflows"], queryFn: api.automationWorkflows,  refetchInterval: REFRESH_MS });
  const conn      = useQuery({ queryKey: ["connectors"],           queryFn: api.connectors,           refetchInterval: REFRESH_MS });
  const hooks     = useQuery({ queryKey: ["webhooks"],             queryFn: api.webhooks,             refetchInterval: REFRESH_MS });
  const govern    = useQuery({ queryKey: ["governance"],           queryFn: api.governanceControls,   refetchInterval: REFRESH_MS });
  const assets    = useQuery({ queryKey: ["assets"],               queryFn: api.assetsInventory,      refetchInterval: REFRESH_MS });
  const observ    = useQuery({ queryKey: ["observability"],        queryFn: api.observabilitySignals, refetchInterval: REFRESH_MS });
  const docs      = useQuery({ queryKey: ["docs"],                 queryFn: api.docsItems,            refetchInterval: REFRESH_MS });
  const recovery  = useQuery({ queryKey: ["recovery"],             queryFn: api.recoveryPlans,        refetchInterval: REFRESH_MS });
  const agents    = useQuery({ queryKey: ["agents"],               queryFn: api.agents,               refetchInterval: REFRESH_MS });
  const portal    = useQuery({ queryKey: ["portal"],               queryFn: api.portalItems,          refetchInterval: REFRESH_MS });
  const sessions  = useQuery({ queryKey: ["sessions"],             queryFn: api.sessions,             refetchInterval: REFRESH_MS });
  const keys      = useQuery({ queryKey: ["keys"],                 queryFn: api.keys,                 refetchInterval: REFRESH_MS });
  const aiStatus  = useQuery({ queryKey: ["ai-providers"],         queryFn: api.connectedAiProviders, refetchInterval: REFRESH_MS });
  const oracleHist= useQuery({ queryKey: ["oracle-hist"],          queryFn: api.oracle,               refetchInterval: REFRESH_MS });

  const setCtx = useSelection((s) => s.setCtx);
  const setDrawer = useUI((s) => s.setDrawer);
  const push = useToasts((s) => s.push);

  // ─── Derived metrics ──────────────────────────────────────────────
  const platformCount = m.data?.totals?.platforms ?? platforms.data?.length ?? 0;
  const healthyCount  = m.data?.health?.healthy ?? 0;
  const degraded      = m.data?.health?.degraded ?? 0;
  const unreach       = m.data?.health?.unreachable ?? 0;
  const clusterHealth = platformCount > 0 ? healthyCount / platformCount : 1;

  const openIncidents = useMemo(() => (incidents.data ?? []).filter((i) => i.status !== "resolved"), [incidents.data]);
  const inflightHeals = useMemo(() => (healings.data ?? []).filter((h) => h.status !== "restored"), [healings.data]);

  // Security composite — sum findings across all scans
  const secAgg = useMemo(() => {
    const list = security.data ?? [];
    return list.reduce((acc, s) => ({
      critical: acc.critical + (s.findings?.critical ?? 0),
      high:     acc.high     + (s.findings?.high     ?? 0),
      medium:   acc.medium   + (s.findings?.medium   ?? 0),
      low:      acc.low      + (s.findings?.low      ?? 0),
    }), { critical: 0, high: 0, medium: 0, low: 0 });
  }, [security.data]);
  const secTotal = secAgg.critical + secAgg.high + secAgg.medium + secAgg.low;
  const postureScore = useMemo(() => {
    const list = security.data ?? [];
    if (!list.length) return 1;
    const avg = list.reduce((s, r) => s + (r.coveragePct ?? 0), 0) / list.length;
    return Math.max(0, Math.min(1, avg / 100));
  }, [security.data]);

  // Event-level counts (for level distribution)
  const eventLevels = useMemo(() => {
    const buckets: Record<string, number> = { INFO: 0, WARN: 0, ERROR: 0, DEBUG: 0 };
    for (const e of events.data ?? []) buckets[e.level] = (buckets[e.level] ?? 0) + 1;
    return buckets;
  }, [events.data]);
  const eventTotal = Object.values(eventLevels).reduce((a, b) => a + b, 0) || 1;

  // Connector / webhook health
  const integrationsHealthy = useMemo(() => (conn.data ?? []).filter((c) => c.status === "connected").length, [conn.data]);
  const webhooksActive = useMemo(() => (hooks.data ?? []).filter((w) => w.status === "active").length, [hooks.data]);

  // Governance pass rate — `compliant` + `waived` count as passing,
  // `partial` + `non_compliant` count as failing.
  const goverPass = useMemo(() => {
    const list = govern.data ?? [];
    if (!list.length) return { pass: 0, fail: 0, total: 0, ratio: 1 };
    const pass = list.filter((c) => c.status === "compliant" || c.status === "waived").length;
    return { pass, fail: list.length - pass, total: list.length, ratio: pass / list.length };
  }, [govern.data]);

  // AI provider readiness
  const aiReady = useMemo(() => (aiStatus.data ?? []).filter((p) => p.enabled && p.api_key_set).length, [aiStatus.data]);
  const aiTotal = (aiStatus.data ?? []).length;

  // Top-N
  const topLatency = useMemo(
    () => [...(platforms.data ?? [])].sort((a, b) => b.latencyMs - a.latencyMs).slice(0, 5),
    [platforms.data],
  );

  // ─── Export ───────────────────────────────────────────────────────
  const exportCSV = () => {
    if (!m.data) return;
    const rows = [
      ["section", "metric", "value"],
      ["overview", "uptimePct", String(m.data.uptimePct)],
      ["overview", "reqPerSec", String(m.data.reqPerSec)],
      ["overview", "p50Ms",     String(m.data.p50Ms)],
      ["overview", "p95Ms",     String(m.data.p95Ms)],
      ["overview", "p99Ms",     String(m.data.p99Ms)],
      ["overview", "errorRate", String(m.data.errorRate)],
      ["capacity", "cpuPct",    String(m.data.cpuPct)],
      ["capacity", "memPct",    String(m.data.memPct)],
      ["capacity", "netInMbps", String(m.data.netInMbps)],
      ["capacity", "netOutMbps",String(m.data.netOutMbps)],
      ["platforms", "total",     String(platformCount)],
      ["platforms", "healthy",   String(healthyCount)],
      ["platforms", "degraded",  String(degraded)],
      ["platforms", "unreachable", String(unreach)],
      ["security", "critical",  String(secAgg.critical)],
      ["security", "high",      String(secAgg.high)],
      ["security", "medium",    String(secAgg.medium)],
      ["security", "low",       String(secAgg.low)],
      ["security", "postureScore", String((postureScore * 100).toFixed(1))],
      ["ops", "openIncidents",  String(openIncidents.length)],
      ["ops", "inflightHealings", String(inflightHeals.length)],
      ["ops", "recoveryPlans",  String((recovery.data ?? []).length)],
      ["ops", "automationWorkflows", String((auto.data ?? []).length)],
      ["ai",  "providersReady", String(aiReady)],
      ["ai",  "providersTotal", String(aiTotal)],
      ["ai",  "oracleQueries24h", String((oracleHist.data ?? []).length)],
      ["connectors", "integrationsHealthy", String(integrationsHealthy)],
      ["connectors", "webhooksActive", String(webhooksActive)],
      ["governance", "controlsPass", String(goverPass.pass)],
      ["governance", "controlsTotal", String(goverPass.total)],
      ["assets", "total", String((assets.data ?? []).length)],
      ["observability", "signalsActive", String((observ.data ?? []).length)],
      ["docs", "items", String((docs.data ?? []).length)],
      ["activity", "events_total", String(eventTotal)],
      ["activity", "events_error", String(eventLevels.ERROR ?? 0)],
      ["activity", "events_warn",  String(eventLevels.WARN  ?? 0)],
      ["activity", "sessions_active", String((sessions.data ?? []).length)],
      ["activity", "api_keys", String((keys.data ?? []).length)],
    ];
    const csv = rows.map((r) => r.map((c) => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `indrajala-insights-${Date.now()}.csv`; a.click();
    URL.revokeObjectURL(url);
    push({ title: "Insights exported", body: "Full report downloaded as CSV.", tone: "ok" });
  };

  const exportJSON = () => {
    const blob = new Blob([JSON.stringify({
      ts: new Date().toISOString(),
      overview: m.data, platforms: platforms.data, security: security.data,
      healings: healings.data, incidents: incidents.data, recovery: recovery.data,
      ai: aiStatus.data, connectors: conn.data, webhooks: hooks.data,
      governance: govern.data, assets: assets.data, observability: observ.data,
      docs: docs.data, agents: agents.data, portal: portal.data,
      sessions: sessions.data, keys: keys.data, oracle: oracleHist.data,
      events: events.data, automation: auto.data,
    }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `indrajala-insights-${Date.now()}.json`; a.click();
    URL.revokeObjectURL(url);
    push({ title: "Insights exported", body: "Full report downloaded as JSON.", tone: "ok" });
  };

  // ─── Render ───────────────────────────────────────────────────────
  return (
    <div className="dash-canvas insights-shell">
      <div className="dash-grid-bg" aria-hidden />
      <div className="dash-aurora-bg" aria-hidden />

      <motion.div className="dash-shell" variants={bentoContainerVariants} initial="initial" animate="animate">

        {/* ── Header ───────────────────────────────────────────────── */}
        <motion.header className="insights-head" variants={bentoTileVariants}>
          <div>
            <div className="text-eyebrow">Sanctum · whole-product intelligence</div>
            <h1 className="text-display-3 text-gradient-pop">Insights</h1>
            <p className="insights-head-desc">Live read of every subsystem — infrastructure, performance, security, AI, governance, connectors, activity.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="status-badge ok"><span className="status-badge-dot" />{Math.round(REFRESH_MS/1000)}s refresh</span>
            <button className="btn btn-sm" onClick={() => m.refetch()}><I.refresh width={12} height={12} /> Sync</button>
            <button className="btn btn-sm" onClick={exportJSON}><I.attach width={12} height={12} /> JSON</button>
            <button className="btn btn-sm btn-primary" onClick={exportCSV}><I.arrowRight width={12} height={12} /> CSV</button>
          </div>
        </motion.header>

        {/* ═════ §1 Hero KPIs — 4 large cards with sparklines ════════ */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <KPI col={3} fx="panel-fx-hex"       tone={clusterHealth >= 0.95 ? "ok" : clusterHealth >= 0.7 ? "warn" : "err"}
               icon={<I.shield width={18} height={18} />}
               label="Cluster health" value={pct(clusterHealth)}
               caption={degraded + unreach === 0 ? "All platforms healthy" : `${degraded} degraded · ${unreach} down`}
               spark={(platforms.data ?? []).map((p) => p.signalStrength)}
               sparkColor="success"
               tooltip={{ title: "Cluster health", sections: [
                 { title: "Composite", rows: [["Healthy", String(healthyCount)], ["Degraded", String(degraded)], ["Unreachable", String(unreach)], ["Total", String(platformCount)]] },
               ]}} />
          <KPI col={3} fx="panel-fx-waves"     tone={openIncidents.length === 0 ? "ok" : openIncidents.some((i) => i.severity === "critical") ? "err" : "warn"}
               icon={<I.bolt width={18} height={18} />}
               label="Open incidents" value={fmtInt(openIncidents.length)}
               caption={`${openIncidents.filter((i) => i.severity === "critical").length} critical · ${inflightHeals.length} healings active`}
               spark={m.data?.spark.errorRate ?? []}
               sparkColor="error"
               tooltip={{ title: "Active incidents", sections: [
                 { rows: [["Open", String(openIncidents.length)], ["Critical", String(openIncidents.filter((i) => i.severity === "critical").length)], ["Watching", String((incidents.data ?? []).filter((i) => i.status === "watching").length)]] },
               ]}} />
          <KPI col={3} fx="panel-fx-particles" tone={secAgg.critical > 0 ? "err" : secAgg.high > 0 ? "warn" : "ok"}
               icon={<I.shield width={18} height={18} />}
               label="Security findings" value={fmtInt(secTotal)}
               caption={`${secAgg.critical} crit · ${secAgg.high} high · posture ${pct(postureScore)}`}
               spark={[secAgg.low, secAgg.medium, secAgg.high, secAgg.critical, secTotal].filter((n) => Number.isFinite(n))}
               sparkColor="warning"
               tooltip={{ title: "Security posture", sections: [
                 { title: "Findings", rows: [["Critical", String(secAgg.critical)], ["High", String(secAgg.high)], ["Medium", String(secAgg.medium)], ["Low", String(secAgg.low)]] },
                 { title: "Coverage", rows: [["Avg scan coverage", `${(postureScore * 100).toFixed(1)}%`], ["Scans executed", String((security.data ?? []).length)]] },
               ]}} />
          <KPI col={3} fx="panel-fx-beam"      tone={(m.data?.errorRate ?? 0) < 0.02 ? "ok" : (m.data?.errorRate ?? 0) < 0.05 ? "warn" : "err"}
               icon={<I.spark width={18} height={18} />}
               label="SLA window" value={`${(m.data?.uptimePct ?? 0).toFixed(2)}%`}
               caption={`${Math.round(m.data?.p95Ms ?? 0)}ms p95 · ${((m.data?.errorRate ?? 0) * 100).toFixed(2)}% err`}
               spark={m.data?.spark.p95Ms ?? []}
               sparkColor="purple"
               tooltip={{ title: "SLA window", sections: [
                 { title: "Now", rows: [["Uptime", `${(m.data?.uptimePct ?? 0).toFixed(2)}%`], ["P50/P95/P99", `${Math.round(m.data?.p50Ms ?? 0)}/${Math.round(m.data?.p95Ms ?? 0)}/${Math.round(m.data?.p99Ms ?? 0)} ms`], ["Error rate", `${((m.data?.errorRate ?? 0) * 100).toFixed(2)}%`]] },
                 { title: "Target",  rows: [["Uptime", "99.95%"], ["P95 budget", "500 ms"]] },
               ]}} />
        </motion.section>

        {/* ═════ §1b Quick-glance strip — 6 mini stats fill the row ═══ */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <Mini col={2} icon={<I.network width={14} height={14} />}  tone="info"   label="Platforms"      value={fmtInt(platformCount)} />
          <Mini col={2} icon={<I.events width={14} height={14} />}    tone="violet" label="Sessions"       value={fmtInt((sessions.data ?? []).length)} />
          <Mini col={2} icon={<I.bell width={14} height={14} />}      tone="warn"   label="Events tail"    value={fmtInt(eventTotal)} />
          <Mini col={2} icon={<I.heal width={14} height={14} />}      tone="ok"     label="Healings"       value={fmtInt(inflightHeals.length)} />
          <Mini col={2} icon={<I.oracle width={14} height={14} />}    tone="violet" label="Oracle queries" value={fmtInt((oracleHist.data ?? []).length)} />
          <Mini col={2} icon={<I.keys width={14} height={14} />}      tone="warn"   label="API keys"       value={fmtInt((keys.data ?? []).length)} />
        </motion.section>

        {/* ═════ §2 Live throughput stream ═════════════════════════ */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <motion.article className="col-12 dash-panel panel-fx panel-fx-circuit" variants={bentoTileVariants}>
            <header className="dash-panel-head">
              <div>
                <div className="text-eyebrow">§2 Signal · stream</div>
                <h2 className="text-headline">Live throughput · latency · errors</h2>
              </div>
              <span className="text-eyebrow">Trailing {(m.data?.spark.reqPerSec.length ?? 0)} samples · {fmtRelative(m.data?.ts ?? new Date().toISOString())}</span>
            </header>
            <div className="dash-panel-body">
              <StreamChart
                series={[
                  { label: "Req/s",   data: m.data?.spark.reqPerSec ?? [], color: "var(--accent-primary)", glow: "rgba(99,102,241,0.55)" },
                  { label: "P95 ms",  data: m.data?.spark.p95Ms     ?? [], color: "var(--status-purple)",  glow: "rgba(167,139,250,0.55)" },
                  { label: "Errors",  data: m.data?.spark.errorRate ?? [], color: "var(--status-error)",   glow: "rgba(239,68,68,0.55)" },
                ]}
                current={{
                  value: fmtNumber(m.data?.reqPerSec ?? 0, 1),
                  unit:  "req/s",
                  trend: `${((m.data?.errorRate ?? 0) * 100).toFixed(2)}% err`,
                  tone:  (m.data?.errorRate ?? 0) < 0.02 ? "ok" : (m.data?.errorRate ?? 0) < 0.05 ? "warn" : "err",
                }}
              />
            </div>
          </motion.article>
        </motion.section>

        {/* ═════ §3 Capacity + §4 Security composite (6/6) ═════════ */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <motion.article className="col-6 dash-panel panel-fx panel-fx-aurora" variants={bentoTileVariants}>
            <header className="dash-panel-head">
              <div>
                <div className="text-eyebrow">§3 Capacity</div>
                <h2 className="text-headline">Resource pressure right now</h2>
              </div>
            </header>
            <div className="dash-panel-body insights-cap-grid">
              <CapBar label="CPU"       value={m.data?.cpuPct    ?? 0} tone="info"   />
              <CapBar label="Memory"    value={m.data?.memPct    ?? 0} tone="violet" />
              <CapBar label="Net in"    value={Math.min(100, (m.data?.netInMbps  ?? 0) / 5)} tone="ok"   raw={m.data?.netInMbps  ?? 0} unit="Mb/s" />
              <CapBar label="Net out"   value={Math.min(100, (m.data?.netOutMbps ?? 0) / 5)} tone="warn" raw={m.data?.netOutMbps ?? 0} unit="Mb/s" />
            </div>
          </motion.article>

          <motion.article className="col-6 dash-panel panel-fx panel-fx-cross" variants={bentoTileVariants}>
            <header className="dash-panel-head">
              <div>
                <div className="text-eyebrow">§4 Security posture</div>
                <h2 className="text-headline">Findings by severity</h2>
              </div>
              <span className="text-eyebrow">{(security.data ?? []).length} scans</span>
            </header>
            <div className="dash-panel-body insights-sec">
              <SevBar label="Critical" count={secAgg.critical} max={Math.max(1, secTotal)} tone="err" />
              <SevBar label="High"     count={secAgg.high}     max={Math.max(1, secTotal)} tone="warn" />
              <SevBar label="Medium"   count={secAgg.medium}   max={Math.max(1, secTotal)} tone="info" />
              <SevBar label="Low"      count={secAgg.low}      max={Math.max(1, secTotal)} tone="ok" />
              <div className="insights-sec-foot">
                <span className="text-eyebrow">Avg coverage</span>
                <span className="insights-sec-coverage">{pct(postureScore, 1)}</span>
              </div>
            </div>
          </motion.article>
        </motion.section>

        {/* ═════ §5 Operational health ═════════════════════════════ */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <motion.article className="col-4 dash-panel panel-fx panel-fx-waves" variants={bentoTileVariants}>
            <header className="dash-panel-head"><div><div className="text-eyebrow">§5a Healings</div><h2 className="text-title">Pipeline</h2></div></header>
            <div className="dash-panel-body insights-pipeline">
              <PipelineStage label="Detected"  n={(healings.data ?? []).filter((h) => h.status === "detected").length} tone="info" />
              <PipelineStage label="Planned"   n={(healings.data ?? []).filter((h) => h.status === "planned").length}  tone="violet" />
              <PipelineStage label="Executing" n={(healings.data ?? []).filter((h) => h.status === "executing").length} tone="warn" />
              <PipelineStage label="Verified"  n={(healings.data ?? []).filter((h) => h.status === "verified").length}  tone="ok" />
              <PipelineStage label="Restored"  n={(healings.data ?? []).filter((h) => h.status === "restored").length}  tone="ok" />
            </div>
          </motion.article>

          <motion.article className="col-4 dash-panel panel-fx panel-fx-particles" variants={bentoTileVariants}>
            <header className="dash-panel-head"><div><div className="text-eyebrow">§5b Incidents</div><h2 className="text-title">By severity</h2></div></header>
            <div className="dash-panel-body insights-pipeline">
              {(["critical","high","medium","low"] as const).map((sev) => (
                <PipelineStage
                  key={sev}
                  label={sev[0]!.toUpperCase() + sev.slice(1)}
                  n={(incidents.data ?? []).filter((i) => i.severity === sev).length}
                  tone={sev === "critical" ? "err" : sev === "high" ? "warn" : sev === "medium" ? "info" : "ok"}
                />
              ))}
            </div>
          </motion.article>

          <motion.article className="col-4 dash-panel panel-fx panel-fx-scan" variants={bentoTileVariants}>
            <header className="dash-panel-head"><div><div className="text-eyebrow">§5c Recovery</div><h2 className="text-title">Plans</h2></div></header>
            <div className="dash-panel-body insights-pipeline">
              <PipelineStage label="Verified"  n={(recovery.data ?? []).filter((r) => r.status === "verified").length} tone="ok" />
              <PipelineStage label="Ready"     n={(recovery.data ?? []).filter((r) => r.status === "ready").length}    tone="info" />
              <PipelineStage label="Running"   n={(recovery.data ?? []).filter((r) => r.status === "running").length}  tone="warn" />
              <PipelineStage label="Failed"    n={(recovery.data ?? []).filter((r) => r.status === "failed").length}   tone="err" />
              <PipelineStage label="Automation" n={(auto.data ?? []).length} tone="violet" />
            </div>
          </motion.article>
        </motion.section>

        {/* ═════ §6 AI Engine + §7 Connectors + §8 Governance (4/4/4) ═════ */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <motion.article className="col-4 dash-panel panel-fx panel-fx-aurora" variants={bentoTileVariants}>
            <header className="dash-panel-head"><div><div className="text-eyebrow">§6 Sovereign Neural Engine</div><h2 className="text-title">AI providers</h2></div></header>
            <div className="dash-panel-body insights-ai">
              {(aiStatus.data ?? []).map((p) => {
                const ready = p.enabled && p.api_key_set;
                return (
                  <HoverTip
                    key={p.provider}
                    title={p.label}
                    sections={[
                      { title: "State", rows: [["Enabled", p.enabled ? "yes" : "no"], ["Key set", p.api_key_set ? "yes" : "no"]] },
                      { title: "Models", rows: [["See",     p.see_model], ["Predict", p.predict_model], ["Heal",    p.heal_model]] },
                    ]}
                    hint="Click Settings → AI providers to manage keys."
                  >
                    <div className={`insights-ai-row ${ready ? "ready" : "setup"}`}>
                      <span className={`insights-ai-dot ${ready ? "ok" : "warn"}`} />
                      <div className="min-w-0 flex-1">
                        <div className="insights-ai-name">{p.label}</div>
                        <div className="insights-ai-model">{p.predict_model}</div>
                      </div>
                      <span className={`status-badge ${ready ? "ok" : "warn"}`}><span className="status-badge-dot" />{ready ? "ready" : "setup"}</span>
                    </div>
                  </HoverTip>
                );
              })}
              <div className="insights-ai-foot">
                <span className="text-eyebrow">Oracle</span>
                <span className="text-mono">{(oracleHist.data ?? []).length} queries</span>
                <span className="text-mono">·</span>
                <span className="text-mono">{aiReady}/{aiTotal} ready</span>
              </div>
            </div>
          </motion.article>

          <motion.article className="col-4 dash-panel panel-fx panel-fx-particles" variants={bentoTileVariants}>
            <header className="dash-panel-head"><div><div className="text-eyebrow">§7 Connectors</div><h2 className="text-title">Ecosystem</h2></div></header>
            <div className="dash-panel-body insights-pipeline">
              <PipelineStage label="Integrations · healthy"  n={integrationsHealthy}            tone="ok"   />
              <PipelineStage label="Integrations · total"    n={(conn.data ?? []).length}       tone="info" />
              <PipelineStage label="Webhooks · active"       n={webhooksActive}                 tone="violet"/>
              <PipelineStage label="Webhooks · total"        n={(hooks.data ?? []).length}      tone="info" />
              <PipelineStage label="API keys"                n={(keys.data ?? []).length}       tone="warn" />
              <PipelineStage label="Sessions · active"       n={(sessions.data ?? []).length}   tone="ok"   />
            </div>
          </motion.article>

          <motion.article className="col-4 dash-panel panel-fx panel-fx-hex" variants={bentoTileVariants}>
            <header className="dash-panel-head"><div><div className="text-eyebrow">§8 Governance &amp; assets</div><h2 className="text-title">Compliance</h2></div></header>
            <div className="dash-panel-body insights-pipeline">
              <PipelineStage label="Controls · passing"  n={goverPass.pass}                   tone="ok"   />
              <PipelineStage label="Controls · failing"  n={goverPass.fail}                   tone="err"  />
              <PipelineStage label="Assets tracked"      n={(assets.data ?? []).length}       tone="info" />
              <PipelineStage label="Observability signals" n={(observ.data ?? []).length}     tone="violet" />
              <PipelineStage label="Docs items"          n={(docs.data ?? []).length}         tone="info" />
              <PipelineStage label="Agents"              n={(agents.data ?? []).length}       tone="violet" />
              <PipelineStage label="Portal items"        n={(portal.data ?? []).length}       tone="info" />
              <div className="insights-gov-bar">
                <span className="text-eyebrow">Compliance score</span>
                <span className="insights-gov-bar-val">{pct(goverPass.ratio, 0)}</span>
                <div className="insights-gov-bar-track">
                  <div className="insights-gov-bar-fill" style={{ width: `${goverPass.ratio * 100}%` }} />
                </div>
              </div>
            </div>
          </motion.article>
        </motion.section>

        {/* ═════ §9 Activity timeline + level distribution ════════ */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <motion.article className="col-8 dash-panel panel-fx panel-fx-scan" variants={bentoTileVariants}>
            <header className="dash-panel-head"><div><div className="text-eyebrow">§9 Activity</div><h2 className="text-headline">Event volume by level</h2></div><span className="text-eyebrow">{eventTotal} events</span></header>
            <div className="dash-panel-body insights-events-bars">
              <EventBar label="INFO"  count={eventLevels.INFO  ?? 0} max={eventTotal} tone="ok"   />
              <EventBar label="WARN"  count={eventLevels.WARN  ?? 0} max={eventTotal} tone="warn" />
              <EventBar label="ERROR" count={eventLevels.ERROR ?? 0} max={eventTotal} tone="err"  />
              <EventBar label="DEBUG" count={eventLevels.DEBUG ?? 0} max={eventTotal} tone="info" />
            </div>
          </motion.article>

          <motion.article className="col-4 dash-panel panel-fx panel-fx-circuit" variants={bentoTileVariants}>
            <header className="dash-panel-head"><div><div className="text-eyebrow">§9b Activity · spark</div><h2 className="text-title">Throughput trend</h2></div></header>
            <div className="dash-panel-body">
              <HoverTip title="24h throughput" sections={[{ rows: [["Now", `${fmtNumber(m.data?.reqPerSec ?? 0, 1)} req/s`], ["P95", `${Math.round(m.data?.p95Ms ?? 0)} ms`]] }]}>
                <Sparkline data={m.data?.spark.reqPerSec ?? []} stroke="var(--accent-primary)" fill="var(--accent-glow)" height={80} />
              </HoverTip>
            </div>
          </motion.article>
        </motion.section>

        {/* ═════ §10 Resource heatmap (full width) ════════════════ */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <motion.article className="col-12 dash-panel panel-fx panel-fx-hex" variants={bentoTileVariants}>
            <header className="dash-panel-head"><div><div className="text-eyebrow">§10 Pressure</div><h2 className="text-headline">Lattice heatmap — platforms × resources</h2></div><span className="text-eyebrow">{(platforms.data ?? []).length} platforms · 6 dimensions</span></header>
            <div className="dash-panel-body">
              <ResourceHeatmap platforms={platforms.data ?? []} metrics={m.data} />
            </div>
          </motion.article>
        </motion.section>

        {/* ═════ §11 Top-N (latency + sessions + keys) ═══════════ */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <motion.article className="col-6 dash-panel panel-fx panel-fx-aurora" variants={bentoTileVariants}>
            <header className="dash-panel-head"><div><div className="text-eyebrow">§11a Top latency</div><h2 className="text-title">Slowest platforms</h2></div></header>
            <div className="dash-panel-body">
              {topLatency.length === 0 ? (
                <div className="dash-empty"><span className="dash-empty-orb"><I.network width={18} height={18} /></span><div className="text-title">No platforms</div></div>
              ) : (
                <ul className="insights-toplist">
                  {topLatency.map((p, i) => (
                    <li key={p.id} className="insights-toplist-row" onClick={() => { setCtx({ title: `Platform · ${p.name}`, kind: "platform", data: p }); setDrawer("open"); }}>
                      <span className="insights-toplist-rank">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <div className="insights-toplist-name">{p.name}</div>
                        <div className="text-eyebrow">{p.type} · {p.region}</div>
                      </div>
                      <div className="insights-toplist-val">{Math.round(p.latencyMs)}<span className="text-eyebrow"> ms</span></div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </motion.article>

          <motion.article className="col-6 dash-panel panel-fx panel-fx-cross" variants={bentoTileVariants}>
            <header className="dash-panel-head"><div><div className="text-eyebrow">§11b Recent oracle queries</div><h2 className="text-title">Most-recent reasoning</h2></div></header>
            <div className="dash-panel-body">
              {(oracleHist.data ?? []).length === 0 ? (
                <div className="dash-empty"><span className="dash-empty-orb"><I.oracle width={18} height={18} /></span><div className="text-title">No queries yet</div></div>
              ) : (
                <ul className="insights-toplist">
                  {(oracleHist.data ?? []).slice(0, 5).map((q, i) => (
                    <li key={q.id} className="insights-toplist-row">
                      <span className="insights-toplist-rank">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <div className="insights-toplist-name">{q.question.slice(0, 80)}</div>
                        <div className="text-eyebrow">{q.provider} · {(q.confidence * 100).toFixed(0)}% confidence · {fmtRelative(q.ts)}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </motion.article>
        </motion.section>

      </motion.div>
    </div>
  );
}

// ─── Sub-components ────────────────────────────────────────────────────

interface KPIProps {
  col: number;
  fx: string;
  tone: "ok" | "warn" | "err" | "info" | "violet";
  icon: React.ReactNode;
  label: string;
  value: string;
  caption: string;
  spark?: number[];
  sparkColor?: "success" | "warning" | "error" | "info" | "purple";
  tooltip: { title: string; sections: Array<{ title?: string; rows: Array<[string, string]> }> };
}
function KPI({ col, fx, tone, icon, label, value, caption, spark, sparkColor, tooltip }: KPIProps) {
  const color = sparkColor ?? (tone === "violet" ? "purple" : tone === "err" ? "error" : tone === "warn" ? "warning" : tone === "ok" ? "success" : "info");
  return (
    <HoverTip {...tooltip}>
      <motion.button
        type="button"
        whileHover={{ y: -3, scale: 1.012 }}
        whileTap={{ scale: 0.99 }}
        transition={springs.snappy}
        className={`col-${col} stat-card text-left tilt-3d panel-fx ${fx} insights-kpi`}
        variants={bentoTileVariants}
      >
        <div className="stat-card-head">
          <span className={`stat-card-icon ${tone}`}>{icon}</span>
        </div>
        <div className="stat-card-value">{value}</div>
        <div className="stat-card-label">{label}</div>
        <div className="insights-kpi-caption">{caption}</div>
        {spark && spark.length > 1 && (
          <div className="insights-kpi-spark">
            <Sparkline data={spark} stroke={`var(--status-${color})`} fill={`var(--glow-${color})`} height={38} />
          </div>
        )}
      </motion.button>
    </HoverTip>
  );
}

interface MiniProps {
  col: number;
  icon: React.ReactNode;
  tone: "ok" | "warn" | "err" | "info" | "violet";
  label: string;
  value: string;
}
function Mini({ col, icon, tone, label, value }: MiniProps) {
  return (
    <motion.div
      whileHover={{ y: -2, scale: 1.01 }}
      whileTap={{ scale: 0.99 }}
      transition={springs.snappy}
      className={`col-${col} insights-mini tilt-3d`}
      variants={bentoTileVariants}
    >
      <span className={`insights-mini-icon ${tone}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-eyebrow">{label}</div>
        <div className="insights-mini-value">{value}</div>
      </div>
    </motion.div>
  );
}

function CapBar({ label, value, tone, raw, unit }: { label: string; value: number; tone: "ok" | "warn" | "err" | "info" | "violet"; raw?: number; unit?: string }) {
  const display = unit && raw !== undefined ? `${fmtNumber(raw, 1)} ${unit}` : `${Math.round(value)}%`;
  return (
    <HoverTip title={`${label} utilisation`} rows={[["Current", display], ["Bar", `${Math.round(value)}/100`]]}>
      <div className="insights-capbar">
        <div className="insights-capbar-head">
          <span className="text-eyebrow">{label}</span>
          <span className="insights-capbar-val">{display}</span>
        </div>
        <div className="insights-capbar-track">
          <motion.div className={`insights-capbar-fill ${tone}`} initial={{ width: 0 }} animate={{ width: `${Math.min(100, value)}%` }} transition={{ duration: 0.8, ease: [0.16,1,0.3,1] }} />
        </div>
      </div>
    </HoverTip>
  );
}

function SevBar({ label, count, max, tone }: { label: string; count: number; max: number; tone: "ok" | "warn" | "err" | "info" }) {
  const pctVal = Math.min(100, (count / max) * 100);
  return (
    <div className="insights-sevbar">
      <span className={`severity-dot ${label.toLowerCase() as "critical" | "high" | "medium" | "low"}`} />
      <span className="insights-sevbar-label">{label}</span>
      <div className="insights-sevbar-track">
        <motion.div className={`insights-sevbar-fill ${tone}`} initial={{ width: 0 }} animate={{ width: `${pctVal}%` }} transition={{ duration: 0.9, ease: [0.16,1,0.3,1] }} />
      </div>
      <span className="insights-sevbar-count">{count}</span>
    </div>
  );
}

function PipelineStage({ label, n, tone }: { label: string; n: number; tone: "ok" | "warn" | "err" | "info" | "violet" }) {
  return (
    <div className={`insights-pipe-stage tone-${tone}`}>
      <span className={`insights-pipe-dot ${tone}`} />
      <span className="insights-pipe-label">{label}</span>
      <span className="insights-pipe-n">{fmtInt(n)}</span>
    </div>
  );
}

function EventBar({ label, count, max, tone }: { label: string; count: number; max: number; tone: "ok" | "warn" | "err" | "info" }) {
  const pctVal = Math.min(100, (count / max) * 100);
  return (
    <div className="insights-eventbar">
      <span className={`status-badge ${tone}`}><span className="status-badge-dot" />{label}</span>
      <div className="insights-eventbar-track">
        <motion.div className={`insights-eventbar-fill ${tone}`} initial={{ width: 0 }} animate={{ width: `${pctVal}%` }} transition={{ duration: 0.8, ease: [0.16,1,0.3,1] }} />
      </div>
      <span className="insights-eventbar-count">{fmtInt(count)}</span>
    </div>
  );
}
