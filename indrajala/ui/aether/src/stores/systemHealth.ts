/**
 * systemHealth.ts — Reactive singleton health observable.
 *
 * Polls /api/v1/health and /api/v1/cards on a 30-second cadence and
 * broadcasts state to all subscribed React components via useSyncExternalStore.
 * Works in SSR (server returns the empty-state snapshot).
 */

import { useSyncExternalStore } from "react";
import type { LatticeNode, LatticeEdge } from "@/components/aether/neural-lattice-3d";

export type PlatformStatus = "ok" | "warn" | "critical" | "unknown";

export interface SystemHealthState {
  status: PlatformStatus;
  version: string;
  timestamp: string | null;
  activeIncidents: number;
  criticalCount: number;
  /** Derived lattice nodes for NeuralLattice3D */
  latticeNodes: LatticeNode[];
  /** Derived lattice edges for NeuralLattice3D */
  latticeEdges: LatticeEdge[];
  lastFetched: number | null;
}

const EMPTY: SystemHealthState = {
  status: "unknown",
  version: "",
  timestamp: null,
  activeIncidents: 0,
  criticalCount: 0,
  latticeNodes: [],
  latticeEdges: [],
  lastFetched: null,
};

type Listener = () => void;
type CardShape = { id: string; title: string; severity: string; status: string; affected_service: string | null };

// ── Singleton store ───────────────────────────────────────────────────────────

let state: SystemHealthState = EMPTY;
const listeners = new Set<Listener>();

function notify() {
  for (const l of listeners) l();
}

function subscribe(l: Listener) {
  listeners.add(l);
  return () => listeners.delete(l);
}

function getSnapshot(): SystemHealthState {
  return state;
}

function getServerSnapshot(): SystemHealthState {
  return EMPTY;
}

// ── Data fetching ─────────────────────────────────────────────────────────────

function getToken(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem("aether.token") ?? "";
}

function cardStatusToNode(s: string): "ok" | "warn" | "critical" | "unknown" {
  if (["closed"].includes(s)) return "ok";
  if (["intake", "triage"].includes(s)) return "warn";
  if (["investigating", "evidence", "fix_design", "sandbox_validation", "awaiting_approval", "rollout", "verifying"].includes(s)) return "warn";
  if (["failed"].includes(s)) return "critical";
  return "unknown";
}

function severityToNodeStatus(sev: string): "ok" | "warn" | "critical" | "unknown" {
  if (sev === "critical") return "critical";
  if (sev === "high") return "warn";
  if (sev === "medium") return "warn";
  return "ok";
}

async function fetchAndUpdate() {
  const tok = getToken();
  const headers: Record<string, string> = tok ? { Authorization: `Bearer ${tok}` } : {};

  try {
    const [healthRes, cardsRes] = await Promise.allSettled([
      fetch("/api/v1/health", { headers }).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/v1/cards", { headers }).then((r) => (r.ok ? r.json() : null)),
    ]);

    const health = healthRes.status === "fulfilled" ? healthRes.value as { status?: string; version?: string; timestamp?: string } | null : null;
    const cardsPayload = cardsRes.status === "fulfilled" ? cardsRes.value as { cards?: CardShape[] } | null : null;
    const cards: CardShape[] = cardsPayload?.cards ?? [];

    const activeCards = cards.filter((c) => !["closed"].includes(c.status));
    const criticalCount = activeCards.filter((c) => c.severity === "critical").length;

    let platformStatus: PlatformStatus = "unknown";
    if (health?.status === "ok") {
      platformStatus = criticalCount > 0 ? "warn" : "ok";
    } else if (health?.status) {
      platformStatus = "warn";
    }

    // Build lattice: core node + incident nodes
    const coreNode: LatticeNode = {
      id: "core",
      label: "Platform",
      status: criticalCount > 0 ? "critical" : platformStatus,
      amplitude: criticalCount > 0 ? 0.9 : 0.4,
      group: 2,
    };

    const incidentNodes: LatticeNode[] = activeCards.slice(0, 8).map((c, i) => ({
      id: c.id,
      label: c.affected_service ?? c.title.slice(0, 16),
      status: severityToNodeStatus(c.severity),
      amplitude: c.severity === "critical" ? 0.85 : c.severity === "high" ? 0.65 : 0.4,
      group: i < 4 ? 0 : 1,
    }));

    const latticeNodes: LatticeNode[] = [coreNode, ...incidentNodes];

    const latticeEdges: LatticeEdge[] = incidentNodes.map((n) => ({
      from: "core",
      to: n.id,
      weight: n.status === "critical" ? 0.9 : n.status === "warn" ? 0.6 : 0.3,
    }));

    state = {
      status: platformStatus,
      version: health?.version ?? "",
      timestamp: health?.timestamp ?? null,
      activeIncidents: activeCards.length,
      criticalCount,
      latticeNodes,
      latticeEdges,
      lastFetched: Date.now(),
    };
    notify();
  } catch {
    // silently ignore — stale data is fine
  }
}

// ── Polling lifecycle ─────────────────────────────────────────────────────────

let pollInterval: ReturnType<typeof setInterval> | null = null;

export function startHealthPolling(intervalMs = 30_000) {
  if (typeof window === "undefined") return;
  fetchAndUpdate();
  pollInterval = pollInterval ?? setInterval(fetchAndUpdate, intervalMs);
}

export function stopHealthPolling() {
  if (pollInterval) {
    clearInterval(pollInterval);
    pollInterval = null;
  }
}

// ── React hook ───────────────────────────────────────────────────────────────

export function useSystemHealth(): SystemHealthState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
