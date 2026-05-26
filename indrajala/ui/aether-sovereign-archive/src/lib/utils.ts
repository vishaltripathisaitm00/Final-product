import clsx, { type ClassValue } from "clsx";

export function cx(...args: ClassValue[]) { return clsx(args); }

export function fmtNumber(n: number, max = 1): string {
  if (!isFinite(n)) return "—";
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(max) + "k";
  return n.toFixed(max);
}

export function fmtInt(n: number): string {
  if (!isFinite(n)) return "—";
  return Math.round(n).toLocaleString();
}

export function fmtPct(n: number, digits = 2): string {
  if (!isFinite(n)) return "—";
  return `${n.toFixed(digits)}%`;
}

export function fmtRelative(iso: string): string {
  const d = new Date(iso).getTime();
  if (!d) return "—";
  const delta = Math.max(0, Date.now() - d);
  const s = Math.floor(delta / 1000);
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  return `${days}d ago`;
}

export function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

export function stableSpark(seed: string, length = 18, min = 28, max = 94): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let prev = min + (Math.abs(h) % (max - min));
  return Array.from({ length }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 2246822507);
    const wave = Math.sin(i * 0.72 + (h % 17)) * 8;
    const noise = ((h >>> 8) % 17) - 8;
    prev = clamp(prev * 0.74 + (min + ((h >>> 16) % (max - min))) * 0.26 + wave + noise * 0.18, min, max);
    return prev;
  });
}

/**
 * Derives a sparkline series for a Platform from the Rust backend's
 * discovery `history[]`. Returns `null` when there is no real history yet —
 * callers should choose whether to fall back to a placeholder or hide the
 * chart entirely. The selected key defaults to CPU usage; pass another key
 * (e.g. `memory_usage_pct`, `workloads`, `events`) to chart that field.
 */
export function platformSpark(
  platform: { history?: Record<string, unknown>[] | unknown[] } | null | undefined,
  key: string = "cpu_usage_pct",
): number[] | null {
  const history = Array.isArray(platform?.history) ? platform!.history : [];
  if (history.length < 2) return null;
  const series = history
    .map((row) => {
      if (!row || typeof row !== "object") return NaN;
      const value = (row as Record<string, unknown>)[key];
      const num = typeof value === "number" ? value : Number(value);
      return Number.isFinite(num) ? num : NaN;
    })
    .filter((n): n is number => Number.isFinite(n));
  return series.length >= 2 ? series : null;
}

/** Pretty label for a sparkline metric key, used as the chart caption. */
export function sparkLabel(key: string): string {
  switch (key) {
    case "cpu_usage_pct": return "CPU";
    case "memory_usage_pct": return "Memory";
    case "workloads": return "Workloads";
    case "nodes_ready": return "Ready nodes";
    case "events": return "Events";
    default: return key.replace(/_/g, " ");
  }
}

export function debounce<F extends (...args: unknown[]) => unknown>(fn: F, ms = 200) {
  let t: ReturnType<typeof setTimeout> | undefined;
  return (...args: Parameters<F>) => {
    if (t) clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
