/* Grafana auto-provision helper (browser-side).
   All provisioning calls go through the BFF (/api/v1/grafana/provision/*) so:
   • No CORS issues (same-origin via Next.js rewrites → BFF)
   • Grafana admin credentials never exposed to the browser
   • Grafana doesn't need to be reachable from the browser directly

   Dashboard panels query BFF /live/* endpoints (not the Rust backend :8443).
   The BFF is at host.docker.internal:4317 inside the Grafana container. */

const BFF_DOCKER = "http://host.docker.internal:4317/api/v1";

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

const IDS = {
  ds: { type: "yesoreyeram-infinity-datasource", uid: "indrajala-backend" },
};

function panel(
  id: number,
  title: string,
  type: string,
  gridPos: { h: number; w: number; x: number; y: number },
  url: string,
  rootSelector: string,
  columns: { selector: string; text: string; type: string }[],
  extra: Record<string, unknown> = {}
) {
  return {
    id, type, title, gridPos,
    datasource: IDS.ds,
    targets: [{
      refId: "A",
      type: "json",
      source: "url",
      format: "table",
      url: `${BFF_DOCKER}${url}`,
      root_selector: rootSelector,
      columns,
      datasource: IDS.ds,
    }],
    ...extra,
  };
}

function buildDashboard(args: SpawnArgs) {
  const uid = `ij-${args.connectionId.slice(0, 16)}`;
  return {
    uid,
    title: `${args.kindName} · ${args.connectionName}`,
    tags: ["indrajala", "auto", args.category, args.kindId],
    timezone: "browser",
    refresh: "15s",
    schemaVersion: 39,
    version: 1,
    time: { from: "now-6h", to: "now" },
    annotations: { list: [] },
    templating: { list: [] },
    panels: [
      /* ── Row 1: summary stats ─────────────────────────── */
      {
        id: 1, type: "stat",
        title: "System health",
        gridPos: { h: 4, w: 6, x: 0, y: 0 },
        datasource: IDS.ds,
        options: {
          colorMode: "background",
          graphMode: "none",
          reduceOptions: { calcs: ["lastNotNull"], fields: "/^status$/", values: false },
          textMode: "value_and_name",
        },
        fieldConfig: {
          defaults: {
            thresholds: { mode: "absolute", steps: [{ color: "red", value: null }, { color: "green", value: 1 }] },
            mappings: [
              { type: "value", options: { "1": { text: "Healthy", color: "green" } } },
              { type: "value", options: { "0": { text: "Down",    color: "red"   } } },
            ],
          },
        },
        targets: [{
          refId: "A",
          type: "json",
          source: "url",
          format: "table",
          url: `${BFF_DOCKER}/live/system`,
          root_selector: "",
          columns: [{ selector: "status", text: "status", type: "number" }],
          datasource: IDS.ds,
        }],
      },
      {
        id: 2, type: "stat",
        title: "Platforms",
        gridPos: { h: 4, w: 6, x: 6, y: 0 },
        datasource: IDS.ds,
        options: { reduceOptions: { calcs: ["count"], fields: "", values: false }, colorMode: "value", graphMode: "area" },
        targets: [{
          refId: "A",
          type: "json",
          source: "url",
          format: "table",
          url: `${BFF_DOCKER}/live/platforms`,
          root_selector: "",
          columns: [{ selector: "name", text: "name", type: "string" }],
          datasource: IDS.ds,
        }],
      },
      {
        id: 3, type: "stat",
        title: "DevOps connectors",
        gridPos: { h: 4, w: 6, x: 12, y: 0 },
        datasource: IDS.ds,
        options: { reduceOptions: { calcs: ["count"], fields: "", values: false }, colorMode: "value", graphMode: "area" },
        targets: [{
          refId: "A",
          type: "json",
          source: "url",
          format: "table",
          url: `${BFF_DOCKER}/live/devops`,
          root_selector: "",
          columns: [{ selector: "name", text: "name", type: "string" }],
          datasource: IDS.ds,
        }],
      },
      {
        id: 8, type: "stat",
        title: "Open incidents",
        gridPos: { h: 4, w: 6, x: 18, y: 0 },
        datasource: IDS.ds,
        options: { reduceOptions: { calcs: ["count"], fields: "", values: false }, colorMode: "background", graphMode: "none" },
        targets: [{
          refId: "A",
          type: "json",
          source: "url",
          format: "table",
          url: `${BFF_DOCKER}/cards`,
          root_selector: "cards",
          columns: [{ selector: "id", text: "id", type: "string" }],
          datasource: IDS.ds,
          filters: [{ field: "status", operator: "!=", value: ["resolved"] }],
        }],
      },

      /* ── Row 2: platforms table ────────────────────────── */
      {
        id: 4, type: "table",
        title: "Connected platforms",
        gridPos: { h: 8, w: 24, x: 0, y: 4 },
        datasource: IDS.ds,
        options: { showHeader: true, cellHeight: "sm", footer: { show: false } },
        fieldConfig: {
          defaults: { custom: { align: "auto" } },
          overrides: [{
            matcher: { id: "byName", options: "status" },
            properties: [{ id: "custom.cellOptions", value: { type: "color-background" } }],
          }],
        },
        targets: [{
          refId: "A",
          type: "json",
          source: "url",
          format: "table",
          url: `${BFF_DOCKER}/live/platforms`,
          root_selector: "",
          columns: [
            { selector: "name",       text: "Name",     type: "string" },
            { selector: "type",       text: "Type",     type: "string" },
            { selector: "status",     text: "status",   type: "number" },
            { selector: "latency_ms", text: "Latency",  type: "number" },
            { selector: "signal",     text: "Signal",   type: "number" },
            { selector: "updated",    text: "Updated",  type: "timestamp" },
          ],
          datasource: IDS.ds,
        }],
      },

      /* ── Row 3: incidents table ────────────────────────── */
      {
        id: 5, type: "table",
        title: `Incidents · ${args.connectionName}`,
        gridPos: { h: 9, w: 24, x: 0, y: 12 },
        datasource: IDS.ds,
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
          url: `${BFF_DOCKER}/cards`,
          root_selector: "cards",
          columns: [
            { selector: "title",            text: "Title",    type: "string" },
            { selector: "severity",         text: "Severity", type: "string" },
            { selector: "status",           text: "Status",   type: "string" },
            { selector: "affected_service", text: "Service",  type: "string" },
            { selector: "risk_score",       text: "Risk",     type: "number" },
          ],
          datasource: IDS.ds,
        }],
      },

      /* ── Row 4: DevOps connectors table ────────────────── */
      {
        id: 6, type: "table",
        title: "DevOps connectors",
        gridPos: { h: 7, w: 24, x: 0, y: 21 },
        datasource: IDS.ds,
        options: { showHeader: true, cellHeight: "sm" },
        targets: [{
          refId: "A",
          type: "json",
          source: "url",
          format: "table",
          url: `${BFF_DOCKER}/live/devops`,
          root_selector: "",
          columns: [
            { selector: "name",         text: "Name",        type: "string" },
            { selector: "kind",         text: "Kind",        type: "string" },
            { selector: "status",       text: "status",      type: "number" },
            { selector: "latency_ms",   text: "Latency",     type: "number" },
            { selector: "last_checked", text: "Last Checked", type: "timestamp" },
          ],
          datasource: IDS.ds,
        }],
      },
    ],
  };
}

export async function spawnPlatformDashboard(args: SpawnArgs): Promise<SpawnResult> {
  try {
    const dashboard = buildDashboard(args);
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
      url: data.url ? `/api/v1/grafana${data.url}` : `/api/v1/grafana/`,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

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
