/* ───────────────────────────────────────────────────────────────────────────
 * Provider Health / Circuit Breaker — zero-interruption multi-provider failover.
 * ───────────────────────────────────────────────────────────────────────────
 * The agentic loop already cascades provider→provider on error. The missing
 * piece for SMOOTH, zero-interruption failover is MEMORY: a provider that just
 * returned 429 (rate/token limit) or 5xx should NOT be tried first on the very
 * next request — that wastes a full round-trip + timeout before failing over,
 * which the operator feels as a stall.
 *
 * This is a classic circuit breaker (Nygard, "Release It!") with three states:
 *   • CLOSED   — healthy, route normally
 *   • OPEN     — recently failed; skip to the back of the line until cooldown
 *   • HALF_OPEN— cooldown elapsed; allow ONE probe to test recovery
 *
 * Cooldown honors the provider's `Retry-After` header when present, else uses
 * exponential backoff on consecutive failures (capped). O(1) per lookup, a few
 * dozen bytes per provider — no allocations on the hot path.
 * ─────────────────────────────────────────────────────────────────────────── */

type State = "closed" | "open" | "half_open";

interface Health {
  consecutiveFailures: number;
  openUntil: number;        // epoch ms; 0 = not open
  lastStatus?: number;
  lastErrorClass?: string;
  ewmaLatencyMs: number;    // smoothed latency for tie-break routing
  probing: boolean;         // a half-open probe is in flight
}

const BASE_COOLDOWN_MS = 4_000;     // first failure backoff
const MAX_COOLDOWN_MS = 90_000;     // cap so a provider always gets re-probed
const RATELIMIT_COOLDOWN_MS = 20_000; // default when 429 carries no Retry-After
const health = new Map<string, Health>();

function get(provider: string): Health {
  let h = health.get(provider);
  if (!h) { h = { consecutiveFailures: 0, openUntil: 0, ewmaLatencyMs: 0, probing: false }; health.set(provider, h); }
  return h;
}

/** Classify a provider error so the router can fail over intelligently. */
export function classifyProviderError(status?: number, body?: string): string {
  const b = (body ?? "").toLowerCase();
  if (status === 429 || /rate.?limit|too many requests|quota/.test(b)) return "rate_limit";
  if (/context.?length|maximum context|token.?limit|too many tokens|reduce the length|max_tokens/.test(b)) return "token_limit";
  if (status === 401 || status === 403) return "auth";
  if (status !== undefined && status >= 500) return "server";
  if (status === 404 || /model|deprecat|retir|not found|unavailable/.test(b)) return "model";
  return "other";
}

/** Record a provider outcome. retryAfterMs comes from the Retry-After header. */
export function recordProviderResult(
  provider: string,
  r: { ok: boolean; status?: number; retryAfterMs?: number; body?: string; latencyMs?: number },
): void {
  const h = get(provider);
  h.probing = false;
  if (typeof r.latencyMs === "number" && r.latencyMs > 0) {
    h.ewmaLatencyMs = h.ewmaLatencyMs === 0 ? r.latencyMs : Math.round(h.ewmaLatencyMs * 0.7 + r.latencyMs * 0.3);
  }
  if (r.ok) {
    // Success closes the breaker immediately (recovered).
    h.consecutiveFailures = 0; h.openUntil = 0; h.lastStatus = 200; h.lastErrorClass = undefined;
    return;
  }
  const cls = classifyProviderError(r.status, r.body);
  h.lastStatus = r.status; h.lastErrorClass = cls;
  // Auth failures and token-limit are NOT transient — don't open a timed breaker
  // (auth needs a new key; token-limit needs context trimming, not waiting).
  if (cls === "auth" || cls === "token_limit") { h.openUntil = 0; return; }
  h.consecutiveFailures++;
  let cooldown: number;
  if (typeof r.retryAfterMs === "number" && r.retryAfterMs > 0) {
    cooldown = Math.min(r.retryAfterMs, MAX_COOLDOWN_MS);          // honor the server
  } else if (cls === "rate_limit") {
    cooldown = Math.min(RATELIMIT_COOLDOWN_MS * h.consecutiveFailures, MAX_COOLDOWN_MS);
  } else {
    cooldown = Math.min(BASE_COOLDOWN_MS * 2 ** (h.consecutiveFailures - 1), MAX_COOLDOWN_MS); // exp backoff
  }
  h.openUntil = Date.now() + cooldown;
}

/** Current breaker state for a provider. */
export function providerState(provider: string): State {
  const h = health.get(provider);
  if (!h || h.openUntil === 0) return "closed";
  if (Date.now() >= h.openUntil) return h.probing ? "open" : "half_open";
  return "open";
}

/** True if the provider is in cooldown and should be skipped for normal routing. */
export function isCoolingDown(provider: string): boolean {
  return providerState(provider) === "open";
}

/** Reorder a provider list: healthy first, half-open next, open (cooling) last.
 *  NEVER drops a provider — guarantees we never run out of options. Stable sort
 *  preserves the caller's quality ranking within each health tier. */
export function reorderByHealth<T extends string>(providers: T[]): T[] {
  const rank = (p: string): number => {
    const s = providerState(p);
    if (s === "closed") return 0;
    if (s === "half_open") return 1;
    return 2; // open / cooling down
  };
  // Tie-break healthy providers by smoothed latency (fastest first) for speed.
  return providers
    .map((p, i) => ({ p, i, r: rank(p), lat: health.get(p)?.ewmaLatencyMs ?? 0 }))
    .sort((a, b) => a.r - b.r || (a.r === 0 && a.lat && b.lat ? a.lat - b.lat : a.i - b.i))
    .map((x) => x.p);
}

/** Mark that we're sending a half-open probe (so only ONE probe goes out). */
export function markProbe(provider: string): void {
  const h = get(provider);
  if (providerState(provider) === "half_open") h.probing = true;
}

/** Parse a Retry-After header (seconds or HTTP-date) into ms. */
export function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const secs = Number(header);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const date = Date.parse(header);
  if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  return undefined;
}

/** Snapshot for diagnostics / a health panel. */
export function providerHealthSnapshot(): Array<{ provider: string; state: State; cooldownMs: number; consecutiveFailures: number; lastErrorClass?: string; ewmaLatencyMs: number }> {
  const now = Date.now();
  return [...health.entries()].map(([provider, h]) => ({
    provider,
    state: providerState(provider),
    cooldownMs: Math.max(0, h.openUntil - now),
    consecutiveFailures: h.consecutiveFailures,
    lastErrorClass: h.lastErrorClass,
    ewmaLatencyMs: h.ewmaLatencyMs,
  }));
}
