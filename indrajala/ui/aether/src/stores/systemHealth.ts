import { observable } from "@legendapp/state";

export type HealthState = "healthy" | "warning" | "critical" | "unknown";

interface SystemHealthStore {
  state: HealthState;
  platformsHealthy: number;
  platformsDegraded: number;
  platformsDown: number;
  platformsTotal: number;
  activeAlerts: number;
  agentActive: boolean;
  agentHealing: boolean;
  healingProgress: number; // 0–1
  affectedCluster: string | null;
}

export const systemHealth$ = observable<SystemHealthStore>({
  state: "unknown",
  platformsHealthy: 0,
  platformsDegraded: 0,
  platformsDown: 0,
  platformsTotal: 0,
  activeAlerts: 0,
  agentActive: false,
  agentHealing: false,
  healingProgress: 0,
  affectedCluster: null,
});

// Derive overall health state from platform counts + alerts
export function updateSystemHealth(params: {
  healthy: number;
  degraded: number;
  down: number;
  total: number;
  alerts: number;
}) {
  const { healthy, degraded, down, total, alerts } = params;

  let state: HealthState = "unknown";
  if (total === 0) {
    state = "unknown";
  } else if (down > 0 || alerts > 5) {
    state = "critical";
  } else if (degraded > 0 || alerts > 0) {
    state = "warning";
  } else {
    state = "healthy";
  }

  systemHealth$.assign({
    state,
    platformsHealthy: healthy,
    platformsDegraded: degraded,
    platformsDown: down,
    platformsTotal: total,
    activeAlerts: alerts,
  });

  // Reflect on document root for CSS ambient glow
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-system-state", state);
  }
}

export function setAgentActive(active: boolean) {
  systemHealth$.agentActive.set(active);
}

export function setAgentHealing(healing: boolean, progress = 0, cluster: string | null = null) {
  systemHealth$.assign({ agentHealing: healing, healingProgress: progress, affectedCluster: cluster });
}
