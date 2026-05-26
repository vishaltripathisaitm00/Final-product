// ui/aether-server/src/autopilot.ts — Scheduled autonomous audits.
//
// Read-only safety contract: autopilot only runs INSPECTION tools
// (production_audit, cert_scan, anomaly_predict, security_drift) on a
// daily cadence. Mutating tools NEVER run without operator approval —
// that's a hard product invariant from §0.6 + §9, and autopilot honours
// it. The output is dropped into the SpecStore so the morning operator
// arrives to a fresh report.

import { listPlatforms } from "./store.js";
import { forwardBackendJson } from "./backendClient.js";
import { getSpecStore } from "./specStore.js";

interface AutopilotRun {
  started_at: string;
  platform_id: string;
  platform_name: string;
  reports: Record<string, unknown>;
}

const RUN_INTERVAL_MS = 24 * 60 * 60 * 1_000; // daily

let _timer: NodeJS.Timeout | null = null;
let _lastRun: AutopilotRun[] = [];

export function startAutopilot(): void {
  if (_timer) return;
  // First tick 90s after BFF boot — let the Rust backend's boot-sync
  // populate platform state first.
  setTimeout(() => { void tick(); }, 90_000);
  _timer = setInterval(() => { void tick(); }, RUN_INTERVAL_MS);
}

export function autopilotStatus(): { active: boolean; last_run_at: string | null; runs: AutopilotRun[] } {
  return {
    active: _timer !== null,
    last_run_at: _lastRun[0]?.started_at ?? null,
    runs: _lastRun.slice(0, 5),
  };
}

async function tick(): Promise<void> {
  try {
    const platforms = await listPlatforms();
    const runs: AutopilotRun[] = [];
    for (const p of platforms) {
      const run: AutopilotRun = {
        started_at: new Date().toISOString(),
        platform_id: p.id,
        platform_name: p.name,
        reports: {},
      };
      // Read-only inspections, run sequentially per platform to avoid
      // hammering the cluster API.
      run.reports.production_audit = await safeForward("/api/v1/tools/audit/production", { platform_id: p.id });
      run.reports.cert_scan = await safeForward("/api/v1/tools/certs/scan", { platform_id: p.id });
      run.reports.anomaly_predict = await safeForward("/api/v1/tools/anomaly/predict", { platform_id: p.id });
      run.reports.security_drift = await safeForward("/api/v1/tools/security/drift", { platform_id: p.id });
      runs.push(run);

      // Persist the run into the SpecStore so it shows up in git snapshots.
      try {
        await getSpecStore().record({
          platform: p.name,
          title: `autopilot daily audit ${new Date().toISOString().slice(0, 10)}`,
          question: "(autopilot) daily readiness audit",
          answer: JSON.stringify(run.reports, null, 2).slice(0, 8_000),
          actor: "autopilot",
          provider: "autopilot/scheduler",
        });
      } catch { /* best-effort */ }
    }
    _lastRun = [...runs, ..._lastRun].slice(0, 50);
  } catch { /* never let a scheduler error kill the BFF */ }
}

async function safeForward(path: string, body: Record<string, unknown>): Promise<unknown> {
  try {
    return await forwardBackendJson(path, "POST", body);
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}
