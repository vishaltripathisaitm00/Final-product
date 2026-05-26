// AETHER v4 — Dashboard (zero-duplication infra command-center).
//
// Each region answers a distinct operator question:
//   1. NeuralLattice (col-7) — "What is the topology and where is the
//      pressure right now?"  Animated constellation of platforms with
//      data packets flowing along edges + per-node breathing.
//   2. SummaryStack (col-5) — "What changed and what needs attention?"
//      4 compact KPIs (Cluster · Incidents · Healings · Latency) — each
//      a UNIQUE composite metric, not visible elsewhere.
//   3. StreamChart (col-12) — "How is the system performing minute by
//      minute?"  Three-band animated stream chart (throughput, p95,
//      errors). The ONLY place those raw series are rendered.
//   4. ResourceHeatmap (col-12) — "Which platform × resource cell is
//      under pressure?"  Replaces 4 separate gauges with one info-dense
//      grid; breached cells pulse.
//   5. Incidents (col-7) + Activity (col-5) — high-signal alerts vs.
//      raw event stream. Different content, different panels.
//
// No metric appears in two places. No empty space.

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { REFRESH_MS } from "@/lib/qc";
import { fmtInt, fmtNumber, fmtPct, fmtRelative } from "@/lib/utils";
import { useSelection, useToasts, useUI } from "@/lib/store";
import { Sparkline } from "@/components/Sparkline";
import { StreamChart } from "@/components/StreamChart";
import { NeuralLattice } from "@/components/NeuralLattice";
import { NeuralEngineCore } from "@/components/NeuralEngineCore";
import { ResourceHeatmap } from "@/components/ResourceHeatmap";
import { HoverTip } from "@/components/HoverTip";
import { I } from "@/lib/icons";
import { springs } from "@/lib/springs";
import { bentoContainerVariants, bentoTileVariants, listItemVariants, staggerContainer } from "@/lib/variants";
import type { EventItem, Incident } from "@/lib/types";

const pct = (n: number, d = 0) => fmtPct(n * 100, d);

interface Props { onOpenPalette?: () => void; }

export function Dashboard({ onOpenPalette }: Props) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const push = useToasts((s) => s.push);
  const setCtx = useSelection((s) => s.setCtx);
  const setDrawer = useUI((s) => s.setDrawer);
  const open = (title: string, kind: Parameters<typeof setCtx>[0]["kind"], data: unknown) => {
    setCtx({ title, kind, data });
    setDrawer("open");
  };

  const m         = useQuery({ queryKey: ["metrics"],    queryFn: api.metrics,             refetchInterval: REFRESH_MS });
  const platforms = useQuery({ queryKey: ["platforms"],  queryFn: api.platforms,           refetchInterval: REFRESH_MS });
  const events    = useQuery({ queryKey: ["events", 16], queryFn: () => api.events({ limit: 16 }), refetchInterval: REFRESH_MS });
  const healings  = useQuery({ queryKey: ["healings"],   queryFn: api.healings,            refetchInterval: REFRESH_MS });
  const incidents = useQuery({ queryKey: ["incidents"],  queryFn: api.incidents,           refetchInterval: REFRESH_MS });

  const totals = m.data?.totals;
  const health = m.data?.health;
  const platformCount = totals?.platforms ?? platforms.data?.length ?? 0;
  const healthyCount  = health?.healthy ?? 0;
  const degradedCount = health?.degraded ?? 0;
  const downCount     = health?.unreachable ?? 0;
  const clusterHealth = platformCount > 0 ? (healthyCount / platformCount) : 1;

  const openIncidents  = useMemo(() => (incidents.data ?? []).filter((i) => i.status !== "resolved").slice(0, 6), [incidents.data]);
  const activeHealings = useMemo(() => (healings.data ?? []).filter((h) => h.status !== "restored").slice(0, 4),  [healings.data]);

  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["metrics"] }),
      qc.invalidateQueries({ queryKey: ["platforms"] }),
      qc.invalidateQueries({ queryKey: ["events", 16] }),
      qc.invalidateQueries({ queryKey: ["healings"] }),
      qc.invalidateQueries({ queryKey: ["incidents"] }),
    ]);
    push({ title: "Aether synced", body: "Live signals refreshed.", tone: "ok" });
  };

  return (
    <div className="dash-canvas">
      <div className="dash-grid-bg" aria-hidden />
      <div className="dash-aurora-bg" aria-hidden />

      <motion.div className="dash-shell" variants={bentoContainerVariants} initial="initial" animate="animate">

        {/* ── Row 0: Neural Engine Core — the AI's robotic face (TOP) ── */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <div className="col-12">
            <NeuralEngineCore />
          </div>
        </motion.section>

        {/* ── Row 1: Topology lattice (7) + Summary KPIs (5) ─────── */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <motion.article className="col-7 dash-panel dash-hero panel-fx panel-fx-aurora" variants={bentoTileVariants}>
            <header className="dash-panel-head">
              <div>
                <div className="text-eyebrow flex items-center gap-2">
                  <span className="dash-pulse" aria-hidden />
                  Lattice · live topology · {Math.round(REFRESH_MS / 1000)}s pulse
                </div>
                <h2 className="text-headline">Platform constellation</h2>
              </div>
              <div className="flex items-center gap-1.5">
                <button className="btn btn-sm btn-ghost" onClick={onOpenPalette} title="Command palette (⌘K)">
                  <I.bolt width={12} height={12} /> ⌘K
                </button>
                <button className="btn btn-sm" onClick={refresh} disabled={m.isFetching} title="Refresh signals">
                  <motion.span animate={m.isFetching ? { rotate: 360 } : { rotate: 0 }} transition={{ repeat: m.isFetching ? Infinity : 0, duration: 1, ease: "linear" }}>
                    <I.refresh width={12} height={12} />
                  </motion.span>
                </button>
                <button className="btn btn-sm btn-primary" onClick={() => navigate("/oracle")}>
                  <I.oracle width={12} height={12} /> Ask
                </button>
              </div>
            </header>
            <div className="dash-panel-body dash-lattice-body">
              <NeuralLattice
                platforms={platforms.data ?? []}
                hub={{ healthy: healthyCount, degraded: degradedCount, down: downCount, total: platformCount }}
              />
            </div>
          </motion.article>

          {/* Summary KPIs — 4 unique composites */}
          <motion.div className="col-5 dash-kpi-stack" variants={bentoTileVariants}>
            <SummaryKPI
              icon={<I.shield width={16} height={16} />}
              tone={clusterHealth >= 0.95 ? "ok" : clusterHealth >= 0.7 ? "warn" : "err"}
              label="Cluster health"
              value={pct(clusterHealth)}
              fx="panel-fx-hex"
              caption={
                degradedCount + downCount === 0
                  ? "All platforms healthy"
                  : `${degradedCount} degraded · ${downCount} unreachable`
              }
              tooltip={{
                title: "Composite cluster health",
                rows: [
                  ["Score",    pct(clusterHealth)],
                  ["Healthy",  fmtInt(healthyCount)],
                  ["Degraded", fmtInt(degradedCount)],
                  ["Down",     fmtInt(downCount)],
                ],
                hint: "Healthy / total across the lattice.",
              }}
              onClick={() => navigate("/platforms")}
            />
            <SummaryKPI
              icon={<I.bolt width={16} height={16} />}
              tone={openIncidents.length === 0 ? "ok" : openIncidents.some((i) => i.severity === "critical") ? "err" : "warn"}
              label="Open incidents"
              value={fmtInt(openIncidents.length)}
              fx="panel-fx-waves"
              caption={
                openIncidents.length === 0
                  ? "Nothing on fire"
                  : `${openIncidents.filter((i) => i.severity === "critical").length} critical · ${openIncidents.filter((i) => i.severity === "high").length} high`
              }
              tooltip={{
                title: "Active incidents",
                rows: [
                  ["Total open", fmtInt(openIncidents.length)],
                  ["Critical",   fmtInt(openIncidents.filter((i) => i.severity === "critical").length)],
                  ["High",       fmtInt(openIncidents.filter((i) => i.severity === "high").length)],
                  ["Watching",   fmtInt((incidents.data ?? []).filter((i) => i.status === "watching").length)],
                ],
              }}
              onClick={() => navigate("/incidents")}
            />
            <SummaryKPI
              icon={<I.heal width={16} height={16} />}
              tone={activeHealings.length === 0 ? "ok" : "violet"}
              label="Healings in flight"
              value={fmtInt(activeHealings.length)}
              fx="panel-fx-particles"
              caption={`${fmtInt(totals?.healings24h ?? 0)} completed in last 24h`}
              tooltip={{
                title: "Healing pipeline",
                rows: [
                  ["In flight", fmtInt(activeHealings.length)],
                  ["Verified",  fmtInt((healings.data ?? []).filter((h) => h.status === "verified").length)],
                  ["24h total", fmtInt(totals?.healings24h ?? 0)],
                ],
              }}
              onClick={() => navigate("/healings")}
            />
            <SummaryKPI
              icon={<I.spark width={16} height={16} />}
              tone={(m.data?.errorRate ?? 0) < 0.02 ? "ok" : (m.data?.errorRate ?? 0) < 0.05 ? "warn" : "err"}
              label="SLA window"
              value={`${(m.data?.uptimePct ?? 0).toFixed(2)}%`}
              fx="panel-fx-beam"
              caption={`${Math.round(m.data?.p95Ms ?? 0)}ms p95 · ${fmtInt(totals?.sessions ?? 0)} sessions`}
              tooltip={{
                title: "Service-level window",
                rows: [
                  ["Uptime",      `${(m.data?.uptimePct ?? 0).toFixed(2)}%`],
                  ["Target",      "99.95%"],
                  ["P95 latency", `${Math.round(m.data?.p95Ms ?? 0)} ms`],
                  ["Error rate",  `${((m.data?.errorRate ?? 0) * 100).toFixed(2)}%`],
                  ["Sessions",    fmtInt(totals?.sessions ?? 0)],
                ],
              }}
              onClick={() => open("SLA window", "kpi", m.data ?? {})}
            />
          </motion.div>
        </motion.section>

        {/* ── Row 2: Live throughput stream (full-width) ─────────── */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <motion.article className="col-12 dash-panel panel-fx panel-fx-circuit" variants={bentoTileVariants}>
            <header className="dash-panel-head">
              <div>
                <div className="text-eyebrow">Signal · stream</div>
                <h2 className="text-headline">Live throughput, latency, errors</h2>
              </div>
              <div className="flex items-center gap-2 text-eyebrow">
                Window · trailing {(m.data?.spark.reqPerSec.length ?? 0)} samples · refreshed {fmtRelative(m.data?.ts ?? new Date().toISOString())}
              </div>
            </header>
            <div className="dash-panel-body">
              <HoverTip
                title="Live signal stream"
                legend={[
                  { color: "var(--accent-primary)", label: "Throughput", value: fmtNumber(m.data?.reqPerSec ?? 0, 1), unit: "req/s" },
                  { color: "var(--status-purple)",  label: "P95",        value: String(Math.round(m.data?.p95Ms ?? 0)),   unit: "ms" },
                  { color: "var(--status-error)",   label: "Errors",     value: `${((m.data?.errorRate ?? 0) * 100).toFixed(2)}`, unit: "%" },
                ]}
                sections={[
                  {
                    title: "Now",
                    rows: [
                      ["Throughput", `${fmtNumber(m.data?.reqPerSec ?? 0, 1)} req/s`],
                      ["P50 / P95 / P99", `${Math.round(m.data?.p50Ms ?? 0)} / ${Math.round(m.data?.p95Ms ?? 0)} / ${Math.round(m.data?.p99Ms ?? 0)} ms`],
                      ["Uptime",     `${(m.data?.uptimePct ?? 0).toFixed(2)}%`],
                    ],
                  },
                  {
                    title: "Threshold",
                    rows: [
                      ["P95 budget", "500 ms"],
                      ["Headroom",   `${Math.max(0, 500 - Math.round(m.data?.p95Ms ?? 0))} ms`],
                      ["SLA target", "99.95%"],
                    ],
                  },
                ]}
                hint="Hover the chart to read per-sample values."
                source="/metrics · 5s pulse"
              >
                <StreamChart
                  series={[
                    { label: "Req/s",  data: m.data?.spark.reqPerSec ?? [], color: "var(--accent-primary)", glow: "rgba(99,102,241,0.55)" },
                    { label: "P95 ms", data: m.data?.spark.p95Ms     ?? [], color: "var(--status-purple)",  glow: "rgba(167,139,250,0.55)" },
                    { label: "Errors", data: m.data?.spark.errorRate ?? [], color: "var(--status-error)",   glow: "rgba(239,68,68,0.55)" },
                  ]}
                  current={{
                    value: fmtNumber(m.data?.reqPerSec ?? 0, 1),
                    unit:  "req/s",
                    trend: `${((m.data?.errorRate ?? 0) * 100).toFixed(2)}% err`,
                    tone:  (m.data?.errorRate ?? 0) < 0.02 ? "ok" : (m.data?.errorRate ?? 0) < 0.05 ? "warn" : "err",
                  }}
                />
              </HoverTip>
            </div>
          </motion.article>
        </motion.section>

        {/* ── Row 3: Resource pressure heatmap (full-width) ─────── */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <motion.article className="col-12 dash-panel panel-fx panel-fx-hex" variants={bentoTileVariants}>
            <header className="dash-panel-head">
              <div>
                <div className="text-eyebrow">Pressure · heatmap</div>
                <h2 className="text-headline">Resource saturation across the lattice</h2>
              </div>
              <span className="text-eyebrow">{(platforms.data ?? []).length} platforms · 6 dimensions</span>
            </header>
            <div className="dash-panel-body">
              <ResourceHeatmap platforms={platforms.data ?? []} metrics={m.data} />
            </div>
          </motion.article>
        </motion.section>

        {/* ── Row 4: Active incidents (7) + Recent activity (5) ──── */}
        <motion.section className="bento-grid" variants={staggerContainer}>
          <motion.article className="col-7 dash-panel panel-fx panel-fx-cross" variants={bentoTileVariants}>
            <header className="dash-panel-head">
              <div>
                <div className="text-eyebrow">Live · incidents</div>
                <h2 className="text-title">Active incidents</h2>
              </div>
              <button className="btn btn-sm btn-ghost" onClick={() => navigate("/incidents")}>View all</button>
            </header>
            <div className="dash-panel-body">
              {openIncidents.length === 0 ? (
                <AllClearState label="All clear" body="No active incidents. Nārada will surface anything degrading." />
              ) : (
                <motion.ul className="dash-incidents" variants={staggerContainer}>
                  {openIncidents.map((inc) => <IncidentRow key={inc.id} inc={inc} onSelect={() => open(`Incident · ${inc.title}`, "info", inc)} />)}
                </motion.ul>
              )}
            </div>
          </motion.article>

          <motion.article className="col-5 dash-panel panel-fx panel-fx-scan" variants={bentoTileVariants}>
            <header className="dash-panel-head">
              <div>
                <div className="text-eyebrow">Activity · stream</div>
                <h2 className="text-title">Recent events</h2>
              </div>
              <button className="btn btn-sm btn-ghost" onClick={() => navigate("/events")}>All events</button>
            </header>
            <div className="dash-panel-body dash-scroll-compact">
              {(events.data ?? []).length === 0 ? (
                <AllClearState label="Silent lattice" body="No events yet — new activity will stream here automatically." />
              ) : (
                <motion.ul className="dash-events-compact" variants={staggerContainer}>
                  <AnimatePresence initial={false}>
                    {(events.data ?? []).slice(0, 8).map((e) => <EventRow key={e.id} e={e} onSelect={() => open(`Event · ${e.source}`, "event", e)} />)}
                  </AnimatePresence>
                </motion.ul>
              )}
            </div>
          </motion.article>
        </motion.section>

      </motion.div>
    </div>
  );
}

// ─── Sub-components ────────────────────────────────────────────────────

interface SummaryKPIProps {
  icon: React.ReactNode;
  tone: "ok" | "warn" | "err" | "info" | "violet";
  label: string;
  value: string;
  caption: string;
  tooltip: { title: string; rows: Array<[string, string]>; hint?: string };
  /** FX class applied behind the card — see `.panel-fx-*` library. */
  fx?: string;
  onClick?: () => void;
}

function SummaryKPI({ icon, tone, label, value, caption, tooltip, fx, onClick }: SummaryKPIProps) {
  return (
    <HoverTip {...tooltip}>
      <motion.button
        type="button"
        whileHover={{ y: -2, scale: 1.005 }}
        whileTap={{ scale: 0.99 }}
        transition={springs.snappy}
        onClick={onClick}
        className={`dash-summary-kpi dash-summary-${tone} panel-fx ${fx ?? "panel-fx-particles"}`}
        variants={bentoTileVariants}
      >
        <span className={`dash-summary-icon ${tone}`}>{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="text-eyebrow">{label}</div>
          <div className="dash-summary-value">{value}</div>
          <div className="dash-summary-caption">{caption}</div>
        </div>
        <motion.span
          className={`dash-summary-pulse dash-summary-pulse-${tone}`}
          aria-hidden
          animate={{ opacity: [0.3, 0.7, 0.3] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
        />
      </motion.button>
    </HoverTip>
  );
}

function IncidentRow({ inc, onSelect }: { inc: Incident; onSelect: () => void }) {
  const sev = (inc.severity ?? "medium").toLowerCase();
  const sevClass = sev === "critical" ? "critical" : sev === "high" ? "high" : sev === "low" ? "low" : "medium";
  const statusTone = inc.status === "active" ? "err" : inc.status === "watching" ? "warn" : "ok";
  return (
    <HoverTip
      title={`Incident · ${inc.title}`}
      rows={[
        ["Severity",   inc.severity.toUpperCase()],
        ["Status",     inc.status.toUpperCase()],
        ["Service",    inc.service],
        ["Owner",      inc.owner],
        ["Responders", String(inc.responders)],
        ["Started",    fmtRelative(inc.startedAt)],
      ]}
    >
      <motion.li
        variants={listItemVariants}
        className="dash-incident"
        onClick={onSelect}
      >
        <span className={`severity-dot ${sevClass}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="dash-incident-title">{inc.title}</div>
          <div className="dash-incident-meta">
            <span>{inc.service}</span>
            <span>·</span>
            <span>{inc.responders} responder{inc.responders === 1 ? "" : "s"}</span>
            <span>·</span>
            <span>{fmtRelative(inc.startedAt)}</span>
          </div>
        </div>
        <span className={`status-badge ${statusTone}`}><span className="status-badge-dot" />{inc.status}</span>
      </motion.li>
    </HoverTip>
  );
}

function EventRow({ e, onSelect }: { e: EventItem; onSelect: () => void }) {
  const tone = e.level === "ERROR" ? "err" : e.level === "WARN" ? "warn" : e.level === "DEBUG" ? "info" : "ok";
  return (
    <HoverTip
      title={`Event · ${e.source}`}
      rows={[
        ["Level",  e.level],
        ["Source", e.source],
        ["When",   fmtRelative(e.ts)],
        ...(e.platform ? [["Platform", e.platform] as [string, string]] : []),
      ]}
      hint={e.message}
    >
      <motion.li
        layout
        variants={listItemVariants}
        exit={{ opacity: 0, x: 12, transition: { duration: 0.15 } }}
        className="dash-event-compact"
        onClick={onSelect}
      >
        <span className={`status-badge ${tone}`}><span className="status-badge-dot" />{e.level}</span>
        <div className="dash-event-body">
          <div className="dash-event-source">{e.source}</div>
          <div className="dash-event-msg">{e.message}</div>
        </div>
        <span className="dash-event-time">{fmtRelative(e.ts)}</span>
      </motion.li>
    </HoverTip>
  );
}

function AllClearState({ label, body }: { label: string; body: string }) {
  return (
    <div className="dash-empty">
      <span className="dash-empty-orb">
        <I.shield width={20} height={20} />
      </span>
      <div className="text-title">{label}</div>
      <div className="dash-empty-body">{body}</div>
    </div>
  );
}

// Quiet TS6133 — Sparkline is exported for future micro-trends; leave import.
void Sparkline;
