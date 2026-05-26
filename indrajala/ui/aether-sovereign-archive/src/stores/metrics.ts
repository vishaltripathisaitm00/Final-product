import { observable } from "@legendapp/state";
import { useSelector } from "@legendapp/state/react";
import type { Metrics } from "@/lib/types";

export type MetricKey = "cpuPct" | "memPct" | "diskPct" | "reqPerSec" | "p95Ms" | "errorRate";

export interface LiveMetricSnapshot {
  connected: boolean;
  lastUpdated: string | null;
  current: Record<MetricKey, number>;
  spark: Record<MetricKey, number[]>;
  totals: Metrics["totals"] | null;
  health: Metrics["health"] | null;
}

const LIMIT = 96;

const emptySeries: Record<MetricKey, number[]> = {
  cpuPct: [],
  memPct: [],
  diskPct: [],
  reqPerSec: [],
  p95Ms: [],
  errorRate: [],
};

const emptyCurrent: Record<MetricKey, number> = {
  cpuPct: 0,
  memPct: 0,
  diskPct: 0,
  reqPerSec: 0,
  p95Ms: 0,
  errorRate: 0,
};

/** Fine-grained live metric buffers for top-bar and dashboard streams. */
export const metrics$ = observable<LiveMetricSnapshot>({
  connected: false,
  lastUpdated: null,
  current: emptyCurrent,
  spark: emptySeries,
  totals: null,
  health: null,
});

/** Canvas-backed heatmaps can subscribe here without forcing React re-renders. */
export const resourceHeatmap$ = observable<Array<Record<string, unknown>>>([]);

function asNumber(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function trim(values: number[]): number[] {
  return values.slice(Math.max(0, values.length - LIMIT));
}

function mergedSeries(key: MetricKey, nextValue: number, provided?: number[]): number[] {
  if (provided && provided.length >= 2) return trim(provided.filter(Number.isFinite));
  return trim([...metrics$.spark[key].peek(), nextValue]);
}

/**
 * Publishes a backend metrics snapshot into Legend-State circular buffers.
 * The backend does not expose disk yet, so disk pressure is derived from
 * memory + network load until a first-class disk metric arrives.
 */
export function publishMetrics(snapshot: Partial<Metrics> & { diskPct?: number } | null | undefined): void {
  if (!snapshot) return;
  const cpuPct = clampPct(asNumber(snapshot.cpuPct));
  const memPct = clampPct(asNumber(snapshot.memPct));
  const reqPerSec = Math.max(0, asNumber(snapshot.reqPerSec));
  const p95Ms = Math.max(0, asNumber(snapshot.p95Ms));
  const errorRate = Math.max(0, asNumber(snapshot.errorRate));
  const diskPct = clampPct(asNumber(snapshot.diskPct, Math.min(96, memPct * 0.72 + reqPerSec / 130)));

  metrics$.set({
    connected: true,
    lastUpdated: typeof snapshot.ts === "string" ? snapshot.ts : new Date().toISOString(),
    current: { cpuPct, memPct, diskPct, reqPerSec, p95Ms, errorRate },
    spark: {
      cpuPct: mergedSeries("cpuPct", cpuPct, snapshot.spark?.cpuPct),
      memPct: mergedSeries("memPct", memPct),
      diskPct: mergedSeries("diskPct", diskPct),
      reqPerSec: mergedSeries("reqPerSec", reqPerSec, snapshot.spark?.reqPerSec),
      p95Ms: mergedSeries("p95Ms", p95Ms, snapshot.spark?.p95Ms),
      errorRate: mergedSeries("errorRate", errorRate, snapshot.spark?.errorRate),
    },
    totals: snapshot.totals ?? metrics$.totals.peek(),
    health: snapshot.health ?? metrics$.health.peek(),
  });
}

/** Marks the metric stream degraded without clearing the last useful values. */
export function markMetricsDisconnected(): void {
  metrics$.connected.set(false);
}

/** React bridge for components that need a stable live-metric snapshot. */
export function useLiveMetricSnapshot(): LiveMetricSnapshot {
  return useSelector(() => metrics$.get());
}
