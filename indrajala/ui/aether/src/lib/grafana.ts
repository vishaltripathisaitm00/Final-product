/* Grafana auto-provision helper.
   When a platform connects in /platforms, we POST a tailored dashboard JSON
   to Grafana so the user gets a chart without lifting a finger. */

const GRAFANA_URL =
  process.env.NEXT_PUBLIC_GRAFANA_URL ?? "http://localhost:3000";

// Basic auth — matches the launcher's container env (admin / admin)
const BASIC_AUTH = "Basic " + btoa("admin:admin");

interface SpawnArgs {
  kindId: string;          // e.g. "kubernetes", "aws", "openshift"
  kindName: string;        // human label, e.g. "Kubernetes"
  category: string;        // "container" / "cloud" / "scm" / "observability" / "database"
  connectionId: string;    // uuid we generated client-side
  connectionName: string;  // user-typed display name
}

interface SpawnResult {
  ok: boolean;
  url?: string;            // grafana URL to view the dashboard
  uid?: string;
  error?: string;
}

const CATEGORY_ACCENT: Record<string, string> = {
  container: "blue",
  cloud: "purple",
  scm: "orange",
  observability: "green",
  database: "red",
};

function buildDashboard(args: SpawnArgs) {
  const accent = CATEGORY_ACCENT[args.category] ?? "blue";
  const uid = `ij-${args.connectionId.slice(0, 16)}`;
  return {
    dashboard: {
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
              thresholds: { mode: "absolute", steps: [{ color: "red", value: null }, { color: accent, value: 1 }] },
              mappings: [
                { type: "value", options: { "1": { text: "Connected", color: accent } } },
                { type: "value", options: { "0": { text: "Lost",      color: "red" } } },
              ],
            },
          },
          targets: [
            {
              refId: "A",
              type: "json",
              source: "url",
              format: "table",
              url: "http://host.docker.internal:8443/health",
              root_selector: "",
              columns: [{ selector: "status", text: "status", type: "string" }],
              datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
            },
          ],
          datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
        },
        {
          id: 2,
          type: "stat",
          title: "Related cards",
          gridPos: { h: 4, w: 6, x: 6, y: 0 },
          options: {
            reduceOptions: { calcs: ["lastNotNull"], fields: "", values: false },
            colorMode: "value",
            graphMode: "area",
          },
          targets: [
            {
              refId: "A",
              type: "json",
              source: "url",
              format: "table",
              url: "http://host.docker.internal:8443/cards",
              root_selector: "cards",
              columns: [{ selector: "id", text: "id", type: "string" }],
              filters: [{ field: "affected_cluster", operator: "==", value: [args.connectionName] }],
              datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
            },
          ],
          datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
        },
        {
          id: 3,
          type: "table",
          title: `Cards · ${args.connectionName}`,
          gridPos: { h: 9, w: 24, x: 0, y: 4 },
          options: { showHeader: true, cellHeight: "sm" },
          fieldConfig: {
            defaults: { custom: { align: "auto" } },
            overrides: [
              {
                matcher: { id: "byName", options: "severity" },
                properties: [{ id: "custom.cellOptions", value: { type: "color-background" } }],
              },
            ],
          },
          targets: [
            {
              refId: "A",
              type: "json",
              source: "url",
              format: "table",
              url: "http://host.docker.internal:8443/cards",
              root_selector: "cards",
              columns: [
                { selector: "title",            text: "Title",    type: "string" },
                { selector: "severity",         text: "severity", type: "string" },
                { selector: "status",           text: "Status",   type: "string" },
                { selector: "affected_service", text: "Service",  type: "string" },
                { selector: "risk_score",       text: "Risk",     type: "number" },
              ],
              datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
            },
          ],
          datasource: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
        },
        {
          id: 4,
          type: "logs",
          title: "Stream",
          gridPos: { h: 8, w: 24, x: 0, y: 13 },
          options: { showTime: true, wrapLogMessage: true, sortOrder: "Descending", dedupStrategy: "none" },
          targets: [
            {
              refId: "A",
              expr: `{platform=\"${args.kindId}\", connection=\"${args.connectionName}\"} |= \`\``,
              datasource: { type: "loki", uid: "Loki" },
            },
          ],
          datasource: { type: "loki", uid: "Loki" },
        },
      ],
    },
    folderUid: "indrajala",
    overwrite: true,
    message: `Auto-provisioned for ${args.kindName} connection "${args.connectionName}"`,
  };
}

export async function spawnPlatformDashboard(args: SpawnArgs): Promise<SpawnResult> {
  try {
    const body = buildDashboard(args);
    const res = await fetch(`${GRAFANA_URL}/api/dashboards/db`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: BASIC_AUTH,
      },
      credentials: "omit",
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      return { ok: false, error: `Grafana responded ${res.status}` };
    }
    const json = (await res.json()) as { uid: string; url: string };
    return {
      ok: true,
      uid: json.uid,
      url: `${GRAFANA_URL}${json.url}`,
    };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}
