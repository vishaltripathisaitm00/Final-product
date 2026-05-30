/* Grafana server-side provisioner.
   Runs from within the BFF (Node/Express) — no CORS constraints.
   Bootstrap order:
     1. "Indrajāla" folder
     2. Infinity datasource → BFF metrics API
     3. Five enterprise dashboards pushed via provisionDashboard()
*/

const GRAFANA_ADMIN_BASIC = "Basic " + Buffer.from("admin:admin").toString("base64");

let _grafanaBase = "http://127.0.0.1:3000";
let _bffBase = "http://host.docker.internal:4317";

export function setGrafanaBase(url: string) { _grafanaBase = url.replace(/\/$/, ""); }

interface ProvisionState {
  folderUid: string | null;
  infinityUid: string | null;
  bootstrapped: boolean;
  dashboardsProvisioned: boolean;
  lastAttemptMs: number;
}
const _state: ProvisionState = {
  folderUid: null,
  infinityUid: null,
  bootstrapped: false,
  dashboardsProvisioned: false,
  lastAttemptMs: 0,
};

async function gfetch(path: string, method = "GET", body?: unknown): Promise<Response> {
  return fetch(`${_grafanaBase}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: GRAFANA_ADMIN_BASIC },
    signal: AbortSignal.timeout(12_000),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

export async function ensureFolder(): Promise<string | null> {
  if (_state.folderUid) return _state.folderUid;
  const uid = "indrajala";
  const get = await gfetch(`/api/folders/${uid}`).catch(() => null);
  if (get?.ok) { _state.folderUid = uid; return uid; }
  const create = await gfetch("/api/folders", "POST", { uid, title: "Indrajāla" }).catch(() => null);
  if (create?.ok || create?.status === 409) { _state.folderUid = uid; return uid; }
  return null;
}

export async function ensureInfinityDatasource(bffUrl: string): Promise<string | null> {
  if (_state.infinityUid) return _state.infinityUid;
  const uid = "indrajala-backend";
  _bffBase = bffUrl.replace(/\/$/, "");
  await gfetch(`/api/datasources/uid/${uid}`, "DELETE").catch(() => null);
  const body = {
    uid,
    name: "Indrajāla Backend",
    type: "yesoreyeram-infinity-datasource",
    access: "proxy",
    isDefault: false,
    jsonData: {
      global_queries: [],
      allowed_hosts: [_bffBase],
    },
  };
  const res = await gfetch("/api/datasources", "POST", body).catch(() => null);
  if (res?.ok || res?.status === 409) { _state.infinityUid = uid; return uid; }
  return null;
}

export async function ensurePrometheusDatasource(promUrl: string, name = "Prometheus"): Promise<string | null> {
  const uid = `prom-${name.toLowerCase().replace(/[^a-z0-9]/g, "-").slice(0, 20)}`;
  const existing = await gfetch(`/api/datasources/uid/${uid}`).catch(() => null);
  if (existing?.ok) return uid;
  const body = {
    uid, name, type: "prometheus", url: promUrl, access: "proxy", isDefault: false,
    jsonData: { timeInterval: "15s", httpMethod: "POST" },
  };
  const res = await gfetch("/api/datasources", "POST", body).catch(() => null);
  return res?.ok || res?.status === 409 ? uid : null;
}

export async function ensureLokiDatasource(lokiUrl: string, name = "Loki"): Promise<string | null> {
  const uid = `loki-${name.toLowerCase().replace(/[^a-z0-9]/g, "-").slice(0, 20)}`;
  const existing = await gfetch(`/api/datasources/uid/${uid}`).catch(() => null);
  if (existing?.ok) return uid;
  const body = { uid, name, type: "loki", url: lokiUrl, access: "proxy", isDefault: false };
  const res = await gfetch("/api/datasources", "POST", body).catch(() => null);
  return res?.ok || res?.status === 409 ? uid : null;
}

export interface DashboardProvisionResult {
  ok: boolean;
  uid?: string;
  url?: string;
  error?: string;
}

export async function provisionDashboard(dashboard: unknown): Promise<DashboardProvisionResult> {
  await ensureFolder();
  const body = {
    dashboard,
    folderUid: _state.folderUid ?? "indrajala",
    overwrite: true,
    message: "Auto-provisioned by Indrajāla BFF",
  };
  const res = await gfetch("/api/dashboards/db", "POST", body).catch((e: unknown) => ({
    ok: false as false,
    status: 500,
    json: async () => ({ message: String(e) }),
  }));
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { message?: string };
    return { ok: false, error: `Grafana ${res.status}: ${err.message ?? "unknown"}` };
  }
  const data = (await res.json()) as { uid: string; url: string };
  return { ok: true, uid: data.uid, url: data.url };
}

// ── Dashboard builders ────────────────────────────────────────────────────────

const DS = { uid: "indrajala-backend", type: "yesoreyeram-infinity-datasource" };

function infTarget(
  refId: string,
  url: string,
  format: "table" | "timeseries" | "as_is",
  columns: { selector: string; text: string; type: string }[],
  rootSelector = "",
) {
  return {
    refId,
    datasource: DS,
    type: "json",
    source: "url",
    url,
    format,
    columns,
    root_selector: rootSelector,
    global_query_id: "",
    json_options: { root_is_not_array: format === "as_is" },
  };
}

function bff(path: string) { return `${_bffBase}/api/v1${path}`; }

function statPanel(
  id: number,
  title: string,
  url: string,
  fieldSelector: string,
  unit: string,
  gridPos: { x: number; y: number; w: number; h: number },
  thresholds?: { color: string; value: number | null }[],
  decimals = 1,
) {
  const thr = thresholds ?? [
    { color: "green", value: null },
    { color: "yellow", value: 70 },
    { color: "red", value: 90 },
  ];
  return {
    id, type: "stat", title,
    gridPos,
    datasource: DS,
    targets: [infTarget("A", url, "table", [{ selector: fieldSelector, text: title, type: "number" }])],
    options: {
      reduceOptions: { calcs: ["lastNotNull"], fields: "", values: false },
      orientation: "auto",
      textMode: "auto",
      colorMode: "background",
      graphMode: "area",
      justifyMode: "center",
    },
    fieldConfig: {
      defaults: {
        unit,
        decimals,
        thresholds: { mode: "absolute", steps: thr },
        color: { mode: "thresholds" },
      },
      overrides: [],
    },
  };
}

function timeseriesPanel(
  id: number,
  title: string,
  targets: unknown[],
  gridPos: { x: number; y: number; w: number; h: number },
  unit: string,
  min = 0,
) {
  return {
    id, type: "timeseries", title,
    gridPos,
    datasource: DS,
    targets,
    options: {
      legend: { calcs: ["lastNotNull", "max"], displayMode: "list", placement: "bottom" },
      tooltip: { mode: "multi", sort: "none" },
    },
    fieldConfig: {
      defaults: {
        unit, min,
        color: { mode: "palette-classic" },
        custom: { lineWidth: 2, fillOpacity: 12, gradientMode: "opacity", pointSize: 4 },
      },
      overrides: [],
    },
  };
}

function tablePanel(
  id: number,
  title: string,
  url: string,
  columns: { selector: string; text: string; type: string }[],
  gridPos: { x: number; y: number; w: number; h: number },
  rootSelector = "",
) {
  return {
    id, type: "table", title,
    gridPos,
    datasource: DS,
    targets: [infTarget("A", url, "table", columns, rootSelector)],
    options: {
      showHeader: true,
      footer: { show: false, reducer: ["sum"], fields: "" },
    },
    fieldConfig: {
      defaults: {
        custom: { align: "auto", inspect: false, displayMode: "auto" },
        color: { mode: "thresholds" },
        thresholds: { mode: "absolute", steps: [{ color: "green", value: null }] },
      },
      overrides: [],
    },
  };
}

function gaugePanel(
  id: number,
  title: string,
  url: string,
  fieldSelector: string,
  unit: string,
  gridPos: { x: number; y: number; w: number; h: number },
  max = 100,
) {
  return {
    id, type: "gauge", title,
    gridPos,
    datasource: DS,
    targets: [infTarget("A", url, "table", [{ selector: fieldSelector, text: title, type: "number" }])],
    options: {
      reduceOptions: { calcs: ["lastNotNull"], fields: "", values: false },
      orientation: "auto",
      showThresholdLabels: false,
      showThresholdMarkers: true,
    },
    fieldConfig: {
      defaults: {
        unit, min: 0, max,
        decimals: 1,
        thresholds: { mode: "absolute", steps: [
          { color: "green", value: null },
          { color: "yellow", value: max * 0.7 },
          { color: "red", value: max * 0.9 },
        ]},
        color: { mode: "thresholds" },
      },
      overrides: [],
    },
  };
}

// ═══════════════════════════════════════════════════════════════
// Dashboard 1: System Overview
// ═══════════════════════════════════════════════════════════════
function buildSystemOverviewDashboard() {
  const summaryUrl = bff("/metrics/summary");
  const panels: unknown[] = [];
  let id = 1;

  // Row 1 — KPI stats (y=0)
  panels.push(statPanel(id++, "CPU Usage", summaryUrl, "cpuPct", "percent", { x: 0, y: 0, w: 6, h: 4 }));
  panels.push(statPanel(id++, "Memory Usage", summaryUrl, "memPct", "percent", { x: 6, y: 0, w: 6, h: 4 }));
  panels.push(statPanel(id++, "Requests / sec", summaryUrl, "reqPerSec", "reqps", { x: 12, y: 0, w: 6, h: 4 },
    [{ color: "green", value: null }, { color: "yellow", value: 3000 }, { color: "red", value: 5000 }], 0));
  panels.push(statPanel(id++, "P95 Latency", summaryUrl, "p95Ms", "ms", { x: 18, y: 0, w: 6, h: 4 },
    [{ color: "green", value: null }, { color: "yellow", value: 200 }, { color: "red", value: 500 }]));

  // Row 2 — more KPIs (y=4)
  panels.push(statPanel(id++, "Uptime", summaryUrl, "uptimePct", "percent", { x: 0, y: 4, w: 6, h: 4 },
    [{ color: "red", value: null }, { color: "yellow", value: 99 }, { color: "green", value: 99.9 }], 3));
  panels.push(statPanel(id++, "Error Rate", summaryUrl, "errorRatePct", "percent", { x: 6, y: 4, w: 6, h: 4 },
    [{ color: "green", value: null }, { color: "yellow", value: 1 }, { color: "red", value: 5 }], 2));
  panels.push(statPanel(id++, "Net In", summaryUrl, "netInMbps", "Mbits", { x: 12, y: 4, w: 6, h: 4 },
    [{ color: "green", value: null }], 0));
  panels.push(statPanel(id++, "Net Out", summaryUrl, "netOutMbps", "Mbits", { x: 18, y: 4, w: 6, h: 4 },
    [{ color: "green", value: null }], 0));

  // Row 3 — time series (y=8)
  panels.push(timeseriesPanel(id++, "CPU Over Time", [
    infTarget("A", bff("/metrics/panel/cpuPct"), "timeseries",
      [{ selector: "time", text: "Time", type: "timestamp_epoch" }, { selector: "value", text: "CPU %", type: "number" }]),
  ], { x: 0, y: 8, w: 12, h: 8 }, "percent"));

  panels.push(timeseriesPanel(id++, "Memory & P95 Latency Over Time", [
    infTarget("A", bff("/metrics/panel/memPct"), "timeseries",
      [{ selector: "time", text: "Time", type: "timestamp_epoch" }, { selector: "value", text: "Memory %", type: "number" }]),
    infTarget("B", bff("/metrics/panel/p95Ms"), "timeseries",
      [{ selector: "time", text: "Time", type: "timestamp_epoch" }, { selector: "value", text: "P95 ms", type: "number" }]),
  ], { x: 12, y: 8, w: 12, h: 8 }, "percent"));

  // Row 4 — request rate + error rate (y=16)
  panels.push(timeseriesPanel(id++, "Request Rate Over Time", [
    infTarget("A", bff("/metrics/panel/reqPerSec"), "timeseries",
      [{ selector: "time", text: "Time", type: "timestamp_epoch" }, { selector: "value", text: "Req/s", type: "number" }]),
  ], { x: 0, y: 16, w: 12, h: 8 }, "reqps"));

  panels.push(timeseriesPanel(id++, "Error Rate Over Time", [
    infTarget("A", bff("/metrics/panel/errorRate"), "timeseries",
      [{ selector: "time", text: "Time", type: "timestamp_epoch" }, { selector: "value", text: "Error Rate", type: "number" }]),
  ], { x: 12, y: 16, w: 12, h: 8 }, "percent", 0));

  // Row 5 — Platform health (y=24)
  panels.push(statPanel(id++, "Healthy Platforms", summaryUrl, "healthy", "short", { x: 0, y: 24, w: 8, h: 4 },
    [{ color: "green", value: null }], 0));
  panels.push(statPanel(id++, "Degraded Platforms", summaryUrl, "degraded", "short", { x: 8, y: 24, w: 8, h: 4 },
    [{ color: "green", value: null }, { color: "yellow", value: 1 }, { color: "red", value: 3 }], 0));
  panels.push(statPanel(id++, "Unreachable Platforms", summaryUrl, "unreachable", "short", { x: 16, y: 24, w: 8, h: 4 },
    [{ color: "green", value: null }, { color: "red", value: 1 }], 0));

  // Row 6 — P50/P99 latency gauges (y=28)
  panels.push(gaugePanel(id++, "P50 Latency (ms)", summaryUrl, "p50Ms", "ms", { x: 0, y: 28, w: 6, h: 8 }, 500));
  panels.push(gaugePanel(id++, "P95 Latency (ms)", summaryUrl, "p95Ms", "ms", { x: 6, y: 28, w: 6, h: 8 }, 500));
  panels.push(gaugePanel(id++, "P99 Latency (ms)", summaryUrl, "p99Ms", "ms", { x: 12, y: 28, w: 6, h: 8 }, 1000));
  panels.push(statPanel(id++, "Active Sessions", summaryUrl, "sessions", "short", { x: 18, y: 28, w: 6, h: 4 },
    [{ color: "green", value: null }], 0));
  panels.push(statPanel(id++, "Total Platforms", summaryUrl, "platforms", "short", { x: 18, y: 32, w: 6, h: 4 },
    [{ color: "blue", value: null }], 0));

  return {
    uid: "indrajala-system-overview",
    title: "System Overview",
    tags: ["indrajala", "system"],
    schemaVersion: 39,
    version: 1,
    refresh: "30s",
    time: { from: "now-1h", to: "now" },
    timepicker: {},
    panels,
  };
}

// ═══════════════════════════════════════════════════════════════
// Dashboard 2: AI Engine & Operations
// ═══════════════════════════════════════════════════════════════
function buildAIEngineDashboard() {
  const summaryUrl = bff("/metrics/summary");
  const panels: unknown[] = [];
  let id = 1;

  // Row 1 — operational stats (y=0)
  panels.push(statPanel(id++, "Events (24h)", summaryUrl, "events24h", "short", { x: 0, y: 0, w: 6, h: 4 },
    [{ color: "green", value: null }, { color: "yellow", value: 50 }, { color: "red", value: 100 }], 0));
  panels.push(statPanel(id++, "Healings (24h)", summaryUrl, "healings24h", "short", { x: 6, y: 0, w: 6, h: 4 },
    [{ color: "green", value: null }], 0));
  panels.push(statPanel(id++, "Active Sessions", summaryUrl, "sessions", "short", { x: 12, y: 0, w: 6, h: 4 },
    [{ color: "green", value: null }], 0));
  panels.push(statPanel(id++, "Total Platforms", summaryUrl, "platforms", "short", { x: 18, y: 0, w: 6, h: 4 },
    [{ color: "blue", value: null }], 0));

  // Row 2 — platform health overview (y=4)
  panels.push({
    id: id++, type: "piechart", title: "Platform Health Distribution",
    gridPos: { x: 0, y: 4, w: 8, h: 8 },
    datasource: DS,
    targets: [infTarget("A", summaryUrl, "table", [
      { selector: "healthy", text: "Healthy", type: "number" },
      { selector: "degraded", text: "Degraded", type: "number" },
      { selector: "unreachable", text: "Unreachable", type: "number" },
    ])],
    options: {
      pieType: "donut",
      legend: { displayMode: "list", placement: "right" },
      tooltip: { mode: "single", sort: "none" },
    },
    fieldConfig: {
      defaults: { color: { mode: "palette-classic" } },
      overrides: [
        { matcher: { id: "byName", options: "Healthy" }, properties: [{ id: "color", value: { fixedColor: "green", mode: "fixed" } }] },
        { matcher: { id: "byName", options: "Degraded" }, properties: [{ id: "color", value: { fixedColor: "yellow", mode: "fixed" } }] },
        { matcher: { id: "byName", options: "Unreachable" }, properties: [{ id: "color", value: { fixedColor: "red", mode: "fixed" } }] },
      ],
    },
  });

  // AI request throughput (y=4, x=8)
  panels.push(timeseriesPanel(id++, "AI Request Throughput", [
    infTarget("A", bff("/metrics/panel/reqPerSec"), "timeseries",
      [{ selector: "time", text: "Time", type: "timestamp_epoch" }, { selector: "value", text: "Req/s", type: "number" }]),
  ], { x: 8, y: 4, w: 16, h: 8 }, "reqps"));

  // Row 3 — event breakdown table (y=12)
  panels.push(tablePanel(id++, "Recent Events", bff("/events?limit=50"), [
    { selector: "id", text: "ID", type: "string" },
    { selector: "level", text: "Level", type: "string" },
    { selector: "message", text: "Message", type: "string" },
    { selector: "platform", text: "Platform", type: "string" },
    { selector: "ts", text: "Timestamp", type: "timestamp" },
  ], { x: 0, y: 12, w: 24, h: 10 }));

  // Row 4 — healing events (y=22)
  panels.push(tablePanel(id++, "Healing Operations", bff("/healings"), [
    { selector: "id", text: "ID", type: "string" },
    { selector: "title", text: "Title", type: "string" },
    { selector: "status", text: "Status", type: "string" },
    { selector: "phase", text: "Phase", type: "string" },
    { selector: "confidence", text: "Confidence", type: "number" },
    { selector: "updatedAt", text: "Updated", type: "timestamp" },
  ], { x: 0, y: 22, w: 24, h: 10 }));

  // Row 5 — latency breakdown (y=32)
  panels.push(gaugePanel(id++, "AI P50 Latency", summaryUrl, "p50Ms", "ms", { x: 0, y: 32, w: 8, h: 8 }, 500));
  panels.push(gaugePanel(id++, "AI P95 Latency", summaryUrl, "p95Ms", "ms", { x: 8, y: 32, w: 8, h: 8 }, 1000));
  panels.push(gaugePanel(id++, "AI P99 Latency", summaryUrl, "p99Ms", "ms", { x: 16, y: 32, w: 8, h: 8 }, 2000));

  return {
    uid: "indrajala-ai-engine",
    title: "AI Engine & Operations",
    tags: ["indrajala", "ai", "neural"],
    schemaVersion: 39,
    version: 1,
    refresh: "30s",
    time: { from: "now-3h", to: "now" },
    timepicker: {},
    panels,
  };
}

// ═══════════════════════════════════════════════════════════════
// Dashboard 3: Incidents & SRE
// ═══════════════════════════════════════════════════════════════
function buildIncidentsDashboard() {
  const summaryUrl = bff("/metrics/summary");
  const panels: unknown[] = [];
  let id = 1;

  // KPI row
  panels.push(statPanel(id++, "Events (24h)", summaryUrl, "events24h", "short", { x: 0, y: 0, w: 6, h: 4 },
    [{ color: "green", value: null }, { color: "yellow", value: 20 }, { color: "red", value: 50 }], 0));
  panels.push(statPanel(id++, "Auto-Healings (24h)", summaryUrl, "healings24h", "short", { x: 6, y: 0, w: 6, h: 4 },
    [{ color: "blue", value: null }], 0));
  panels.push(statPanel(id++, "Uptime SLA", summaryUrl, "uptimePct", "percent", { x: 12, y: 0, w: 6, h: 4 },
    [{ color: "red", value: null }, { color: "yellow", value: 99 }, { color: "green", value: 99.9 }], 3));
  panels.push(statPanel(id++, "Error Rate", summaryUrl, "errorRatePct", "percent", { x: 18, y: 0, w: 6, h: 4 },
    [{ color: "green", value: null }, { color: "yellow", value: 1 }, { color: "red", value: 5 }], 2));

  // Incidents table
  panels.push(tablePanel(id++, "Open Incidents", bff("/incidents"), [
    { selector: "id", text: "ID", type: "string" },
    { selector: "title", text: "Title", type: "string" },
    { selector: "severity", text: "Severity", type: "string" },
    { selector: "status", text: "Status", type: "string" },
    { selector: "platform", text: "Platform", type: "string" },
    { selector: "assignee", text: "Assignee", type: "string" },
    { selector: "createdAt", text: "Created", type: "timestamp" },
  ], { x: 0, y: 4, w: 24, h: 10 }));

  // Events table
  panels.push(tablePanel(id++, "Events Log", bff("/events?limit=100"), [
    { selector: "id", text: "ID", type: "string" },
    { selector: "level", text: "Level", type: "string" },
    { selector: "message", text: "Message", type: "string" },
    { selector: "platform", text: "Platform", type: "string" },
    { selector: "category", text: "Category", type: "string" },
    { selector: "ts", text: "Time", type: "timestamp" },
  ], { x: 0, y: 14, w: 24, h: 10 }));

  // Healings table
  panels.push(tablePanel(id++, "Auto-Healing Operations", bff("/healings"), [
    { selector: "id", text: "ID", type: "string" },
    { selector: "title", text: "Title", type: "string" },
    { selector: "status", text: "Status", type: "string" },
    { selector: "phase", text: "Phase", type: "string" },
    { selector: "platform", text: "Platform", type: "string" },
    { selector: "confidence", text: "Confidence %", type: "number" },
    { selector: "updatedAt", text: "Updated", type: "timestamp" },
  ], { x: 0, y: 24, w: 24, h: 10 }));

  // Error rate timeseries
  panels.push(timeseriesPanel(id++, "Error Rate Trend", [
    infTarget("A", bff("/metrics/panel/errorRate"), "timeseries",
      [{ selector: "time", text: "Time", type: "timestamp_epoch" }, { selector: "value", text: "Error Rate", type: "number" }]),
  ], { x: 0, y: 34, w: 24, h: 8 }, "percent", 0));

  return {
    uid: "indrajala-incidents",
    title: "Incidents & SRE",
    tags: ["indrajala", "sre", "incidents"],
    schemaVersion: 39,
    version: 1,
    refresh: "30s",
    time: { from: "now-6h", to: "now" },
    timepicker: {},
    panels,
  };
}

// ═══════════════════════════════════════════════════════════════
// Dashboard 4: Integrations Status
// ═══════════════════════════════════════════════════════════════
function buildIntegrationsDashboard() {
  const summaryUrl = bff("/metrics/summary");
  const panels: unknown[] = [];
  let id = 1;

  // Integration health table
  panels.push(tablePanel(id++, "Integration Connection Status", bff("/ai/integrations"), [
    { selector: "id", text: "Integration", type: "string" },
    { selector: "connected", text: "Connected", type: "boolean" },
    { selector: "lastTestedAt", text: "Last Tested", type: "timestamp" },
    { selector: "error", text: "Error", type: "string" },
  ], { x: 0, y: 0, w: 24, h: 10 }));

  // Available tools table
  panels.push(tablePanel(id++, "Available Agentic Tools", bff("/ai/integrations/tools"), [
    { selector: "name", text: "Tool", type: "string" },
    { selector: "description", text: "Description", type: "string" },
    { selector: "_integration", text: "Integration", type: "string" },
  ], { x: 0, y: 10, w: 24, h: 12 }));

  // System stats for context
  panels.push(statPanel(id++, "Req/s", summaryUrl, "reqPerSec", "reqps", { x: 0, y: 22, w: 8, h: 4 },
    [{ color: "green", value: null }], 0));
  panels.push(statPanel(id++, "Sessions", summaryUrl, "sessions", "short", { x: 8, y: 22, w: 8, h: 4 },
    [{ color: "blue", value: null }], 0));
  panels.push(statPanel(id++, "Events 24h", summaryUrl, "events24h", "short", { x: 16, y: 22, w: 8, h: 4 },
    [{ color: "green", value: null }], 0));

  return {
    uid: "indrajala-integrations",
    title: "Integrations Status",
    tags: ["indrajala", "integrations"],
    schemaVersion: 39,
    version: 1,
    refresh: "60s",
    time: { from: "now-1h", to: "now" },
    timepicker: {},
    panels,
  };
}

// ═══════════════════════════════════════════════════════════════
// Dashboard 5: Performance Deep Dive
// ═══════════════════════════════════════════════════════════════
function buildPerformanceDashboard() {
  const summaryUrl = bff("/metrics/summary");
  const panels: unknown[] = [];
  let id = 1;

  // Stat row
  panels.push(statPanel(id++, "CPU", summaryUrl, "cpuPct", "percent", { x: 0, y: 0, w: 4, h: 4 }));
  panels.push(statPanel(id++, "Memory", summaryUrl, "memPct", "percent", { x: 4, y: 0, w: 4, h: 4 }));
  panels.push(statPanel(id++, "Req/s", summaryUrl, "reqPerSec", "reqps", { x: 8, y: 0, w: 4, h: 4 },
    [{ color: "green", value: null }], 0));
  panels.push(statPanel(id++, "P50", summaryUrl, "p50Ms", "ms", { x: 12, y: 0, w: 4, h: 4 },
    [{ color: "green", value: null }, { color: "yellow", value: 100 }, { color: "red", value: 200 }]));
  panels.push(statPanel(id++, "P95", summaryUrl, "p95Ms", "ms", { x: 16, y: 0, w: 4, h: 4 },
    [{ color: "green", value: null }, { color: "yellow", value: 200 }, { color: "red", value: 500 }]));
  panels.push(statPanel(id++, "P99", summaryUrl, "p99Ms", "ms", { x: 20, y: 0, w: 4, h: 4 },
    [{ color: "green", value: null }, { color: "yellow", value: 500 }, { color: "red", value: 1000 }]));

  // Latency percentiles over time
  panels.push(timeseriesPanel(id++, "Latency Percentiles Over Time", [
    infTarget("A", bff("/metrics/panel/p95Ms"), "timeseries",
      [{ selector: "time", text: "Time", type: "timestamp_epoch" }, { selector: "value", text: "P95 ms", type: "number" }]),
  ], { x: 0, y: 4, w: 24, h: 9 }, "ms", 0));

  // CPU + memory split view
  panels.push(timeseriesPanel(id++, "CPU Utilization", [
    infTarget("A", bff("/metrics/panel/cpuPct"), "timeseries",
      [{ selector: "time", text: "Time", type: "timestamp_epoch" }, { selector: "value", text: "CPU %", type: "number" }]),
  ], { x: 0, y: 13, w: 12, h: 8 }, "percent", 0));

  panels.push(timeseriesPanel(id++, "Memory Utilization", [
    infTarget("A", bff("/metrics/panel/memPct"), "timeseries",
      [{ selector: "time", text: "Time", type: "timestamp_epoch" }, { selector: "value", text: "Memory %", type: "number" }]),
  ], { x: 12, y: 13, w: 12, h: 8 }, "percent", 0));

  // Network throughput
  panels.push(statPanel(id++, "Network In (Mbps)", summaryUrl, "netInMbps", "Mbits", { x: 0, y: 21, w: 12, h: 4 },
    [{ color: "green", value: null }], 0));
  panels.push(statPanel(id++, "Network Out (Mbps)", summaryUrl, "netOutMbps", "Mbits", { x: 12, y: 21, w: 12, h: 4 },
    [{ color: "green", value: null }], 0));

  // Throughput timeseries
  panels.push(timeseriesPanel(id++, "Request Throughput", [
    infTarget("A", bff("/metrics/panel/reqPerSec"), "timeseries",
      [{ selector: "time", text: "Time", type: "timestamp_epoch" }, { selector: "value", text: "Req/s", type: "number" }]),
  ], { x: 0, y: 25, w: 24, h: 8 }, "reqps", 0));

  // Error + uptime row
  panels.push(gaugePanel(id++, "Uptime SLA %", summaryUrl, "uptimePct", "percent", { x: 0, y: 33, w: 8, h: 8 }, 100));
  panels.push(gaugePanel(id++, "Error Rate %", summaryUrl, "errorRatePct", "percent", { x: 8, y: 33, w: 8, h: 8 }, 10));
  panels.push(timeseriesPanel(id++, "Error Rate Trend", [
    infTarget("A", bff("/metrics/panel/errorRate"), "timeseries",
      [{ selector: "time", text: "Time", type: "timestamp_epoch" }, { selector: "value", text: "Error Rate", type: "number" }]),
  ], { x: 16, y: 33, w: 8, h: 8 }, "percent", 0));

  return {
    uid: "indrajala-performance",
    title: "Performance Deep Dive",
    tags: ["indrajala", "performance", "latency"],
    schemaVersion: 39,
    version: 1,
    refresh: "15s",
    time: { from: "now-30m", to: "now" },
    timepicker: {},
    panels,
  };
}

// ═══════════════════════════════════════════════════════════════
// Bootstrap — provisions all dashboards after ensuring infra
// ═══════════════════════════════════════════════════════════════
export async function bootstrap(grafanaUrl: string, bffBaseUrl: string): Promise<void> {
  const now = Date.now();
  if (_state.bootstrapped && _state.dashboardsProvisioned) return;
  if (now - _state.lastAttemptMs < 30_000) return;
  _state.lastAttemptMs = now;
  setGrafanaBase(grafanaUrl);
  _bffBase = bffBaseUrl.replace(/\/$/, "");

  const health = await gfetch("/api/health").catch(() => null);
  if (!health?.ok) return;

  await ensureFolder();
  await ensureInfinityDatasource(bffBaseUrl);
  _state.bootstrapped = true;

  if (!_state.dashboardsProvisioned) {
    const dashboards = [
      buildSystemOverviewDashboard(),
      buildAIEngineDashboard(),
      buildIncidentsDashboard(),
      buildIntegrationsDashboard(),
      buildPerformanceDashboard(),
    ];

    let allOk = true;
    for (const db of dashboards) {
      const result = await provisionDashboard(db);
      if (result.ok) {
        console.log(`[grafana-provisioner] Dashboard provisioned: ${(db as { title: string }).title} → ${result.url}`);
      } else {
        console.warn(`[grafana-provisioner] Dashboard failed: ${(db as { title: string }).title} — ${result.error}`);
        allOk = false;
      }
    }
    if (allOk) _state.dashboardsProvisioned = true;
  }

  console.log("[grafana-provisioner] Bootstrap complete — 5 enterprise dashboards ready");
}

export function resetBootstrap() {
  _state.bootstrapped = false;
  _state.dashboardsProvisioned = false;
  _state.folderUid = null;
  _state.infinityUid = null;
  _state.lastAttemptMs = 0;
}
