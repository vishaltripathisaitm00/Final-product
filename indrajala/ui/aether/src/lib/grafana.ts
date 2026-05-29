/* Grafana auto-provision helper (browser-side).
   All provisioning calls go through the BFF (/api/v1/grafana/provision/*) so:
   • No CORS issues (same-origin via Next.js rewrites → BFF)
   • Grafana admin credentials never exposed to the browser
   • Grafana doesn't need to be reachable from the browser directly */

interface SpawnArgs {
  kindId: string;
  kindName: string;
  category: string;
  connectionId: string;
  connectionName: string;
}

interface SpawnResult {
  ok: boolean;
  url?: string;
  uid?: string;
  error?: string;
}

const CATEGORY_ACCENT: Record<string, string> = {
  container:   "blue",
  cloud:       "purple",
  scm:         "orange",
  observability: "green",
  database:    "red",
  devops:      "cyan",
};

function buildDashboard(args: SpawnArgs) {
  const accent = CATEGORY_ACCENT[args.category] ?? "blue";
  const uid = `ij-${args.connectionId.slice(0, 16)}`;
  return {
    uid,
    title: `${args.kindName} · ${args.connectionName}`,
    tags: ["indrajala", "auto", args.category, args.kindId],
    timezone: "browser",
    refresh: "10s",
    schemaVersion: 39,
    version: 1,
    time: { from: "now-6h", to: "now" },
    annotations: { list: [] },
    templating: { list: [] },
    panels: [
      /* Connection health stat */
      {
        id: 1,
        type: "stat",
        title: "Connection health",
        gridPos: { h: 4, w: 6, x: 0, y: 0 },
        options: {
          colorMode: "background",
          graphMode: "area",
          reduceOptions: { calcs: ["lastNotNull"], fields: "", values: false },
          textMode: "value_and_name",
        },
        fieldConfig: {
          defaults: {
            thresholds: {
              mode: "absolute",
              steps: [{ color: "red", value: null }, { color: accent, value: 1 }],
            },
            mappings: [
              { type: "value", options: { "1": { text: "Connected", color: accent } } },
              { type: "value", options: { "0": { text: "Lost", color: "red" } } },
            ],
          },
        },
        targets: [{
          refId: "A",
          type: "json",
          source: "url",
          format: "table",
          url: "http://host.docker.internal:4317/api/v1/health",
          root_selector: "",
          columns: [{ selector: "status", text: "status", type: "string" }],
          datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
        }],
        datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
      },
      /* Related cards count */
      {
        id: 2,
        type: "stat",
        title: "Open cards",
        gridPos: { h: 4, w: 6, x: 6, y: 0 },
        options: { reduceOptions: { calcs: ["lastNotNull"], fields: "", values: false }, colorMode: "value", graphMode: "area" },
        targets: [{
          refId: "A",
          type: "json",
          source: "url",
          format: "table",
          url: "http://host.docker.internal:4317/api/v1/cards",
          root_selector: "cards",
          columns: [{ selector: "id", text: "id", type: "string" }],
          datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
        }],
        datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
      },
      /* Connected platforms count */
      {
        id: 3,
        type: "stat",
        title: "Platforms",
        gridPos: { h: 4, w: 6, x: 12, y: 0 },
        options: { reduceOptions: { calcs: ["lastNotNull"], fields: "", values: false }, colorMode: "value", graphMode: "none" },
        targets: [{
          refId: "A",
          type: "json",
          source: "url",
          format: "table",
          url: "http://host.docker.internal:4317/api/v1/platforms",
          root_selector: "items",
          columns: [{ selector: "id", text: "id", type: "string" }],
          datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
        }],
        datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
      },
      /* Cards table for this platform */
      {
        id: 4,
        type: "table",
        title: `Cards · ${args.connectionName}`,
        gridPos: { h: 9, w: 24, x: 0, y: 4 },
        options: { showHeader: true, cellHeight: "sm" },
        fieldConfig: {
          defaults: { custom: { align: "auto" } },
          overrides: [{
            matcher: { id: "byName", options: "severity" },
            properties: [{ id: "custom.cellOptions", value: { type: "color-background" } }],
          }],
        },
        targets: [{
          refId: "A",
          type: "json",
          source: "url",
          format: "table",
          url: "http://host.docker.internal:4317/api/v1/cards",
          root_selector: "cards",
          columns: [
            { selector: "title",            text: "Title",    type: "string" },
            { selector: "severity",         text: "Severity", type: "string" },
            { selector: "status",           text: "Status",   type: "string" },
            { selector: "affected_service", text: "Service",  type: "string" },
            { selector: "risk_score",       text: "Risk",     type: "number" },
          ],
          datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
        }],
        datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
      },
      /* Events stream */
      {
        id: 5,
        type: "table",
        title: "Recent Events",
        gridPos: { h: 8, w: 24, x: 0, y: 13 },
        options: { showHeader: true, cellHeight: "sm" },
        targets: [{
          refId: "A",
          type: "json",
          source: "url",
          format: "table",
          url: "http://host.docker.internal:4317/api/v1/events",
          root_selector: "events",
          columns: [
            { selector: "timestamp", text: "Time",    type: "timestamp" },
            { selector: "title",     text: "Event",   type: "string" },
            { selector: "severity",  text: "Severity", type: "string" },
            { selector: "source",    text: "Source",  type: "string" },
          ],
          datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
        }],
        datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
      },
    ],
  };
}

export async function spawnPlatformDashboard(args: SpawnArgs): Promise<SpawnResult> {
  try {
    const dashboard = buildDashboard(args);
    // Route through BFF — no CORS, admin creds server-side only
    const res = await fetch("/api/v1/grafana/provision/dashboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(dashboard),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({})) as { error?: string };
      return { ok: false, error: err.error ?? `BFF responded ${res.status}` };
    }
    const data = (await res.json()) as { uid: string; url: string };
    return {
      ok: true,
      uid: data.uid,
      // Return a same-origin URL via the Grafana proxy
      url: data.url ? `/api/v1/grafana${data.url}` : `/api/v1/grafana/`,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/* Provision a Prometheus datasource (called when a prometheus platform connects). */
export async function provisionPrometheusDatasource(url: string, name: string): Promise<boolean> {
  try {
    const res = await fetch("/api/v1/grafana/provision/prometheus", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, name }),
    });
    return res.ok;
  } catch { return false; }
}

/* Provision a Loki datasource (called when a loki platform connects). */
export async function provisionLokiDatasource(url: string, name: string): Promise<boolean> {
  try {
    const res = await fetch("/api/v1/grafana/provision/loki", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, name }),
    });
    return res.ok;
  } catch { return false; }
}
