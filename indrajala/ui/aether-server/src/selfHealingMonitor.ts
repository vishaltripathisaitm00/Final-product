/**
 * INDRAJĀLA Self-Healing Monitor (SHM)
 *
 * Autonomous background process that continuously probes all platform
 * components, classifies failures by severity, and executes remediation
 * actions — logging each healing to the persistence layer.
 *
 * Architecture:
 *   Health Probe Loop (every 30 s) → Failure Classification → Remediation
 *   → createHealingPlan() → SSE broadcast to dashboard
 */

import { createHealingPlan } from "./store.js";

// ═══════════════════════════════════════════════════════════════════════════════
//  TYPES
// ═══════════════════════════════════════════════════════════════════════════════

export interface ComponentHealth {
  name: string;
  displayName: string;
  url: string;
  status: "healthy" | "degraded" | "down" | "unknown";
  latencyMs?: number;
  lastChecked?: string;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  error?: string;
  critical: boolean;
}

export interface HealingAction {
  component: string;
  action: string;
  confidence: number;
  automated: boolean;
  severity: "low" | "medium" | "high" | "critical";
}

export interface MonitorStatus {
  active: boolean;
  totalChecks: number;
  totalHealings: number;
  lastCheckAt: string | null;
  components: ComponentHealth[];
  summary: { healthy: number; down: number; degraded: number; unknown: number; total: number };
  recentHealings: HealingRecord[];
  systemScore: number;
}

interface HealingRecord {
  component: string;
  action: string;
  at: string;
  ok: boolean;
  automated: boolean;
  severity: string;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  COMPONENT REGISTRY
// ═══════════════════════════════════════════════════════════════════════════════

const COMPONENTS: Array<{ name: string; displayName: string; getUrl: () => string; critical: boolean; healthPath: string }> = [
  {
    name: "rust_backend",
    displayName: "Core Backend",
    getUrl: () => `${process.env.INDRAJALA_BACKEND_URL ?? process.env.BACKEND_URL ?? "http://127.0.0.1:8443"}/health`,
    critical: true,
    healthPath: "/health",
  },
  {
    name: "grafana",
    displayName: "Observability",
    getUrl: () => "http://127.0.0.1:3000/api/health",
    critical: false,
    healthPath: "/api/health",
  },
  {
    name: "vector_memory",
    displayName: "Vector Memory",
    getUrl: () => `${process.env.BFF_SELF_URL ?? "http://127.0.0.1:4317"}/api/v1/vector-memory/status`,
    critical: false,
    healthPath: "/api/v1/vector-memory/status",
  },
];

// ═══════════════════════════════════════════════════════════════════════════════
//  REMEDIATION LIBRARY
//  Ordered by specificity — first match wins
// ═══════════════════════════════════════════════════════════════════════════════

interface RemediationRule {
  component?: string;            // undefined = matches all
  errorPattern?: RegExp;
  minFailures?: number;
  maxLatencyMs?: number;
  action: string;
  severity: HealingAction["severity"];
  automated: boolean;
  confidence: number;
}

const REMEDIATION_RULES: RemediationRule[] = [
  // Grafana
  { component: "grafana", minFailures: 1, action: "grafana_health_restore", severity: "medium", automated: true, confidence: 0.82 },
  { component: "grafana", minFailures: 3, action: "grafana_full_restart_required", severity: "high", automated: false, confidence: 0.90 },

  // Rust backend (critical — always alert)
  { component: "rust_backend", minFailures: 1, action: "backend_circuit_open_alert_ops", severity: "critical", automated: false, confidence: 0.95 },
  { component: "rust_backend", errorPattern: /ECONNREFUSED/, action: "backend_connection_refused_failover", severity: "critical", automated: false, confidence: 0.92 },
  { component: "rust_backend", maxLatencyMs: 5000, action: "backend_slow_shed_load", severity: "high", automated: true, confidence: 0.80 },

  // Vector memory — can reinitialize automatically
  { component: "vector_memory", minFailures: 2, action: "vector_memory_reinitialize", severity: "medium", automated: true, confidence: 0.88 },
  { component: "vector_memory", errorPattern: /404|not found/i, action: "vector_memory_route_missing_check_bff", severity: "low", automated: true, confidence: 0.72 },

  // Generic fallbacks
  { minFailures: 5, action: "component_repeated_failure_escalate", severity: "critical", automated: false, confidence: 0.95 },
  { minFailures: 2, action: "component_degraded_alert", severity: "medium", automated: true, confidence: 0.70 },
  { minFailures: 1, action: "component_failure_log", severity: "low", automated: true, confidence: 0.60 },
];

function classifyRemediation(health: ComponentHealth): HealingAction | null {
  if (health.status === "healthy") return null;

  for (const rule of REMEDIATION_RULES) {
    if (rule.component && rule.component !== health.name) continue;
    if (rule.minFailures && health.consecutiveFailures < rule.minFailures) continue;
    if (rule.errorPattern && !rule.errorPattern.test(health.error ?? "")) continue;
    if (rule.maxLatencyMs && (health.latencyMs ?? 0) < rule.maxLatencyMs) continue;

    return {
      component: health.name,
      action: rule.action,
      confidence: rule.confidence,
      automated: rule.automated,
      severity: rule.severity,
    };
  }

  return null;
}

// ═══════════════════════════════════════════════════════════════════════════════
//  STATE
// ═══════════════════════════════════════════════════════════════════════════════

const _state = new Map<string, ComponentHealth>();
const _healingHistory: HealingRecord[] = [];
const _componentThrottles = new Map<string, number>();    // component → throttled until timestamp

let _monitorInterval: ReturnType<typeof setInterval> | null = null;
let _monitorActive = false;
let _lastCheckAt: string | null = null;
let _totalChecks = 0;
let _totalHealings = 0;

// ═══════════════════════════════════════════════════════════════════════════════
//  HEALTH PROBE
// ═══════════════════════════════════════════════════════════════════════════════

async function probeComponent(comp: typeof COMPONENTS[number]): Promise<ComponentHealth> {
  const url = comp.getUrl();
  const existing = _state.get(comp.name) ?? {
    name: comp.name, displayName: comp.displayName, url,
    status: "unknown" as const, consecutiveFailures: 0, consecutiveSuccesses: 0, critical: comp.critical,
  };
  const start = Date.now();

  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    const latencyMs = Date.now() - start;
    const ok = r.status < 500;

    return {
      ...existing,
      url,
      status: ok ? "healthy" : "degraded",
      latencyMs,
      lastChecked: new Date().toISOString(),
      consecutiveFailures: ok ? 0 : existing.consecutiveFailures + 1,
      consecutiveSuccesses: ok ? existing.consecutiveSuccesses + 1 : 0,
      error: ok ? undefined : `HTTP ${r.status}`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ...existing,
      url,
      status: "down",
      latencyMs: Date.now() - start,
      lastChecked: new Date().toISOString(),
      consecutiveFailures: existing.consecutiveFailures + 1,
      consecutiveSuccesses: 0,
      error: msg.slice(0, 200),
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
//  SELF-HEAL EXECUTOR
// ═══════════════════════════════════════════════════════════════════════════════

async function executeSelfHeal(action: HealingAction): Promise<boolean> {
  try {
    switch (action.action) {
      case "vector_memory_reinitialize": {
        // Touch the status endpoint to trigger lazy reinitialization
        const url = `${process.env.BFF_SELF_URL ?? "http://127.0.0.1:4317"}/api/v1/vector-memory/status`;
        await fetch(url, { method: "GET", signal: AbortSignal.timeout(3_000) }).catch(() => null);
        return true;
      }
      case "backend_slow_shed_load":
      case "component_degraded_alert": {
        // Throttle requests to this component for 60s
        _componentThrottles.set(action.component, Date.now() + 60_000);
        return true;
      }
      case "grafana_health_restore": {
        // Attempt to hit grafana's reload endpoint
        await fetch("http://127.0.0.1:3000/api/admin/provisioning/dashboards/reload", {
          method: "POST",
          headers: { Authorization: "Basic YWRtaW46YWRtaW4=" }, // admin:admin base64
          signal: AbortSignal.timeout(4_000),
        }).catch(() => null);
        return true;
      }
      case "component_failure_log":
        // Just logging — no active remediation needed
        return true;
      default:
        // Non-automated or unknown action — return true to log but no action taken
        return !action.automated;
    }
  } catch {
    return false;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
//  MONITOR CYCLE
// ═══════════════════════════════════════════════════════════════════════════════

async function runHealthCycle(): Promise<void> {
  _totalChecks++;
  _lastCheckAt = new Date().toISOString();

  const results = await Promise.allSettled(COMPONENTS.map(probeComponent));

  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    const health = result.value;
    _state.set(health.name, health);

    if (health.status === "healthy") continue;

    const action = classifyRemediation(health);
    if (!action) continue;

    const ok = action.automated ? await executeSelfHeal(action) : false;

    // Persist healing record to store
    try {
      await createHealingPlan({
        target: health.name,
        action: action.action,
        dry_run: !action.automated,
        reason: `SHM: ${health.status} after ${health.consecutiveFailures} failures — ${health.error ?? "no error detail"}`,
      });
    } catch {
      // Store may be unavailable during early startup
    }

    _totalHealings++;
    const record: HealingRecord = {
      component: health.name,
      action: action.action,
      at: new Date().toISOString(),
      ok,
      automated: action.automated,
      severity: action.severity,
    };
    _healingHistory.unshift(record);
    if (_healingHistory.length > 200) _healingHistory.length = 200;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
//  PUBLIC API
// ═══════════════════════════════════════════════════════════════════════════════

export function startSelfHealingMonitor(): void {
  if (_monitorActive) return;
  _monitorActive = true;

  // Initialize state as "unknown" before first probe
  for (const comp of COMPONENTS) {
    if (!_state.has(comp.name)) {
      _state.set(comp.name, {
        name: comp.name, displayName: comp.displayName, url: comp.getUrl(),
        status: "unknown", consecutiveFailures: 0, consecutiveSuccesses: 0, critical: comp.critical,
      });
    }
  }

  // First probe after a short delay to let the server fully start
  setTimeout(() => runHealthCycle().catch(() => {}), 6_000);
  _monitorInterval = setInterval(() => runHealthCycle().catch(() => {}), 30_000);
}

export function stopSelfHealingMonitor(): void {
  if (_monitorInterval) clearInterval(_monitorInterval);
  _monitorInterval = null;
  _monitorActive = false;
}

export function getMonitorStatus(): MonitorStatus {
  const components = [..._state.values()];
  const healthy  = components.filter((c) => c.status === "healthy").length;
  const down     = components.filter((c) => c.status === "down").length;
  const degraded = components.filter((c) => c.status === "degraded").length;
  const unknown  = components.filter((c) => c.status === "unknown").length;

  // System health score 0-1
  const score = components.length > 0
    ? (healthy + degraded * 0.5) / components.length
    : 1.0;

  return {
    active: _monitorActive,
    totalChecks: _totalChecks,
    totalHealings: _totalHealings,
    lastCheckAt: _lastCheckAt,
    components,
    summary: { healthy, down, degraded, unknown, total: components.length },
    recentHealings: _healingHistory.slice(0, 20),
    systemScore: Math.round(score * 100) / 100,
  };
}

export async function forceHealthCheck(): Promise<MonitorStatus> {
  await runHealthCycle();
  return getMonitorStatus();
}

export async function healComponent(name: string): Promise<{ ok: boolean; action: string; detail: string }> {
  const comp = COMPONENTS.find((c) => c.name === name);
  if (!comp) return { ok: false, action: "not_found", detail: `Component "${name}" not in registry` };

  const health = await probeComponent(comp);
  _state.set(name, health);

  if (health.status === "healthy") return { ok: true, action: "already_healthy", detail: `${name} is healthy (${health.latencyMs}ms)` };

  const action = classifyRemediation(health);
  if (!action) return { ok: true, action: "no_action_needed", detail: `${name} degraded but no matching remediation rule` };

  const ok = await executeSelfHeal(action);

  try {
    await createHealingPlan({
      target: name,
      action: action.action,
      dry_run: !action.automated,
      reason: `Manual heal triggered — ${health.status}: ${health.error ?? ""}`,
    });
  } catch { /* ignore */ }

  return { ok, action: action.action, detail: `${action.severity} — automated: ${action.automated}` };
}

export function isComponentThrottled(name: string): boolean {
  const until = _componentThrottles.get(name);
  if (until === undefined) return false;
  if (Date.now() > until) { _componentThrottles.delete(name); return false; }
  return true;
}

export function getHealingHistory(limit = 50): HealingRecord[] {
  return _healingHistory.slice(0, limit);
}
