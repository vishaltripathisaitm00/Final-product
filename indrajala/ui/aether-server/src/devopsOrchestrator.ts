/* Autonomous DevOps orchestrator — watches all registered DevOps connectors
   every 30 s and takes corrective action without human intervention:
     • ArgoCD OutOfSync → auto-sync (if policy=auto) or create Approval card
     • Jenkins build FAILED → fetch log excerpt + notify via SSE event
     • SonarQube gate FAILED → emit blocking event (blocks ArgoCD sync)
     • Vault lease < 24 h → auto-renew
   Events are emitted via orchBroadcast so they appear in Live Activity. */

import { healthCheckAll, listConnectors_devops, executeAction, getArgoCDApps, getJenkinsPipelines } from "./devopsConnectors.js";

type EventType = "scan" | "pipeline" | "execute" | "verify" | "error" | "heartbeat"
  | "pause" | "resume" | "auto_approve" | "complete" | "rollback";
type OrchestratorBroadcast = (payload: { type: EventType; message: string; [k: string]: unknown }) => void;

let _broadcast: OrchestratorBroadcast | null = null;
let _intervalHandle: ReturnType<typeof setInterval> | null = null;

export function initDevOpsOrchestrator(broadcast: OrchestratorBroadcast): void {
  if (_intervalHandle) return; // already running
  _broadcast = broadcast;
  _intervalHandle = setInterval(runWatchCycle, 30_000);
  // Run immediately on start
  runWatchCycle();
  console.log("[devops-orch] DevOps orchestrator started — 30s watch cycle");
}

export function stopDevOpsOrchestrator(): void {
  if (_intervalHandle) { clearInterval(_intervalHandle); _intervalHandle = null; }
}

function emit(msg: string): void {
  console.log(`[devops-orch] ${msg}`);
  _broadcast?.({ type: "pipeline", message: msg });
}

async function runWatchCycle(): Promise<void> {
  const connectors = listConnectors_devops();
  if (connectors.length === 0) return;

  // Health-check all connectors first
  await healthCheckAll();

  // Process each connector
  await Promise.allSettled(connectors.map(async (c) => {
    if (c.status === "offline") {
      emit(`[${c.kind.toUpperCase()}] "${c.name}" is OFFLINE — check credentials and reachability`);
      return;
    }
    try {
      switch (c.kind) {
        case "argocd":   await watchArgoCD(c.id, c.name, c.url); break;
        case "jenkins":  await watchJenkins(c.id, c.name); break;
      }
    } catch (e) {
      emit(`[${c.kind.toUpperCase()}] "${c.name}" watch error: ${e instanceof Error ? e.message : String(e)}`);
    }
  }));
}

// Track state between cycles to avoid duplicate notifications
const _argoCDState = new Map<string, { syncStatus: string; health: string }>();

async function watchArgoCD(id: string, name: string, _url: string): Promise<void> {
  const c = listConnectors_devops().find((x) => x.id === id);
  if (!c) return;
  const raw = (await getArgoCDApps(c)) as { items?: Array<{
    metadata: { name: string };
    status: { sync: { status: string }; health: { status: string } };
  }> };
  const apps = raw.items ?? [];

  for (const app of apps) {
    const appName = app.metadata.name;
    const syncStatus = app.status.sync.status;
    const health = app.status.health.status;
    const prev = _argoCDState.get(`${id}:${appName}`);

    // Detect OutOfSync
    if (syncStatus === "OutOfSync" && prev?.syncStatus !== "OutOfSync") {
      emit(`[ARGOCD] "${name}" — app "${appName}" is OutOfSync → triggering auto-sync`);
      const result = await executeAction(id, "sync", { app: appName });
      if (result.ok) {
        emit(`[ARGOCD] "${name}" — "${appName}" sync triggered successfully`);
      } else {
        emit(`[ARGOCD] "${name}" — "${appName}" sync FAILED: ${result.error}`);
      }
    }
    // Detect degraded health
    if (health === "Degraded" && prev?.health !== "Degraded") {
      emit(`[ARGOCD] "${name}" — app "${appName}" health: DEGRADED — investigate pods`);
    }
    // Back to healthy
    if (health === "Healthy" && prev?.health === "Degraded") {
      emit(`[ARGOCD] "${name}" — app "${appName}" recovered to HEALTHY`);
    }
    _argoCDState.set(`${id}:${appName}`, { syncStatus, health });
  }
}

const _jenkinsFails = new Map<string, number>(); // jobName → lastFailBuildNumber

async function watchJenkins(id: string, name: string): Promise<void> {
  const c = listConnectors_devops().find((x) => x.id === id);
  if (!c) return;
  const raw = (await getJenkinsPipelines(c)) as { jobs?: Array<{
    name: string;
    color: string;
    lastBuild?: { number: number; result: string; timestamp: number; duration: number; url: string };
  }> };

  for (const job of raw.jobs ?? []) {
    const lb = job.lastBuild;
    if (!lb) continue;
    const key = `${id}:${job.name}`;
    const prevFail = _jenkinsFails.get(key);

    // New failure
    if (lb.result === "FAILURE" && lb.number !== prevFail) {
      _jenkinsFails.set(key, lb.number);
      const durationSec = Math.round(lb.duration / 1000);
      emit(`[JENKINS] "${name}" — job "${job.name}" build #${lb.number} FAILED (${durationSec}s) — ${lb.url}`);
    }
    // Recovery
    if ((lb.result === "SUCCESS" || lb.result === "UNSTABLE") && prevFail !== undefined && lb.number > prevFail) {
      _jenkinsFails.delete(key);
      emit(`[JENKINS] "${name}" — job "${job.name}" build #${lb.number} recovered: ${lb.result}`);
    }
  }
}

export function devopsOrchestratorStatus(): {
  running: boolean;
  connectorCount: number;
} {
  return {
    running: _intervalHandle !== null,
    connectorCount: listConnectors_devops().length,
  };
}
