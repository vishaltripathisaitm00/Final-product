/* Grafana server-side provisioner.
   Runs from within the BFF (Node/Express) so there are no CORS constraints.
   Called after Grafana becomes healthy to bootstrap:
     1. "Indrajāla" folder
     2. Infinity datasource → BFF metrics API
     3. Any connected Prometheus / Loki datasource
   Also exposes helpers used by the /grafana/provision/* routes. */

const GRAFANA_ADMIN_BASIC = "Basic " + Buffer.from("admin:admin").toString("base64");

// Set once BFF knows Grafana's real URL
let _grafanaBase = "http://127.0.0.1:3000";
export function setGrafanaBase(url: string) {
  _grafanaBase = url.replace(/\/$/, "");
}

interface ProvisionState {
  folderUid: string | null;
  infinityUid: string | null;
  bootstrapped: boolean;
  lastAttemptMs: number;
}
const _state: ProvisionState = {
  folderUid: null,
  infinityUid: null,
  bootstrapped: false,
  lastAttemptMs: 0,
};

async function gfetch(path: string, method = "GET", body?: unknown): Promise<Response> {
  const url = `${_grafanaBase}${path}`;
  return fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: GRAFANA_ADMIN_BASIC,
    },
    signal: AbortSignal.timeout(12_000),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

export async function ensureFolder(): Promise<string | null> {
  if (_state.folderUid) return _state.folderUid;
  const uid = "indrajala";
  // Try to get first
  const get = await gfetch(`/api/folders/${uid}`).catch(() => null);
  if (get?.ok) {
    _state.folderUid = uid;
    return uid;
  }
  // Create
  const create = await gfetch("/api/folders", "POST", { uid, title: "Indrajāla" }).catch(() => null);
  if (create?.ok || create?.status === 409) {
    _state.folderUid = uid;
    return uid;
  }
  return null;
}

export async function ensureInfinityDatasource(bffUrl: string): Promise<string | null> {
  if (_state.infinityUid) return _state.infinityUid;
  const uid = "indrajala-backend";

  // Always delete and recreate — ensures stale port references (8443) are purged
  await gfetch(`/api/datasources/uid/${uid}`, "DELETE").catch(() => null);

  const body = {
    uid,
    name: "Indrajāla Backend",
    type: "yesoreyeram-infinity-datasource",
    access: "proxy",
    isDefault: false,
    jsonData: {
      global_queries: [],
      // Whitelist only the BFF — prevents Infinity from querying arbitrary hosts
      allowed_hosts: [bffUrl.replace(/\/$/, "")],
    },
  };
  const res = await gfetch("/api/datasources", "POST", body).catch(() => null);
  if (res?.ok || res?.status === 409) {
    _state.infinityUid = uid;
    return uid;
  }
  return null;
}

export async function ensurePrometheusDatasource(promUrl: string, name = "Prometheus"): Promise<string | null> {
  const uid = `prom-${name.toLowerCase().replace(/[^a-z0-9]/g, "-").slice(0, 20)}`;
  const existing = await gfetch(`/api/datasources/uid/${uid}`).catch(() => null);
  if (existing?.ok) return uid;
  const body = {
    uid,
    name,
    type: "prometheus",
    url: promUrl,
    access: "proxy",
    isDefault: false,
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

export async function bootstrap(grafanaUrl: string, bffBaseUrl: string): Promise<void> {
  const now = Date.now();
  // Debounce: don't retry sooner than 30s
  if (_state.bootstrapped || now - _state.lastAttemptMs < 30_000) return;
  _state.lastAttemptMs = now;
  setGrafanaBase(grafanaUrl);

  // Check Grafana is alive
  const health = await gfetch("/api/health").catch(() => null);
  if (!health?.ok) return;

  await ensureFolder();
  await ensureInfinityDatasource(bffBaseUrl);
  _state.bootstrapped = true;
  console.log("[grafana-provisioner] Bootstrap complete — folder + infinity datasource ready");
}

export function resetBootstrap() {
  _state.bootstrapped = false;
  _state.folderUid = null;
  _state.infinityUid = null;
  _state.lastAttemptMs = 0;
}
