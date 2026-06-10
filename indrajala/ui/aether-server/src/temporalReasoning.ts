/* ───────────────────────────────────────────────────────────────────────────
 * Temporal Reasoning — trend / anomaly / forecast over real history.
 * ───────────────────────────────────────────────────────────────────────────
 * The counterfactual engine reasons FORWARD over cause→effect; this one reasons
 * over TIME — detecting whether something is trending up/down, spotting
 * statistical anomalies, and projecting a naive forecast. Deterministic math
 * (linear regression + z-score), no LLM, grounded in the product's real
 * incident/event history.
 * ─────────────────────────────────────────────────────────────────────────── */

export interface TrendAnalysis {
  n: number;
  slope: number;            // units per bucket
  direction: "rising" | "falling" | "flat";
  changePct: number;        // first→last % change
  mean: number;
  volatility: number;       // coefficient of variation (0..)
  anomaly: { present: boolean; z: number; value: number } | null;
  forecastNext: number;     // naive slope-extrapolated next bucket
}

/** Ordinary least-squares slope + intercept over index→value. */
function ols(values: number[]): { slope: number; intercept: number } {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] ?? 0 };
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sx += i; sy += values[i]!; sxx += i * i; sxy += i * values[i]!; }
  const denom = n * sxx - sx * sx;
  const slope = denom === 0 ? 0 : (n * sxy - sx * sy) / denom;
  const intercept = (sy - slope * sx) / n;
  return { slope, intercept };
}

export function analyzeSeries(values: number[]): TrendAnalysis {
  const n = values.length;
  const mean = n ? values.reduce((a, b) => a + b, 0) / n : 0;
  const variance = n ? values.reduce((a, b) => a + (b - mean) ** 2, 0) / n : 0;
  const std = Math.sqrt(variance);
  const { slope, intercept } = ols(values);
  const first = values[0] ?? 0;
  const last = values[n - 1] ?? 0;
  const changePct = first === 0 ? (last === 0 ? 0 : 100) : Math.round(((last - first) / Math.abs(first)) * 100);
  // Direction: needs the slope to be meaningful relative to the spread.
  const slopeSignif = std === 0 ? Math.sign(slope) * Infinity : (slope * n) / (std || 1);
  const direction: TrendAnalysis["direction"] = Math.abs(slopeSignif) < 0.5 ? "flat" : slope > 0 ? "rising" : "falling";
  // Anomaly: is the latest point a statistical outlier?
  const z = std === 0 ? 0 : (last - mean) / std;
  const anomaly = n >= 4 ? { present: Math.abs(z) >= 2, z: Math.round(z * 100) / 100, value: last } : null;
  const forecastNext = Math.max(0, Math.round((slope * n + intercept) * 100) / 100);
  return {
    n, slope: Math.round(slope * 1000) / 1000, direction, changePct, mean: Math.round(mean * 100) / 100,
    volatility: mean === 0 ? 0 : Math.round((std / mean) * 100) / 100, anomaly, forecastNext,
  };
}

/** Bucket ISO timestamps into N most-recent daily counts (oldest→newest). */
export function bucketByDay(timestamps: string[], days = 14): { labels: string[]; counts: number[] } {
  const now = Date.now();
  const dayMs = 86_400_000;
  const counts = new Array(days).fill(0);
  const labels: string[] = [];
  for (let i = 0; i < days; i++) {
    labels.push(new Date(now - (days - 1 - i) * dayMs).toISOString().slice(5, 10)); // MM-DD
  }
  for (const ts of timestamps) {
    const t = Date.parse(ts);
    if (Number.isNaN(t)) continue;
    const idx = days - 1 - Math.floor((now - t) / dayMs);
    if (idx >= 0 && idx < days) counts[idx]++;
  }
  return { labels, counts };
}

export function isTemporalQuery(query: string): boolean {
  return /\b(trend|trending|over time|getting (worse|better)|increasing|decreasing|rising|falling|forecast|predict|going to|on track|last (week|days|month)|history of|how (often|frequently)|rate of|anomal)\b/i.test(query);
}

/** Render a markdown temporal briefing. */
export function renderTemporal(subject: string, labels: string[], counts: number[], a: TrendAnalysis): string {
  const arrow = a.direction === "rising" ? "📈" : a.direction === "falling" ? "📉" : "➖";
  const total = counts.reduce((x, y) => x + y, 0);
  // Compact sparkline.
  const max = Math.max(1, ...counts);
  const blocks = "▁▂▃▄▅▆▇█";
  const spark = counts.map((c) => blocks[Math.min(blocks.length - 1, Math.round((c / max) * (blocks.length - 1)))]).join("");
  let out = `## Temporal Analysis — ${subject}\n\n`;
  out += `${arrow} **${a.direction.toUpperCase()}** over the last ${a.n} days · **${total}** total · ${a.changePct >= 0 ? "+" : ""}${a.changePct}% start→end\n\n`;
  out += `\`${spark}\`  _(${labels[0]} → ${labels[labels.length - 1]})_\n\n`;
  out += `- Average: **${a.mean}/day** · volatility ${a.volatility} (CV)\n`;
  out += `- Slope: ${a.slope > 0 ? "+" : ""}${a.slope}/day · **forecast next day ≈ ${a.forecastNext}**\n`;
  if (a.anomaly?.present) {
    out += `- ⚠️ **Anomaly:** the latest value (${a.anomaly.value}) is ${a.anomaly.z > 0 ? "above" : "below"} normal (z=${a.anomaly.z}) — investigate.\n`;
  }
  if (a.direction === "rising" && total > 0) {
    out += `\n**Assessment:** the rate is climbing. At the current slope you'll see ~${Math.max(0, Math.round(a.forecastNext * 7))} over the next week — act before it compounds.`;
  } else if (a.direction === "falling") {
    out += `\n**Assessment:** trending down — whatever you changed is working.`;
  } else {
    out += `\n**Assessment:** stable — no significant trend.`;
  }
  out += `\n\n_Deterministic trend math (OLS + z-score) over real history — no LLM, no guesswork._`;
  return out;
}
