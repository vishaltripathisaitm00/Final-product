// ui/aether/src/lib/safe-fetch.ts — INDRAJĀLA
//! Tiny defensive helpers for component-level fetches.
//!
//! Goal: never blow up the UI because the backend returned the wrong shape
//! (404 HTML, error object, null, etc.). Each helper guarantees the caller
//! gets the type it asked for or a safe default.

/** Parse response as JSON, returning `null` on any failure. */
export async function safeJson<T = unknown>(input: RequestInfo, init?: RequestInit): Promise<T | null> {
  try {
    const r = await fetch(input, init);
    if (!r.ok) return null;
    const ct = r.headers.get("content-type") || "";
    if (!ct.toLowerCase().includes("json")) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

/** Always returns an array. If the response is anything else, returns []. */
export async function safeJsonArray<T = unknown>(
  input: RequestInfo,
  init?: RequestInit,
): Promise<T[]> {
  const v = await safeJson<unknown>(input, init);
  return Array.isArray(v) ? (v as T[]) : [];
}

/** Always returns an object. If the response is null/array/primitive, returns `fallback`. */
export async function safeJsonObject<T extends object>(
  input: RequestInfo,
  fallback: T,
  init?: RequestInit,
): Promise<T> {
  const v = await safeJson<unknown>(input, init);
  if (v && typeof v === "object" && !Array.isArray(v)) return v as T;
  return fallback;
}
